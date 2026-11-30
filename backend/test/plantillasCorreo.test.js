// Plantillas de correo y clasificación de errores de Gmail. Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { armarCorreo } = require('../src/services/correo/plantillas');
const { _internos: tr } = require('../src/services/correo/transporte');
const { _internos: na } = require('../src/services/correo/notificacionesAcademicas');

const malicioso = 'Ana <a href="http://phishing.example">clic</a>\r\nBcc: otro@example.com';
const DATOS = {
  INASISTENCIA: { fecha: '2026-11-27', materias: ['<script>x</script>', 'Física'] },
  CORRECCION_ASISTENCIA: { fecha: '2026-11-27', corregidas: ['Física'], vigentes: [] },
  TAREA_NO_PRESENTADA: { trimestre: 3, actividades: [{ casillaId: 'c1', actividad: '<b>Tarea</b>', materia: 'Química', fecha: '2026-11-26' }] },
  BAJO_RENDIMIENTO: { materia: 'Física', gestion: 2026, trimestre: 3, total: 42, umbral: 51 },
  RIESGO_ALTO: { gestion: 2026, trimestre: 3 },
  EXCESO_FALTAS: { materia: 'Física', faltas: 26, limite: 25 },
  SEGUIMIENTO_MITAD: { trimestre: 3, umbral: 51, materias: [{ materia: 'Física', nota: 40, asistencia: 90, faltas: 2 }, { materia: 'Lenguaje', nota: null, asistencia: 100, faltas: 0 }] },
  SEGUIMIENTO_FIN: { trimestre: 3, umbral: 51, materias: [{ materia: 'Física', nota: 70, asistencia: 95, faltas: 1 }] },
  PRUEBA: {},
};

test('todas las plantillas: datos escapados, asunto sin saltos de línea, escudo y aviso de correo automático', () => {
  for (const [tipo, datos] of Object.entries(DATOS)) {
    const c = armarCorreo({ tipo, estudiante: malicioso, datos });
    assert.ok(!c.html.includes('<a href'), `${tipo}: sin enlaces inyectados`);
    assert.ok(!c.html.includes('<script>'), `${tipo}: sin scripts`);
    assert.ok(!c.html.includes('<b>Tarea'), `${tipo}: sin HTML del usuario`);
    assert.ok(!/[\r\n]/.test(c.asunto), `${tipo}: asunto en una línea`);
    assert.ok(c.html.includes('cid:escudo@uela'), `${tipo}: escudo`);
    assert.ok(c.adjuntos.some((a) => a.cid === 'escudo@uela'), `${tipo}: escudo adjunto`);
    assert.match(c.html, /correo <strong>automático<\/strong>/, `${tipo}: aviso de correo automático`);
    assert.match(c.texto, /Correo automático/, `${tipo}: versión de texto`);
    assert.match(c.html, /max-width:600px/, `${tipo}: diseño adaptable`);
  }
});

test('riesgo alto: se aclara que es una estimación orientativa, no una calificación ni un diagnóstico', () => {
  const c = armarCorreo({ tipo: 'RIESGO_ALTO', estudiante: 'Estudiante ficticio', datos: DATOS.RIESGO_ALTO });
  assert.match(c.html, /estimación predictiva y orientativa/);
  assert.match(c.html, /no es un diagnóstico/);
  assert.ok(!/probabilidad de reprobar/i.test(c.html.replace(/no es la probabilidad de reprobar/i, '')));
});

test('seguimiento: nota pendiente se muestra como «Calificación pendiente» y se marcan las menores a 51', () => {
  const c = armarCorreo({ tipo: 'SEGUIMIENTO_MITAD', estudiante: 'Estudiante ficticio', datos: DATOS.SEGUIMIENTO_MITAD });
  assert.match(c.html, /Calificación pendiente/);
  assert.match(c.html, /40\/100 \(bajo 51\)/);
});

test('modo prueba: asunto con [PRUEBA] y aviso del destinatario original', () => {
  const c = armarCorreo({ tipo: 'INASISTENCIA', estudiante: 'Estudiante ficticio', datos: DATOS.INASISTENCIA, prueba: true, destinoOriginal: 'tutor@example.com' });
  assert.ok(c.asunto.startsWith('[PRUEBA] '));
  assert.match(c.html, /MODO PRUEBA/);
});

