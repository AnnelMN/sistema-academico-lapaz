const prisma = require('../lib/prisma');
const config = require('../config/correo');
const { esIdValido } = require('../lib/acceso');
const { hoyLaPaz } = require('../services/periodoService');
const cola = require('../services/correo/colaCorreos');
const { anioVigente } = require('../lib/gestionVigente');
const { leerGestionOpcional } = require('../lib/gestiones');
const { verificarConexion, ErrorCorreo } = require('../services/correo/transporte');

// ════════════════════════════════════════════════════════════════════
// Notificaciones a tutores (solo DIRECTOR; ver notificaciones.routes.js).
// Todo correo pasa por la cola persistente (services/correo/colaCorreos.js):
// límite diario, reintentos, reprogramación y sin duplicados.
// ════════════════════════════════════════════════════════════════════

const MAX_MENSAJE = 2000;
const HISTORIAL = 200;
// Motivos del aviso manual (se guardan con ese tipo y datos.manual = true)
const MOTIVOS_MANUALES = {
  RIESGO_ALTO: 'Seguimiento académico',
  EXCESO_FALTAS: 'Asistencia',
};
const ESPERA_ENVIO_MS = 20000;

const fila = (n) => ({
  id: n.id,
  estudiante: n.estudiante?.usuario?.nombre
    || (n.tipo === 'PRUEBA' ? 'Correo de prueba' : n.tipo === 'CUENTA' ? `Cuenta de ${n.datos?.nombre || 'usuario'}` : '—'),
  estudianteActivo: n.estudiante ? n.estudiante.usuario.activo : null,
  tipo: n.tipo,
  manual: Boolean(n.datos?.manual),
  estado: n.estadoEnvio,
  destinatario: n.emailDestino,
  destinoReal: n.destinoReal,
  asunto: n.asunto,
  mensaje: n.mensaje,
  gestion: n.gestion,
  creadoEn: n.creadoEn,
  enviadoEn: n.enviadoEn,
  programadoPara: n.programadoPara,
  reprogramadoEn: n.reprogramadoEn,
  canceladoEn: n.canceladoEn,
  intentos: n.intentos,
  ultimoError: n.ultimoError,
});

const getNotificaciones = async (req, res) => {
  try {
    // Inicio de hoy en La Paz (UTC−4, sin horario de verano)
    const startToday = new Date(`${hoyLaPaz()}T00:00:00-04:00`);
    // Historial de UNA gestión (018): ?gestion=AAAA o, por defecto, la vigente
    const gestionPedida = leerGestionOpcional(req.query.gestion, () => null);
    if (gestionPedida === null) return res.status(400).json({ error: 'La gestión no es válida' });
    const vigente = await anioVigente();
    const gestion = gestionPedida ?? vigente;
    const [historial, enviadasHoy, estudiantes, estado, gestionesConAvisos] = await Promise.all([
      prisma.notificacion.findMany({
        where: { gestion },
        orderBy: { creadoEn: 'desc' },
        take: HISTORIAL,
        include: { estudiante: { select: { usuario: { select: { nombre: true, activo: true } } } } },
      }),
      prisma.notificacion.count({ where: { estadoEnvio: 'ENVIADO', enviadoEn: { gte: startToday } } }),
      // Avisos manuales: solo estudiantes de la gestión vigente
      prisma.estudiante.findMany({
        where: { emailTutor: { not: '' }, gestion: vigente, usuario: { activo: true } },
        select: { id: true, emailTutor: true, usuario: { select: { nombre: true } }, curso: { select: { nivel: true, paralelo: true } } },
        orderBy: { usuario: { nombre: 'asc' } },
      }),
      cola.estadoCola(),
      prisma.notificacion.findMany({ where: { gestion: { not: null } }, distinct: ['gestion'], select: { gestion: true }, orderBy: { gestion: 'desc' } }),
    ]);
    const conCorreo = estudiantes.filter((e) => config.esEmailValido(e.emailTutor));

    res.json({
      kpis: {
        enviadasHoy,
        enviadas24h: estado.enviados24h,
        limiteDiario: estado.limite,
        disponibles: estado.disponibles,
        pendientes: estado.porEstado.PENDIENTE + estado.porEstado.PROCESANDO,
        reprogramadas: estado.porEstado.REPROGRAMADO,
        fallidas: estado.porEstado.FALLIDO,
        canceladas: estado.porEstado.CANCELADO,
        padresRegistrados: conCorreo.length,
      },
      cola: {
        cuotaLiberaEn: estado.cuotaLiberaEn,
        suspendidoHasta: estado.suspendidoHasta,
        motivoSuspension: estado.motivoSuspension,
      },
      configuracion: config.resumen(),
      motivosManuales: MOTIVOS_MANUALES,
      gestion,
      gestiones: [...new Set([vigente, ...gestionesConAvisos.map((g) => g.gestion)])].sort((a, b) => b - a),
      historial: historial.map(fila),
      estudiantes: conCorreo.map((e) => ({
        id: e.id, nombre: e.usuario.nombre, emailTutor: e.emailTutor, curso: e.curso ? `${e.curso.nivel}° ${e.curso.paralelo}` : '',
      })),
    });
  } catch (error) {
    console.error('Error al cargar las notificaciones:', error.message);
    res.status(500).json({ error: 'No se pudieron cargar las notificaciones' });
  }
};

