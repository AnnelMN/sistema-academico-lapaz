// ════════════════════════════════════════════════════════════════════
// Pruebas de integración de las mejoras de usabilidad y escalabilidad
// (paginación, filtros por gestión, reportes y permisos de los 4 roles).
//
// Llama a la API HTTP REAL del backend en marcha (http://localhost:3000) con
// sesiones de 5 minutos firmadas localmente para usuarios existentes. SOLO LEE:
// no crea, modifica ni borra nada, y no muestra tokens ni secretos.
//
// Uso (desde backend/, con el backend encendido):  node scripts/pruebasUsabilidad.js
// ════════════════════════════════════════════════════════════════════
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') {
  console.error('No se ejecuta con NODE_ENV=production');
  process.exit(1);
}
const jwt = require('jsonwebtoken');
const prisma = require('../src/lib/prisma');

const BASE = process.env.PRUEBAS_API_URL || 'http://localhost:3000';
const resultados = [];
const caso = (id, nombre, ok, detalle = '') => {
  resultados.push({ id, ok });
  console.log(`${ok ? '✔' : '✖'} ${id} ${nombre}${detalle ? ` → ${detalle}` : ''}`);
};
const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function sesion(where) {
  const u = await prisma.usuario.findFirst({ where: { activo: true, ...where }, select: { id: true, rol: true, email: true, tokenVersion: true, nombre: true } });
  if (!u) throw new Error(`No hay un usuario activo para ${JSON.stringify(where)}`);
  const token = jwt.sign({ id: u.id, rol: u.rol, email: u.email, tv: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '5m' });
  const get = async (ruta) => {
    const r = await fetch(`${BASE}${ruta}`, { headers: { Authorization: `Bearer ${token}` } });
    let cuerpo = null;
    try { cuerpo = await r.json(); } catch { /* sin cuerpo JSON */ }
    return { status: r.status, cuerpo };
  };
  return { ...u, get };
}

