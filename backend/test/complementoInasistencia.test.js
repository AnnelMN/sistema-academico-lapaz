// Complemento del aviso de inasistencia: faltas registradas DESPUÉS de enviar el aviso
// de ese día. BD simulada; no envía nada.
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.EMAIL_MODO = 'prueba';
const { _internos: i, prepararEnvio } = require('../src/services/correo/notificacionesAcademicas');
const { armarCorreo, resumenHistorial } = require('../src/services/correo/plantillas');

const DIA = '2026-12-11';
const est = { id: 'e1', cursoId: 'c1', emailTutor: 'tutor@example.com', usuario: { nombre: 'Ana', activo: true } };
const falta = (mp, materia) => ({ materiaProgramadaId: mp, materiaProgramada: { materia: { nombre: materia } } });

function bd({ notificaciones, faltas }) {
  const datos = { notificaciones: [...notificaciones], faltas: [...faltas] };
  return {
    datos,
    estudiante: { findUnique: async () => est },
    asistencia: { findMany: async () => datos.faltas },
    notificacion: {
      findMany: async ({ where }) => datos.notificaciones
        .filter((n) => n.tipo === where.tipo)
        .filter((n) => (typeof where.estadoEnvio === 'string' ? n.estadoEnvio === where.estadoEnvio : where.estadoEnvio.in.includes(n.estadoEnvio)))
        .filter((n) => !where.clave || n.clave.startsWith(where.clave.startsWith))
        .map((n) => ({ ...n, estudiante: est })),
      create: async ({ data }) => {
        if (datos.notificaciones.some((n) => n.clave === data.clave)) { const e = new Error('dup'); e.code = 'P2002'; throw e; }
        datos.notificaciones.push(data);
        return data;
      },
    },
  };
}
const original = (items) => ({ tipo: 'INASISTENCIA', estadoEnvio: 'ENVIADO', enviadoEn: new Date(), estudianteId: 'e1', clave: `INASISTENCIA:e1:${DIA}`, datos: { fecha: DIA, items } });
const ahora = new Date('2026-12-11T20:00:00Z');

test('falta nueva después del aviso enviado → un complemento solo con lo nuevo', async () => {
  const db = bd({ notificaciones: [original([{ mp: 'm1', materia: 'Técnica' }])], faltas: [falta('m1', 'Técnica'), falta('m2', 'Matemáticas'), falta('m3', 'Física')] });
  assert.equal(await i.generarComplementos(db, ahora), 1);
  const c = db.datos.notificaciones.at(-1);
  assert.equal(c.clave, `INASISTENCIA:e1:${DIA}:+m2,m3`);
  assert.deepEqual(c.datos.materias, ['Física', 'Matemáticas']);
  assert.deepEqual(c.datos.todas, ['Física', 'Matemáticas', 'Técnica']);
  // Repetir el ciclo no crea otro
  assert.equal(await i.generarComplementos(db, ahora), 0);
  // Otra falta más tarde: nuevo complemento SIN repetir las ya complementadas
  db.datos.faltas.push(falta('m4', 'Química'));
  assert.equal(await i.generarComplementos(db, ahora), 1);
  assert.deepEqual(db.datos.notificaciones.at(-1).datos.materias, ['Química']);
});

test('sin faltas nuevas, con el original en cola o sin detalle: no hay complemento', async () => {
  assert.equal(await i.generarComplementos(bd({ notificaciones: [original([{ mp: 'm1', materia: 'Técnica' }])], faltas: [falta('m1', 'Técnica')] }), ahora), 0);
  const enCola = { ...original([]), estadoEnvio: 'PENDIENTE' };
  assert.equal(await i.generarComplementos(bd({ notificaciones: [enCola], faltas: [falta('m1', 'Técnica')] }), ahora), 0);
  assert.equal(await i.generarComplementos(bd({ notificaciones: [original([])], faltas: [falta('m1', 'Técnica')] }), ahora), 0);
});

test('antes de enviar: si la falta agregada se corrigió, el complemento se cancela', async () => {
  const comp = { tipo: 'INASISTENCIA', estudianteId: 'e1', datos: { fecha: DIA, complemento: true, items: [{ mp: 'm2', materia: 'Matemáticas' }] } };
  const sigue = await prepararEnvio(comp, bd({ notificaciones: [], faltas: [falta('m1', 'Técnica'), falta('m2', 'Matemáticas')] }));
  assert.deepEqual([sigue.datos.complemento, sigue.datos.materias, sigue.datos.todas], [true, ['Matemáticas'], ['Matemáticas', 'Técnica']]);
  const corregida = await prepararEnvio(comp, bd({ notificaciones: [], faltas: [falta('m1', 'Técnica')] }));
  assert.match(corregida.cancelar, /corregidas/);
});

test('plantilla del complemento: asunto, materias nuevas y total del día', () => {
  const c = armarCorreo({ tipo: 'INASISTENCIA', estudiante: 'Estudiante ficticio', datos: { fecha: DIA, complemento: true, materias: ['Matemáticas'], todas: ['Matemáticas', 'Técnica'] } });
  assert.match(c.asunto, /^Complemento de inasistencia/);
  assert.match(c.html, /también se registró una <strong>falta<\/strong>/);
  assert.match(c.html, /En total, ese día figuran como falta/);
  assert.match(resumenHistorial('INASISTENCIA', { fecha: DIA, complemento: true, materias: ['Matemáticas'] }), /^Complemento/);
});
