const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { leerZip } = require('../lib/zip');
const { Hoja, leerCadenasCompartidas, desescaparXml, columnaANumero, numeroAColumna } = require('../lib/hojaXlsx');
const { DIMENSIONES, MAX_CASILLA, MAX_AUTOEVALUACION, MAX_CASILLAS, cargarContexto } = require('./calificacionService');
const { escribirCalificaciones } = require('./guardadoNotasService');
const { registrarCambios } = require('./auditoriaService');
const { COLUMNAS, FILA, MAX_ESTUDIANTES } = require('./registroExcelService');

// ════════════════════════════════════════════════════════════════════
// IMPORTACIÓN del registro oficial (.xlsx / .xlsm, formato "6to B sociales")
// llenado en Microsoft Excel por el docente.
//
// Seguridad:
//   · Nunca se ejecutan macros ni fórmulas: solo se leen los XML de las hojas
//     (vbaProject.bin, imágenes y demás partes ni siquiera se descomprimen).
//   · Límites de tamaño, de partes y de descompresión (bombas ZIP).
//   · El lector de XML no procesa entidades ni DTD (sin XXE).
//   · El archivo se procesa en memoria y no se guarda.
//   · No se leen los datos personales de FILIACIÓN (RUDE, CI, teléfonos…):
//     solo el nombre, para emparejar con los estudiantes del curso.
//
// Reglas aprobadas por la usuaria (2026-11-27):
//   · Manda la regla del sistema ("Calificación pendiente"; el 0 es válido).
//   · Una celda VACÍA no cambia la nota actual (nunca se borra nada).
//   · La autoevaluación solo se importa si el docente lo confirma.
//   · Las casillas que el archivo tiene de más se crean al confirmar.
//   · Los estudiantes se emparejan por nombre exacto normalizado
//     (sin tildes, mayúsculas ni espacios repetidos).
//   · Un archivo ANTIGUO no sobrescribe datos más recientes (2026-11-29): si una
//     nota del sistema se modificó DESPUÉS de la última vez que se guardó el archivo
//     (fecha «modificado» que Excel escribe en docProps/core.xml; el sistema la pone
//     al exportar), se conserva la del sistema y se avisa. Si el archivo no tiene esa
//     fecha, no se reemplaza ninguna nota ya registrada (solo se completan vacías).
// ════════════════════════════════════════════════════════════════════

const MAX_BYTES_ARCHIVO = 5 * 1024 * 1024;
const LIMITES_ZIP = { maxEntradas: 2000, maxTamano: 40 * 1024 * 1024 };
const FILA_INICIAL = FILA.REG;
const FILA_FINAL = FILA.REG + MAX_ESTUDIANTES - 1;
const FILAS_REVISAR_DESPUES = 30; // filas extra bajo el cuadro donde se busca información fuera del formato
const COLUMNA_AUTOEVALUACION = 'AH';
const MAX_MENSAJES = 200;
const NUMEROS_ORDINALES = { PRIMERO: 1, SEGUNDO: 2, TERCERO: 3, CUARTO: 4, QUINTO: 5, SEXTO: 6 };

class ErrorImportacion extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

// Texto comparable: sin tildes, en mayúsculas y sin espacios repetidos
const normalizar = (texto) => String(texto ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/\s+/g, ' ').trim();
const compacto = (texto) => normalizar(texto).replace(/[^A-Z0-9]/g, '');

const capacidad = (dim) => columnaANumero(COLUMNAS[dim].ultima) - columnaANumero(COLUMNAS[dim].primera) + 1;
const columnaDe = (dim, k) => numeroAColumna(columnaANumero(COLUMNAS[dim].primera) + k);
const maximoCasillas = (dim) => (dim === 'SER' ? MAX_CASILLAS - 1 : MAX_CASILLAS);

// ── Lectura del archivo ─────────────────────────────────────────────
const PARTES_NECESARIAS = (nombre) => nombre === 'xl/workbook.xml'
  || nombre === 'docProps/core.xml'
  || nombre === 'xl/_rels/workbook.xml.rels'
  || nombre === 'xl/sharedStrings.xml'
  || /^xl\/worksheets\/sheet\d+\.xml$/.test(nombre);

const atributoXml = (etiqueta, nombre) => {
  const m = new RegExp(`\\s${nombre}="([^"]*)"`).exec(etiqueta);
  return m ? desescaparXml(m[1]) : null;
};