(async () => {
  const director = await sesion({ rol: 'DIRECTOR' });
  // Docente con asignaciones en la gestión 2026
  const mp = await prisma.materiaProgramada.findFirst({ where: { gestion: 2026, docente: { usuario: { activo: true } } }, select: { docenteId: true, docente: { select: { usuarioId: true } } } });
  const profesor = await sesion({ id: mp.docente.usuarioId });
  const admin = await sesion({ rol: 'ADMINISTRATIVO' });
  const estudiante = await sesion({ rol: 'ESTUDIANTE' });

  // ── DIRECTOR ───────────────────────────────────────────────────────
  let r = await director.get('/api/usuarios?pagina=1');
  const p1 = r.cuerpo;
  caso('U-01', 'Usuarios: página 1 con a lo sumo 25 filas y totales', r.status === 200 && p1.usuarios.length <= 25 && p1.total > 0 && p1.conteos.total >= p1.total,
    `${r.status}, ${p1?.usuarios?.length} filas de ${p1?.total}`);
  r = await director.get('/api/usuarios?pagina=2');
  const repetidos = (r.cuerpo?.usuarios || []).filter((u) => p1.usuarios.some((x) => x.id === u.id)).length;
  caso('U-02', 'Usuarios: la página 2 no repite filas de la 1', r.status === 200 && repetidos === 0, `${repetidos} repetidos`);
  r = await director.get('/api/usuarios?q=MARIA&porPagina=100');
  caso('U-03', 'Usuarios: «MARIA» encuentra «María» (sin tildes ni mayúsculas)', r.status === 200 && r.cuerpo.usuarios.every((u) => sinTildes(`${u.nombre} ${u.email}`).includes('maria')),
    `${r.cuerpo?.total} resultado(s)`);
  const curso = await prisma.curso.findFirst({ where: { estudiantes: { some: {} } }, select: { id: true } });
  r = await director.get(`/api/usuarios?rol=ESTUDIANTE&cursoId=${curso.id}&porPagina=100`);
  caso('U-04', 'Usuarios: filtro por curso devuelve solo estudiantes de ese curso', r.status === 200 && r.cuerpo.usuarios.length > 0
    && r.cuerpo.usuarios.every((u) => u.rol === 'ESTUDIANTE' && u.estudiante?.curso?.id === curso.id), `${r.cuerpo?.usuarios?.length} estudiantes`);
  const invalidos = await Promise.all(['porPagina=7', 'rol=HACKER', `cursoId=${encodeURIComponent("x' OR 1=1 --")}`, 'pagina=0', 'estado=X'].map((q) => director.get(`/api/usuarios?${q}`)));
  caso('U-05', 'Usuarios: parámetros fuera de lista o con caracteres no permitidos → 400', invalidos.every((x) => x.status === 400), invalidos.map((x) => x.status).join(','));
  r = await director.get('/api/usuarios?cursoId=no-existe');
  caso('U-05b', 'Usuarios: curso inexistente → lista vacía', r.status === 200 && r.cuerpo.total === 0, `${r.status}, ${r.cuerpo?.total}`);
  caso('U-06', 'Usuarios: nunca devuelve contraseñas ni secretos 2FA', !JSON.stringify(p1).match(/password|twoFactorSecret/i));

  r = await director.get('/api/notas/gestiones');
  caso('G-01', 'Director: gestiones con asignaciones', r.status === 200 && r.cuerpo.gestiones.includes(2026), JSON.stringify(r.cuerpo));
  r = await director.get('/api/notas/mis-materias?gestion=2026');
  caso('G-02', 'Director: mis-materias?gestion=2026 solo trae 2026', r.status === 200 && r.cuerpo.length > 0 && r.cuerpo.every((m) => m.gestion === 2026), `${r.cuerpo?.length} asignaciones`);
  r = await director.get('/api/notas/mis-materias?gestion=abc');
  caso('G-03', 'Director: gestión no válida → 400', r.status === 400, String(r.status));
  r = await director.get('/api/academico/programaciones?gestion=2026');
  caso('G-04', 'Director: programaciones?gestion=2026 solo trae 2026', r.status === 200 && r.cuerpo.every((m) => m.gestion === 2026), `${r.cuerpo?.length} asignaciones`);

  r = await director.get('/api/reportes/consolidado?gestion=2026');
  const rep = r.cuerpo;
  const sumaRiesgo = (rep?.porCurso || []).reduce((s, g) => s + (g.riesgoAlto || 0), 0);
  caso('R-01', 'Reporte: «Riesgo alto» por curso suma lo mismo que el total (cuenta estudiantes)',
    r.status === 200 && (rep.resumen.riesgoAlto === null || sumaRiesgo === rep.resumen.riesgoAlto), `${sumaRiesgo} vs ${rep?.resumen?.riesgoAlto}`);
  const sumaAprob = (rep?.porCurso || []).reduce((s, g) => s + g.aprobados + g.reprobados, 0);
  caso('R-02', 'Reporte: aprobados + reprobados por curso = notas completas', sumaAprob === rep?.resumen?.totalNotas, `${sumaAprob} vs ${rep?.resumen?.totalNotas}`);
  const [t1, t2] = await Promise.all([director.get('/api/reportes/consolidado?gestion=2026&trimestre=1'), director.get('/api/reportes/consolidado?gestion=2026&trimestre=2')]);
  caso('R-03', 'Reporte: la asistencia cambia con el trimestre filtrado', t1.status === 200 && t2.status === 200 && t1.cuerpo.resumen.asistenciaRegistros !== t2.cuerpo.resumen.asistenciaRegistros,
    `T1 ${t1.cuerpo?.resumen?.asistenciaRegistros} registros, T2 ${t2.cuerpo?.resumen?.asistenciaRegistros}`);
  const malos = await Promise.all(['gestion=x', 'trimestre=4', `cursoId=${encodeURIComponent('a b')}`, `materiaId=${'x'.repeat(65)}`].map((q) => director.get(`/api/reportes/consolidado?${q}`)));
  caso('R-04', 'Reporte: filtros no válidos → 400', malos.every((x) => x.status === 400), malos.map((x) => x.status).join(','));
  r = await director.get('/api/academico/director/dashboard');
  caso('R-05', 'Panel del Director responde con asistencia de la gestión', r.status === 200 && Number.isInteger(r.cuerpo.asistenciaMedia), `${r.cuerpo?.asistenciaMedia}%`);
  r = await director.get('/api/auditoria?limite=20');
  caso('A-01', 'Auditoría: cada registro con asignación trae su nombre (materia · curso · gestión)', r.status === 200
    && r.cuerpo.filter((x) => x.materiaProgramadaId).every((x) => /·.*\(\d{4}\)$/.test(x.asignacion) || x.asignacion === 'Asignación eliminada'));
  r = await director.get('/api/notificaciones');
  caso('N-01', 'Notificaciones: la lista de estudiantes trae el curso para el buscador', r.status === 200 && r.cuerpo.estudiantes.every((e) => typeof e.curso === 'string'), `${r.cuerpo?.estudiantes?.length} estudiantes`);

  // ── PROFESOR ───────────────────────────────────────────────────────
  r = await profesor.get('/api/notas/mis-materias?gestion=2026');
  caso('P-01', 'Docente: solo recibe SUS asignaciones de la gestión', r.status === 200 && r.cuerpo.length > 0 && r.cuerpo.every((m) => m.docenteId === mp.docenteId && m.gestion === 2026), `${r.cuerpo?.length} asignaciones`);
  r = await profesor.get('/api/notas/gestiones');
  caso('P-02', 'Docente: gestiones de sus asignaciones', r.status === 200 && r.cuerpo.gestiones.includes(2026));
  const prohibidosProf = await Promise.all(['/api/usuarios', '/api/reportes/consolidado', '/api/academico/gestiones', '/api/academico/programaciones', '/api/auditoria'].map((x) => profesor.get(x)));
  caso('P-03', 'Docente: sin acceso a usuarios, reportes, horarios generales ni auditoría (403)', prohibidosProf.every((x) => x.status === 403), prohibidosProf.map((x) => x.status).join(','));

  // ── ADMINISTRATIVO ─────────────────────────────────────────────────
  r = await admin.get('/api/academico/gestiones');
  caso('AD-01', 'Administrativo: gestiones académicas', r.status === 200 && r.cuerpo.gestiones.includes(2026));
  r = await admin.get('/api/academico/docentes');
  const nombres = (r.cuerpo || []).map((d) => d.usuario.nombre);
  caso('AD-02', 'Administrativo: docentes activos, por nombre y con sus materias', r.status === 200 && r.cuerpo.every((d) => d.usuario.activo && Array.isArray(d.materiasIds))
    && nombres.every((n, i) => i === 0 || nombres[i - 1].localeCompare(n) <= 0), `${r.cuerpo?.length} docentes`);
  const prohibidosAdm = await Promise.all(['/api/notas/gestiones', '/api/notas/mis-materias', '/api/usuarios', '/api/predicciones/estudiantes', '/api/reportes/consolidado'].map((x) => admin.get(x)));
  caso('AD-03', 'Administrativo: sin notas, predicciones, usuarios ni reportes (403)', prohibidosAdm.every((x) => x.status === 403), prohibidosAdm.map((x) => x.status).join(','));

  // ── ESTUDIANTE ─────────────────────────────────────────────────────
  r = await estudiante.get('/api/estudiante/asistencia');
  caso('E-01', 'Estudiante: su asistencia por materia', r.status === 200 && Array.isArray(r.cuerpo));
  const prohibidosEst = await Promise.all(['/api/usuarios', '/api/notas/gestiones', '/api/academico/gestiones', '/api/notas/mis-materias', '/api/reportes/consolidado'].map((x) => estudiante.get(x)));
  caso('E-02', 'Estudiante: sin acceso a datos de otros ni a módulos de gestión (403)', prohibidosEst.every((x) => x.status === 403), prohibidosEst.map((x) => x.status).join(','));

  // ── Sin sesión ─────────────────────────────────────────────────────
  const anon = await Promise.all(['/api/usuarios', '/api/notas/gestiones', '/api/academico/gestiones'].map((x) => fetch(`${BASE}${x}`).then((y) => y.status)));
  caso('S-01', 'Sin sesión: 401 en los endpoints nuevos o modificados', anon.every((s) => s === 401), anon.join(','));

  const ok = resultados.filter((x) => x.ok).length;
  console.log(`\nResultado: ${ok} de ${resultados.length} casos aprobados`);
  await prisma.$disconnect();
  process.exit(ok === resultados.length ? 0 : 1);
})().catch(async (e) => {
  console.error('Error en las pruebas:', e.message);
  await prisma.$disconnect();
  process.exit(1);
});