// Encola, intenta procesar de inmediato (máx. 20 s) y devuelve el estado REAL de la fila
async function encolarYProcesar(datosCola) {
  const r = await cola.encolar(datosCola);
  if (!r.creada) return { error: r.motivo };
  await Promise.race([cola.ejecutarCiclo(), new Promise((ok) => setTimeout(ok, ESPERA_ENVIO_MS))]);
  const n = await prisma.notificacion.findUnique({
    where: { id: r.notificacion.id },
    include: { estudiante: { select: { usuario: { select: { nombre: true, activo: true } } } } },
  });
  return { notificacion: fila(n) };
}

function mensajeSegunEstado(n) {
  switch (n.estado) {
    case 'ENVIADO': return n.destinoReal
      ? `Gmail aceptó el correo. Modo prueba: se envió solo a ${n.destinoReal}, no al tutor.`
      : `Gmail aceptó el correo para ${n.destinatario}.`;
    case 'REPROGRAMADO': return `Quedó en cola y se enviará automáticamente${n.programadoPara ? ` (${new Date(n.programadoPara).toISOString()})` : ''}: ${n.ultimoError || ''}`.trim();
    case 'PENDIENTE':
    case 'PROCESANDO': return 'Quedó en cola: se enviará automáticamente en unos minutos.';
    case 'CANCELADO': return `No se envió: ${n.ultimoError}`;
    default: return `No se pudo enviar: ${n.ultimoError || 'error desconocido'}`;
  }
}
const exito = (estado) => ['ENVIADO', 'PENDIENTE', 'PROCESANDO', 'REPROGRAMADO'].includes(estado);

const enviarManual = async (req, res) => {
  try {
    if (config.modo() === 'desactivado') {
      return res.status(409).json({ error: 'El envío de correos está desactivado en el servidor (EMAIL_MODO=desactivado).' });
    }
    const { estudianteId, tipo, mensaje } = req.body || {};
    const mensajeLimpio = String(mensaje || '').trim();
    if (!esIdValido(estudianteId) || !tipo || !mensajeLimpio) {
      return res.status(400).json({ error: 'Estudiante, motivo y mensaje son requeridos' });
    }
    if (mensajeLimpio.length > MAX_MENSAJE) {
      return res.status(400).json({ error: `El mensaje no puede superar ${MAX_MENSAJE} caracteres` });
    }
    if (!MOTIVOS_MANUALES[tipo]) return res.status(400).json({ error: 'Motivo de notificación inválido' });

    const estudiante = await prisma.estudiante.findUnique({
      where: { id: estudianteId },
      select: { id: true, emailTutor: true, usuario: { select: { nombre: true, activo: true } } },
    });
    if (!estudiante || !estudiante.usuario.activo) return res.status(404).json({ error: 'Estudiante no encontrado o inactivo' });
    if (!config.esEmailValido(estudiante.emailTutor)) return res.status(400).json({ error: 'El estudiante no tiene un correo de tutor válido' });

    const r = await encolarYProcesar({
      tipo, estudianteId: estudiante.id, emailDestino: estudiante.emailTutor, estudiante: estudiante.usuario.nombre,
      datos: { manual: true, motivo: MOTIVOS_MANUALES[tipo], mensaje: mensajeLimpio },
    });
    if (r.error) return res.status(400).json({ error: `No se pudo encolar: ${r.error}` });
    const n = r.notificacion;
    return res.status(exito(n.estado) ? 201 : 502).json({ ok: exito(n.estado), notificacion: n, mensaje: mensajeSegunEstado(n) });
  } catch (error) {
    console.error('Error en la notificación manual:', error.message);
    res.status(500).json({ error: 'No se pudo registrar la notificación' });
  }
};