/**
 * Abre el libro (sin ejecutar nada). Devuelve { hojas: Map(nombre → ruta), cadenas, hoja(nombre) }.
 */
function leerLibro(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new ErrorImportacion(400, 'No se recibió ningún archivo.');
  if (buffer.length > MAX_BYTES_ARCHIVO) throw new ErrorImportacion(413, 'El archivo supera el tamaño máximo de 5 MB.');
  if (buffer.length >= 4 && buffer.readUInt32BE(0) === 0xD0CF11E0) {
    throw new ErrorImportacion(415, 'El archivo es del formato antiguo de Excel (.xls). Ábralo en Excel y guárdelo como .xlsm o .xlsx.');
  }
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) {
    throw new ErrorImportacion(415, 'El archivo no es un libro de Excel (.xlsx o .xlsm).');
  }

  let partes;
  try {
    partes = leerZip(buffer, { ...LIMITES_ZIP, incluir: PARTES_NECESARIAS });
  } catch (error) {
    const grande = /demasiado grande|demasiadas/.test(error.message);
    throw new ErrorImportacion(grande ? 413 : 400, grande
      ? 'El archivo es demasiado grande una vez descomprimido.'
      : 'El archivo está dañado o no es un libro de Excel válido.');
  }
  const libro = partes.get('xl/workbook.xml');
  const relaciones = partes.get('xl/_rels/workbook.xml.rels');
  if (!libro || !relaciones) throw new ErrorImportacion(400, 'El archivo no es un libro de Excel válido.');

  const destinos = new Map();
  for (const m of relaciones.toString('utf8').matchAll(/<Relationship\b[^>]*>/g)) {
    const id = atributoXml(m[0], 'Id');
    const destino = atributoXml(m[0], 'Target');
    if (id && destino) destinos.set(id, destino.startsWith('/') ? destino.slice(1) : `xl/${destino}`);
  }
  const hojas = new Map();
  for (const m of libro.toString('utf8').matchAll(/<sheet\b[^>]*>/g)) {
    const nombre = atributoXml(m[0], 'name');
    const id = atributoXml(m[0], 'r:id');
    if (nombre && destinos.has(id)) hojas.set(nombre, destinos.get(id));
  }

  const cadenas = leerCadenasCompartidas(partes.get('xl/sharedStrings.xml')?.toString('utf8'));
  const abiertas = new Map();
  const hoja = (nombre) => {
    if (!hojas.has(nombre)) return null;
    if (!abiertas.has(nombre)) {
      const xml = partes.get(hojas.get(nombre));
      if (!xml) return null;
      try {
        abiertas.set(nombre, new Hoja(xml.toString('utf8')));
      } catch {
        throw new ErrorImportacion(400, `No se pudo leer la hoja «${nombre}» del archivo.`);
      }
    }
    return abiertas.get(nombre);
  };
  return { hojas, cadenas, hoja, modificado: fechaModificacion(partes.get('docProps/core.xml')) };
}

// Fecha de la última vez que se guardó el archivo (dcterms:modified, la escribe Excel)
function fechaModificacion(core) {
  const m = core && /<dcterms:modified\b[^>]*>([^<]+)<\/dcterms:modified>/.exec(core.toString('utf8'));
  if (!m) return null;
  const fecha = new Date(m[1].trim());
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

const buscarHoja = (libro, prueba) => [...libro.hojas.keys()].find((n) => prueba(compacto(n))) || null;

// Valor de una celda. Si es una fórmula sin resultado guardado que solo copia otra
// celda (p. ej. =FILIACION!B7, como en los archivos que genera el sistema), se lee
// esa celda. Nunca se calcula nada.
function leerCelda(libro, nombreHoja, ref, profundidad = 0) {
  const hoja = libro.hoja(nombreHoja);
  if (!hoja) return { tipo: 'vacio' };
  const valor = hoja.valor(ref, libro.cadenas);
  if (valor.tipo !== 'vacio' || !valor.formula || profundidad > 1) return valor;
  const m = /^\s*(?:'((?:[^']|'')+)'|([A-Za-z0-9_. ]+))!\$?([A-Z]{1,3})\$?(\d+)\s*$/.exec(hoja.formula(ref) || '');
  if (!m) return valor;
  const otraHoja = (m[1] ?? m[2]).replace(/''/g, "'");
  return leerCelda(libro, otraHoja, `${m[3]}${m[4]}`, profundidad + 1);
}

