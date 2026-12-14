const fs = require('fs');
const path = require('path');
const prisma = require('../lib/prisma');
const { leerZip, escribirZip } = require('../lib/zip');
const { Hoja, numeroAColumna, columnaANumero, escaparXml, leerCadenasCompartidas } = require('../lib/hojaXlsx');
const { Libro, calcularLibro, hojasDelLibro } = require('../lib/formulasXlsx');
const { cargarContexto, calcularDesdeContexto, DIMENSIONES } = require('./calificacionService');
const { rangoDeTrimestre } = require('./periodoService');
const { esDiaHabil } = require('../lib/fechasLectivas');

// ════════════════════════════════════════════════════════════════════
// Exportación del REGISTRO OFICIAL (.xlsm) de una materia, con el formato del
// registro pedagógico de la institución ("6to B sociales.xlsm"): carátula,
// filiación, cuadros estadísticos, asistencia, registro y boletín de cada
// trimestre y centralizador anual. La plantilla (plantillas/registro_oficial.xlsm)
// no tiene datos personales; se crea con scripts/crearPlantillaRegistro.js.
//
// Las notas se escriben casilla por casilla y los promedios quedan como fórmulas
// de Excel que siguen las reglas del sistema: una dimensión con alguna casilla
// vacía queda pendiente ("") y el total solo se calcula con las cuatro completas.
// ════════════════════════════════════════════════════════════════════

const RUTA_PLANTILLA = path.join(__dirname, '..', '..', 'plantillas', 'registro_oficial.xlsm');
const TIPO_MIME = 'application/vnd.ms-excel.sheet.macroEnabled.12';

// Archivo de cada hoja dentro de la plantilla
const HOJAS = {
  CARATULA: 'sheet1',
  FILIACION: 'sheet2',
  CENTRAL: 'sheet8',
  1: { ASIST: 'sheet5', REG: 'sheet6', BOLT: 'sheet7' },
  2: { ASIST: 'sheet9', REG: 'sheet10', BOLT: 'sheet11' },
  3: { ASIST: 'sheet12', REG: 'sheet13', BOLT: 'sheet14' },
};

// Primera fila de estudiantes en cada hoja (fila del estudiante N.º 1)
const FILA = { FILIACION: 7, ASIST: 10, REG: 9, BOLT: 12, CENTRAL: 12 };
const MAX_ESTUDIANTES = 35;

// Columnas de casillas en la hoja de registro (la D es la asistencia de SER)
const COLUMNAS = {
  SER: { primera: 'E', ultima: 'G' },
  SABER: { primera: 'I', ultima: 'R' },
  HACER: { primera: 'T', ultima: 'AF' },
};
const capacidad = (dim) => columnaANumero(COLUMNAS[dim].ultima) - columnaANumero(COLUMNAS[dim].primera) + 1;

// Hoja de asistencia: fechas de la E a la AS; conteos en AT (F), AU (A), AV (L), AW (P)
const PRIMERA_FECHA = 'E';
const MAX_FECHAS = columnaANumero('AS') - columnaANumero(PRIMERA_FECHA) + 1;
const CODIGO_ASISTENCIA = { PRESENTE: 'P', AUSENTE: 'F', ATRASO: 'A', JUSTIFICADO: 'L' };
const DIA_SEMANA = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const ANIO_ESCOLARIDAD = ['1ro.', '2do.', '3ro.', '4to.', '5to.', '6to.'];

class ErrorRegistro extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

let plantillaEnMemoria = null;
const leerPlantilla = () => {
  if (!plantillaEnMemoria) plantillaEnMemoria = fs.readFileSync(RUTA_PLANTILLA);
  return plantillaEnMemoria;
};

const col = (letra, desplazamiento) => numeroAColumna(columnaANumero(letra) + desplazamiento);

// Número de serie de Excel para una fecha 'AAAA-MM-DD'
const serieExcel = (fechaISO) => {
  const [a, m, d] = fechaISO.split('-').map(Number);
  return Date.UTC(a, m - 1, d) / 86400000 + 25569;
};
const diaDeSemana = (fechaISO) => DIA_SEMANA[new Date(`${fechaISO}T12:00:00Z`).getUTCDay()];

// ── Validación ──────────────────────────────────────────────────────
function validarLimites(datos) {
  if (datos.estudiantes.length > MAX_ESTUDIANTES) {
    throw new ErrorRegistro(422, `El registro oficial tiene espacio para ${MAX_ESTUDIANTES} estudiantes y este curso tiene ${datos.estudiantes.length}.`);
  }
  for (const [t, tri] of Object.entries(datos.trimestres)) {
    for (const dim of DIMENSIONES) {
      const usadas = tri.casillas[dim].length;
      if (usadas > capacidad(dim)) {
        const extra = dim === 'SER' ? ' (además de la asistencia)' : '';
        throw new ErrorRegistro(422, `El registro oficial admite hasta ${capacidad(dim)} casillas de ${dim}${extra} y el trimestre ${t} tiene ${usadas}. Quite las casillas que no use para exportar.`);
      }
    }
  }
}

