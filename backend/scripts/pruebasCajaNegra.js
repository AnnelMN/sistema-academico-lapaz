// Pruebas de CAJA NEGRA por HTTP (docs/PRUEBAS_CALIDAD.md §7.2).
// Casos diseñados solo con la especificación (roles, permisos y reglas de AGENTS.md):
// autenticación, permisos por rol, aislamiento de datos, validación de entradas,
// encabezados/CORS y contrato del microservicio IA.
//
// Requisitos: backend en :3000 y microservicio IA en :8000 (iniciar.bat).
// Seguridad de los datos: solo hace LECTURAS y escrituras que el sistema debe
// RECHAZAR (por rol o validación) antes de llegar a la BD; no envía correos.
// Para probar los 4 roles sin el 2FA firma tokens de un usuario activo de cada
// rol con JWT_SECRET del .env: por eso solo se ejecuta en local.
//
// Uso (desde backend/):  node scripts/pruebasCajaNegra.js [--json]
require('dotenv').config({ quiet: true });
const jwt = require('jsonwebtoken');
const prisma = require('../src/lib/prisma');

if (process.env.NODE_ENV === 'production') {
  console.error('Este script firma tokens de prueba: no se ejecuta con NODE_ENV=production.');
  process.exit(1);
}

const API = 'http://localhost:3000/api';
const IA = 'http://localhost:8000';
const resultados = [];

