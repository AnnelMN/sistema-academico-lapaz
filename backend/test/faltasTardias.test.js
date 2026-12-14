// Faltas registradas tarde (p. ej., la del viernes cargada el lunes): entran al resumen
// de inasistencias. Solo lectura sobre una BD simulada.
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.EMAIL_MODO = process.env.EMAIL_MODO || 'prueba';
const { _internos: i } = require('../src/services/correo/notificacionesAcademicas');

const PERIODOS = [{ fechaInicio: new Date('2026-09-01T00:00:00Z'), fechaFin: new Date('2026-12-30T00:00:00Z') }];
const est = { emailTutor: 'tutor@example.com', usuario: { nombre: 'Ana', activo: true } };

function bd({ auditoria = [], asistencias = [] }) {
  const mismoDia = (f, rango) => f >= rango.gte && f <= rango.lte;
  return {
    auditoriaCambio: { findMany: async ({ where }) => auditoria.filter((a) => a.creadoEn >= where.creadoEn.gte && a.valorNuevo.estado === 'AUSENTE') },
    asistencia: {
      findMany: async ({ where }) => asistencias.filter((a) => a.estado === 'AUSENTE' && a.creadoEn >= where.creadoEn.gte && a.fecha >= where.fecha.gte && a.fecha < where.fecha.lt),
      findFirst: async ({ where }) => {
        const a = asistencias.find((x) => x.estudianteId === where.estudianteId && x.estado === 'AUSENTE' && mismoDia(x.fecha, where.fecha));
        return a ? { estudianteId: a.estudianteId, fecha: a.fecha, estudiante: est } : null;
      },
    },
  };
}

const lunes = '2026-12-14';
const ahora = new Date('2026-12-14T19:00:00Z'); // 15:00 en La Paz
const viernes = new Date('2026-12-11T12:00:00Z');

test('la falta del viernes registrada el lunes entra al resumen', async () => {
  const db = bd({ asistencias: [{ estudianteId: 'e1', estado: 'AUSENTE', fecha: viernes, creadoEn: new Date('2026-12-14T13:00:00Z') }] });
  const r = await i.faltasRegistradasTarde(db, lunes, ahora, PERIODOS);
  assert.deepEqual(r.map((f) => [f.estudianteId, f.dia]), [['e1', '2026-12-11']]);
});

test('un cambio de P a F hecho tarde (auditoría) también entra; una falta corregida no', async () => {
  const auditoria = [
    { estudianteId: 'e1', creadoEn: new Date('2026-12-14T13:00:00Z'), valorNuevo: { fecha: '2026-12-10', estado: 'AUSENTE' } },
    { estudianteId: 'e2', creadoEn: new Date('2026-12-14T13:00:00Z'), valorNuevo: { fecha: '2026-12-10', estado: 'AUSENTE' } },
  ];
  // e1 sigue con falta (fila antigua); e2 ya la corrigió (no hay falta)
  const db = bd({ auditoria, asistencias: [{ estudianteId: 'e1', estado: 'AUSENTE', fecha: new Date('2026-12-10T12:00:00Z'), creadoEn: new Date('2026-12-10T15:00:00Z') }] });
  const r = await i.faltasRegistradasTarde(db, lunes, ahora, PERIODOS);
  assert.deepEqual(r.map((f) => [f.estudianteId, f.dia]), [['e1', '2026-12-10']]);
});

test('no entran: hoy/ayer (resumen normal), fines de semana, faltas de hace más de 14 días ni registros viejos', async () => {
  const reciente = new Date('2026-12-14T13:00:00Z');
  const db = bd({
    asistencias: [
      { estudianteId: 'a', estado: 'AUSENTE', fecha: new Date('2026-12-13T12:00:00Z'), creadoEn: reciente }, // ayer (domingo)
      { estudianteId: 'b', estado: 'AUSENTE', fecha: new Date('2026-12-12T12:00:00Z'), creadoEn: reciente }, // sábado
      { estudianteId: 'c', estado: 'AUSENTE', fecha: new Date('2026-11-27T12:00:00Z'), creadoEn: reciente }, // 17 días atrás
      { estudianteId: 'd', estado: 'AUSENTE', fecha: viernes, creadoEn: new Date('2026-12-11T15:00:00Z') }, // registrada a tiempo
    ],
  });
  assert.deepEqual(await i.faltasRegistradasTarde(db, lunes, ahora, PERIODOS), []);
});
