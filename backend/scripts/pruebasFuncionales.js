// ════════════════════════════════════════════════════════════════════
// Pruebas funcionales (caja negra) sobre los controladores y la base de datos
// REAL, con la escala vigente (SER 0–10, SABER 0–45, HACER 0–40, AUTO 0–5).
//
// Todo se ejecuta dentro de UNA transacción que SIEMPRE se revierte: no se
// guarda nada, no se envía ningún correo y, al final, se comprueba que las
// tablas quedaron idénticas (CP-X01).
//
// Condiciones simuladas DENTRO de la transacción (se revierten con ella):
//   · el 3.er trimestre 2026 se extiende hasta el 31/12 para que exista un
//     trimestre activo el día de la ejecución;
//   · para el registro por QR (que solo acepta la fecha de HOY) se simula que
//     hoy es el viernes 04/12/2026;
//   · las casillas del 3.er trimestre de la materia de prueba y la asistencia
//     del estudiante de prueba se parten desde cero.
//
// Uso (desde backend/):  node scripts/pruebasFuncionales.js [--json]
// Requiere: el microservicio IA en :8000 y las cuentas DEMO_* del .env.
// No usa el servidor HTTP (llama a los controladores directamente).
// ════════════════════════════════════════════════════════════════════
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') {
  console.error('No se ejecuta con NODE_ENV=production');
  process.exit(1);
}
// Modo prueba: los avisos se ENCOLAN (dentro de la transacción revertida) pero no se
// envían: este proceso no arranca el trabajador de la cola de correos.
process.env.EMAIL_MODO = 'prueba';
process.env.EMAIL_DESTINATARIO_PRUEBA = 'destino.prueba@example.com';

const fs = require('fs');
const path = require('path');

// ── Reloj simulado (solo se activa en el bloque del QR) ─────────────
const FechaReal = Date;
let desfaseMs = 0;
class FechaSimulada extends FechaReal {
  constructor(...args) { if (args.length === 0) super(FechaReal.now() + desfaseMs); else super(...args); }
  static now() { return FechaReal.now() + desfaseMs; }
}
global.Date = FechaSimulada;
const simularHoy = (iso) => { desfaseMs = new FechaReal(iso).getTime() - FechaReal.now(); };
const relojReal = () => { desfaseMs = 0; };

// ── Cliente Prisma que redirige TODO a la transacción ───────────────
const rutaPrisma = require.resolve('../src/lib/prisma');
const prismaReal = require(rutaPrisma);
let destino = null;                                 // la transacción abierta
const CERRADA = new Proxy({}, { get() { throw new Error('La transacción de prueba ya se cerró'); } });
const proxy = new Proxy({}, {
  get(_, prop) {
    if (prop === '$transaction') {
      return async (arg) => (typeof arg === 'function' ? arg(proxy) : Promise.all(arg));
    }
    const objetivo = destino || CERRADA;
    const valor = objetivo[prop];
    return typeof valor === 'function' ? valor.bind(objetivo) : valor;
  },
});
require.cache[rutaPrisma].exports = proxy;

// La evaluación de riesgo en segundo plano se registra (espía) en vez de
// ejecutarse sin esperar; las pruebas CP-P la ejecutan de forma explícita.
const riesgoService = require('../src/services/riesgoService');
const llamadasRiesgo = [];
riesgoService.evaluarRiesgoEnSegundoPlano = (ids, params) => { llamadasRiesgo.push({ ids, params }); };

const notas = require('../src/controllers/notas.controller');
const asistencia = require('../src/controllers/asistencia.controller');
const estudianteCtrl = require('../src/controllers/estudiante.controller');
const predicciones = require('../src/controllers/predicciones.controller');
const qrAsistencia = require('../src/services/qrAsistenciaService');

// ── Utilidades ──────────────────────────────────────────────────────
class Revertir extends Error {}
const casos = [];
const SALIDA_JSON = process.argv.includes('--json');
function caso(id, descripcion, esperado, obtenido, pasa) {
  casos.push({ id, descripcion, esperado: String(esperado), obtenido: String(obtenido), estado: pasa ? 'PASA' : 'FALLA' });
  if (!SALIDA_JSON) console.log(`${pasa ? '✔' : '✖'} ${id} ${descripcion} → esperado: ${esperado} · obtenido: ${obtenido}`);
}

function respuestaFalsa() {
  const r = { statusCode: 200, cuerpo: undefined, cabeceras: {} };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.cuerpo = b; return r; };
  r.send = (b) => { r.cuerpo = b; return r; };
  r.set = (k, v) => { if (typeof k === 'object') Object.assign(r.cabeceras, k); else r.cabeceras[k] = v; return r; };
  r.setHeader = r.set;
  r.type = () => r;
  r.end = () => r;
  return r;
}
async function llamar(fn, { user, body, query, params } = {}) {
  const res = respuestaFalsa();
  await fn({ user, body: body ?? {}, query: query ?? {}, params: params ?? {}, headers: {} }, res);
  return res;
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const TABLAS = ['nota', 'asistencia', 'casilla', 'calificacionCasilla', 'prediccionRiesgo', 'notificacion', 'auditoriaCambio', 'periodoTrimestral'];
const contar = async (cliente) => Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, await cliente[t].count()])));

