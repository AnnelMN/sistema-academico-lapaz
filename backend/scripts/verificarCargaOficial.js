// ════════════════════════════════════════════════════════════════════
// Contrasta la carga curricular de una gestión con la tabla oficial
// «CARGA HORARIA – Educación Secundaria Comunitaria Productiva»
// (Documentacion/carga horaria.png, en HORAS AL MES) y, con --aplicar, corrige
// las diferencias con el servicio del sistema (queda en la auditoría y la
// gestión queda consolidada, de solo lectura).
//
// Decisiones de la usuaria (2026-12-13):
// - «Física - Química» es UN área en la tabla y dos materias en el sistema:
//   3.º y 4.º → Física 4 + Química 8 h/mes (= 12); 5.º y 6.º → 8 + 8 (= 16).
// - Técnica Tecnológica: 16 h/mes en 1.º y 2.º; no se habilita en 3.º–6.º.
// - No se crean materias: cada área de la tabla se asocia a la materia que ya existe.
//
// Uso (desde backend/): node scripts/verificarCargaOficial.js [gestion] [--aplicar]
//   sin --aplicar solo compara (no cambia nada).
// ════════════════════════════════════════════════════════════════════
require('dotenv').config({ quiet: true });
const prisma = require('../src/lib/prisma');
const { guardarCurricular, obtenerParametros, estadoCurricular } = require('../src/services/cargaHorariaService');
const { nivelesDe } = require('../src/services/materiaService');

const gestion = Number(process.argv.find((a) => /^\d{4}$/.test(a)) || 2026);
const aplicar = process.argv.includes('--aplicar');

// Horas al mes de 1.º a 6.º (null = no se dicta en ese nivel)
const OFICIAL = {
  'Biología': [16, 16, 16, 16, 16, 16], // Biología - Geografía
  'Física': [null, null, 4, 4, 8, 8], // Física - Química (12, 12, 16, 16)
  'Química': [null, null, 8, 8, 8, 8],
  'Comunicación y Lenguaje': [24, 24, 24, 16, 12, 12], // Lenguas Castellana y Originaria
  'Idioma Extranjero - Inglés': [8, 8, 8, 8, 8, 8], // Lengua extranjera
  'Ciencias Sociales': [12, 12, 20, 20, 32, 32],
  'Educación Física y Deportes': [8, 8, 8, 8, 8, 8],
  'Educación Musical': [8, 8, 8, 8, 8, 8],
  'Artes Plásticas y Visuales': [8, 8, 8, 8, 8, 8],
  'Filosofía - Psicología': [8, 8, 8, 8, 8, 8], // Cosmovisiones, Filosofías y Psicología
  'Valores, Espiritualidades y Religiones': [8, 8, 8, 8, 8, 8],
  'Matemáticas': [20, 20, 20, 20, 20, 20],
  'Tecnica Tecnológica': [16, 16, null, null, null, null], // aclaración de la usuaria
};
// Totales de la tabla sin Técnica Tecnológica General de 3.º–4.º ni Especializada de 5.º–6.º
const TOTAL_TABLA = [136, 136, 172 - 32, 164 - 32, 192 - 48, 192 - 48];

(async () => {
  const { semanasPorMes, ...parametros } = await obtenerParametros(prisma, gestion);
  const materias = await prisma.materia.findMany({ select: { id: true, nombre: true, nivel: true, niveles: true } });
  const filas = await prisma.cargaCurricular.findMany({ where: { gestion } });
  const actual = new Map(filas.map((f) => [`${f.materiaId}:${f.nivel}`, f.periodosSemana]));
  const problemas = [];
  const valores = [];
  const totales = [0, 0, 0, 0, 0, 0];

  const sinTabla = materias.filter((m) => !(m.nombre in OFICIAL));
  if (sinTabla.length) problemas.push(`Materias del sistema sin área en la tabla: ${sinTabla.map((m) => m.nombre).join(', ')}`);
  for (const nombre of Object.keys(OFICIAL)) if (!materias.some((m) => m.nombre === nombre)) problemas.push(`Falta la materia «${nombre}» en el sistema`);

  console.log(`Gestión ${gestion} · ${semanasPorMes} semanas por mes · ${estadoCurricular(parametros).consolidada ? 'consolidada' : 'sin consolidar'}`);
  for (const m of materias.filter((x) => x.nombre in OFICIAL).sort((a, b) => a.nombre.localeCompare(b.nombre))) {
    const habilitados = nivelesDe(m);
    const fila = [];
    OFICIAL[m.nombre].forEach((horas, i) => {
      const nivel = i + 1;
      if (horas === null) {
        if (habilitados.includes(nivel)) problemas.push(`${m.nombre} está habilitada en ${nivel}.º y la tabla no la tiene`);
        fila.push('   —   ');
        return;
      }
      if (!habilitados.includes(nivel)) { problemas.push(`${m.nombre} no está habilitada en ${nivel}.º (tabla: ${horas} h/mes)`); fila.push(' falta '); return; }
      if (horas % semanasPorMes) { problemas.push(`${m.nombre} ${nivel}.º: ${horas} h/mes no es divisible entre ${semanasPorMes}`); return; }
      const periodos = horas / semanasPorMes;
      const hay = actual.get(`${m.id}:${nivel}`);
      totales[i] += periodos;
      const ok = hay === periodos;
      fila.push(`${String(hay ?? '?').padStart(2)}${ok ? '=' : '→'}${String(periodos).padEnd(2)}${ok ? '  ' : ' *'}`);
      if (!ok) valores.push({ materiaId: m.id, nivel, periodosSemana: periodos, materia: m.nombre, antes: hay ?? null });
    });
    console.log(`${m.nombre.padEnd(40)} ${fila.join(' ')}`);
  }
  console.log('Total h/mes por grado (sistema corregido):', totales.map((t) => t * semanasPorMes).join(' / '), '· tabla:', TOTAL_TABLA.join(' / '));
  totales.forEach((t, i) => { if (t * semanasPorMes !== TOTAL_TABLA[i]) problemas.push(`${i + 1}.º suma ${t * semanasPorMes} h/mes y la tabla ${TOTAL_TABLA[i]}`); });

  if (problemas.length) { console.log('\nNO SE APLICA NADA. Diferencias que requieren decisión:\n - ' + problemas.join('\n - ')); process.exitCode = 1; return; }
  console.log(valores.length
    ? `\nDiferencias (períodos/semana): ${valores.map((v) => `${v.materia} ${v.nivel}.º ${v.antes} → ${v.periodosSemana}`).join('; ')}`
    : '\nLa carga curricular coincide con la tabla oficial.');
  if (!aplicar) { console.log('Solo comparación: no se cambió nada. Para corregir y consolidar: --aplicar'); return; }

  const director = await prisma.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true, email: { not: { endsWith: '.invalid' } } }, select: { id: true } });
  if (!director) throw new Error('No se encontró al Director del sistema.');
  const r = await prisma.$transaction((tx) => guardarCurricular(tx, gestion, valores.map(({ materiaId, nivel, periodosSemana }) => ({ materiaId, nivel, periodosSemana })), null, director.id),
    { timeout: 60000, maxWait: 30000 });
  console.log(`Aplicado: ${r.cambiados} valor(es) corregido(s); la carga curricular de ${gestion} quedó consolidada (solo lectura).`);
})()
  .catch((e) => { console.error('Error:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