const textoDe = (valor) => (valor.tipo === 'texto' || valor.tipo === 'numero' ? String(valor.valor).trim() : '');

/**
 * Extrae del libro la hoja de registro del trimestre (función pura, sin base de datos).
 * Devuelve { hoja, caratula, encabezados, filas, avisos }.
 */
function extraerRegistro(libro, trimestre) {
  const nombreReg = buscarHoja(libro, (n) => n === `REG${trimestre}TRIM` || n === `REG${trimestre}TRIMESTRE`);
  if (!nombreReg) {
    const otras = [1, 2, 3].filter((t) => t !== trimestre && buscarHoja(libro, (n) => n === `REG${t}TRIM`));
    const pista = otras.length ? ` El archivo solo tiene el registro del ${otras.map((t) => `${t}.º`).join(' y ')} trimestre.` : '';
    throw new ErrorImportacion(422, `El archivo no tiene la hoja «REG. ${trimestre}TRIM.» del registro oficial (trimestre activo: ${trimestre}).${pista}`);
  }

  // Encabezados que identifican el formato institucional
  const celdaReg = (ref) => normalizar(textoDe(leerCelda(libro, nombreReg, ref)));
  const requisitos = [
    ['A2', (t) => t.includes('CUADRO DE EVALUACION'), 'CUADRO DE EVALUACIÓN'],
    ['D6', (t) => t === 'SER', 'SER'],
    ['I6', (t) => t === 'SABER', 'SABER'],
    ['T6', (t) => t === 'HACER', 'HACER'],
    [`${COLUMNA_AUTOEVALUACION}6`, (t) => t.startsWith('AUTOEVALUACION'), 'AUTOEVALUACIÓN'],
  ];
  const faltan = requisitos.filter(([ref, prueba]) => !prueba(celdaReg(ref))).map(([ref, , texto]) => `${texto} (${ref})`);
  if (faltan.length) {
    throw new ErrorImportacion(422, `La hoja «${nombreReg}» no tiene la estructura del registro oficial: no se encontró ${faltan.join(', ')}.`);
  }

  const nombreCaratula = buscarHoja(libro, (n) => n === 'CARATULA');
  const caratula = nombreCaratula
    ? {
      area: textoDe(leerCelda(libro, nombreCaratula, 'H21')) || null,
      anio: textoDe(leerCelda(libro, nombreCaratula, 'H22')) || null,
      paralelo: textoDe(leerCelda(libro, nombreCaratula, 'H23')) || null,
      gestion: textoDe(leerCelda(libro, nombreCaratula, 'H24')) || null,
    }
    : null;

  const encabezados = {};
  for (const dim of DIMENSIONES) {
    encabezados[dim] = Array.from({ length: capacidad(dim) }, (_, k) => textoDe(leerCelda(libro, nombreReg, `${columnaDe(dim, k)}8`)) || null);
  }

  const leerFila = (r) => {
    const celdas = {};
    let tieneDatos = false;
    for (const dim of DIMENSIONES) {
      celdas[dim] = Array.from({ length: capacidad(dim) }, (_, k) => {
        const v = leerCelda(libro, nombreReg, `${columnaDe(dim, k)}${r}`);
        if (v.tipo !== 'vacio') tieneDatos = true;
        return v;
      });
    }
    const autoevaluacion = leerCelda(libro, nombreReg, `${COLUMNA_AUTOEVALUACION}${r}`);
    if (autoevaluacion.tipo !== 'vacio') tieneDatos = true;
    return { celdas, autoevaluacion, tieneDatos };
  };

  const filas = [];
  for (let r = FILA_INICIAL; r <= FILA_FINAL; r += 1) {
    // Un nombre nunca es un número: =FILIACION!Bn sobre una fila vacía guarda 0
    const celdaNombre = leerCelda(libro, nombreReg, `B${r}`);
    const nombre = celdaNombre.tipo === 'texto' ? celdaNombre.valor.trim() : '';
    const datos = leerFila(r);
    if (nombre || datos.tieneDatos) filas.push({ fila: r, nombre: nombre || null, ...datos });
  }

  const avisos = [];
  for (let r = FILA_FINAL + 1; r <= FILA_FINAL + FILAS_REVISAR_DESPUES; r += 1) {
    if (leerFila(r).tieneDatos) {
      avisos.push(`Hay notas debajo de la fila ${FILA_FINAL} (fila ${r}): el registro oficial tiene espacio para ${MAX_ESTUDIANTES} estudiantes y esas filas no se importan.`);
      break;
    }
  }
  return { hoja: nombreReg, caratula, encabezados, filas, avisos, fechaArchivo: libro.modificado || null };
}