// Correo de prueba: SOLO al destinatario de prueba configurado (nunca a un tutor)
const enviarPrueba = async (req, res) => {
  try {
    const destino = config.destinatarioPrueba();
    if (!destino) return res.status(400).json({ error: 'Configure EMAIL_DESTINATARIO_PRUEBA en el servidor para enviar el correo de prueba.' });
    const r = await encolarYProcesar({ tipo: 'PRUEBA', emailDestino: destino, datos: {} });
    if (r.error) return res.status(400).json({ error: `No se pudo encolar: ${r.error}` });
    const n = r.notificacion;
    return res.status(exito(n.estado) ? 201 : 502).json({ ok: exito(n.estado), notificacion: n, mensaje: mensajeSegunEstado(n) });
  } catch (error) {
    console.error('Error en el correo de prueba:', error.message);
    res.status(500).json({ error: 'No se pudo enviar el correo de prueba' });
  }
};

// Comprueba la conexión con Gmail (no envía nada). Si funciona y los envíos estaban
// suspendidos por credenciales, se reanudan.
const verificar = async (req, res) => {
  try {
    await verificarConexion();
    const repo = cola.repositorioSql();
    const estado = await repo.estadoSuspension();
    let reanudado = false;
    if (estado?.suspendidoHasta && /credenciales|usuario o la contraseña|acceso/i.test(estado.motivo || '')) {
      await repo.quitarSuspension();
      reanudado = true;
      cola.despertar();
    }
    res.json({ ok: true, mensaje: `Conexión con Gmail correcta (${config.transporte() === 'gmail_api' ? 'API de Gmail por HTTPS' : 'SMTP seguro'}).${reanudado ? ' Se reanudaron los envíos.' : ''}` });
  } catch (error) {
    const e = error instanceof ErrorCorreo ? error : null;
    res.status(502).json({ ok: false, error: e ? e.message : 'No se pudo conectar con Gmail' });
  }
};

// Cancelar un correo que aún no se envió (o uno fallido, para que no se reintente)
const cancelar = async (req, res) => {
  try {
    const { id } = req.params;
    if (!esIdValido(id)) return res.status(400).json({ error: 'Notificación no válida' });
    const actual = await prisma.notificacion.findFirst({
      where: { id, estadoEnvio: { in: ['PENDIENTE', 'REPROGRAMADO', 'FALLIDO'] } }, select: { datos: true },
    });
    if (!actual) return res.status(409).json({ error: 'Solo se pueden cancelar notificaciones pendientes, reprogramadas o fallidas' });
    const r = await prisma.notificacion.updateMany({
      where: { id, estadoEnvio: { in: ['PENDIENTE', 'REPROGRAMADO', 'FALLIDO'] } },
      data: {
        estadoEnvio: 'CANCELADO', canceladoEn: new Date(), ultimoError: 'Cancelada por la Dirección',
        // C-06: un código o enlace (cifrado) que ya no se enviará no se conserva
        ...(cola.tieneSecretos(actual.datos) ? { datos: cola.sinSecretos(actual.datos) } : {}),
      },
    });
    if (!r.count) return res.status(409).json({ error: 'Solo se pueden cancelar notificaciones pendientes, reprogramadas o fallidas' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Error al cancelar la notificación:', error.message);
    res.status(500).json({ error: 'No se pudo cancelar la notificación' });
  }
};

// Volver a intentar un correo FALLIDO (vuelve a la cola y respeta el límite diario)
const reintentar = async (req, res) => {
  try {
    const { id } = req.params;
    if (!esIdValido(id)) return res.status(400).json({ error: 'Notificación no válida' });
    if (config.modo() === 'desactivado') return res.status(409).json({ error: 'El envío de correos está desactivado en el servidor.' });
    const r = await prisma.notificacion.updateMany({
      where: { id, estadoEnvio: 'FALLIDO', asunto: { not: null } },
      data: { estadoEnvio: 'PENDIENTE', programadoPara: new Date(), intentos: 0 },
    });
    // Los fallidos antiguos (sin clave, de antes de la cola) no tienen datos para rearmarse
    if (!r.count) return res.status(409).json({ error: 'Solo se pueden reintentar los correos fallidos registrados por la cola' });
    cola.despertar();
    res.json({ ok: true });
  } catch (error) {
    console.error('Error al reintentar la notificación:', error.message);
    res.status(500).json({ error: 'No se pudo reintentar la notificación' });
  }
};

module.exports = { getNotificaciones, enviarManual, enviarPrueba, verificar, cancelar, reintentar, MOTIVOS_MANUALES };