// ── Escritura de cada hoja ──────────────────────────────────────────
function llenarCaratula(hoja, inst) {
  hoja.poner('H19', inst.director || '');
  hoja.poner('H20', inst.docente || '');
  hoja.poner('H21', inst.area || '');
  hoja.poner('H22', inst.anio || '');
  hoja.poner('H23', inst.paralelo || '');
  hoja.poner('H24', inst.gestion);
}

function llenarRegistro(hoja, tri, estudiantes) {
  // Fila 8: nombre de cada casilla (la D ya dice ASISTENCIA)
  for (const dim of DIMENSIONES) {
    tri.casillas[dim].forEach((c, i) => hoja.poner(`${col(COLUMNAS[dim].primera, i)}8`, c.nombre || ''));
  }
  if (!tri.iniciado) return; // trimestre sin evaluación: quedan las fórmulas de la plantilla

  estudiantes.forEach((est, i) => {
    const r = FILA.REG + i;
    const fila = tri.filas.get(est.id);
    if (!fila) return;
    if (fila.asistencia !== null) hoja.poner(`D${r}`, fila.asistencia);

    const rangos = {};
    for (const dim of DIMENSIONES) {
      const lista = tri.casillas[dim];
      lista.forEach((c, k) => {
        const valor = fila.valores.get(c.id);
        if (Number.isInteger(valor)) hoja.poner(`${col(COLUMNAS[dim].primera, k)}${r}`, valor);
      });
      // SER incluye la casilla de asistencia (D) solo si el estudiante tiene listas
      let primera = COLUMNAS[dim].primera;
      let cantidad = lista.length;
      if (dim === 'SER' && fila.asistencia !== null) { primera = 'D'; cantidad += 1; }
      rangos[dim] = cantidad ? { rango: `${primera}${r}:${col(primera, cantidad - 1)}${r}`, cantidad } : null;
    }
    if (fila.autoevaluacion !== null) hoja.poner(`AH${r}`, fila.autoevaluacion);

    // Promedio de cada dimensión: pendiente ("") si le falta alguna casilla
    const promedio = (info) => (info
      ? { formula: `IF(COUNT(${info.rango})<${info.cantidad},"",ROUND(AVERAGE(${info.rango}),0))` }
      : { formula: '""' });
    hoja.poner(`H${r}`, promedio(rangos.SER));
    hoja.poner(`S${r}`, promedio(rangos.SABER));
    hoja.poner(`AG${r}`, promedio(rangos.HACER));
    hoja.poner(`AI${r}`, { formula: `IF(COUNT(H${r},S${r},AG${r},AH${r})<4,"",SUM(H${r},S${r},AG${r},AH${r}))` });
    hoja.poner(`AJ${r}`, { formula: `IF(AI${r}="","PENDIENTE",IF(AI${r}>84,"DP",IF(AI${r}>68,"DO",IF(AI${r}>50,"DA",IF(AI${r}>30,"ED","")))))` });
  });
}

function llenarBoletin(hoja, tri, estudiantes) {
  if (!tri.iniciado) return;
  estudiantes.forEach((est, i) => {
    const r = FILA.BOLT + i;
    hoja.poner(`H${r}`, { formula: `IF(COUNT(D${r}:G${r})<4,"",SUM(D${r}:G${r}))` });
  });
}

function llenarAsistencia(hoja, tri, estudiantes) {
  const fechas = tri.fechas.slice(0, MAX_FECHAS);
  fechas.forEach((f, i) => {
    hoja.poner(`${col(PRIMERA_FECHA, i)}7`, serieExcel(f));
    hoja.poner(`${col(PRIMERA_FECHA, i)}8`, diaDeSemana(f));
  });
  const recortado = tri.fechas.length > MAX_FECHAS;
  if (recortado) {
    hoja.poner('A3', `Se muestran las primeras ${MAX_FECHAS} de ${tri.fechas.length} fechas; los totales (F, A, L, P) incluyen todas.`);
  }
  estudiantes.forEach((est, i) => {
    const r = FILA.ASIST + i;
    const marcas = tri.asistencia.get(est.id) || new Map();
    fechas.forEach((f, k) => {
      if (marcas.has(f)) hoja.poner(`${col(PRIMERA_FECHA, k)}${r}`, marcas.get(f));
    });
    if (recortado) {
      const cuenta = (codigo) => [...marcas.values()].filter((m) => m === codigo).length;
      hoja.poner(`AT${r}`, cuenta('F'));
      hoja.poner(`AU${r}`, 0);
      hoja.poner(`AV${r}`, cuenta('L'));
      hoja.poner(`AW${r}`, cuenta('P'));
    }
  });
}