// ── Estado actual en el sistema ─────────────────────────────────────
function huellaDe(estado) {
  const datos = {
    casillas: DIMENSIONES.map((d) => estado.casillas[d].map((c) => `${c.id}:${c.orden}`)),
    asistencia: estado.tieneCasillaAsistencia,
    estudiantes: estado.estudiantes.map((e) => e.id).sort(),
    valores: [...estado.valores.entries()]
      .flatMap(([e, m]) => [...m.entries()].map(([c, v]) => `${e}|${c}|${v}`)).sort(),
    autoevaluaciones: [...estado.autoevaluaciones.entries()].map(([e, v]) => `${e}|${v}`).sort(),
  };
  return crypto.createHash('sha256').update(JSON.stringify(datos)).digest('hex');
}

/**
 * Casillas, notas y estudiantes activos de la materia en el trimestre.
 * cliente: prisma o la transacción en curso.
 */
async function cargarEstado(materiaProgramadaId, trimestre, programacion, cliente = prisma) {
  const [ctx, mp] = await Promise.all([
    cargarContexto(materiaProgramadaId, trimestre, cliente, programacion),
    cliente.materiaProgramada.findUnique({
      where: { id: materiaProgramadaId },
      select: { materia: { select: { nombre: true } }, curso: { select: { nivel: true, paralelo: true } } },
    }),
  ]);
  const estudiantes = ctx.estudiantes.filter((e) => e.usuario.activo).map((e) => ({ id: e.id, nombre: e.usuario.nombre }));
  const activos = new Set(estudiantes.map((e) => e.id));
  const casillas = { SER: [], SABER: [], HACER: [] };
  for (const c of ctx.casillas) {
    if (!c.esAsistencia) casillas[c.dimension].push({ id: c.id, orden: c.orden, nombre: c.nombre });
  }
  for (const d of DIMENSIONES) casillas[d].sort((a, b) => a.orden - b.orden);

  const valores = new Map([...ctx.valoresPorEstudiante].filter(([id]) => activos.has(id)));
  // Cuándo se modificó por última vez cada nota y cada autoevaluación en el sistema
  // (para que un archivo antiguo no sobrescriba datos más recientes)
  const [calificaciones, cambiosAuto] = await Promise.all([
    cliente.calificacionCasilla.findMany({
      where: { casilla: { materiaProgramadaId, trimestre }, estudianteId: { in: [...activos] } },
      select: { casillaId: true, estudianteId: true, actualizadoEn: true },
    }),
    cliente.auditoriaCambio.findMany({
      where: { entidad: 'AUTOEVALUACION', materiaProgramadaId, estudianteId: { in: [...activos] } },
      select: { estudianteId: true, creadoEn: true, valorNuevo: true, valorAnterior: true },
    }),
  ]);
  const modificadas = new Map(calificaciones.map((c) => [`${c.estudianteId}|${c.casillaId}`, c.actualizadoEn]));
  const autoModificadas = new Map();
  for (const a of cambiosAuto) {
    if ((a.valorNuevo?.trimestre ?? a.valorAnterior?.trimestre) !== trimestre) continue;
    const previa = autoModificadas.get(a.estudianteId);
    if (!previa || a.creadoEn > previa) autoModificadas.set(a.estudianteId, a.creadoEn);
  }
  const autoevaluaciones = new Map();
  for (const [id, nota] of ctx.notasPorEstudiante) {
    if (activos.has(id) && nota.autoevaluacion !== null && nota.autoevaluacion !== undefined) autoevaluaciones.set(id, nota.autoevaluacion);
  }
  const estado = {
    trimestre,
    gestion: programacion.gestion,
    materia: mp?.materia?.nombre || '',
    nivel: mp?.curso?.nivel ?? null,
    paralelo: mp?.curso?.paralelo ?? '',
    estudiantes,
    casillas,
    tieneCasillaAsistencia: ctx.casillas.some((c) => c.esAsistencia),
    valores,
    autoevaluaciones,
    modificadas,
    autoModificadas,
  };
  estado.huella = huellaDe(estado);
  return estado;
}

