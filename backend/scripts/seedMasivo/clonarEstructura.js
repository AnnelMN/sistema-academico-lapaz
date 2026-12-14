// ════════════════════════════════════════════════════════════════════
// Prepara la base de datos AISLADA de pruebas (backend/.env.prueba):
//   1. Crea las tablas desde prisma/schema.prisma (prisma migrate diff, sin
//      conectarse a ninguna base).
//   2. Copia de la base REAL lo que agregaron los scripts SQL 001–017
//      (restricciones CHECK, índices, RLS y permisos), leyéndola en una
//      transacción de SOLO LECTURA.
//   3. Compara la estructura de ambas: deben quedar idénticas.
//   4. Copia los catálogos (cursos, materias, trimestres, configuración,
//      carga horaria y jornadas). NO copia usuarios ni datos personales.
//      La carga curricular se convierte de horas/mes a períodos por semana (÷4),
//      como indicó la usuaria el 2026-12-11.
//
// Uso (desde backend/):  node scripts/seedMasivo/clonarEstructura.js [--solo-comparar]
// ════════════════════════════════════════════════════════════════════
require('./entornoPrueba');               // ← candado: falla si .env.prueba apunta a la base real
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const dotenv = require('dotenv');
const { PrismaClient } = require('@prisma/client');

const SOLO_COMPARAR = process.argv.includes('--solo-comparar');
const real = dotenv.parse(fs.readFileSync(path.join(__dirname, '..', '..', '.env')));
const bdReal = new PrismaClient({ datasourceUrl: real.DIRECT_URL || real.DATABASE_URL });
const bdPrueba = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });

// Lectura de la base real SIEMPRE en una transacción de solo lectura
const leerReal = (fn) => bdReal.$transaction(async (tx) => {
  await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
  return fn(tx);
}, { timeout: 120000, maxWait: 20000 });

// ── Firma de la estructura del esquema public ──────────────────────
async function firma(db) {
  const q = (s) => db.$queryRawUnsafe(s);
  const tablas = (await q(`select relname n, relrowsecurity rls from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1`));
  const columnas = await q(`select table_name t, column_name c, data_type || coalesce('('||character_maximum_length||')','') tipo, udt_name u,
      is_nullable nulo, coalesce(column_default,'') def from information_schema.columns where table_schema='public' order by 1,2`);
  const restricciones = await q(`select conrelid::regclass::text t, conname n, contype::text tipo, pg_get_constraintdef(oid) def
      from pg_constraint where connamespace='public'::regnamespace and contype in ('c','u','f','p','x') order by 1,2`);
  const indices = await q(`select tablename t, indexname n, indexdef def from pg_indexes where schemaname='public' order by 1,2`);
  const enums = await q(`select t.typname n, array_agg(e.enumlabel order by e.enumsortorder)::text v from pg_type t join pg_enum e on e.enumtypid=t.oid
      where t.typnamespace='public'::regnamespace group by 1 order by 1`);
  const permisos = (await q(`select count(*)::int n from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated')`))[0].n;
  return { tablas, columnas, restricciones, indices, enums, permisos };
}

const clave = {
  tablas: (x) => `${x.n}|rls=${x.rls}`,
  columnas: (x) => `${x.t}.${x.c}|${x.tipo}|${x.u}|${x.nulo}|${x.def}`,
  restricciones: (x) => `${x.t}|${x.n}|${x.tipo}|${x.def}`,
  indices: (x) => `${x.t}|${x.n}|${x.def}`,
  enums: (x) => `${x.n}|${x.v}`,
};

function diferencias(a, b) {
  const out = {};
  for (const [k, f] of Object.entries(clave)) {
    const sa = new Set(a[k].map(f));
    const sb = new Set(b[k].map(f));
    const soloReal = [...sa].filter((x) => !sb.has(x));
    const soloPrueba = [...sb].filter((x) => !sa.has(x));
    if (soloReal.length || soloPrueba.length) out[k] = { soloReal, soloPrueba };
  }
  if (a.permisos !== b.permisos) out.permisos = { real: a.permisos, prueba: b.permisos };
  return out;
}