function llenarCentralizador(hoja, datos) {
  datos.estudiantes.forEach((est, i) => {
    const r = FILA.CENTRAL + i;
    // Igual que el sistema: promedio de los trimestres registrados; si alguno
    // registrado está pendiente, la nota anual también queda pendiente
    const celdas = [1, 2, 3]
      .filter((t) => datos.trimestres[t].iniciado && datos.trimestres[t].filas.get(est.id)?.tieneNota)
      .map((t) => `${['D', 'E', 'F'][t - 1]}${r}`);
    if (!celdas.length) return;
    const lista = celdas.join(',');
    hoja.poner(`G${r}`, { formula: `IF(COUNT(${lista})<${celdas.length},"",ROUND(AVERAGE(${lista}),0))` });
  });
}

/**
 * Genera el .xlsm a partir de datos ya preparados (función pura, sin base de datos).
 * datos = {
 *   institucion: { director, docente, area, anio, paralelo, gestion },
 *   estudiantes: [{ id, nombre }],
 *   trimestres: { 1|2|3: { iniciado, casillas: { SER, SABER, HACER: [{ id, nombre }] },
 *     filas: Map(id → { asistencia, valores: Map, autoevaluacion, tieneNota }),
 *     fechas: ['AAAA-MM-DD'], asistencia: Map(id → Map(fecha → 'P'|'F'|'L')) } }
 * }
 */
function generarRegistro(datos, plantilla = leerPlantilla()) {
  validarLimites(datos);
  const archivos = leerZip(plantilla);
  // Todas las hojas quedan abiertas: al final se calculan sus fórmulas juntas
  const hojas = hojasDelLibro(archivos).map(({ nombre, archivo }) => ({
    nombre, archivo, hoja: new Hoja(archivos.get(archivo).toString('utf8')),
  }));
  const abrir = (archivo) => hojas.find((h) => h.archivo === `xl/worksheets/${archivo}.xml`).hoja;

  const caratula = abrir(HOJAS.CARATULA);
  llenarCaratula(caratula, datos.institucion);

  const filiacion = abrir(HOJAS.FILIACION);
  datos.estudiantes.forEach((est, i) => {
    filiacion.poner(`B${FILA.FILIACION + i}`, est.nombre);
    // SEXO (F/M) desde el género del perfil; «Otro» o sin dato queda en blanco.
    // RUDE, C.I., nacimiento, residencia y teléfonos NO se guardan en el sistema.
    if (est.sexo) filiacion.poner(`C${FILA.FILIACION + i}`, est.sexo);
  });

  for (const t of [1, 2, 3]) {
    const tri = datos.trimestres[t];
    const asistencia = abrir(HOJAS[t].ASIST);
    llenarAsistencia(asistencia, tri, datos.estudiantes);

    const registro = abrir(HOJAS[t].REG);
    llenarRegistro(registro, tri, datos.estudiantes);

    const boletin = abrir(HOJAS[t].BOLT);
    llenarBoletin(boletin, tri, datos.estudiantes);
  }

  const central = abrir(HOJAS.CENTRAL);
  llenarCentralizador(central, datos);

  // Resultado de cada fórmula guardado en el archivo: Excel abre lo descargado
  // en «Vista protegida», donde NO recalcula; sin estos valores, promedios,
  // boletines, centralizador y nombres se ven vacíos (p. ej. en incógnito).
  // Con la edición habilitada Excel vuelve a calcular todo (fullCalcOnLoad).
  const cadenas = leerCadenasCompartidas(archivos.get('xl/sharedStrings.xml')?.toString('utf8'));
  calcularLibro(new Libro(hojas, cadenas));
  for (const { archivo, hoja } of hojas) archivos.set(archivo, hoja.toString());

  const ahora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  archivos.set('docProps/core.xml', archivos.get('docProps/core.xml').toString('utf8')
    .replace(/<dc:title>[\s\S]*?<\/dc:title>/, `<dc:title>${escaparXml(`Registro ${datos.institucion.area} ${datos.institucion.anio} ${datos.institucion.paralelo} ${datos.institucion.gestion}`)}</dc:title>`)
    .replace(/(<dcterms:created[^>]*>)[^<]*/, `$1${ahora}`)
    .replace(/(<dcterms:modified[^>]*>)[^<]*/, `$1${ahora}`));

  return escribirZip(archivos);
}

// Columna SEXO del registro oficial (FILIACIÓN)
const SEXO = { FEMENINO: 'F', MASCULINO: 'M' };