// ── Análisis: emparejamiento, validación y comparación ──────────────
// Convierte una celda en entero; devuelve { valor } o { error }
function enteroDeCelda(celda, maximo) {
  if (celda.tipo === 'vacio') return { vacio: true };
  if (celda.tipo === 'error') return { error: `contiene un error de Excel (${celda.valor})` };
  let numero = celda.valor;
  if (celda.tipo === 'texto') {
    const texto = String(celda.valor).trim().replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(texto)) return { error: `«${String(celda.valor).slice(0, 20)}» no es un número` };
    numero = Number(texto);
  }
  // Excel guarda a veces 8 como 7.9999999999: se tolera solo ese ruido
  const redondo = Math.round(numero);
  if (Math.abs(numero - redondo) > 1e-9) return { error: `${numero} tiene decimales (las notas son enteras)` };
  if (redondo < 0 || redondo > maximo) return { error: `${redondo} está fuera de la escala (0 a ${maximo})` };
  return { valor: redondo };
}

const estadoDe = (anterior, nuevo) => {
  if (anterior === null || anterior === undefined) return 'nueva';
  return anterior === nuevo ? 'igual' : 'cambia';
};

function anioDeTexto(texto) {
  const t = normalizar(texto);
  const digito = /^([1-6])/.exec(t);
  if (digito) return Number(digito[1]);
  const palabra = Object.keys(NUMEROS_ORDINALES).find((p) => t.startsWith(p));
  return palabra ? NUMEROS_ORDINALES[palabra] : null;
}

/**
 * Compara el registro extraído con el estado del sistema (función pura).
 * No guarda nada: devuelve el plan que se mostrará al docente.
 */