const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
const tabla = (t) => (t.startsWith('"') ? t : ident(t));

async function crearTablasBase() {
  const existentes = (await bdPrueba.$queryRawUnsafe(`select count(*)::int n from pg_class where relnamespace='public'::regnamespace and relkind='r'`))[0].n;
  if (existentes > 0) {
    console.log(`  La base de pruebas ya tiene ${existentes} tablas: no se recrean.`);
    return;
  }
  const sql = execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['prisma', 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', 'prisma/schema.prisma', '--script'],
    { cwd: path.join(__dirname, '..', '..'), encoding: 'utf8', shell: process.platform === 'win32' });
  const sentencias = sql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean);
  await bdPrueba.$transaction(async (tx) => {
    for (const s of sentencias) await tx.$executeRawUnsafe(s);
  }, { timeout: 120000 });
  console.log(`  Tablas creadas desde schema.prisma (${sentencias.length} sentencias).`);
}

// Ajusta la base de pruebas para que quede igual a la real
async function igualarEstructura(fReal) {
  const fPrueba = await firma(bdPrueba);
  const sentencias = [];

  // Columnas: valores por defecto y NULL / NOT NULL
  const colPrueba = new Map(fPrueba.columnas.map((c) => [`${c.t}.${c.c}`, c]));
  for (const c of fReal.columnas) {
    const p = colPrueba.get(`${c.t}.${c.c}`);
    if (!p) { sentencias.push(`-- FALTA COLUMNA ${c.t}.${c.c}`); continue; }
    if (p.tipo !== c.tipo || p.u !== c.u) sentencias.push(`ALTER TABLE ${ident(c.t)} ALTER COLUMN ${ident(c.c)} TYPE ${c.u === c.tipo ? c.tipo : c.u}`);
    if (p.def !== c.def) sentencias.push(c.def ? `ALTER TABLE ${ident(c.t)} ALTER COLUMN ${ident(c.c)} SET DEFAULT ${c.def}` : `ALTER TABLE ${ident(c.t)} ALTER COLUMN ${ident(c.c)} DROP DEFAULT`);
    if (p.nulo !== c.nulo) sentencias.push(`ALTER TABLE ${ident(c.t)} ALTER COLUMN ${ident(c.c)} ${c.nulo === 'NO' ? 'SET' : 'DROP'} NOT NULL`);
  }

  // Restricciones: quitar las que solo están en pruebas, agregar las que faltan
  const rReal = new Set(fReal.restricciones.map(clave.restricciones));
  const rPrueba = new Set(fPrueba.restricciones.map(clave.restricciones));
  for (const r of fPrueba.restricciones) if (!rReal.has(clave.restricciones(r)) && r.tipo !== 'p') sentencias.push(`ALTER TABLE ${tabla(r.t)} DROP CONSTRAINT ${ident(r.n)}`);
  // primero PK/UNIQUE/CHECK, después las FK (dependen de las únicas)
  const orden = { p: 0, u: 1, x: 1, c: 2, f: 3 };
  for (const r of [...fReal.restricciones].sort((a, b) => orden[a.tipo] - orden[b.tipo])) {
    if (!rPrueba.has(clave.restricciones(r)) && r.tipo !== 'p') sentencias.push(`ALTER TABLE ${tabla(r.t)} ADD CONSTRAINT ${ident(r.n)} ${r.def}`);
  }

  // Índices (los de restricciones ya se crean con ellas)
  const nombresRestr = new Set(fReal.restricciones.map((r) => r.n));
  const iReal = new Set(fReal.indices.map(clave.indices));
  const iPrueba = new Set(fPrueba.indices.map(clave.indices));
  const nombresRestrPrueba = new Set(fPrueba.restricciones.map((r) => r.n));
  for (const i of fPrueba.indices) if (!iReal.has(clave.indices(i)) && !nombresRestrPrueba.has(i.n)) sentencias.push(`DROP INDEX IF EXISTS ${ident(i.n)}`);
  for (const i of fReal.indices) if (!iPrueba.has(clave.indices(i)) && !nombresRestr.has(i.n)) sentencias.push(i.def.replace(/^CREATE (UNIQUE )?INDEX /, 'CREATE $1INDEX IF NOT EXISTS '));

  // RLS y permisos (como la real: RLS activo y sin acceso para anon/authenticated)
  for (const t of fReal.tablas) if (t.rls) sentencias.push(`ALTER TABLE ${ident(t.n)} ENABLE ROW LEVEL SECURITY`);
  sentencias.push('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated');
  sentencias.push('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated');
  sentencias.push('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated');

  const faltan = sentencias.filter((s) => s.startsWith('-- FALTA'));
  if (faltan.length) throw new Error(`La base de pruebas no tiene columnas de la real:\n${faltan.join('\n')}`);
  await bdPrueba.$transaction(async (tx) => {
    for (const s of sentencias) await tx.$executeRawUnsafe(s);
  }, { timeout: 120000 });
  console.log(`  Estructura igualada (${sentencias.length} sentencias: restricciones, índices, RLS y permisos).`);
}