// ── Datos desde la base ─────────────────────────────────────────────
async function datosTrimestre(programacion, trimestre, idsEstudiantes) {
  const [ctx, rango] = await Promise.all([
    cargarContexto(programacion.id, trimestre, prisma, programacion),
    rangoDeTrimestre(programacion.gestion, trimestre),
  ]);
  const registros = rango
    ? await prisma.asistencia.findMany({
      where: { materiaProgramadaId: programacion.id, fecha: { gte: rango.inicio, lte: rango.fin }, estudianteId: { in: idsEstudiantes } },
      select: { estudianteId: true, fecha: true, estado: true },
    }).then((lista) => lista.filter((a) => esDiaHabil(a.fecha)))   // fechas lectivas
    : [];

  const casillas = { SER: [], SABER: [], HACER: [] };
  for (const c of ctx.casillas) if (!c.esAsistencia) casillas[c.dimension].push({ id: c.id, nombre: c.nombre });

  const filas = new Map();
  for (const id of idsEstudiantes) {
    const calculo = calcularDesdeContexto(ctx, id);
    filas.set(id, {
      asistencia: calculo.asistencia,
      valores: ctx.valoresPorEstudiante.get(id) || new Map(),
      autoevaluacion: calculo.autoevaluacion,
      tieneNota: ctx.notasPorEstudiante.has(id),
    });
  }

  const fechas = new Set();
  const asistencia = new Map();
  for (const a of registros) {
    const fecha = a.fecha.toISOString().slice(0, 10);
    fechas.add(fecha);
    if (!asistencia.has(a.estudianteId)) asistencia.set(a.estudianteId, new Map());
    asistencia.get(a.estudianteId).set(fecha, CODIGO_ASISTENCIA[a.estado] || '');
  }

  return {
    iniciado: ctx.casillasCalificadas.size > 0 || [...filas.values()].some((f) => f.autoevaluacion !== null),
    casillas,
    filas,
    fechas: [...fechas].sort(),
    asistencia,
  };
}

/**
 * Arma el registro oficial de una materia programada (los 3 trimestres).
 * Solo estudiantes ACTIVOS del curso, en orden alfabético (como la planilla).
 * El acceso (docente de la materia o Director) se verifica antes de llamar.
 */
async function generarRegistroMateria(materiaProgramadaId) {
  const [mp, director] = await Promise.all([
    prisma.materiaProgramada.findUnique({
      where: { id: materiaProgramadaId },
      select: {
        id: true, cursoId: true, gestion: true,
        materia: { select: { nombre: true } },
        curso: { select: { nivel: true, paralelo: true } },
        docente: { select: { usuario: { select: { nombre: true } } } },
      },
    }),
    prisma.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true }, select: { nombre: true }, orderBy: { creadoEn: 'asc' } }),
  ]);
  if (!mp) throw new ErrorRegistro(404, 'Programación no encontrada');

  const estudiantes = await prisma.estudiante.findMany({
    // Inscritos en el curso EN la gestión de la materia (018)
    where: { inscripciones: { some: { cursoId: mp.cursoId, gestion: mp.gestion } }, usuario: { activo: true } },
    select: { id: true, usuario: { select: { nombre: true, genero: true } } },
    orderBy: { usuario: { nombre: 'asc' } },
  });
  const lista = estudiantes.map((e) => ({ id: e.id, nombre: e.usuario.nombre, sexo: SEXO[e.usuario.genero] || '' }));
  if (lista.length > MAX_ESTUDIANTES) {
    throw new ErrorRegistro(422, `El registro oficial tiene espacio para ${MAX_ESTUDIANTES} estudiantes y este curso tiene ${lista.length}.`);
  }

  const programacion = { id: mp.id, cursoId: mp.cursoId, gestion: mp.gestion };
  const ids = lista.map((e) => e.id);
  // Uno tras otro: cada trimestre abre varias consultas y el pool es pequeño
  const trimestres = {};
  for (const t of [1, 2, 3]) trimestres[t] = await datosTrimestre(programacion, t, ids);

  const datos = {
    institucion: {
      director: (director?.nombre || '').toUpperCase(),
      docente: (mp.docente?.usuario?.nombre || '').toUpperCase(),
      area: (mp.materia?.nombre || '').toUpperCase(),
      anio: ANIO_ESCOLARIDAD[mp.curso.nivel - 1] || `${mp.curso.nivel}°`,
      paralelo: mp.curso.paralelo,
      gestion: mp.gestion,
    },
    estudiantes: lista,
    trimestres,
  };
  const nombreArchivo = `Registro_${datos.institucion.area}_${mp.curso.nivel}${mp.curso.paralelo}_${mp.gestion}`
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/_+/g, '_') + '.xlsm';
  return { buffer: generarRegistro(datos), nombreArchivo };
}

module.exports = {
  TIPO_MIME,
  MAX_ESTUDIANTES,
  COLUMNAS,
  FILA,
  MAX_FECHAS,
  ErrorRegistro,
  generarRegistro,
  generarRegistroMateria,
};