function analizar(extraido, estado) {
  const errores = [];
  const avisos = [...extraido.avisos];
  const error = (mensaje, extra = {}) => { if (errores.length < MAX_MENSAJES) errores.push({ mensaje, ...extra }); };
  const aviso = (mensaje) => { if (avisos.length < MAX_MENSAJES) avisos.push(mensaje); };

  // 1) Carátula: curso, paralelo y gestión deben coincidir con la materia elegida
  const car = extraido.caratula;
  if (!car) {
    aviso('El archivo no tiene la hoja CARÁTULA: no se pudo comprobar el curso, el área ni la gestión.');
  } else {
    if (car.gestion && Number(car.gestion) !== Number(estado.gestion)) {
      error(`El archivo es de la gestión ${car.gestion} y la materia elegida es de la gestión ${estado.gestion}.`);
    } else if (!car.gestion) aviso('La carátula no indica la gestión.');
    const anio = car.anio ? anioDeTexto(car.anio) : null;
    if (anio !== null && anio !== estado.nivel) {
      error(`El archivo es de ${car.anio} de secundaria y la materia elegida es de ${estado.nivel}.º.`);
    } else if (anio === null) aviso('La carátula no indica el año de escolaridad.');
    if (car.paralelo && compacto(car.paralelo) !== compacto(estado.paralelo)) {
      error(`El archivo es del paralelo «${car.paralelo}» y la materia elegida es del paralelo «${estado.paralelo}».`);
    } else if (!car.paralelo) aviso('La carátula no indica el paralelo.');
    const area = compacto(car.area);
    const materia = compacto(estado.materia);
    if (!area) aviso('La carátula no indica el área.');
    else if (!area.includes(materia) && !materia.includes(area)) {
      aviso(`El área del archivo («${car.area}») no coincide con el nombre de la materia («${estado.materia}»). Verifique que sea el archivo correcto.`);
    }
  }

  // 2) Estudiantes: por nombre exacto normalizado
  const porNombre = new Map();
  for (const e of estado.estudiantes) {
    const clave = normalizar(e.nombre);
    if (!porNombre.has(clave)) porNombre.set(clave, []);
    porNombre.get(clave).push(e);
  }
  const vistos = new Map();
  const emparejadas = [];
  for (const f of extraido.filas) {
    if (!f.nombre) {
      error(`Fila ${f.fila}: tiene notas pero no tiene el nombre del estudiante.`, { fila: f.fila });
      continue;
    }
    const clave = normalizar(f.nombre);
    if (vistos.has(clave)) {
      error(`Fila ${f.fila}: «${f.nombre}» está repetido (también en la fila ${vistos.get(clave)}).`, { fila: f.fila });
      continue;
    }
    vistos.set(clave, f.fila);
    const candidatos = porNombre.get(clave) || [];
    if (!candidatos.length && !f.tieneDatos) {
      aviso(`Fila ${f.fila}: «${f.nombre}» no es un estudiante activo de este curso; la fila no tiene notas y se ignora.`);
      continue;
    }
    if (!candidatos.length) {
      error(`Fila ${f.fila}: «${f.nombre}» no es un estudiante activo de este curso (revise que el nombre esté escrito igual que en el sistema).`, { fila: f.fila });
      continue;
    }
    if (candidatos.length > 1) {
      error(`Fila ${f.fila}: hay ${candidatos.length} estudiantes con el nombre «${f.nombre}» en el curso; no se puede saber a cuál corresponde.`, { fila: f.fila });
      continue;
    }
    emparejadas.push({ ...f, estudiante: candidatos[0] });
  }
  const enArchivo = new Set(emparejadas.map((f) => f.estudiante.id));
  const faltantes = estado.estudiantes.filter((e) => !enArchivo.has(e.id));
  if (faltantes.length) {
    aviso(`${faltantes.length} estudiante(s) del curso no están en el archivo; sus notas no cambian: ${faltantes.map((e) => e.nombre).join(', ')}.`);
  }

  // 3) Casillas: por posición dentro de cada dimensión
  const casillas = {};
  for (const dim of DIMENSIONES) {
    const enUso = (k) => extraido.filas.some((f) => f.celdas[dim][k].tipo !== 'vacio');
    let ultima = -1;
    for (let k = 0; k < capacidad(dim); k += 1) if (enUso(k)) ultima = k;
    const sistema = estado.casillas[dim];
    casillas[dim] = [];
    for (let k = 0; k <= ultima; k += 1) {
      const nombreArchivo = extraido.encabezados[dim][k];
      const existente = sistema[k] || null;
      casillas[dim].push({
        posicion: k + 1,
        columna: columnaDe(dim, k),
        nombreArchivo,
        casillaId: existente?.id ?? null,
        nombreSistema: existente?.nombre ?? null,
        nueva: !existente,
        conNotas: enUso(k),
      });
      if (existente?.nombre && nombreArchivo && normalizar(existente.nombre) !== normalizar(nombreArchivo)) {
        aviso(`${dim} casilla ${k + 1} (columna ${columnaDe(dim, k)}): en el sistema se llama «${existente.nombre}» y en el archivo «${nombreArchivo}». Se relacionan por su posición.`);
      }
      if (!existente && !enUso(k)) {
        aviso(`${dim} casilla ${k + 1} (columna ${columnaDe(dim, k)}) no tiene notas en el archivo: al crearla, los estudiantes quedarán con ${dim} pendiente hasta calificarla.`);
      }
    }
    const nuevas = casillas[dim].filter((c) => c.nueva).length;
    if (sistema.length + nuevas > maximoCasillas(dim)) {
      error(`${dim}: se necesitarían ${sistema.length + nuevas} casillas y el máximo es ${maximoCasillas(dim)}.`);
    }
    for (let k = ultima + 1; k < capacidad(dim); k += 1) {
      if (extraido.encabezados[dim][k] && !sistema[k]) {
        aviso(`${dim} columna ${columnaDe(dim, k)} («${extraido.encabezados[dim][k]}») tiene nombre pero ninguna nota: no se crea.`);
      }
    }
  }

  // 4) Valores de cada estudiante
  const resumen = {
    estudiantesEnArchivo: extraido.filas.filter((f) => f.nombre).length,
    estudiantesEmparejados: emparejadas.length,
    nuevas: 0, cambian: 0, iguales: 0, protegidas: 0,
    autoevaluacion: { nuevas: 0, cambian: 0, iguales: 0, protegidas: 0 },
    fechaArchivo: extraido.fechaArchivo || null,
    casillasNuevas: Object.fromEntries(DIMENSIONES.map((d) => [d, casillas[d].filter((c) => c.nueva).length])),
  };
  // ¿La nota del sistema es más reciente que el archivo? Sin fecha en el archivo no
  // se puede saber: por seguridad no se reemplaza ninguna nota ya registrada.
  const fechaArchivo = extraido.fechaArchivo || null;
  const masReciente = (modificadaEn) => !fechaArchivo || (modificadaEn && modificadaEn > fechaArchivo);
  let protegidasListadas = 0;
  const protegida = (donde, anterior, nuevo) => {
    if (protegidasListadas >= 50) return;
    protegidasListadas += 1;
    aviso(fechaArchivo
      ? `${donde}: en el sistema se modificó después de la última vez que se guardó el archivo; se conserva ${anterior} (el archivo dice ${nuevo}).`
      : `${donde}: el archivo no indica cuándo se guardó; se conserva la nota registrada ${anterior} (el archivo dice ${nuevo}).`);
  };
  const filas = [];
  for (const f of emparejadas) {
    const id = f.estudiante.id;
    const actuales = estado.valores.get(id) || new Map();
    const celdas = [];
    for (const dim of DIMENSIONES) {
      casillas[dim].forEach((c, k) => {
        const r = enteroDeCelda(f.celdas[dim][k], MAX_CASILLA[dim]);
        if (r.vacio) return;
        if (r.error) {
          error(`Fila ${f.fila}, ${dim} casilla ${k + 1} (${c.columna}${f.fila}): ${r.error}.`, { fila: f.fila, celda: `${c.columna}${f.fila}` });
          return;
        }
        const anterior = c.casillaId ? (actuales.get(c.casillaId) ?? null) : null;
        let estadoCelda = estadoDe(anterior, r.valor);
        if (estadoCelda === 'cambia' && masReciente(estado.modificadas?.get(`${id}|${c.casillaId}`))) {
          estadoCelda = 'protegida';
          protegida(`Fila ${f.fila}: ${dim} casilla ${k + 1} (${c.columna}${f.fila})`, anterior, r.valor);
        }
        resumen[{ nueva: 'nuevas', cambia: 'cambian', igual: 'iguales', protegida: 'protegidas' }[estadoCelda]] += 1;
        celdas.push({ dimension: dim, posicion: k + 1, columna: c.columna, anterior, nuevo: r.valor, estado: estadoCelda });
      });
    }
    let autoevaluacion = null;
    const ra = enteroDeCelda(f.autoevaluacion, MAX_AUTOEVALUACION);
    if (ra.error) {
      error(`Fila ${f.fila}, autoevaluación (${COLUMNA_AUTOEVALUACION}${f.fila}): ${ra.error}.`, { fila: f.fila, celda: `${COLUMNA_AUTOEVALUACION}${f.fila}`, soloAutoevaluacion: true });
    } else if (!ra.vacio) {
      const anterior = estado.autoevaluaciones.get(id) ?? null;
      let estadoAuto = estadoDe(anterior, ra.valor);
      if (estadoAuto === 'cambia' && masReciente(estado.autoModificadas?.get(id))) {
        estadoAuto = 'protegida';
        protegida(`Fila ${f.fila}: autoevaluación (${COLUMNA_AUTOEVALUACION}${f.fila})`, anterior, ra.valor);
      }
      autoevaluacion = { anterior, nuevo: ra.valor, estado: estadoAuto };
      resumen.autoevaluacion[{ nueva: 'nuevas', cambia: 'cambian', igual: 'iguales', protegida: 'protegidas' }[estadoAuto]] += 1;
    }
    filas.push({ fila: f.fila, estudianteId: id, nombre: f.estudiante.nombre, celdas, autoevaluacion });
  }

  // Una casilla nueva deja PENDIENTE la dimensión de quien no tenga nota en ella
  for (const dim of DIMENSIONES) {
    for (const c of casillas[dim].filter((x) => x.nueva && x.conNotas)) {
      const conNota = new Set(filas.filter((f) => f.celdas.some((x) => x.dimension === dim && x.posicion === c.posicion)).map((f) => f.estudianteId));
      const sinNota = estado.estudiantes.filter((e) => !conNota.has(e.id)).length;
      if (sinNota) {
        aviso(`${dim} casilla ${c.posicion} (columna ${c.columna}) es nueva: ${sinNota} estudiante(s) sin nota en ella quedarán con ${dim} «Calificación pendiente» hasta calificarla.`);
      }
    }
  }

  return {
    hoja: extraido.hoja,
    trimestre: estado.trimestre,
    caratula: extraido.caratula,
    casillas,
    filas,
    resumen,
    errores,
    avisos,
    huella: estado.huella,
  };
}

