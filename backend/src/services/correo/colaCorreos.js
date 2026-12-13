const prisma = require('../../lib/prisma');
const config = require('../../config/correo');
const { ErrorCorreo, enviarMensaje } = require('./transporte');
const { armarCorreo, resumenHistorial } = require('./plantillas');
const { anioVigente } = require('../../lib/gestionVigente');

// ════════════════════════════════════════════════════════════════════
// Cola PERSISTENTE de correos (tabla notificaciones) con límite diario.
//
// Estados: PENDIENTE → PROCESANDO → ENVIADO (aceptado por Gmail; no significa que
// el tutor lo haya leído) | REPROGRAMADO (sin cuota o error temporal: se intenta
// en programadoPara) | FALLIDO (error permanente o demasiados intentos) |
// CANCELADO (ya no corresponde: falta corregida, estudiante desactivado…).
//
// Límite: nunca más de EMAIL_LIMITE_DIARIO (450) correos en cualquier ventana de
// 24 h. Cuentan los correos aceptados (correo_envios) MÁS los que están en
// PROCESANDO. La reserva de cada correo se hace en una transacción con un
// candado de PostgreSQL (pg_advisory_xact_lock): aunque haya dos procesos o dos
// servidores, ninguno puede pasarse del límite.
//
// La lógica no depende de la base de datos: recibe un «repositorio». En el
// servidor se usa el de PostgreSQL (repositorioSql); las pruebas de volumen
// usan uno en memoria con el mismo contrato.
// ════════════════════════════════════════════════════════════════════

const VENTANA_MS = 24 * 60 * 60 * 1000;
const MAX_INTENTOS = 5;
// Espera antes de reintentar tras un error temporal (por intento)
const ESPERAS_REINTENTO_MIN = [5, 15, 60, 180, 720];
const ATASCADO_MS = 10 * 60 * 1000;          // PROCESANDO más de 10 min = proceso interrumpido
const SUSPENSION_LIMITE_MS = VENTANA_MS;      // Gmail aplicó un límite: 24 h
const SUSPENSION_CREDENCIALES_MS = 60 * 60 * 1000; // credenciales: 1 h (o hasta verificar)
const ESTADOS = ['PENDIENTE', 'PROCESANDO', 'ENVIADO', 'FALLIDO', 'REPROGRAMADO', 'CANCELADO'];
const EN_COLA = ['PENDIENTE', 'REPROGRAMADO'];

const minutos = (n) => n * 60 * 1000;

// Datos de un correo que nunca deben quedar guardados si no se envía (C-06):
// el código de verificación o el enlace de invitación (aunque estén cifrados)
const CAMPOS_SECRETOS = ['codigoCifrado', 'tokenCifrado'];
const tieneSecretos = (datos) => Boolean(datos && typeof datos === 'object' && CAMPOS_SECRETOS.some((k) => k in datos));
const sinSecretos = (datos) => Object.fromEntries(Object.entries(datos || {}).filter(([k]) => !CAMPOS_SECRETOS.includes(k)));