async function pedir(url, { method = 'GET', token, body, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
  const t0 = performance.now();
  const r = await fetch(url, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const ms = performance.now() - t0;
  let datos = null; const txt = await r.text();
  try { datos = JSON.parse(txt); } catch { datos = txt; }
  return { status: r.status, datos, headers: r.headers, ms };
}

async function caso(id, grupo, desc, esperado, fn) {
  try {
    const { ok, obtenido } = await fn();
    resultados.push({ id, grupo, desc, esperado, obtenido, ok });
  } catch (e) {
    resultados.push({ id, grupo, desc, esperado, obtenido: 'excepción: ' + e.message, ok: false });
  }
}
const espera = (codigos) => async (p) => { const r = await p; return { ok: [].concat(codigos).includes(r.status), obtenido: String(r.status) }; };

(async () => {
  const firmar = (u, extra = {}, opts = {}) => jwt.sign({ id: u.id, rol: u.rol, email: u.email, tv: u.tokenVersion, ...extra }, process.env.JWT_SECRET, { expiresIn: '10m', ...opts });

  // Un usuario activo por rol (solo lectura)
  const uno = (rol, where = {}) => prisma.usuario.findFirst({ where: { rol, activo: true, ...where }, select: { id: true, rol: true, email: true, tokenVersion: true } });
  const director = await uno('DIRECTOR');
  const admin = await uno('ADMINISTRATIVO');
  const mpProf = await prisma.materiaProgramada.findFirst({ where: { docente: { usuario: { activo: true } } }, select: { id: true, docenteId: true, cursoId: true, docente: { select: { usuarioId: true } } } });
  const profesor = await prisma.usuario.findUnique({ where: { id: mpProf.docente.usuarioId }, select: { id: true, rol: true, email: true, tokenVersion: true } });
  const mpAjena = await prisma.materiaProgramada.findFirst({ where: { docenteId: { not: mpProf.docenteId }, cursoId: { not: mpProf.cursoId } }, select: { id: true, cursoId: true } });
  const est = await prisma.estudiante.findFirst({ where: { usuario: { activo: true } }, select: { id: true, cursoId: true, usuarioId: true } });
  const estudiante = await prisma.usuario.findUnique({ where: { id: est.usuarioId }, select: { id: true, rol: true, email: true, tokenVersion: true } });
  const otroEst = await prisma.estudiante.findFirst({ where: { id: { not: est.id } }, select: { id: true } });
  const mpDelEst = await prisma.materiaProgramada.findFirst({ where: { cursoId: est.cursoId }, select: { id: true } });
  const estAjenoProf = await prisma.estudiante.findFirst({ where: { cursoId: mpAjena.cursoId } , select: { id: true } }) || est;
  const inactivo = await prisma.usuario.findFirst({ where: { activo: false }, select: { id: true, rol: true, email: true, tokenVersion: true } });
  await prisma.$disconnect();

  const T = { DIRECTOR: firmar(director), ADMINISTRATIVO: firmar(admin), PROFESOR: firmar(profesor), ESTUDIANTE: firmar(estudiante) };

  // ── A. Autenticación (sin sesión) ──────────────────────────────
  let n = 1;
  const protegidas = ['/auth/me', '/usuarios', '/academico/materias', '/notas/mis-materias', '/asistencia/historial',
    '/estudiante/notas', '/predicciones/estudiantes', '/notificaciones', '/reportes/consolidado', '/auditoria', '/configuracion/periodos', '/perfil'];
  for (const r of protegidas) await caso(`CN-A${String(n++).padStart(2, '0')}`, 'Autenticación', `GET ${r} sin token`, '401', () => espera(401)(pedir(API + r)));
  await caso(`CN-A${n++}`, 'Autenticación', 'Token con firma falsa', '401', () => espera(401)(pedir(API + '/auth/me', { token: jwt.sign({ id: director.id, rol: 'DIRECTOR', tv: director.tokenVersion }, 'clave-falsa') })));
  await caso(`CN-A${n++}`, 'Autenticación', 'Token vencido', '401', () => espera(401)(pedir(API + '/auth/me', { token: firmar(director, {}, { expiresIn: -10 }) })));
  await caso(`CN-A${n++}`, 'Autenticación', 'Token con algoritmo "none"', '401', () => {
    const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return espera(401)(pedir(API + '/auth/me', { token: `${b({ alg: 'none', typ: 'JWT' })}.${b({ id: director.id, rol: 'DIRECTOR', tv: director.tokenVersion })}.` }));
  });
  await caso(`CN-A${n++}`, 'Autenticación', 'Token temporal de 2FA usado como sesión', '401', () => espera(401)(pedir(API + '/auth/me', { token: jwt.sign({ id: director.id, purpose: '2fa-pending' }, process.env.JWT_SECRET, { expiresIn: '5m' }) })));
  await caso(`CN-A${n++}`, 'Autenticación', 'Token con tokenVersion antigua (sesión revocada)', '401', () => espera(401)(pedir(API + '/auth/me', { token: firmar(director, { tv: director.tokenVersion - 1 }) })));
  if (inactivo) await caso(`CN-A${n++}`, 'Autenticación', 'Token de usuario desactivado', '401', () => espera(401)(pedir(API + '/auth/me', { token: firmar(inactivo) })));
  await caso(`CN-A${n++}`, 'Autenticación', 'Rol falsificado en el token (estudiante dice ser DIRECTOR)', '403', () => espera(403)(pedir(API + '/usuarios', { token: firmar(estudiante, { rol: 'DIRECTOR' }) })));
  await caso(`CN-A${n++}`, 'Autenticación', 'Login con cuenta inexistente', '401 sin token', async () => {
    const r = await pedir(API + '/auth/login', { method: 'POST', body: { email: 'no.existe@ejemplo.invalid', password: require('crypto').randomBytes(12).toString('hex') } });
    return { ok: r.status === 401 && !r.datos?.token, obtenido: String(r.status) };
  });
  await caso(`CN-A${n++}`, 'Autenticación', 'Login sin datos', '400 o 401', () => espera([400, 401])(pedir(API + '/auth/login', { method: 'POST', body: {} })));
  await caso(`CN-A${n++}`, 'Autenticación', 'Login con inyección SQL en el correo', '400 o 401', () => espera([400, 401])(pedir(API + '/auth/login', { method: 'POST', body: { email: "' OR 1=1 --", password: 'x' } })));
  await caso(`CN-A${n++}`, 'Autenticación', 'Login con objeto en lugar de texto (inyección NoSQL)', '400 o 401', () => espera([400, 401])(pedir(API + '/auth/login', { method: 'POST', body: { email: { contains: '@' }, password: { not: '' } } })));
  await caso(`CN-A${n++}`, 'Autenticación', 'GET /auth/me con sesión válida no expone contraseña ni secreto 2FA', '200 sin password/twoFactorSecret', async () => {
    const r = await pedir(API + '/auth/me', { token: T.DIRECTOR });
    const s = JSON.stringify(r.datos);
    return { ok: r.status === 200 && !/password|twoFactorSecret/i.test(s), obtenido: `${r.status}${/password|twoFactorSecret/i.test(s) ? ' (expone campos)' : ''}` };
  });

  // ── B. Matriz de permisos por rol ──────────────────────────────
  const matriz = [
    ['GET', '/usuarios', ['DIRECTOR']],
    ['GET', '/academico/materias', ['DIRECTOR', 'ADMINISTRATIVO']],
    ['GET', '/academico/cursos', ['DIRECTOR', 'ADMINISTRATIVO']],
    ['GET', '/academico/programaciones', ['DIRECTOR', 'ADMINISTRATIVO']],
    ['GET', '/academico/director/dashboard', ['DIRECTOR']],
    ['GET', '/notas/mis-materias', ['DIRECTOR', 'PROFESOR']],
    ['GET', '/notas/periodo-actual', ['DIRECTOR', 'PROFESOR']],
    ['GET', '/estudiante/notas', ['ESTUDIANTE']],
    ['GET', '/estudiante/horario', ['ESTUDIANTE']],
    ['GET', '/estudiante/asistencia', ['ESTUDIANTE']],
    ['GET', '/estudiante/prediccion', ['ESTUDIANTE']],
    ['GET', '/predicciones/estudiantes', ['DIRECTOR']],
    ['GET', '/predicciones/profesor', ['PROFESOR']],
    ['GET', '/notificaciones', ['DIRECTOR']],
    ['GET', '/reportes/consolidado', ['DIRECTOR']],
    ['GET', '/auditoria', ['DIRECTOR']],
    ['GET', '/configuracion/periodos', ['DIRECTOR']],
    ['GET', '/perfil', ['DIRECTOR', 'ADMINISTRATIVO', 'PROFESOR', 'ESTUDIANTE']],
    // Escrituras: los roles no permitidos deben ser rechazados (403); a los permitidos no se les envía
    ['PUT', '/notas/calificaciones', ['PROFESOR'], {}],
    ['PUT', '/notas/casillas', ['PROFESOR'], {}],
    ['POST', '/asistencia', ['PROFESOR'], {}],
    ['POST', '/asistencia/qr', ['PROFESOR'], {}],
    ['POST', '/usuarios', ['DIRECTOR'], {}],
    ['POST', '/academico/materias', ['DIRECTOR', 'ADMINISTRATIVO'], {}],
    ['POST', '/notificaciones/manual', ['DIRECTOR'], {}],
    ['PUT', '/configuracion/periodos', ['DIRECTOR'], {}],
  ];
  n = 1;
  for (const [metodo, ruta, permitidos, body] of matriz) {
    for (const rol of Object.keys(T)) {
      const permitido = permitidos.includes(rol);
      if (body !== undefined && permitido) continue; // nunca se escribe con un rol autorizado
      const esperado = permitido ? '200' : '403';
      await caso(`CN-B${String(n++).padStart(2, '0')}`, 'Permisos por rol', `${rol} → ${metodo} ${ruta}`, esperado, () => espera(permitido ? 200 : 403)(pedir(API + ruta, { method: metodo, token: T[rol], body })));
    }
  }

  // ── C. Aislamiento de datos (un usuario no ve datos de otro) ───
  n = 1;
  await caso(`CN-C0${n++}`, 'Aislamiento de datos', 'Docente pide la planilla de una materia que no dicta', '403 o 404', () => espera([403, 404])(pedir(`${API}/notas/planilla?materiaProgramadaId=${mpAjena.id}`, { token: T.PROFESOR })));
  await caso(`CN-C0${n++}`, 'Aislamiento de datos', 'Docente guarda notas en una materia que no dicta', '403 o 404', () => espera([403, 404])(pedir(`${API}/notas/calificaciones`, { method: 'PUT', token: T.PROFESOR, body: { materiaProgramadaId: mpAjena.id, calificaciones: [{ estudianteId: estAjenoProf.id, casillaId: '00000000-0000-0000-0000-000000000000', valor: 999 }] } })));
  await caso(`CN-C0${n++}`, 'Aislamiento de datos', 'Docente descarga el registro Excel de una materia que no dicta', '403 o 404', () => espera([403, 404])(pedir(`${API}/notas/registro-excel?materiaProgramadaId=${mpAjena.id}`, { token: T.PROFESOR })));
  await caso(`CN-C0${n++}`, 'Aislamiento de datos', 'Docente pide la asistencia de una materia que no dicta', '403 o 404', () => espera([403, 404])(pedir(`${API}/asistencia/estudiantes?materiaProgramadaId=${mpAjena.id}&fecha=2026-11-20`, { token: T.PROFESOR })));
  await caso(`CN-C0${n++}`, 'Aislamiento de datos', 'Docente pide predicciones de una materia que no dicta', '403 o 404', () => espera([403, 404])(pedir(`${API}/predicciones/profesor?materiaProgramadaId=${mpAjena.id}`, { token: T.PROFESOR })));
  await caso(`CN-C0${n++}`, 'Aislamiento de datos', 'Estudiante pide el historial de asistencia de otro estudiante', '403', () => espera(403)(pedir(`${API}/asistencia/historial?materiaProgramadaId=${mpDelEst.id}&estudianteId=${otroEst.id}`, { token: T.ESTUDIANTE })));
  await caso(`CN-C0${n++}`, 'Aislamiento de datos', 'Estudiante ve solo su propia predicción (sin lista de otros)', '200 con un solo estudiante', async () => {
    const r = await pedir(`${API}/estudiante/prediccion`, { token: T.ESTUDIANTE });
    return { ok: r.status === 200 && !Array.isArray(r.datos), obtenido: `${r.status}${Array.isArray(r.datos) ? ' (lista)' : ''}` };
  });

  // ── D. Validación de entradas ──────────────────────────────────
  n = 1;
  await caso(`CN-D0${n++}`, 'Validación de entradas', 'JSON mal formado', '400', () => espera(400)(pedir(API + '/auth/login', { method: 'POST', raw: '{"email":', headers: { 'Content-Type': 'application/json' } })));
  await caso(`CN-D0${n++}`, 'Validación de entradas', 'Cuerpo mayor a 1 MB', '413', () => espera(413)(pedir(API + '/auth/login', { method: 'POST', raw: JSON.stringify({ x: 'a'.repeat(1.2 * 1024 * 1024) }), headers: { 'Content-Type': 'application/json' } })));
  await caso(`CN-D0${n++}`, 'Validación de entradas', 'Planilla sin materiaProgramadaId', '400', () => espera([400, 404])(pedir(`${API}/notas/planilla`, { token: T.PROFESOR })));
  await caso(`CN-D0${n++}`, 'Validación de entradas', 'Planilla con id no válido', '400 o 404', () => espera([400, 404])(pedir(`${API}/notas/planilla?materiaProgramadaId=abc'%20OR%201=1`, { token: T.PROFESOR })));
  await caso(`CN-D0${n++}`, 'Validación de entradas', 'Historial de asistencia sin parámetros', '400', () => espera(400)(pedir(`${API}/asistencia/historial`, { token: T.ESTUDIANTE })));
  await caso(`CN-D0${n++}`, 'Validación de entradas', 'QR de asistencia con código falso', '400, 403 o 404', () => espera([400, 403, 404])(pedir(`${API}/asistencia/qr`, { method: 'POST', token: T.PROFESOR, body: { materiaProgramadaId: mpProf.id, codigo: 'codigo.falso.123' } })));
  await caso(`CN-D0${n++}`, 'Validación de entradas', 'Ruta inexistente', '404', () => espera(404)(pedir(API + '/no-existe')));

  // ── E. Encabezados de seguridad y CORS ─────────────────────────
  n = 1;
  const base = await pedir(API + '/auth/me');
  const hdr = (k) => base.headers.get(k);
  await caso(`CN-E0${n++}`, 'Encabezados y CORS', 'No expone X-Powered-By', 'ausente', async () => ({ ok: !hdr('x-powered-by'), obtenido: hdr('x-powered-by') || 'ausente' }));
  await caso(`CN-E0${n++}`, 'Encabezados y CORS', 'X-Content-Type-Options', 'nosniff', async () => ({ ok: hdr('x-content-type-options') === 'nosniff', obtenido: hdr('x-content-type-options') || 'ausente' }));
  await caso(`CN-E0${n++}`, 'Encabezados y CORS', 'Content-Security-Policy presente', 'presente', async () => ({ ok: !!hdr('content-security-policy'), obtenido: hdr('content-security-policy') ? 'presente' : 'ausente' }));
  await caso(`CN-E0${n++}`, 'Encabezados y CORS', 'X-Frame-Options', 'SAMEORIGIN o DENY', async () => ({ ok: /SAMEORIGIN|DENY/.test(hdr('x-frame-options') || ''), obtenido: hdr('x-frame-options') || 'ausente' }));
  await caso(`CN-E0${n++}`, 'Encabezados y CORS', 'CORS rechaza un origen desconocido', 'sin Access-Control-Allow-Origin', async () => {
    const r = await pedir(API + '/auth/me', { headers: { Origin: 'https://sitio-malicioso.example' } });
    const v = r.headers.get('access-control-allow-origin');
    return { ok: !v, obtenido: v || 'ausente' };
  });
  await caso(`CN-E0${n++}`, 'Encabezados y CORS', 'CORS acepta el origen del frontend', 'eco del origen', async () => {
    const origen = (process.env.FRONTEND_URL || '').split(',')[0].trim();
    const r = await pedir(API + '/auth/me', { headers: { Origin: origen } });
    const v = r.headers.get('access-control-allow-origin');
    return { ok: v === origen, obtenido: v ? 'eco del origen' : 'ausente' };
  });

  // ── F. Microservicio IA ────────────────────────────────────────
  n = 1;
  const valido = { promedio_notas: 62, porcentaje_asistencia: 95, areas_reprobadas: 1, nivel: 3, trimestre: 2 };
  const K = { 'X-API-Key': process.env.IA_API_KEY };
  await caso(`CN-F${String(n++).padStart(2, '0')}`, 'Microservicio IA', 'GET /health', '200', () => espera(200)(pedir(IA + '/health')));
  await caso(`CN-F${String(n++).padStart(2, '0')}`, 'Microservicio IA', '/predecir sin clave', '401', () => espera(401)(pedir(IA + '/predecir', { method: 'POST', body: valido })));
  await caso(`CN-F${String(n++).padStart(2, '0')}`, 'Microservicio IA', '/predecir con clave incorrecta', '401', () => espera(401)(pedir(IA + '/predecir', { method: 'POST', body: valido, headers: { 'X-API-Key': 'x'.repeat(64) } })));
  await caso(`CN-F${String(n++).padStart(2, '0')}`, 'Microservicio IA', '/predecir con datos válidos devuelve una de las 3 categorías', '200 + SIN_RIESGO/RIESGO_MEDIO/RIESGO_ALTO', async () => {
    const r = await pedir(IA + '/predecir', { method: 'POST', body: valido, headers: K });
    const ok = r.status === 200 && ['SIN_RIESGO', 'RIESGO_MEDIO', 'RIESGO_ALTO'].includes(r.datos?.nivel_riesgo) && r.datos.probabilidad >= 0 && r.datos.probabilidad <= 1;
    return { ok, obtenido: `${r.status} ${r.datos?.nivel_riesgo ?? ''}` };
  });
  const invalidos = [
    ['promedio_notas = 150', { ...valido, promedio_notas: 150 }],
    ['porcentaje_asistencia = -5', { ...valido, porcentaje_asistencia: -5 }],
    ['nivel = 7', { ...valido, nivel: 7 }],
    ['trimestre = 0', { ...valido, trimestre: 0 }],
    ['areas_reprobadas = 14', { ...valido, areas_reprobadas: 14 }],
    ['falta una variable', { promedio_notas: 62, porcentaje_asistencia: 95, nivel: 3, trimestre: 2 }],
    ['campo adicional', { ...valido, nombre: 'x' }],
    ['texto en lugar de número', { ...valido, promedio_notas: 'alto' }],
  ];
  for (const [d, b] of invalidos) await caso(`CN-F${String(n++).padStart(2, '0')}`, 'Microservicio IA', `/predecir con ${d}`, '422', () => espera(422)(pedir(IA + '/predecir', { method: 'POST', body: b, headers: K })));
  // Casos límite (valores de frontera): todos válidos
  const bordes = [[0, 0, 0, 1, 1], [100, 100, 13, 6, 3], [51, 97.5, 0, 6, 3], [30, 60, 8, 1, 1]];
  for (const [p, a, ar, nv, t] of bordes) await caso(`CN-F${String(n++).padStart(2, '0')}`, 'Microservicio IA', `Valores frontera: promedio ${p}, asistencia ${a}, reprobadas ${ar}, nivel ${nv}, T${t}`, '200 y categoría válida', async () => {
    const r = await pedir(IA + '/predecir', { method: 'POST', body: { promedio_notas: p, porcentaje_asistencia: a, areas_reprobadas: ar, nivel: nv, trimestre: t }, headers: K });
    return { ok: r.status === 200 && ['SIN_RIESGO', 'RIESGO_MEDIO', 'RIESGO_ALTO'].includes(r.datos?.nivel_riesgo), obtenido: `${r.status} ${r.datos?.nivel_riesgo ?? ''}` };
  });

  // ── Resumen ────────────────────────────────────────────────────
  const fallan = resultados.filter((r) => !r.ok);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ total: resultados.length, pasan: resultados.length - fallan.length, resultados }, null, 1));
  } else {
    let grupo = '';
    for (const r of resultados) {
      if (r.grupo !== grupo) { grupo = r.grupo; console.log(`\n${grupo}`); }
      console.log(`  ${r.ok ? 'PASA ' : 'FALLA'} ${r.id}  ${r.desc}  (esperado ${r.esperado}; obtenido ${r.obtenido})`);
    }
    console.log(`\nTotal: ${resultados.length} · pasan: ${resultados.length - fallan.length} · fallan: ${fallan.length}`);
  }
  process.exitCode = fallan.length ? 1 : 0;
})().catch(async (e) => {
  console.error('Error:', e.message);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