let archivoExcel = null;

async function main() {
  const antes = await contar(prismaReal);

  try {
    await prismaReal.$transaction(async (tx) => {
      destino = tx;
      const db = tx;

      // ── Datos de prueba ──────────────────────────────────────────
      const profU = await db.usuario.findUnique({ where: { email: process.env.DEMO_PROFESOR_EMAIL }, select: { id: true, rol: true, email: true, docente: { select: { id: true } } } });
      const mp = await db.materiaProgramada.findFirst({
        where: { docenteId: profU.docente.id, gestion: 2026, curso: { estudiantes: { some: { usuario: { activo: true } } } } },
        select: { id: true, cursoId: true },
      });
      const estU = await db.usuario.findUnique({ where: { email: process.env.DEMO_ESTUDIANTE_EMAIL }, select: { id: true, rol: true, email: true, estudiante: { select: { id: true, cursoId: true } } } });
      const E = estU.estudiante.id;
      const companeros = await db.estudiante.findMany({ where: { cursoId: mp.cursoId, usuario: { activo: true }, id: { not: E } }, select: { id: true, usuarioId: true }, take: 3 });
      const E2 = companeros[0].id;
      const E3 = companeros[1].id;
      let otroEst = await db.estudiante.findFirst({ where: { cursoId: { not: mp.cursoId }, usuario: { activo: true } }, select: { id: true } });
      if (!otroEst) {
        // No hay estudiantes activos en otro curso: se crea uno ficticio (se revierte)
        const otroCurso = await db.curso.findFirst({ where: { id: { not: mp.cursoId } }, select: { id: true } });
        const u = await db.usuario.create({ data: {
          nombre: 'Estudiante Ficticio Otro Curso', email: `ficticio.${FechaReal.now()}@prueba.invalid`,
          password: require('crypto').randomBytes(24).toString('hex'), rol: 'ESTUDIANTE', activo: true,
          estudiante: { create: { cursoId: otroCurso.id, gestion: 2026, emailTutor: 'tutor.ficticio@prueba.invalid' } },
        }, select: { estudiante: { select: { id: true } } } });
        otroEst = u.estudiante;
      }
      const mpAjena = await db.materiaProgramada.findFirst({ where: { docenteId: { not: profU.docente.id }, gestion: 2026 }, select: { id: true } });
      const dirU = await db.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true }, select: { id: true, rol: true, email: true } });
      const prof = { id: profU.id, rol: 'PROFESOR', email: profU.email };
      const est = { id: estU.id, rol: 'ESTUDIANTE', email: estU.email };
      const dir = { id: dirU.id, rol: 'DIRECTOR', email: dirU.email };
      if (estU.estudiante.cursoId !== mp.cursoId) throw new Error('El estudiante demo no está en el curso de la materia del profesor demo');

      // Condiciones simuladas (dentro de la transacción)
      await db.periodoTrimestral.updateMany({ where: { gestion: 2026, trimestre: 3 }, data: { fechaFin: new FechaReal('2026-12-31T00:00:00.000Z') } });
      await db.casilla.deleteMany({ where: { materiaProgramadaId: mp.id, trimestre: 3 } });
      await db.nota.deleteMany({ where: { materiaProgramadaId: mp.id, trimestre: 3 } });
      await db.asistencia.deleteMany({ where: { materiaProgramadaId: mp.id, estudianteId: { in: [E, E2, E3] }, fecha: { gte: new FechaReal('2026-09-01T00:00:00Z') } } });

      // ════════ NOTAS ════════
      let r = await llamar(notas.guardarCasillas, { user: prof, body: { materiaProgramadaId: mp.id, casillas: {
        SER: [{ nombre: 'Responsabilidad' }, { nombre: 'Participación' }],
        SABER: [{ nombre: 'Examen 1' }, { nombre: 'Examen 2' }],
        HACER: [{ nombre: 'Práctica 1' }, { nombre: 'Práctica 2' }, { nombre: 'Proyecto' }],
      } } });
      const cas = r.cuerpo?.casillas || [];
      caso('CP-N01', 'Configurar casillas: SER 2 (+ asistencia), SABER 2, HACER 3', '200, 8 casillas', `${r.statusCode}, ${cas.length} casillas`, r.statusCode === 200 && cas.length === 8);
      const asis = cas.find((c) => c.esAsistencia);
      caso('CP-N02', 'La casilla de asistencia se crea sola y es la primera de SER', 'esAsistencia, SER, orden 1', asis ? `esAsistencia, ${asis.dimension}, orden ${asis.orden}` : 'no existe', asis && asis.dimension === 'SER' && asis.orden === 1);
      const id = (dim, i) => cas.filter((c) => c.dimension === dim && !c.esAsistencia)[i].id;

      // Notas del estudiante E: SER 9, 8 → 8,5 → 9 · SABER 30, 35 → 32,5 → 33 · HACER 33, 30, 36 → 33 · AUTO 4 → total 79
      const califE = [
        [id('SER', 0), 9], [id('SER', 1), 8], [id('SABER', 0), 30], [id('SABER', 1), 35],
        [id('HACER', 0), 33], [id('HACER', 1), 30], [id('HACER', 2), 36],
      ].map(([casillaId, valor]) => ({ estudianteId: E, casillaId, valor }));
      const auditAntes = await db.auditoriaCambio.count();
      llamadasRiesgo.length = 0;
      r = await llamar(notas.guardarCalificaciones, { user: prof, body: { materiaProgramadaId: mp.id, calificaciones: califE, autoevaluaciones: [{ estudianteId: E, valor: 4 }] } });
      const filaE = r.cuerpo?.estudiantes?.find((e) => e.id === E);
      // Oráculo independiente: promedio por dimensión redondeado (0,5 sube) y suma
      const red = (x) => Math.floor(x + 0.5);
      const oraculo = red((9 + 8) / 2) + red((30 + 35) / 2) + red((33 + 30 + 36) / 3) + 4;
      caso('CP-N03', 'Total = SER + SABER + HACER + AUTO, cada dimensión redondeada (oráculo independiente; sin listas de asistencia la casilla no cuenta)', `9 + 33 + 33 + 4 = ${oraculo}`, filaE ? `${filaE.ser} + ${filaE.saber} + ${filaE.hacer} + ${filaE.autoevaluacion} = ${filaE.total}` : `status ${r.statusCode}`, filaE && filaE.ser === 9 && filaE.saber === 33 && filaE.hacer === 33 && filaE.total === oraculo);
      caso('CP-N04', 'Indicador de aprobado con 51 o más', 'aprobado', filaE?.aprobado ? 'aprobado' : 'reprobado', filaE?.aprobado === true);
      const notaBD = await db.nota.findFirst({ where: { estudianteId: E, materiaProgramadaId: mp.id, trimestre: 3 } });
      caso('CP-N05', 'El resumen se guarda en la tabla notas, calculado por el servidor', oraculo, notaBD?.total, notaBD?.total === oraculo);
      const nAudit = (await db.auditoriaCambio.count()) - auditAntes;
      caso('CP-N06', 'Cada cambio de calificación queda en la auditoría', '≥ 8 registros', `${nAudit} registros`, nAudit >= 8);
      caso('CP-N07', 'Guardar notas solicita la predicción de riesgo del estudiante afectado', `incluye al estudiante`, llamadasRiesgo.length ? `${llamadasRiesgo[0].ids.length} estudiante(s), origen ${llamadasRiesgo[0].params.origen}` : 'sin solicitud', llamadasRiesgo.some((l) => l.ids.includes(E)));

      // Calificación pendiente: E2 solo con una casilla de SABER
      r = await llamar(notas.guardarCalificaciones, { user: prof, body: { materiaProgramadaId: mp.id, calificaciones: [{ estudianteId: E2, casillaId: id('SABER', 0), valor: 40 }] } });
      const filaE2 = r.cuerpo?.estudiantes?.find((e) => e.id === E2);
      caso('CP-N08', 'Con una casilla vacía, el componente y el total quedan pendientes («Calificación pendiente»)', 'saber y total = null', filaE2 ? `saber ${filaE2.saber}, total ${filaE2.total}` : `status ${r.statusCode}`, filaE2 && filaE2.saber === null && filaE2.total === null);

      // NP: cuenta como 0 (SABER de E2: 40 y NP → 20)
      r = await llamar(notas.guardarCalificaciones, { user: prof, body: { materiaProgramadaId: mp.id, calificaciones: [{ estudianteId: E2, casillaId: id('SABER', 1), valor: 'NP' }] } });
      const filaNP = r.cuerpo?.estudiantes?.find((e) => e.id === E2);
      const calNP = await db.calificacionCasilla.findUnique({ where: { casillaId_estudianteId: { casillaId: id('SABER', 1), estudianteId: E2 } } });
      caso('CP-N09', 'La marca «NP» se guarda como 0 con noPresentado y cuenta en el promedio', 'valor 0, NP, SABER (40 + 0) / 2 = 20', `valor ${calNP?.valor}, ${filaNP?.valores?.[id('SABER', 1)]}, SABER ${filaNP?.saber}`, calNP?.valor === 0 && calNP?.noPresentado === true && filaNP?.saber === 20 && filaNP?.valores?.[id('SABER', 1)] === 'NP');

      const rechazo = async (cid, descripcion, calificaciones, autoevaluaciones, esperado = 400, user = prof, mpId = mp.id) => {
        const x = await llamar(notas.guardarCalificaciones, { user, body: { materiaProgramadaId: mpId, calificaciones, autoevaluaciones } });
        caso(cid, descripcion, esperado, x.statusCode, x.statusCode === esperado);
      };
      await rechazo('CP-N10', 'Rechaza una casilla de SER con 11 (máximo 10)', [{ estudianteId: E3, casillaId: id('SER', 0), valor: 11 }]);
      await rechazo('CP-N11', 'Rechaza una casilla de SABER con 46 (máximo 45)', [{ estudianteId: E3, casillaId: id('SABER', 0), valor: 46 }]);
      await rechazo('CP-N12', 'Rechaza una casilla de HACER con 41 (máximo 40)', [{ estudianteId: E3, casillaId: id('HACER', 0), valor: 41 }]);
      await rechazo('CP-N13', 'Rechaza el decimal 7,5', [{ estudianteId: E3, casillaId: id('SER', 0), valor: 7.5 }]);
      await rechazo('CP-N14', 'Rechaza el texto "8"', [{ estudianteId: E3, casillaId: id('SER', 0), valor: '8' }]);
      await rechazo('CP-N15', 'Rechaza una autoevaluación de 6 (máximo 5)', [], [{ estudianteId: E3, valor: 6 }]);
      await rechazo('CP-N16', 'Rechaza editar a mano la casilla de asistencia', [{ estudianteId: E3, casillaId: asis.id, valor: 10 }]);
      await rechazo('CP-N17', 'Rechaza calificar a un estudiante de otro curso', [{ estudianteId: otroEst.id, casillaId: id('SER', 0), valor: 8 }], [], 403);
      await rechazo('CP-N18', 'Rechaza que el profesor escriba en una materia ajena', [{ estudianteId: E3, casillaId: id('SER', 0), valor: 8 }], [], 403, prof, mpAjena.id);

      r = await llamar(notas.guardarCasillas, { user: prof, body: { materiaProgramadaId: mp.id, casillas: { SABER: Array.from({ length: 21 }, (_, i) => ({ nombre: `S${i}` })) } } });
      caso('CP-N19', 'Rechaza más de 20 casillas por dimensión', 400, r.statusCode, r.statusCode === 400);
      r = await llamar(notas.guardarCasillas, { user: prof, body: { materiaProgramadaId: mp.id, casillas: { SABER: [{ id: id('SABER', 0) }] } } });
      caso('CP-N20', 'Eliminar casillas con notas pide confirmación', 409, r.statusCode, r.statusCode === 409);
      r = await llamar(notas.getPlanilla, { user: dir, query: { materiaProgramadaId: mp.id } });
      caso('CP-N21', 'El Director ve la planilla en solo lectura', 'editable = false', `${r.statusCode}, editable = ${r.cuerpo?.editable}`, r.statusCode === 200 && r.cuerpo?.editable === false);
      // El permiso por rol de PUT /notas/calificaciones (solo PROFESOR) está en la ruta y lo
      // verifican las pruebas por HTTP (scripts/pruebasCajaNegra.js, grupo B).

      // ════════ ASISTENCIA ════════
      const lista = (fecha, registros, user = prof, mpId = mp.id) => llamar(asistencia.registrarAsistencia, { user, body: { materiaProgramadaId: mpId, fecha, registros } });
      r = await lista('2026-12-02', [{ estudianteId: E, estado: 'PRESENTE' }]);
      caso('CP-A01', 'Registrar la lista de un día hábil del trimestre activo', 200, r.statusCode, r.statusCode === 200);
      const cuenta = () => db.asistencia.count({ where: { estudianteId: E, materiaProgramadaId: mp.id, fecha: new FechaReal('2026-12-02T12:00:00.000Z') } });
      caso('CP-A02', 'Un registro por estudiante, materia y fecha', 1, await cuenta(), (await cuenta()) === 1);
      r = await lista('2026-12-02', [{ estudianteId: E, estado: 'JUSTIFICADO' }]);
      const reg = await db.asistencia.findFirst({ where: { estudianteId: E, materiaProgramadaId: mp.id, fecha: new FechaReal('2026-12-02T12:00:00.000Z') } });
      caso('CP-A03', 'Guardar de nuevo la misma fecha actualiza sin duplicar', '1 registro, JUSTIFICADO', `${await cuenta()} registro, ${reg?.estado}`, (await cuenta()) === 1 && reg?.estado === 'JUSTIFICADO');
      // Fecha futura calculada desde HOY (La Paz, UTC−4): el próximo día hábil después de mañana
      const futura = new FechaReal(FechaReal.now() - 4 * 3600000);
      do futura.setUTCDate(futura.getUTCDate() + 1); while ([0, 6].includes(futura.getUTCDay()) || futura.getTime() < FechaReal.now() + 24 * 3600000);
      r = await lista(futura.toISOString().slice(0, 10), [{ estudianteId: E, estado: 'PRESENTE' }]);
      caso('CP-A04', `Rechaza una fecha futura (${futura.toISOString().slice(0, 10)})`, 400, r.statusCode, r.statusCode === 400);
      r = await lista('2026-12-05', [{ estudianteId: E, estado: 'PRESENTE' }]);
      caso('CP-A05', 'Rechaza un sábado', 400, r.statusCode, r.statusCode === 400);
      r = await lista('2026-08-28', [{ estudianteId: E, estado: 'PRESENTE' }]);
      caso('CP-A06', 'Rechaza una fecha de otro trimestre', 403, r.statusCode, r.statusCode === 403);
      r = await lista('02/12/2026', [{ estudianteId: E, estado: 'PRESENTE' }]);
      caso('CP-A07', 'Rechaza un formato de fecha inválido', 400, r.statusCode, r.statusCode === 400);
      r = await lista('2026-12-02', [{ estudianteId: E, estado: 'TARDE' }]);
      caso('CP-A08', 'Rechaza un estado distinto de P, F, A o L', 400, r.statusCode, r.statusCode === 400);
      r = await lista('2026-12-02', [{ estudianteId: otroEst.id, estado: 'PRESENTE' }]);
      caso('CP-A09', 'Rechaza a un estudiante de otro curso', 403, r.statusCode, r.statusCode === 403);
      r = await lista('2026-12-02', [{ estudianteId: E, estado: 'PRESENTE' }], prof, mpAjena.id);
      caso('CP-A10', 'Rechaza al profesor en una materia ajena', 403, r.statusCode, r.statusCode === 403);

      // Casilla de asistencia (registro oficial): (P + L + A × 2/3) / clases × 10
      await lista('2026-12-01', [{ estudianteId: E, estado: 'ATRASO' }]);
      await lista('2026-12-03', [{ estudianteId: E, estado: 'AUSENTE' }]);
      await lista('2026-12-04', [{ estudianteId: E, estado: 'PRESENTE' }]);
      // E: 1 P + 1 L + 1 A + 1 F en 4 clases → (1 + 1 + 2/3) / 4 × 10 = 6,67 → 7
      r = await llamar(notas.getPlanilla, { user: prof, query: { materiaProgramadaId: mp.id } });
      const filaA = r.cuerpo?.estudiantes?.find((e) => e.id === E);
      const esperadoAsis = red((1 + 1 + 2 / 3) / 4 * 10);
      caso('CP-A11', 'Casilla de asistencia de SER = (P + L + A × 2/3) / clases × 10, entero', esperadoAsis, filaA?.asistencia?.valor, filaA?.asistencia?.valor === esperadoAsis);
      const serEsperado = red((9 + 8 + esperadoAsis) / 3);
      caso('CP-A12', 'La asistencia entra como una casilla más del SER', `SER (9 + 8 + ${esperadoAsis}) / 3 = ${serEsperado}`, filaA?.ser, filaA?.ser === serEsperado);
      const auditAsis = await db.auditoriaCambio.count({ where: { entidad: 'ASISTENCIA', estudianteId: E, materiaProgramadaId: mp.id, usuarioId: prof.id } });
      caso('CP-A13', 'Cada cambio de asistencia queda en la auditoría', '≥ 5 registros', `${auditAsis} registros`, auditAsis >= 5);
      r = await llamar(asistencia.getHistorialAsistencia, { user: est, query: { materiaProgramadaId: mp.id } });
      caso('CP-A14', 'El estudiante consulta su propio historial', 200, r.statusCode, r.statusCode === 200);
      r = await llamar(asistencia.getHistorialAsistencia, { user: est, query: { materiaProgramadaId: mp.id, estudianteId: E2 } });
      caso('CP-A15', 'El estudiante no ve el historial de otro', 403, r.statusCode, r.statusCode === 403);
      // Exceso de faltas (límite simulado de 1): la 2.ª falta encola el aviso al tutor
      await db.configuracion.updateMany({ data: { limiteFaltas: 1 } });
      await lista('2026-11-30', [{ estudianteId: E, estado: 'AUSENTE' }]);
      const exceso = await db.notificacion.count({ where: { tipo: 'EXCESO_FALTAS', estudianteId: E } });
      caso('CP-A16', 'Al superar el límite de faltas se encola el aviso al tutor (sin enviarlo)', '≥ 1 aviso EXCESO_FALTAS', `${exceso} aviso(s)`, exceso >= 1);

      // ════════ QR (hoy simulado: viernes 04/12/2026, 10:00 en La Paz) ════════
      simularHoy('2026-12-04T14:00:00.000Z');
      r = await llamar(estudianteCtrl.getMiQR, { user: est });
      caso('CP-Q01', 'El estudiante obtiene su QR (PNG, sin caché, cambia cada 30 s)', '200, PNG, no-store', `${r.statusCode}, ${String(r.cuerpo?.imagen).slice(0, 15)}, ${r.cabeceras['Cache-Control']}`, r.statusCode === 200 && String(r.cuerpo?.imagen).startsWith('data:image/png') && r.cabeceras['Cache-Control'] === 'no-store' && r.cuerpo?.segundosRestantes <= 30);
      const qr = (user, mpId, codigo) => llamar(asistencia.registrarAsistenciaQR, { user, body: { materiaProgramadaId: mpId, codigo } });
      r = await qr(prof, mp.id, qrAsistencia.generarContenido(E2).contenido);
      const qE2 = await db.asistencia.findFirst({ where: { estudianteId: E2, materiaProgramadaId: mp.id, fecha: new FechaReal('2026-12-04T12:00:00.000Z') } });
      caso('CP-Q02', 'Un QR válido registra PRESENTE de hoy', 'REGISTRADO, PRESENTE', `${r.cuerpo?.resultado}, ${qE2?.estado}`, r.cuerpo?.resultado === 'REGISTRADO' && qE2?.estado === 'PRESENTE');
      await lista('2026-12-04', [{ estudianteId: E3, estado: 'JUSTIFICADO' }]);
      r = await qr(prof, mp.id, qrAsistencia.generarContenido(E3).contenido);
      caso('CP-Q03', 'Si ya tenía registro ese día, el QR no lo modifica', 'YA_REGISTRADO, JUSTIFICADO', `${r.cuerpo?.resultado}, ${r.cuerpo?.estado}`, r.cuerpo?.resultado === 'YA_REGISTRADO' && r.cuerpo?.estado === 'JUSTIFICADO');
      const valido = qrAsistencia.generarContenido(E).contenido;
      const alterado = valido.slice(0, -1) + (valido.endsWith('A') ? 'B' : 'A');
      r = await qr(prof, mp.id, alterado);
      caso('CP-Q04', 'Rechaza un QR alterado (firma inválida)', 400, r.statusCode, r.statusCode === 400);
      r = await qr(prof, mp.id, 'https://ejemplo.com/no-es-del-sistema');
      caso('CP-Q05', 'Rechaza un QR que no es del sistema', 400, r.statusCode, r.statusCode === 400);
      r = await qr(prof, mpAjena.id, valido);
      caso('CP-Q06', 'Rechaza el QR en una materia ajena al docente', 403, r.statusCode, r.statusCode === 403);
      r = await qr(prof, mp.id, qrAsistencia.generarContenido(E, Date.now() - 5 * 60 * 1000).contenido);
      caso('CP-Q07', 'Rechaza un QR vencido (generado hace 5 minutos)', 400, r.statusCode, r.statusCode === 400);
      r = await qr(prof, mp.id, qrAsistencia.generarContenido(otroEst.id).contenido);
      caso('CP-Q08', 'Rechaza el QR de un estudiante de otro curso', '403 NO_INSCRITO', `${r.statusCode} ${r.cuerpo?.resultado}`, r.statusCode === 403 && r.cuerpo?.resultado === 'NO_INSCRITO');
      relojReal();

      // ════════ PREDICCIÓN (microservicio IA real) ════════
      const iniciarCiclo = FechaReal.now();
      r = await llamar(notas.guardarCalificaciones, { user: prof, body: { materiaProgramadaId: mp.id, calificaciones: [{ estudianteId: E, casillaId: id('SER', 0), valor: 10 }] } });
      const pred1 = await riesgoService.evaluarRiesgo({ estudianteId: E, materiaProgramadaId: mp.id, trimestre: 3, origen: 'notas' });
      const ciclo = FechaReal.now() - iniciarCiclo;
      const NIVELES = ['SIN_RIESGO', 'RIESGO_MEDIO', 'RIESGO_ALTO'];
      caso('CP-P01', 'El backend obtiene una predicción del microservicio', 'una de las 3 categorías', pred1 ? `${pred1.nivel_riesgo} (${(pred1.probabilidad * 100).toFixed(1)} %)` : 'sin predicción', pred1 && NIVELES.includes(pred1.nivel_riesgo));
      const guardada = await db.prediccionRiesgo.findFirst({ where: { estudianteId: E, trimestre: 3 }, orderBy: { generadoEn: 'desc' } });
      caso('CP-P02', 'La predicción se guarda en PrediccionRiesgo', pred1?.nivel_riesgo, guardada?.nivelRiesgo, guardada && guardada.nivelRiesgo === pred1?.nivel_riesgo);
      const filasAntes = await db.prediccionRiesgo.count({ where: { estudianteId: E, trimestre: 3 } });
      await riesgoService.evaluarRiesgo({ estudianteId: E, materiaProgramadaId: mp.id, trimestre: 3, origen: 'notas' });
      const filasDespues = await db.prediccionRiesgo.count({ where: { estudianteId: E, trimestre: 3 } });
      caso('CP-P03', 'Si el nivel no cambia, se actualiza la fila (sin duplicar)', `${filasAntes} fila(s)`, `${filasDespues} fila(s)`, filasAntes === filasDespues);
      caso('CP-P04', 'Ciclo completo nota → predicción → guardado en menos de 5 s', '< 5000 ms', `${ciclo} ms`, ciclo < 5000);

      // Notas muy bajas en todas las casillas → riesgo
      const bajas = cas.filter((c) => !c.esAsistencia).map((c) => ({ estudianteId: E, casillaId: c.id, valor: 0 }));
      await llamar(notas.guardarCalificaciones, { user: prof, body: { materiaProgramadaId: mp.id, calificaciones: bajas, autoevaluaciones: [{ estudianteId: E, valor: 0 }] } });
      // Independiente de las demás materias del estudiante: sus otras notas también bajas
      // (dentro de la transacción revertida; si no, sus otras materias aprobadas suben el promedio)
      await db.nota.updateMany({ where: { estudianteId: E, materiaProgramadaId: { not: mp.id }, total: { not: null } }, data: { total: 20, aprobado: false } });
      const pred2 = await riesgoService.evaluarRiesgo({ estudianteId: E, materiaProgramadaId: mp.id, trimestre: 3, origen: 'notas' });
      caso('CP-P05', 'Con notas muy bajas, el modelo devuelve riesgo', 'RIESGO_MEDIO o RIESGO_ALTO', pred2?.nivel_riesgo, ['RIESGO_MEDIO', 'RIESGO_ALTO'].includes(pred2?.nivel_riesgo));
      // 2.ª evaluación: la cola rechaza el aviso duplicado (clave única, P2002) y lo ignora. En el
      // sistema real no hay una transacción externa; aquí el INSERT rechazado la abortaría, por eso
      // va dentro de un SAVEPOINT que se deshace si hizo falta.
      await db.$executeRawUnsafe('SAVEPOINT cp_p06');
      await riesgoService.evaluarRiesgo({ estudianteId: E, materiaProgramadaId: mp.id, trimestre: 3, origen: 'notas' });
      try { await db.$queryRawUnsafe('SELECT 1'); await db.$executeRawUnsafe('RELEASE SAVEPOINT cp_p06'); } catch { await db.$executeRawUnsafe('ROLLBACK TO SAVEPOINT cp_p06'); }
      const avisos = await db.notificacion.count({ where: { tipo: 'RIESGO_ALTO', estudianteId: E, creadoEn: { gte: new FechaReal(iniciarCiclo - 60000) } } });
      caso('CP-P06', 'Máximo 1 aviso de Riesgo Alto por estudiante y trimestre (encolado, no enviado)', '≤ 1', `${avisos} (nivel devuelto: ${pred2?.nivel_riesgo})`, avisos <= 1);
      r = await llamar(predicciones.getPrediccionesProfesor, { user: prof, query: {} });
      const cursosProf = new Set((await db.materiaProgramada.findMany({ where: { docenteId: profU.docente.id }, select: { cursoId: true } })).map((m) => m.cursoId));
      const idsVistos = (r.cuerpo?.estudiantes || []).map((e) => e.id || e.estudianteId);
      const cursosVistos = await db.estudiante.findMany({ where: { id: { in: idsVistos } }, select: { cursoId: true } });
      caso('CP-P07', 'El profesor ve el riesgo solo de los estudiantes de sus cursos', '200, todos de sus cursos', `${r.statusCode}, ${idsVistos.length} estudiantes, ${cursosVistos.filter((c) => !cursosProf.has(c.cursoId)).length} ajenos`, r.statusCode === 200 && idsVistos.length > 0 && cursosVistos.every((c) => cursosProf.has(c.cursoId)));
      r = await llamar(estudianteCtrl.getMiPrediccion, { user: est });
      caso('CP-P08', 'El estudiante ve su propio nivel de riesgo', `200, ${pred2?.nivel_riesgo}`, `${r.statusCode}, ${r.cuerpo?.nivelRiesgo}`, r.statusCode === 200 && r.cuerpo?.nivelRiesgo === pred2?.nivel_riesgo && r.cuerpo?.estudianteId === E);

      // ════════ REGISTRO OFICIAL EN EXCEL (XLSM) ════════
      // Estado conocido: E con notas completas
      await llamar(notas.guardarCalificaciones, { user: prof, body: { materiaProgramadaId: mp.id, calificaciones: califE, autoevaluaciones: [{ estudianteId: E, valor: 4 }] } });
      await esperar(1500);                         // la fecha del archivo debe ser posterior a las notas
      r = await llamar(notas.exportarRegistro, { user: prof, query: { materiaProgramadaId: mp.id } });
      const xlsm = r.cuerpo;
      caso('CP-E01', 'El docente descarga el registro oficial (.xlsm) de su materia', '200, libro con macros', `${r.statusCode}, ${String(r.cabeceras['Content-Type']).includes('macroEnabled') ? 'libro con macros' : r.cabeceras['Content-Type']}, ${Buffer.isBuffer(xlsm) ? xlsm.length : 0} bytes`, r.statusCode === 200 && Buffer.isBuffer(xlsm) && xlsm.slice(0, 2).toString() === 'PK');
      r = await llamar(notas.exportarRegistro, { user: prof, query: { materiaProgramadaId: mpAjena.id } });
      caso('CP-E02', 'Un docente no descarga el registro de una materia ajena', 403, r.statusCode, r.statusCode === 403);
      if (Buffer.isBuffer(xlsm)) {
        archivoExcel = path.join(process.env.CARPETA_EXCEL_PRUEBA || path.join(__dirname, '..', 'respaldos'), 'prueba_registro_oficial.xlsm');
        fs.writeFileSync(archivoExcel, xlsm);
      }
      // Falta en el sistema una nota que sí está en el archivo (se borra directamente en la BD)
      await db.calificacionCasilla.delete({ where: { casillaId_estudianteId: { casillaId: id('HACER', 2), estudianteId: E } } });
      r = await llamar(notas.vistaPreviaImportacion, { user: prof, query: { materiaProgramadaId: mp.id }, body: xlsm });
      const vista = r.cuerpo || {};
      caso('CP-E03', 'La vista previa de la importación detecta la nota que falta en el sistema', '200, huella y ≥ 1 cambio', `${r.statusCode}, huella ${vista.huella ? 'sí' : 'no'}, resumen ${JSON.stringify(vista.resumen || {})}`, r.statusCode === 200 && /^[a-f0-9]{64}$/.test(vista.huella || '') && JSON.stringify(vista).includes(id('HACER', 2)));
      r = await llamar(notas.confirmarImportacion, { user: prof, query: { materiaProgramadaId: mp.id, huella: vista.huella }, body: xlsm });
      const restaurada = await db.calificacionCasilla.findUnique({ where: { casillaId_estudianteId: { casillaId: id('HACER', 2), estudianteId: E } } });
      caso('CP-E04', 'Al confirmar, la nota del archivo se guarda en el sistema', `200, HACER = 36`, `${r.statusCode}, guardadas ${JSON.stringify(r.cuerpo?.guardadas)}, valor ${restaurada?.valor}`, r.statusCode === 200 && restaurada?.valor === 36);
      // El sistema cambia DESPUÉS del archivo: el archivo antiguo no sobrescribe
      await llamar(notas.guardarCalificaciones, { user: prof, body: { materiaProgramadaId: mp.id, calificaciones: [{ estudianteId: E, casillaId: id('HACER', 2), valor: 20 }] } });
      r = await llamar(notas.vistaPreviaImportacion, { user: prof, query: { materiaProgramadaId: mp.id }, body: xlsm });
      const protegida = JSON.stringify(r.cuerpo || {}).includes('protegida');
      caso('CP-E05', 'Un archivo más antiguo que las notas del sistema no las sobrescribe', 'nota «protegida»', `${r.statusCode}, ${protegida ? 'protegida' : 'sin protección'}`, r.statusCode === 200 && protegida);
      r = await llamar(notas.vistaPreviaImportacion, { user: prof, query: { materiaProgramadaId: mp.id }, body: Buffer.from('esto no es un libro de Excel') });
      caso('CP-E06', 'Rechaza un archivo que no es un libro de Excel', '4xx', r.statusCode, r.statusCode >= 400 && r.statusCode < 500);

      throw new Revertir();
    }, { timeout: 600000, maxWait: 30000 });
  } catch (error) {
    if (!(error instanceof Revertir)) throw error;
  } finally {
    destino = null;
    relojReal();
  }

  const despues = await contar(prismaReal);
  const iguales = TABLAS.every((t) => antes[t] === despues[t]);
  caso('CP-X01', `Atomicidad: tras revertir, la BD queda idéntica (${TABLAS.length} tablas comparadas)`, JSON.stringify(antes), JSON.stringify(despues), iguales);

  const aprobados = casos.filter((c) => c.estado === 'PASA').length;
  if (SALIDA_JSON) console.log(JSON.stringify({ fecha: new FechaReal().toISOString(), casos, aprobados, total: casos.length, archivoExcel }, null, 2));
  else console.log(`\nResultado: ${aprobados} de ${casos.length} casos aprobados${archivoExcel ? `\nArchivo para abrir en Excel: ${archivoExcel}` : ''}`);
  if (aprobados !== casos.length) process.exitCode = 1;
}

main()
  .catch((error) => { console.error('✖ ERROR:', error.stack || error.message); process.exitCode = 1; })
  .finally(() => prismaReal.$disconnect());