// ── Repositorio PostgreSQL ───────────────────────────────────────────
function repositorioSql(db = prisma) {
  return {
    async estadoSuspension() {
      return db.correoEstado.findUnique({ where: { id: 1 } });
    },
    async suspender(hasta, motivo) {
      await db.correoEstado.upsert({
        where: { id: 1 },
        create: { id: 1, suspendidoHasta: hasta, motivo, actualizadoEn: new Date() },
        update: { suspendidoHasta: hasta, motivo, actualizadoEn: new Date() },
      });
    },
    async quitarSuspension() {
      await this.suspender(null, null);
    },

    // Correos interrumpidos (el servidor se reinició mientras enviaba): no se sabe
    // si salieron, así que cuentan para el límite y vuelven a la cola.
    async recuperarAtascados(ahora) {
      const limite = new Date(ahora.getTime() - ATASCADO_MS);
      return db.$transaction(async (tx) => {
        const atascados = await tx.notificacion.findMany({
          where: { estadoEnvio: 'PROCESANDO', procesandoDesde: { lt: limite } },
          select: { id: true, procesandoDesde: true },
        });
        if (!atascados.length) return 0;
        await tx.correoEnvio.createMany({
          data: atascados.map((a) => ({ notificacionId: a.id, enviadoEn: a.procesandoDesde, incierto: true })),
        });
        await tx.notificacion.updateMany({
          where: { id: { in: atascados.map((a) => a.id) }, estadoEnvio: 'PROCESANDO' },
          data: { estadoEnvio: 'REPROGRAMADO', procesandoDesde: null, programadoPara: ahora, reprogramadoEn: ahora, ultimoError: 'Envío interrumpido por un reinicio del servidor; se reintenta' },
        });
        return atascados.length;
      });
    },

    // Uso de la cuota en la ventana de 24 h que termina en `ahora`
    async usoCuota(ahora, cliente = db) {
      const desde = new Date(ahora.getTime() - VENTANA_MS);
      const [enviados, procesando, masAntiguo] = await Promise.all([
        cliente.correoEnvio.count({ where: { enviadoEn: { gt: desde } } }),
        cliente.notificacion.count({ where: { estadoEnvio: 'PROCESANDO' } }),
        cliente.correoEnvio.findFirst({ where: { enviadoEn: { gt: desde } }, orderBy: { enviadoEn: 'asc' }, select: { enviadoEn: true } }),
      ]);
      return { enviados, procesando, masAntiguo: masAntiguo?.enviadoEn || null };
    },

    // Reserva el siguiente correo (el más antiguo) si hay cuota. Atómico.
    // soloTipos: si se indica, solo esos tipos (modo desactivado: solo PRUEBA)
    async reservarSiguiente(ahora, limite, soloTipos = null) {
      return db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('cola_correos_uela'))`;
        const uso = await this.usoCuota(ahora, tx);
        if (uso.enviados + uso.procesando >= limite) {
          const liberaEn = uso.masAntiguo
            ? new Date(uso.masAntiguo.getTime() + VENTANA_MS + 1000)
            : new Date(ahora.getTime() + minutos(5)); // todo está en PROCESANDO: revisar en 5 min
          return { sinCuota: true, liberaEn };
        }
        const siguiente = await tx.notificacion.findFirst({
          where: {
            estadoEnvio: { in: EN_COLA },
            programadoPara: { lte: ahora },
            ...(soloTipos ? { tipo: { in: soloTipos } } : {}),
          },
          orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
        });
        if (!siguiente) return null;
        return tx.notificacion.update({
          where: { id: siguiente.id },
          data: { estadoEnvio: 'PROCESANDO', procesandoDesde: ahora, intentos: { increment: 1 } },
        });
      }, { timeout: 20000, maxWait: 20000 });
    },

    // Sin cuota: los correos vencidos pasan a REPROGRAMADO para cuando se libere
    async reprogramarVencidos(ahora, liberaEn, soloTipos = null) {
      const r = await db.notificacion.updateMany({
        where: {
          estadoEnvio: { in: EN_COLA },
          programadoPara: { lte: ahora },
          ...(soloTipos ? { tipo: { in: soloTipos } } : {}),
        },
        data: { estadoEnvio: 'REPROGRAMADO', programadoPara: liberaEn, reprogramadoEn: ahora, ultimoError: 'Límite diario alcanzado: se envía cuando haya cuota' },
      });
      return r.count;
    },

    async marcarEnviado(id, { ahora, asunto, destino, destinoReal, messageId: _m, datos, mensaje }) {
      await db.$transaction([
        db.correoEnvio.create({ data: { notificacionId: id, enviadoEn: ahora } }),
        db.notificacion.update({
          where: { id },
          data: {
            estadoEnvio: 'ENVIADO', enviadoEn: ahora, procesandoDesde: null, ultimoError: null,
            asunto, emailDestino: destino, destinoReal, ...(datos ? { datos } : {}), ...(mensaje ? { mensaje } : {}),
          },
        }),
      ]);
    },
    async reprogramar(id, { programadoPara, ahora, error }) {
      await db.notificacion.update({
        where: { id },
        data: { estadoEnvio: 'REPROGRAMADO', procesandoDesde: null, programadoPara, reprogramadoEn: ahora, ultimoError: error },
      });
    },
    // Vuelve a la cola sin gastar el intento (suspensión por límite o credenciales)
    async devolver(id, { programadoPara, ahora, error }) {
      await db.notificacion.update({
        where: { id },
        data: { estadoEnvio: 'REPROGRAMADO', procesandoDesde: null, programadoPara, reprogramadoEn: ahora, ultimoError: error, intentos: { decrement: 1 } },
      });
    },
    async marcarFallido(id, error) {
      await db.notificacion.update({ where: { id }, data: { estadoEnvio: 'FALLIDO', procesandoDesde: null, ultimoError: error } });
    },
    async cancelar(id, motivo, ahora) {
      const actual = await db.notificacion.findUnique({ where: { id }, select: { datos: true } });
      await db.notificacion.update({
        where: { id },
        data: {
          estadoEnvio: 'CANCELADO', procesandoDesde: null, canceladoEn: ahora, ultimoError: motivo, intentos: { decrement: 1 },
          ...(tieneSecretos(actual?.datos) ? { datos: sinSecretos(actual.datos) } : {}),
        },
      });
    },
  };
}

// ── Procesamiento ────────────────────────────────────────────────────
const tiposPermitidos = () => (config.modo() === 'desactivado' ? ['PRUEBA'] : null);

/**
 * Procesa la cola hasta vaciar lo vencido, quedarse sin cuota o llegar a maxPorTanda.
 * repo:     repositorio (SQL o memoria)
 * preparar: async (notificacion) → { cancelar: motivo } | { destino, estudiante, datos }
 * enviar:   async (mensajeNodemailer) → { messageId }
 * reloj:    () => Date (las pruebas usan un reloj simulado)
 * Devuelve un resumen { enviados, reprogramados, fallidos, cancelados, sinCuota, suspendido }.
 */
async function procesarCola({
  repo, preparar, enviar = enviarMensaje, reloj = () => new Date(),
  limite = config.limiteDiario(), maxPorTanda = 100, soloTipos = tiposPermitidos(),
  modoPrueba = config.redirigeTodo(), marcarPrueba = config.marcaPrueba(),
  destinatarioPrueba = config.destinatarioPrueba(),
  remitente = config.remitente(),
} = {}) {
  const resumen = { enviados: 0, reprogramados: 0, fallidos: 0, cancelados: 0, sinCuota: false, suspendido: null };
  const limiteSeguro = Math.min(limite, config.LIMITE_MAXIMO);

  await repo.recuperarAtascados(reloj());

  for (let i = 0; i < maxPorTanda; i += 1) {
    const ahora = reloj();
    const estado = await repo.estadoSuspension();
    if (estado?.suspendidoHasta && estado.suspendidoHasta > ahora) {
      resumen.suspendido = { hasta: estado.suspendidoHasta, motivo: estado.motivo };
      break;
    }

    const reserva = await repo.reservarSiguiente(ahora, limiteSeguro, soloTipos);
    if (!reserva) break;
    if (reserva.sinCuota) {
      resumen.sinCuota = true;
      resumen.reprogramados += await repo.reprogramarVencidos(ahora, reserva.liberaEn, soloTipos);
      break;
    }
    const n = reserva;

    let preparado;
    try {
      preparado = await preparar(n);
    } catch (error) {
      // Error al leer los datos (p. ej. la BD no respondió): se reintenta más tarde
      await repo.reprogramar(n.id, { ahora, programadoPara: new Date(ahora.getTime() + minutos(5)), error: 'No se pudieron preparar los datos del correo; se reintenta' });
      resumen.reprogramados += 1;
      console.error(`Correo ${n.id}: error al preparar (${error.message})`);
      continue;
    }
    if (preparado.cancelar) {
      await repo.cancelar(n.id, preparado.cancelar, ahora);
      resumen.cancelados += 1;
      continue;
    }

    // En modo prueba o redirigido NADA llega a los tutores: todo va al destinatario de prueba
    const usarPrueba = modoPrueba || n.tipo === 'PRUEBA';
    const destino = usarPrueba ? destinatarioPrueba : preparado.destino;
    if (!config.esEmailValido(destino)) {
      await repo.cancelar(n.id, usarPrueba ? 'No hay un destinatario de prueba válido (EMAIL_DESTINATARIO_PRUEBA)' : 'El correo del tutor no es válido', ahora);
      resumen.cancelados += 1;
      continue;
    }
    const correo = armarCorreo({
      tipo: n.tipo, estudiante: preparado.estudiante, datos: preparado.datos || {},
      prueba: modoPrueba && marcarPrueba && n.tipo !== 'PRUEBA', destinoOriginal: preparado.destino,
    });

    try {
      const info = await enviar({
        from: remitente, to: destino, subject: correo.asunto, html: correo.html, text: correo.texto,
        attachments: correo.adjuntos, headers: { 'Auto-Submitted': 'auto-generated' },
      });
      await repo.marcarEnviado(n.id, {
        ahora: reloj(), asunto: correo.asunto, destino: preparado.destino || destino,
        destinoReal: usarPrueba && n.tipo !== 'PRUEBA' ? destino : null, messageId: info?.messageId,
        // datosHistorial: lo que se guarda (sin datos sensibles como un código)
        datos: preparado.datosHistorial || preparado.datos, mensaje: resumenHistorial(n.tipo, preparado.datos || {}) || undefined,
      });
      resumen.enviados += 1;
    } catch (error) {
      const e = error instanceof ErrorCorreo ? error : new ErrorCorreo('temporal', 'Error inesperado al enviar');
      const ahoraError = reloj();
      if (e.tipo === 'limite' || e.tipo === 'credenciales') {
        // Gmail limitó la cuenta o rechazó las credenciales: se detienen TODOS los envíos
        const hasta = new Date(ahoraError.getTime() + (e.tipo === 'limite' ? SUSPENSION_LIMITE_MS : SUSPENSION_CREDENCIALES_MS));
        await repo.devolver(n.id, { ahora: ahoraError, programadoPara: hasta, error: e.message });
        await repo.suspender(hasta, e.message);
        resumen.suspendido = { hasta, motivo: e.message };
        resumen.reprogramados += 1;
        console.warn(`Envíos de correo suspendidos hasta ${hasta.toISOString()}: ${e.message}`);
        break;
      }
      if (e.tipo === 'temporal' && n.intentos < MAX_INTENTOS) {
        const espera = ESPERAS_REINTENTO_MIN[Math.min(n.intentos - 1, ESPERAS_REINTENTO_MIN.length - 1)];
        await repo.reprogramar(n.id, { ahora: ahoraError, programadoPara: new Date(ahoraError.getTime() + minutos(espera)), error: `${e.message} (intento ${n.intentos} de ${MAX_INTENTOS})` });
        resumen.reprogramados += 1;
      } else {
        await repo.marcarFallido(n.id, e.message);
        resumen.fallidos += 1;
      }
      console.warn(`Correo ${n.id} (${n.tipo}) no enviado: ${e.tipo}`);
    }
  }
  return resumen;
}

// ── Encolar ──────────────────────────────────────────────────────────
/**
 * Agrega un correo a la cola. Idempotente: si ya existe uno con la misma `clave`
 * no crea otro (devuelve { creada: false }). En modo desactivado no encola nada
 * (salvo el correo de prueba).
 */
async function encolar({ tipo, estudianteId = null, emailDestino, datos = {}, clave = null, programadoPara = new Date(), estudiante = '' }, db = prisma) {
  if (config.modo() === 'desactivado' && tipo !== 'PRUEBA') return { creada: false, motivo: 'desactivado' };
  if (!config.esEmailValido(emailDestino)) return { creada: false, motivo: 'correo no válido' };
  const { asunto } = armarCorreo({ tipo, estudiante, datos });
  // Gestión del aviso (018): la de sus datos o, si no la indica, la vigente
  const gestion = Number.isInteger(datos?.gestion) ? datos.gestion : await anioVigente(db);
  try {
    const notificacion = await db.notificacion.create({
      data: {
        tipo, estudianteId, gestion, emailDestino: emailDestino.trim().toLowerCase(), estadoEnvio: 'PENDIENTE',
        clave, datos, asunto, mensaje: resumenHistorial(tipo, datos) || null, programadoPara,
      },
    });
    despertar();
    return { creada: true, notificacion };
  } catch (error) {
    if (error.code === 'P2002') return { creada: false, motivo: 'duplicada' };
    throw error;
  }
}

// ── Trabajador en segundo plano ──────────────────────────────────────
// Revisa la cola cada EMAIL_INTERVALO_SEGUNDOS y cuando se encola algo nuevo.
// Como todo está en la BD, tras un reinicio o un despliegue continúa donde quedó.
let temporizador = null;
let enEjecucion = null;
let pendienteDespertar = false;
let preparador = null;
let planificador = null;

async function ejecutarCiclo() {
  if (enEjecucion) { pendienteDespertar = true; return enEjecucion; }
  enEjecucion = (async () => {
    try {
      if (planificador && config.modo() !== 'desactivado') await planificador();
      let resumen;
      do {
        pendienteDespertar = false;
        resumen = await procesarCola({ repo: repositorioSql(), preparar: preparador });
      } while ((pendienteDespertar || resumen.enviados >= 100) && !resumen.sinCuota && !resumen.suspendido);
      return resumen;
    } catch (error) {
      console.error('Error en la cola de correos:', error.message);
      return null;
    } finally {
      enEjecucion = null;
    }
  })();
  return enEjecucion;
}

function despertar() {
  if (temporizador) setImmediate(() => { ejecutarCiclo(); });
}

function iniciarTrabajador({ preparar, planificar }) {
  preparador = preparar;
  planificador = planificar;
  if (temporizador || process.env.NODE_ENV === 'test') return;
  const intervalo = config.intervaloSegundos() * 1000;
  temporizador = setInterval(() => { ejecutarCiclo(); }, intervalo);
  temporizador.unref?.();
  setTimeout(() => { ejecutarCiclo(); }, 5000).unref?.();
  console.log(`Cola de correos activa (modo ${config.modo()}, transporte ${config.transporte()}, límite ${config.limiteDiario()} en 24 h)`);
}

// Estado para la pantalla del Director
async function estadoCola(db = prisma, ahora = new Date()) {
  const repo = repositorioSql(db);
  const [uso, suspension, porEstado] = await Promise.all([
    repo.usoCuota(ahora),
    repo.estadoSuspension(),
    db.notificacion.groupBy({ by: ['estadoEnvio'], _count: { _all: true } }),
  ]);
  const limite = config.limiteDiario();
  const usados = uso.enviados + uso.procesando;
  const conteo = Object.fromEntries(ESTADOS.map((e) => [e, 0]));
  porEstado.forEach((g) => { conteo[g.estadoEnvio] = g._count._all; });
  return {
    limite,
    enviados24h: uso.enviados,
    procesando: uso.procesando,
    disponibles: Math.max(0, limite - usados),
    cuotaLiberaEn: usados >= limite && uso.masAntiguo ? new Date(uso.masAntiguo.getTime() + VENTANA_MS) : null,
    suspendidoHasta: suspension?.suspendidoHasta && suspension.suspendidoHasta > ahora ? suspension.suspendidoHasta : null,
    motivoSuspension: suspension?.suspendidoHasta && suspension.suspendidoHasta > ahora ? suspension.motivo : null,
    porEstado: conteo,
  };
}

module.exports = {
  VENTANA_MS, MAX_INTENTOS, ESTADOS, EN_COLA, sinSecretos, tieneSecretos,
  repositorioSql, procesarCola, encolar, iniciarTrabajador, ejecutarCiclo, despertar, estadoCola,
};