// ── Catálogos ──────────────────────────────────────────────────────
const CATALOGOS = ['curso', 'materia', 'periodoTrimestral', 'configuracion', 'cargaCurricular', 'parametroCarga', 'jornadaCurso', 'correoEstado'];

async function copiarCatalogos() {
  const datos = await leerReal(async (tx) => {
    const r = {};
    for (const m of CATALOGOS) r[m] = await tx[m].findMany();
    return r;
  });
  datos.parametroCarga = datos.parametroCarga.map((p) => ({ ...p, actualizadoPorId: null }));
  // La carga curricular de la base real YA está en períodos por semana (desde el
  // 2026-12-12): se copia tal cual. Dividirla otra vez entre 4 la dejaba en un cuarto.
  // La base de pruebas recibe la consolidación de parametros_carga (020) DESPUÉS de la
  // carga curricular, para que su disparador no rechace la copia.
  datos.correoEstado = datos.correoEstado.map((c) => ({ ...c, suspendidoHasta: null, motivo: null }));
  for (const m of CATALOGOS) {
    const r = await bdPrueba[m].createMany({ data: datos[m], skipDuplicates: true });
    console.log(`  ${m}: ${datos[m].length} en la real · ${r.count} copiados ahora`);
  }
}

async function main() {
  console.log('Base de pruebas: verificada (no es la real).');
  const fReal = await leerReal((tx) => firma(tx));
  if (!SOLO_COMPARAR) {
    console.log('1) Tablas');
    await crearTablasBase();
    console.log('2) Restricciones, índices, RLS y permisos');
    await igualarEstructura(fReal);
  }
  console.log('3) Comparación con la base real');
  const dif = diferencias(fReal, await firma(bdPrueba));
  if (Object.keys(dif).length) {
    console.log(JSON.stringify(dif, null, 2));
    throw new Error('La estructura de la base de pruebas NO es igual a la real.');
  }
  console.log(`  ✔ Idénticas: ${fReal.tablas.length} tablas, ${fReal.columnas.length} columnas, ${fReal.restricciones.length} restricciones, ${fReal.indices.length} índices, ${fReal.enums.length} enums, RLS y permisos.`);
  if (!SOLO_COMPARAR) {
    console.log('4) Catálogos');
    await copiarCatalogos();
  }
}

main()
  .catch((e) => { console.error('\nError:', e.message); process.exitCode = 1; })
  .finally(async () => { await bdReal.$disconnect(); await bdPrueba.$disconnect(); });
