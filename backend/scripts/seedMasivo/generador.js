// ════════════════════════════════════════════════════════════════════
// Generador DETERMINISTA de datos ficticios de prueba (población masiva).
// No toca la base de datos: recibe los catálogos y devuelve el plan.
// La misma ejecución produce siempre los mismos datos (semilla fija), así el
// seeding es idempotente: al repetirlo no se generan registros distintos.
// TODOS los nombres son ficticios (combinaciones de nombres y apellidos comunes).
// ════════════════════════════════════════════════════════════════════
const { MAX_CASILLA } = require('../../src/services/calificacionService');

const SEMILLA = 'UE-LAPAZ-A-PRUEBAS-2026';
const DOMINIO = 'prueba-uelapaz-a.invalid'; // .invalid: dominio reservado, NINGÚN correo puede entregarse
const GESTION = 2026;

// ── Azar determinista ──────────────────────────────────────────────
function hash32(texto) {
  let h = 1779033703 ^ texto.length;
  for (let i = 0; i < texto.length; i++) {
    h = Math.imul(h ^ texto.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const generadorDe = (...partes) => mulberry32(hash32([SEMILLA, ...partes].join('|')));
// Un número en [0,1) que depende SOLO de las partes (no del orden de ejecución)
const azar = (...partes) => generadorDe(...partes)();
const elegir = (rnd, lista) => lista[Math.floor(rnd() * lista.length)];
const entre = (rnd, a, b) => a + Math.floor(rnd() * (b - a + 1));
function barajar(rnd, lista) {
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
// Normal aproximada (Box-Muller) con un generador dado
function normal(rnd, media = 0, desv = 1) {
  const u = Math.max(rnd(), 1e-9); const v = rnd();
  return media + desv * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ── Nombres ficticios ──────────────────────────────────────────────
const NOMBRES_F = ['María', 'Daniela', 'Andrea', 'Gabriela', 'Lucía', 'Valeria', 'Camila', 'Fernanda', 'Paola', 'Carla', 'Rocío',
  'Ximena', 'Mariela', 'Silvia', 'Patricia', 'Verónica', 'Jhoselin', 'Nayeli', 'Abigail', 'Brenda', 'Cinthia', 'Dayana', 'Evelyn',
  'Jimena', 'Karen', 'Leslie', 'Micaela', 'Noelia', 'Pamela', 'Ruth', 'Sofía', 'Tatiana', 'Vanesa', 'Wara', 'Yessica', 'Zulema',
  'Alejandra', 'Beatriz', 'Claudia', 'Elena', 'Fabiola', 'Gladys', 'Inés', 'Janeth', 'Lourdes', 'Magdalena', 'Norma', 'Olga',
  'Roxana', 'Sandra', 'Teresa', 'Ana', 'Cecilia', 'Diana', 'Erika', 'Isabel', 'Liliana', 'Milenka', 'Shirley', 'Mayra'];
const NOMBRES_M = ['Juan', 'Carlos', 'Luis', 'José', 'Miguel', 'Jorge', 'Diego', 'Mateo', 'Santiago', 'Alejandro', 'Fernando',
  'Rodrigo', 'Marco', 'Gustavo', 'Javier', 'Mauricio', 'Ricardo', 'Sergio', 'Álvaro', 'Brayan', 'Cristian', 'Daniel', 'Edwin',
  'Franz', 'Gonzalo', 'Hugo', 'Iván', 'Jhonny', 'Kevin', 'Limbert', 'Marcelo', 'Nelson', 'Óscar', 'Pablo', 'Ramiro', 'Rubén',
  'Samuel', 'Tomás', 'Vladimir', 'Wilmer', 'Ariel', 'Bruno', 'César', 'David', 'Eduardo', 'Freddy', 'Germán', 'Henry', 'Israel',
  'Joel', 'Leonardo', 'Mario', 'Nicolás', 'Omar', 'Raúl', 'René', 'Simón', 'Teodoro', 'Víctor', 'Adrián'];
const APELLIDOS = ['Mamani', 'Quispe', 'Condori', 'Choque', 'Flores', 'Gutiérrez', 'Rojas', 'Vargas', 'Mendoza', 'Pérez', 'López',
  'Fernández', 'Torrez', 'Huanca', 'Apaza', 'Ticona', 'Limachi', 'Callisaya', 'Chura', 'Poma', 'Copa', 'Yujra', 'Nina', 'Calle',
  'Alanoca', 'Laura', 'Aruquipa', 'Cruz', 'Rodríguez', 'García', 'Ramos', 'Castillo', 'Salazar', 'Morales', 'Ortiz', 'Aguilar',
  'Chávez', 'Villca', 'Coaquira', 'Machaca', 'Tarqui', 'Huarachi', 'Patzi', 'Cusi', 'Paco', 'Ríos', 'Medina', 'Gonzales',
  'Herrera', 'Silva', 'Vera', 'Arce', 'Montaño', 'Zeballos', 'Guzmán', 'Espinoza', 'Velasco', 'Soria', 'Céspedes', 'Romero',
  'Peñaloza', 'Murillo', 'Siñani', 'Quisbert', 'Layme', 'Marca', 'Colque', 'Huallpa', 'Mollinedo', 'Antezana', 'Saavedra',
  'Rivera', 'Cárdenas', 'Loza', 'Blanco', 'Paredes', 'Calderón', 'Suxo', 'Gemio', 'Mercado'];

const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ñ/gi, 'n');
const paraCorreo = (s) => sinTildes(s).toLowerCase().replace(/[^a-z]/g, '');

function crearGeneradorNombres() {
  const usados = new Set();
  const correos = new Set();
  return function nuevo(clave, prefijo) {
    const rnd = generadorDe('nombre', clave);
    for (let intento = 0; intento < 200; intento++) {
      const genero = rnd() < 0.5 ? 'FEMENINO' : 'MASCULINO';
      const lista = genero === 'FEMENINO' ? NOMBRES_F : NOMBRES_M;
      const n1 = elegir(rnd, lista);
      const n2 = rnd() < 0.35 ? elegir(rnd, lista) : null;
      const a1 = elegir(rnd, APELLIDOS);
      let a2 = elegir(rnd, APELLIDOS);
      if (a2 === a1) a2 = elegir(rnd, APELLIDOS);
      if (n2 === n1) continue;
      const nombre = [n1, n2, a1, a2].filter(Boolean).join(' ');
      if (usados.has(nombre)) continue;
      usados.add(nombre);
      let base = `${prefijo}.${paraCorreo(n1)}.${paraCorreo(a1)}`;
      let email = `${base}@${DOMINIO}`;
      for (let k = 2; correos.has(email); k++) email = `${base}${k}@${DOMINIO}`;
      correos.add(email);
      return { nombre, genero, email };
    }
    throw new Error('No se pudo generar un nombre único');
  };
}

// ── Materias: código corto por nombre (tolerante a tildes y mayúsculas) ──
const CODIGOS = [
  ['matem', 'MAT'], ['comunic', 'COM'], ['sociales', 'SOC'], ['biolog', 'BIO'], ['fisica', 'FIS'], ['quimic', 'QUI'],
  ['tecnica', 'TEC'], ['artes', 'ART'], ['fisica y deporte', 'EFD'], ['music', 'MUS'], ['filosof', 'FIL'], ['ingles', 'ING'], ['valores', 'VAL'],
];
function codigoDe(nombre) {
  const n = sinTildes(nombre).toLowerCase();
  if (n.includes('educacion fisica')) return 'EFD';
  for (const [trozo, c] of CODIGOS) if (n.includes(trozo)) return c;
  throw new Error(`Materia sin código conocido: ${nombre}`);
}

// Conjuntos de materias por docente (1 a 5 materias distintas), por afinidad de áreas
const PLANTILLAS = {
  1: [['MAT'], ['MAT'], ['MAT'], ['MAT'], ['COM'], ['COM'], ['COM'], ['SOC'], ['SOC'], ['SOC'], ['BIO'], ['BIO'], ['BIO'],
    ['FIS'], ['QUI'], ['ING'], ['ING'], ['EFD'], ['EFD'], ['ART'], ['MUS'], ['VAL']],
  2: [['MAT', 'FIS'], ['MAT', 'FIS'], ['MAT', 'TEC'], ['BIO', 'QUI'], ['BIO', 'QUI'], ['FIS', 'QUI'], ['COM', 'FIL'], ['COM', 'FIL'],
    ['COM', 'ING'], ['SOC', 'VAL'], ['SOC', 'VAL'], ['SOC', 'FIL'], ['ART', 'MUS'], ['ART', 'MUS'], ['EFD', 'MUS'], ['ING', 'VAL'],
    ['BIO', 'MAT'], ['COM', 'SOC']],
  3: [['BIO', 'QUI', 'FIS'], ['BIO', 'QUI', 'FIS'], ['MAT', 'FIS', 'TEC'], ['MAT', 'FIS', 'TEC'], ['COM', 'SOC', 'FIL'], ['COM', 'SOC', 'FIL'],
    ['VAL', 'FIL', 'SOC'], ['VAL', 'FIL', 'SOC'], ['ART', 'MUS', 'TEC'], ['ART', 'MUS', 'TEC'], ['ING', 'COM', 'VAL'], ['EFD', 'ART', 'MUS'],
    ['SOC', 'COM', 'ING'], ['BIO', 'MAT', 'QUI']],
  4: [['VAL', 'FIL', 'SOC', 'COM'], ['VAL', 'FIL', 'SOC', 'COM'], ['ART', 'MUS', 'EFD', 'TEC'], ['ART', 'MUS', 'EFD', 'TEC'],
    ['BIO', 'QUI', 'FIS', 'MAT'], ['BIO', 'QUI', 'FIS', 'MAT'], ['ING', 'COM', 'FIL', 'VAL'], ['MAT', 'FIS', 'QUI', 'TEC'], ['SOC', 'FIL', 'ART', 'MUS']],
  5: [['VAL', 'FIL', 'ART', 'MUS', 'ING'], ['VAL', 'FIL', 'ART', 'MUS', 'ING'], ['ART', 'MUS', 'EFD', 'TEC', 'VAL'], ['ART', 'MUS', 'EFD', 'TEC', 'VAL'],
    ['SOC', 'FIL', 'VAL', 'COM', 'ING'], ['SOC', 'FIL', 'VAL', 'COM', 'ING'], ['BIO', 'QUI', 'FIS', 'MAT', 'TEC']],
};

/**
 * Docentes y asignaciones (materia × curso).
 * catalogos: { materias:[{id,nombre,niveles}], cursos:[{id,nivel,paralelo}], curricular: Map(`${materiaId}:${nivel}` → per/sem) }
 */
// Toma 'cantidad' plantillas repartidas a lo largo de la lista (mantiene la variedad de áreas)
const repartidas = (lista, cantidad) => Array.from({ length: Math.min(cantidad, lista.length) }, (_, i) => lista[Math.floor((i * lista.length) / Math.min(cantidad, lista.length))]);

function planDocentes({ materias, cursos, curricular, docentesPorMaterias = { 1: 22, 2: 18, 3: 14, 4: 9, 5: 7 }, paresTomados = new Set() }, nombreNuevo) {
  const porCodigo = new Map(materias.map((m) => [codigoDe(m.nombre), m]));
  const docentes = [];
  let n = 0;
  for (const k of [1, 2, 3, 4, 5]) {
    for (const plantilla of repartidas(PLANTILLAS[k], docentesPorMaterias[k] || 0)) {
      n += 1;
      const clave = `D${String(n).padStart(2, '0')}`;
      const materiasIds = plantilla.map((c) => {
        const m = porCodigo.get(c);
        if (!m) throw new Error(`No existe la materia ${c} en el sistema`);
        return m.id;
      });
      docentes.push({ clave, ...nombreNuevo(clave, 'doc'), materiasIds, cantidadMaterias: k, carga: 0, pares: [] });
    }
  }

  // Pares materia × curso (solo grados habilitados) con sus períodos por semana
  const pares = [];
  for (const c of cursos) {
    for (const m of materias) {
      if (!m.niveles.includes(c.nivel)) continue;
      const p = curricular.get(`${m.id}:${c.nivel}`) ?? m.cargaHoraria;
      if (!(p > 0) || paresTomados.has(`${m.id}:${c.id}`)) continue; // ya asignada en el sistema: no se duplica
      pares.push({ clave: `${m.id}:${c.id}`, materiaId: m.id, cursoId: c.id, nivel: c.nivel, paralelo: c.paralelo, periodos: p });
    }
  }
  const rnd = generadorDe('asignacion');
  const libres = new Map(pares.map((p) => [p.clave, p]));
  const asignar = (d, p) => { p.docenteClave = d.clave; d.carga += p.periodos; d.pares.push(p); libres.delete(p.clave); };

  // 1) Cada docente recibe al menos un curso de CADA una de sus materias
  for (const d of barajar(rnd, docentes).sort((a, b) => b.cantidadMaterias - a.cantidadMaterias)) {
    for (const materiaId of d.materiasIds) {
      const opciones = [...libres.values()].filter((p) => p.materiaId === materiaId);
      if (!opciones.length) throw new Error('Hay más docentes que cursos para una materia');
      // Preferir el grado donde ya enseña (continuidad)
      const niveles = new Set(d.pares.map((p) => p.nivel));
      const pref = opciones.filter((p) => niveles.has(p.nivel));
      asignar(d, elegir(rnd, pref.length ? pref : opciones));
    }
  }
  // 2) El resto, al docente de esa materia con menos carga (con preferencia por el mismo grado)
  const resto = barajar(rnd, [...libres.values()]).sort((a, b) => b.periodos - a.periodos);
  for (const p of resto) {
    const candidatos = docentes.filter((d) => d.materiasIds.includes(p.materiaId));
    candidatos.sort((a, b) => {
      const ca = a.carga - (a.pares.some((x) => x.nivel === p.nivel && x.materiaId === p.materiaId) ? 3 : 0);
      const cb = b.carga - (b.pares.some((x) => x.nivel === p.nivel && x.materiaId === p.materiaId) ? 3 : 0);
      return ca - cb;
    });
    asignar(candidatos[0], p);
  }
  return { docentes, asignaciones: pares };
}

// ── Horario: bloques de 2 períodos (1-2, 3-4, 5-6, 7-8) y de 1, sin cruces ──
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];

function piezas(periodos) {
  const r = [];
  let p = periodos;
  while (p >= 2) { r.push(2); p -= 2; }
  if (p === 1) r.push(1);
  return r;
}

/**
 * asignaciones: [{clave, cursoId, docenteClave, periodos}] · jornadas: Map(`${cursoId}:${dia}` → último período)
 * Devuelve { bloques:[{asignacion, dia, periodoInicio, cantidad}], pendientes:[{asignacion, periodos}] }
 */
// ocupadas: Map(cursoId → Set('Lunes:3')) con los períodos que ya usan otras asignaciones del curso
function planHorario(asignaciones, jornadas = new Map(), ocupadas = new Map()) {
  let mejor = null;
  for (let intento = 0; intento < 40; intento++) {
    const r = intentarHorario(asignaciones, jornadas, generadorDe('horario', intento), ocupadas);
    if (!mejor || r.pendientes.length < mejor.pendientes.length) mejor = r;
    if (!r.pendientes.length) break;
  }
  return mejor;
}

function intentarHorario(asignaciones, jornadas, rnd, ocupadas = new Map()) {
  // Rejilla por curso: 5 días × 8 períodos (celda = día*8 + período-1); null = libre
  const P = 8;
  const ultimo = (cursoId, d) => jornadas.get(`${cursoId}:${DIAS[d]}`) ?? P;
  const rejilla = new Map();
  for (const a of asignaciones) if (!rejilla.has(a.cursoId)) rejilla.set(a.cursoId, Array(DIAS.length * P).fill(null));
  const valida = (cursoId, celda) => (celda % P) + 1 <= ultimo(cursoId, Math.floor(celda / P))
    && !ocupadas.get(cursoId)?.has(`${DIAS[Math.floor(celda / P)]}:${(celda % P) + 1}`);
  const ocupDoc = new Map(); // `${docente}:${celda}` → cantidad de clases a esa hora
  const sumar = (a, celda, v) => { const k = `${a.docenteClave}:${celda}`; ocupDoc.set(k, (ocupDoc.get(k) || 0) + v); };
  const choques = (a, celda) => (ocupDoc.get(`${a.docenteClave}:${celda}`) || 0);

  // 1) Voraz: bloques dobles (1-2, 3-4, 5-6, 7-8) de los docentes con más carga, luego simples
  const cargaDoc = new Map();
  for (const a of asignaciones) cargaDoc.set(a.docenteClave, (cargaDoc.get(a.docenteClave) || 0) + a.periodos);
  const trozos = [];
  for (const a of asignaciones) for (const cant of piezas(a.periodos)) trozos.push({ a, cant, orden: rnd() });
  trozos.sort((x, y) => (y.cant - x.cant) || (cargaDoc.get(y.a.docenteClave) - cargaDoc.get(x.a.docenteClave)) || (x.orden - y.orden));
  const diasDe = new Map();
  const sinLugar = [];
  for (const t of trozos) {
    const g = rejilla.get(t.a.cursoId);
    const opciones = [];
    for (let d = 0; d < DIAS.length; d++) {
      for (let p = 0; p < P; p += (t.cant === 2 ? 2 : 1)) {
        const celdas = Array.from({ length: t.cant }, (_, i) => d * P + p + i);
        if (celdas.every((c) => (c % P) >= p && valida(t.a.cursoId, c) && g[c] === null && choques(t.a, c) === 0)) opciones.push({ d, celdas });
      }
    }
    if (!opciones.length) { for (let i = 0; i < t.cant; i++) sinLugar.push(t.a); continue; }
    const usados = diasDe.get(t.a.clave) || new Set();
    const nuevas = opciones.filter((o) => !usados.has(o.d));
    const o = elegir(rnd, nuevas.length ? nuevas : opciones);
    for (const c of o.celdas) { g[c] = t.a; sumar(t.a, c, 1); }
    usados.add(o.d); diasDe.set(t.a.clave, usados);
  }

  // 2) Lo que no entró va a celdas libres del curso (aunque el docente choque) …
  for (const a of sinLugar) {
    const g = rejilla.get(a.cursoId);
    const libres = g.map((x, c) => (x === null && valida(a.cursoId, c) ? c : -1)).filter((c) => c >= 0);
    if (!libres.length) continue; // el curso no tiene más espacio: queda pendiente
    const c = elegir(rnd, libres); g[c] = a; sumar(a, c, 1);
  }
  // … y 3) se reparan los choques intercambiando celdas dentro del mismo curso (mínimos conflictos)
  const costoEn = (a, c) => (a ? Math.max(0, choques(a, c) - 1) : 0);
  for (let iter = 0; iter < 200000; iter++) {
    const enChoque = [];
    for (const [cursoId, g] of rejilla) g.forEach((a, c) => { if (a && choques(a, c) > 1) enChoque.push({ cursoId, c }); });
    if (!enChoque.length) break;
    const { cursoId, c } = elegir(rnd, enChoque);
    const g = rejilla.get(cursoId);
    const a = g[c];
    let mejores = []; let mejorDelta = Infinity;
    for (let c2 = 0; c2 < g.length; c2++) {
      if (c2 === c || !valida(cursoId, c2)) continue;
      const b = g[c2];
      const antes = costoEn(a, c) + costoEn(b, c2);
      sumar(a, c, -1); if (b) sumar(b, c2, -1);
      sumar(a, c2, 1); if (b) sumar(b, c, 1);
      const despues = Math.max(0, choques(a, c2) - 1) + (b ? Math.max(0, choques(b, c) - 1) : 0);
      sumar(a, c2, -1); if (b) sumar(b, c, -1);
      sumar(a, c, 1); if (b) sumar(b, c2, 1);
      const delta = despues - antes;
      if (delta < mejorDelta) { mejorDelta = delta; mejores = [c2]; } else if (delta === mejorDelta) mejores.push(c2);
    }
    if (!mejores.length || (mejorDelta > 0 && rnd() > 0.1)) continue;
    const c2 = elegir(rnd, mejores);
    const b = g[c2];
    sumar(a, c, -1); if (b) sumar(b, c2, -1);
    g[c2] = a; g[c] = b;
    sumar(a, c2, 1); if (b) sumar(b, c, 1);
  }

  // 4) Rejilla → bloques (períodos seguidos de la misma asignación, máximo 4)
  const bloques = [];
  const pendientes = [];
  const colocados = new Map();
  for (const g of rejilla.values()) {
    for (let d = 0; d < DIAS.length; d++) {
      let actual = null;
      for (let p = 0; p < P; p++) {
        const a = g[d * P + p];
        // Un bloque nunca cruza el recreo (entre el 4.º y el 5.º período), como valida el sistema
        if (a && actual && actual.asignacion === a && actual.cantidad < 4 && p !== 4) actual.cantidad += 1;
        else if (a) { actual = { asignacion: a, dia: DIAS[d], periodoInicio: p + 1, cantidad: 1 }; bloques.push(actual); } else actual = null;
        if (a) colocados.set(a.clave, (colocados.get(a.clave) || 0) + 1);
      }
    }
  }
  let conflictos = 0;
  for (const v of ocupDoc.values()) if (v > 1) conflictos += v - 1;
  for (const a of asignaciones) {
    const faltan = a.periodos - (colocados.get(a.clave) || 0);
    if (faltan > 0) pendientes.push({ asignacion: a, periodos: faltan });
  }
  // Un choque de docente que no se pudo reparar invalida el intento
  if (conflictos) pendientes.push(...Array(conflictos).fill({ asignacion: null, periodos: 1, choque: true }));
  return { bloques, pendientes };
}


// ── Estudiantes y perfiles ─────────────────────────────────────────
// Rendimiento: base (% logrado), tendencia por trimestre y dispersión
const PERFILES = {
  SOBRESALIENTE: { cantidad: 50, base: [88, 96], tendencia: [0, 0, 0], ruido: 5, asistencia: ['REGULAR'] },
  BUENO: { cantidad: 110, base: [74, 85], tendencia: [0, 1, 1], ruido: 7, asistencia: ['REGULAR', 'REGULAR', 'REGULAR', 'FRECUENTES'] },
  ESTABLE: { cantidad: 60, base: [66, 76], tendencia: [0, 0, 0], ruido: 3, asistencia: ['REGULAR'] },
  REGULAR: { cantidad: 100, base: [60, 70], tendencia: [0, -1, 1], ruido: 8, asistencia: ['REGULAR', 'REGULAR', 'REGULAR', 'FRECUENTES'] },
  AL_LIMITE: { cantidad: 50, base: [53, 59], tendencia: [0, 0, 0], ruido: 7, asistencia: ['REGULAR', 'FRECUENTES'] },
  REPRUEBA_UNA: { cantidad: 50, base: [62, 72], tendencia: [0, 0, 0], ruido: 7, debiles: [1, 1], asistencia: ['REGULAR', 'REGULAR', 'FRECUENTES'] },
  REPRUEBA_VARIAS: { cantidad: 35, base: [46, 56], tendencia: [0, -2, -3], ruido: 8, debiles: [3, 5], asistencia: ['FRECUENTES', 'CRITICA', 'CRITICA', 'REGULAR'] },
  MEJORA: { cantidad: 25, base: [50, 56], tendencia: [0, 11, 22], ruido: 6, asistencia: ['MEJORA'] },
  EMPEORA: { cantidad: 20, base: [78, 84], tendencia: [0, -13, -27], ruido: 6, asistencia: ['EMPEORA'] },
};
const TOTAL_ESTUDIANTES = Object.values(PERFILES).reduce((s, p) => s + p.cantidad, 0); // 500

// Probabilidad de F (falta), A (atraso) y L (licencia) por clase; el resto, P
const ASISTENCIA = {
  REGULAR: { F: 0.015, A: 0.02, L: 0.015 },
  FRECUENTES: { F: 0.09, A: 0.05, L: 0.03 },
  CRITICA: { F: 0.26, A: 0.06, L: 0.03 },
};
function tasaAsistencia(perfilAsistencia, trimestre) {
  if (perfilAsistencia === 'MEJORA') return ASISTENCIA[['FRECUENTES', 'REGULAR', 'REGULAR'][trimestre - 1]];
  if (perfilAsistencia === 'EMPEORA') return ASISTENCIA[['REGULAR', 'FRECUENTES', 'CRITICA'][trimestre - 1]];
  return ASISTENCIA[perfilAsistencia];
}

function cantidadesPorPerfil(total) {
  const claves = Object.keys(PERFILES);
  const exactas = claves.map((k) => (PERFILES[k].cantidad * total) / TOTAL_ESTUDIANTES);
  const base = exactas.map(Math.floor);
  let resto = total - base.reduce((a, b) => a + b, 0);
  const orden = exactas.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of orden) { if (resto <= 0) break; base[i] += 1; resto -= 1; }
  return Object.fromEntries(claves.map((k, i) => [k, base[i]]));
}

function planEstudiantes(cursos, materias, nombreNuevo, total = TOTAL_ESTUDIANTES) {
  const ordenados = [...cursos].sort((a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo));
  // Perfiles repartidos de forma pareja entre todos los cursos
  const rnd = generadorDe('perfiles');
  const bolsa = barajar(rnd, Object.entries(cantidadesPorPerfil(total)).flatMap(([k, c]) => Array(c).fill(k)));
  const estudiantes = [];
  for (let i = 0; i < total; i++) {
    const curso = ordenados[i % ordenados.length];
    const clave = `E${String(i + 1).padStart(3, '0')}`;
    const perfil = bolsa[i];
    const r = generadorDe('estudiante', clave);
    const p = PERFILES[perfil];
    const habilitadas = materias.filter((m) => m.niveles.includes(curso.nivel)).map((m) => m.id);
    const debiles = p.debiles ? barajar(r, habilitadas).slice(0, entre(r, p.debiles[0], p.debiles[1])) : [];
    const persona = nombreNuevo(clave, 'est');
    estudiantes.push({
      clave, ...persona, cursoId: curso.id, nivel: curso.nivel, perfil,
      base: entre(r, p.base[0], p.base[1]),
      asistencia: elegir(r, p.asistencia),
      debiles,
      emailTutor: `tutor.${persona.email.split('@')[0].replace(/^est\./, '')}@${DOMINIO}`,
    });
  }
  return estudiantes;
}

// ── Casillas por materia y trimestre ───────────────────────────────
const NOMBRES_SER = ['Responsabilidad', 'Respeto', 'Puntualidad', 'Participación', 'Disciplina', 'Compañerismo', 'Honestidad', 'Solidaridad', 'Orden y limpieza'];
const NOMBRES_SABER = ['Evaluación escrita', 'Examen trimestral', 'Prueba oral', 'Cuestionario', 'Control de lectura', 'Evaluación diagnóstica', 'Prueba práctica'];
const NOMBRES_HACER_COMUN = ['Práctica', 'Tarea', 'Trabajo grupal', 'Exposición', 'Proyecto', 'Cuaderno de trabajo', 'Investigación', 'Informe'];
const NOMBRES_HACER = {
  BIO: ['Laboratorio', 'Maqueta', 'Informe de laboratorio'], FIS: ['Laboratorio', 'Resolución de problemas'], QUI: ['Laboratorio', 'Informe de laboratorio'],
  MAT: ['Resolución de ejercicios', 'Práctica de ejercicios'], COM: ['Producción de textos', 'Lectura comprensiva', 'Debate'],
  ING: ['Diálogo', 'Listening', 'Vocabulario'], EFD: ['Circuito de resistencia', 'Fundamentos de vóley', 'Fundamentos de básquet'],
  MUS: ['Ejecución instrumental', 'Canto coral'], ART: ['Lámina', 'Dibujo técnico', 'Pintura'], TEC: ['Taller', 'Producto tecnológico'],
  SOC: ['Línea de tiempo', 'Mapa conceptual'], FIL: ['Ensayo', 'Debate'], VAL: ['Reflexión escrita', 'Proyecto sociocomunitario'],
};

function nombresUnicos(lista, cantidad, rnd) {
  const base = barajar(rnd, lista);
  const elegidos = Array.from({ length: cantidad }, (_, i) => base[i % base.length]);
  const total = {};
  for (const n of elegidos) total[n] = (total[n] || 0) + 1;
  // Un nombre que se repite se numera en todas sus apariciones: «Práctica 1», «Práctica 2»…
  const visto = {};
  return elegidos.map((n) => {
    if (total[n] === 1) return n;
    visto[n] = (visto[n] || 0) + 1;
    return `${n} ${visto[n]}`;
  });
}

// Cada docente tiene su estilo; varía un poco entre trimestres
function planCasillas({ docenteClave, materiaCodigo, asignacionClave, trimestre }) {
  const estilo = generadorDe('estilo', docenteClave);
  // Límites del registro oficial .xlsm: SER 3 + asistencia, SABER 10, HACER 13 (registroExcelService)
  const ser = entre(estilo, 2, 4); const saber = entre(estilo, 2, 6); const hacer = entre(estilo, 2, 10);
  const r = generadorDe('casillas', asignacionClave, trimestre);
  const ajustar = (n, min, max) => Math.min(max, Math.max(min, n + entre(r, -1, 1)));
  const cant = { SER: ajustar(ser, 2, 4), SABER: ajustar(saber, 2, 6), HACER: ajustar(hacer, 2, 10) };
  const casillas = [{ dimension: 'SER', orden: 1, nombre: 'Asistencia', esAsistencia: true }];
  nombresUnicos(NOMBRES_SER, cant.SER - 1, r).forEach((nombre, i) => casillas.push({ dimension: 'SER', orden: i + 2, nombre, esAsistencia: false }));
  nombresUnicos(NOMBRES_SABER, cant.SABER, r).forEach((nombre, i) => casillas.push({ dimension: 'SABER', orden: i + 1, nombre, esAsistencia: false }));
  nombresUnicos([...NOMBRES_HACER_COMUN, ...(NOMBRES_HACER[materiaCodigo] || [])], cant.HACER, r)
    .forEach((nombre, i) => casillas.push({ dimension: 'HACER', orden: i + 1, nombre, esAsistencia: false }));
  return casillas;
}

// % esperado del estudiante en una materia y trimestre (antes del ruido de cada casilla)
function porcentajeEsperado(est, materiaId, trimestre) {
  const p = PERFILES[est.perfil];
  const r = generadorDe('afinidad', est.clave, materiaId);
  let v = est.base + p.tendencia[trimestre - 1] + normal(r, 0, 4);
  if (est.debiles.includes(materiaId)) v = Math.min(v - entre(r, 18, 26), 44);
  return Math.max(5, Math.min(100, v));
}

function calificacion(est, materiaId, trimestre, casilla, casillaClave) {
  const r = generadorDe('nota', est.clave, casillaClave);
  const esperado = porcentajeEsperado(est, materiaId, trimestre);
  // NP: actividad no presentada (más frecuente en perfiles bajos)
  const probNP = esperado < 55 ? 0.07 : esperado < 70 ? 0.02 : 0.004;
  if (casilla.dimension !== 'SER' && r() < probNP) return { valor: 0, noPresentado: true };
  const pct = Math.max(0, Math.min(100, normal(r, esperado, PERFILES[est.perfil].ruido)));
  return { valor: Math.round((pct * MAX_CASILLA[casilla.dimension]) / 100), noPresentado: false };
}

function autoevaluacion(est, trimestre) {
  const r = generadorDe('auto', est.clave, trimestre);
  const pct = porcentajeEsperado(est, 'general', trimestre);
  const base = pct >= 85 ? 5 : pct >= 70 ? 4 : pct >= 55 ? 4 : 3;
  return Math.max(2, Math.min(5, base + (r() < 0.15 ? -1 : 0)));
}

// ── Asistencia ─────────────────────────────────────────────────────
// Feriados nacionales 2026 en días hábiles: no hay clases ni registros
const FERIADOS_2026 = new Set(['2026-02-16', '2026-02-17', '2026-04-03', '2026-05-01', '2026-06-04', '2026-08-06', '2026-11-02']);
const NOMBRE_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// Fechas (AAAA-MM-DD) de clase de una asignación: días de su horario, dentro de los trimestres y hasta hoy
function fechasDeClase(diasHorario, periodos, hoyISO) {
  const dias = new Set(diasHorario);
  const out = [];
  for (const p of periodos) {
    const fin = p.fin < hoyISO ? p.fin : hoyISO;
    for (let d = new Date(`${p.inicio}T12:00:00Z`); d.toISOString().slice(0, 10) <= fin; d.setUTCDate(d.getUTCDate() + 1)) {
      const iso = d.toISOString().slice(0, 10);
      if (!dias.has(NOMBRE_DIA[d.getUTCDay()]) || FERIADOS_2026.has(iso)) continue;
      out.push({ fecha: iso, trimestre: p.trimestre });
    }
  }
  return out;
}

function estadoAsistencia(est, asignacionClave, fecha, trimestre) {
  const t = tasaAsistencia(est.asistencia, trimestre);
  const x = azar('asis', est.clave, asignacionClave, fecha);
  if (x < t.F) return 'AUSENTE';
  if (x < t.F + t.A) return 'ATRASO';
  if (x < t.F + t.A + t.L) return 'JUSTIFICADO';
  return 'PRESENTE';
}

module.exports = {
  SEMILLA, DOMINIO, GESTION, PERFILES, TOTAL_ESTUDIANTES, DIAS, cantidadesPorPerfil,
  azar, generadorDe, crearGeneradorNombres, codigoDe,
  planDocentes, planHorario, planEstudiantes, planCasillas, calificacion, autoevaluacion,
  fechasDeClase, estadoAsistencia, paraCorreo,
};