// ¿Se puede confirmar? Los errores de autoevaluación solo bloquean si se importa
const erroresQueBloquean = (plan, importarAutoevaluacion) => plan.errores
  .filter((e) => !e.soloAutoevaluacion || importarAutoevaluacion);
const hayCambios = (plan, importarAutoevaluacion) => plan.resumen.nuevas + plan.resumen.cambian > 0
  || (importarAutoevaluacion && plan.resumen.autoevaluacion.nuevas + plan.resumen.autoevaluacion.cambian > 0);

// ── Aplicación (dentro de la transacción) ───────────────────────────
/**
 * Crea las casillas nuevas y guarda las notas del plan, con la misma escritura,
 * recálculo y auditoría que el registro habitual. Nunca borra notas.
 */
async function aplicarPlan(tx, plan, estado, { materiaProgramadaId, programacion, usuarioId, importarAutoevaluacion }) {
  const { trimestre } = estado;
  const auditoria = [];

  // La casilla de asistencia de SER existe siempre y es la primera
  if (!estado.tieneCasillaAsistencia) {
    const creada = await tx.casilla.create({
      data: { materiaProgramadaId, trimestre, dimension: 'SER', orden: 1, nombre: 'Asistencia', esAsistencia: true },
    });
    auditoria.push({ entidad: 'CASILLA', accion: 'CREAR', entidadId: creada.id, materiaProgramadaId, usuarioId, valorAnterior: null, valorNuevo: { trimestre, dimension: 'SER', nombre: 'Asistencia', esAsistencia: true, origen: 'EXCEL' } });
  }

  const idPorPosicion = {};
  for (const dim of DIMENSIONES) {
    idPorPosicion[dim] = new Map();
    let orden = Math.max(dim === 'SER' ? 1 : 0, ...estado.casillas[dim].map((c) => c.orden)) + 1;
    for (const c of plan.casillas[dim]) {
      if (!c.nueva) { idPorPosicion[dim].set(c.posicion, c.casillaId); continue; }
      const nombre = c.nombreArchivo ? c.nombreArchivo.trim().slice(0, 60) : null;
      const creada = await tx.casilla.create({ data: { materiaProgramadaId, trimestre, dimension: dim, orden, nombre } });
      auditoria.push({ entidad: 'CASILLA', accion: 'CREAR', entidadId: creada.id, materiaProgramadaId, usuarioId, valorAnterior: null, valorNuevo: { trimestre, dimension: dim, nombre, origen: 'EXCEL' } });
      idPorPosicion[dim].set(c.posicion, creada.id);
      orden += 1;
    }
  }
  await registrarCambios(tx, auditoria);

  const calificaciones = [];
  const autoPorEstudiante = new Map();
  for (const f of plan.filas) {
    for (const c of f.celdas) {
      if (c.estado === 'igual' || c.estado === 'protegida') continue;
      calificaciones.push({ estudianteId: f.estudianteId, casillaId: idPorPosicion[c.dimension].get(c.posicion), valor: c.nuevo });
    }
    if (importarAutoevaluacion && f.autoevaluacion && !['igual', 'protegida'].includes(f.autoevaluacion.estado)) {
      autoPorEstudiante.set(f.estudianteId, f.autoevaluacion.nuevo);
    }
  }
  const afectados = [...new Set([...calificaciones.map((c) => c.estudianteId), ...autoPorEstudiante.keys()])];
  const { resultados, cambios } = await escribirCalificaciones(tx, {
    materiaProgramadaId, trimestre, programacion, usuarioId,
    calificaciones, autoPorEstudiante, afectados, origen: 'EXCEL',
  });
  return {
    resultados,
    afectados,
    guardadas: { calificaciones: calificaciones.length, autoevaluaciones: autoPorEstudiante.size, casillasCreadas: auditoria.length, cambiosAuditados: cambios },
  };
}

module.exports = {
  MAX_BYTES_ARCHIVO,
  ErrorImportacion,
  normalizar,
  leerLibro,
  extraerRegistro,
  cargarEstado,
  analizar,
  erroresQueBloquean,
  hayCambios,
  aplicarPlan,
};