test('aviso manual del Director: usa la plantilla de comunicado y escapa el mensaje', () => {
  const c = armarCorreo({ tipo: 'EXCESO_FALTAS', estudiante: 'Estudiante ficticio', datos: { manual: true, motivo: 'Asistencia', mensaje: 'Hola\n<img src=x onerror=alert(1)>' } });
  assert.match(c.html, /Comunicado de la Dirección/);
  assert.ok(!c.html.includes('<img src=x'));
});

test('errores de Gmail SMTP se clasifican para decidir qué hacer', () => {
  const c = tr.clasificarErrorSmtp;
  assert.equal(c({ code: 'EAUTH', responseCode: 535, response: '535-5.7.8 Username and Password not accepted' }).tipo, 'credenciales');
  assert.equal(c({ responseCode: 550, response: '550 5.4.5 Daily user sending limit exceeded' }).tipo, 'limite');
  assert.equal(c({ responseCode: 421, response: '421 4.7.0 Try again later' }).tipo, 'limite');
  assert.equal(c({ code: 'ETIMEDOUT' }).tipo, 'temporal');
  assert.equal(c({ code: 'ECONNECTION' }).tipo, 'temporal');
  const permanente = c({ responseCode: 550, response: '550 5.1.1 The email account that you tried to reach does not exist: alguien@example.com' });
  assert.equal(permanente.tipo, 'permanente');
  assert.ok(!permanente.message.includes('alguien@example.com'), 'el error guardado no incluye correos');
});

test('errores de la API de Gmail (HTTPS) se clasifican igual', () => {
  const c = tr.clasificarErrorApi;
  assert.equal(c(401, {}).tipo, 'credenciales');
  assert.equal(c(429, {}).tipo, 'limite');
  assert.equal(c(403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } }).tipo, 'limite');
  assert.equal(c(503, {}).tipo, 'temporal');
  assert.equal(c(400, { error: { errors: [{ reason: 'invalidArgument' }] } }).tipo, 'permanente');
});

test('seguimiento trimestral según el calendario (T3 2026: 01/09–02/12)', () => {
  const t3 = { fechaInicio: new Date('2026-09-01T00:00:00Z'), fechaFin: new Date('2026-12-02T00:00:00Z') };
  assert.equal(na.momentoSeguimiento('2026-10-15', t3), null);
  assert.equal(na.momentoSeguimiento('2026-10-17', t3), 'SEGUIMIENTO_MITAD'); // día medio
  assert.equal(na.momentoSeguimiento('2026-10-20', t3), 'SEGUIMIENTO_MITAD'); // hasta 3 días después
  assert.equal(na.momentoSeguimiento('2026-10-21', t3), null);
  assert.equal(na.momentoSeguimiento('2026-12-02', t3), 'SEGUIMIENTO_FIN');
  assert.equal(na.momentoSeguimiento('2026-12-05', t3), 'SEGUIMIENTO_FIN');
  assert.equal(na.momentoSeguimiento('2026-12-06', t3), null);
});

test('nombre de la actividad no presentada: el de la casilla o su posición', () => {
  assert.equal(na.nombreActividad({ nombre: 'Práctica 3', dimension: 'HACER', orden: 2 }), 'Práctica 3');
  assert.equal(na.nombreActividad({ nombre: null, dimension: 'SABER', orden: 4 }), 'SABER – casilla 4');
});

test('correos de la cuenta: código visible solo en el correo y avisos de seguridad', () => {
  const codigo = armarCorreo({ tipo: 'CUENTA', datos: { subtipo: 'CODIGO_CORREO', nombre: 'Docente Ficticio', codigo: '482913', minutos: 15 } });
  assert.match(codigo.html, /482913/);
  assert.match(codigo.html, /vence en <strong>15 minutos/);
  const aviso = armarCorreo({ tipo: 'CUENTA', datos: { subtipo: 'CAMBIO_CORREO', nombre: 'Docente Ficticio', nuevoOculto: 'nu***@example.com' } });
  assert.match(aviso.asunto, /Se cambió el correo/);
  assert.match(aviso.html, /nu\*\*\*@example\.com/);
  const { resumenHistorial } = require('../src/services/correo/plantillas');
  assert.ok(!resumenHistorial('CUENTA', { subtipo: 'CODIGO_CORREO', codigo: '482913' }).includes('482913'), 'el historial no guarda el código');
});
