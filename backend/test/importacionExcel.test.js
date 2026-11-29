const test = require('node:test');
const assert = require('node:assert');
const { leerZip, escribirZip } = require('../src/lib/zip');
const { Hoja } = require('../src/lib/hojaXlsx');
const { generarRegistro } = require('../src/services/registroExcelService');
const imp = require('../src/services/importacionExcelService');

// Datos FICTICIOS: nunca se usan datos reales de estudiantes en las pruebas.
// El archivo de prueba se genera con la exportación del sistema (mismo formato
// que el registro oficial) y luego se "llena" como lo haría un docente en Excel.
// En orden alfabético, como los entrega la base de datos: fila 9 = e3, 10 = e2, 11 = e1
const ESTUDIANTES = [
  { id: 'e3', nombre: 'Choque Rojas Eva' },
  { id: 'e2', nombre: 'Mamani Luna Juan' },
  { id: 'e1', nombre: 'Pérez Quispe Ana' },
];
const vacio = () => ({ iniciado: false, casillas: { SER: [], SABER: [], HACER: [] }, filas: new Map(), fechas: [], asistencia: new Map() });

function archivoBase() {
  const t1 = {
    iniciado: true,
    casillas: { SER: [{ id: 's1', nombre: 'Responsabilidad' }], SABER: [{ id: 'a1', nombre: 'Examen 1' }], HACER: [{ id: 'h1', nombre: 'Carpeta' }] },
    filas: new Map([
      ['e1', { asistencia: null, valores: new Map([['s1', 9], ['a1', 30], ['h1', 35]]), autoevaluacion: 4, tieneNota: true }],
      ['e2', { asistencia: null, valores: new Map([['s1', 8]]), autoevaluacion: null, tieneNota: true }],
    ]),
    fechas: [],
    asistencia: new Map(),
  };
  return generarRegistro({
    institucion: { director: 'DIRECTOR DE PRUEBA', docente: 'DOCENTE DE PRUEBA', area: 'MATEMÁTICA', anio: '3ro.', paralelo: 'A', gestion: 2026 },
    estudiantes: ESTUDIANTES,
    trimestres: { 1: t1, 2: vacio(), 3: vacio() },
  });
}

// Estado del sistema que coincide con archivoBase()
function estadoBase() {
  return {
    trimestre: 1,
    gestion: 2026,
    materia: 'Matemática',
    nivel: 3,
    paralelo: 'A',
    estudiantes: ESTUDIANTES,
    casillas: {
      SER: [{ id: 's1', orden: 2, nombre: 'Responsabilidad' }],
      SABER: [{ id: 'a1', orden: 1, nombre: 'Examen 1' }],
      HACER: [{ id: 'h1', orden: 1, nombre: 'Carpeta' }],
    },
    tieneCasillaAsistencia: true,
    valores: new Map([
      ['e1', new Map([['s1', 9], ['a1', 30], ['h1', 35]])],
      ['e2', new Map([['s1', 8]])],
    ]),
    autoevaluaciones: new Map([['e1', 4]]),
    huella: 'h'.repeat(64),
  };
}

// Modifica celdas de una hoja del archivo, como lo haría el docente en Excel
function editar(buffer, hoja, cambios) {
  const archivos = leerZip(buffer);
  const ruta = `xl/worksheets/${hoja}.xml`;
  const h = new Hoja(archivos.get(ruta).toString('utf8'));
  for (const [ref, valor] of Object.entries(cambios)) h.poner(ref, valor);
  archivos.set(ruta, h.toString());
  return escribirZip(archivos);
}
const REG1 = 'sheet6'; // REG. 1TRIM. en la plantilla
const analizarArchivo = (buffer, estado = estadoBase()) => imp.analizar(imp.extraerRegistro(imp.leerLibro(buffer), 1), estado);

test('rechaza archivos que no son libros de Excel', () => {
  assert.throws(() => imp.leerLibro(Buffer.alloc(0)), /No se recibió/);
  assert.throws(() => imp.leerLibro(Buffer.from('hola, esto no es Excel')), (e) => e.status === 415);
  const xls = Buffer.alloc(64); xls.writeUInt32BE(0xD0CF11E0, 0);
  assert.throws(() => imp.leerLibro(xls), /formato antiguo/);
  assert.throws(() => imp.leerLibro(Buffer.alloc(imp.MAX_BYTES_ARCHIVO + 1, 0x50)), (e) => e.status === 413);
});

test('leerZip: límite de descompresión contra bombas ZIP', () => {
  const zip = escribirZip(new Map([['grande.txt', Buffer.alloc(2_000_000, 0x41)]]));
  assert.throws(() => leerZip(zip, { maxTamano: 1_000_000 }), /demasiado grande/);
  assert.strictEqual(leerZip(zip, { maxTamano: 3_000_000 }).get('grande.txt').length, 2_000_000);
  assert.strictEqual(leerZip(zip, { incluir: () => false }).size, 0);
});

test('ida y vuelta: el registro exportado se importa sin errores ni cambios', () => {
  const plan = analizarArchivo(archivoBase());
  assert.deepStrictEqual(plan.errores, []);
  assert.strictEqual(plan.hoja, 'REG. 1TRIM.');
  assert.strictEqual(plan.resumen.estudiantesEmparejados, 3);
  assert.strictEqual(plan.resumen.nuevas, 0);
  assert.strictEqual(plan.resumen.cambian, 0);
  assert.strictEqual(plan.resumen.iguales, 4);
  assert.deepStrictEqual(plan.resumen.casillasNuevas, { SER: 0, SABER: 0, HACER: 0 });
  assert.strictEqual(plan.resumen.autoevaluacion.iguales, 1);
  assert.strictEqual(imp.hayCambios(plan, true), false);
});

test('detecta notas nuevas, cambios y casillas nuevas; la celda vacía no cambia nada', () => {
  // Fila 9 = e3 (orden alfabético: Choque, Mamani, Pérez) · fila 10 = e2 · fila 11 = e1
  const archivo = editar(archivoBase(), REG1, {
    E9: 7, I9: 40, T9: 38, AH9: 5, // e3: todo nuevo
    I10: 25, // e2: SABER nuevo
    I11: 33, // e1: SABER cambia de 30 a 33
    J11: 20, J8: 'Examen 2', // casilla nueva de SABER
    T11: null, // e1: HACER vacío en el archivo → no se borra
  });
  const plan = analizarArchivo(archivo);
  assert.deepStrictEqual(plan.errores, []);
  assert.strictEqual(plan.resumen.casillasNuevas.SABER, 1);
  assert.strictEqual(plan.casillas.SABER[1].nombreArchivo, 'Examen 2');
  assert.strictEqual(plan.resumen.cambian, 1);
  const e1 = plan.filas.find((f) => f.estudianteId === 'e1');
  assert.ok(!e1.celdas.some((c) => c.dimension === 'HACER'), 'la celda vacía no genera cambio');
  assert.deepStrictEqual(e1.celdas.find((c) => c.columna === 'I'), { dimension: 'SABER', posicion: 1, columna: 'I', anterior: 30, nuevo: 33, estado: 'cambia' });
  const e3 = plan.filas.find((f) => f.estudianteId === 'e3');
  assert.deepStrictEqual(e3.autoevaluacion, { anterior: null, nuevo: 5, estado: 'nueva' });
  assert.ok(imp.hayCambios(plan, false));
});

test('el 0 es una nota válida', () => {
  const plan = analizarArchivo(editar(archivoBase(), REG1, { I10: 0 }));
  assert.deepStrictEqual(plan.errores, []);
  assert.strictEqual(plan.filas.find((f) => f.estudianteId === 'e2').celdas.find((c) => c.columna === 'I').nuevo, 0);
});

test('errores de valores: decimales, fuera de escala y texto', () => {
  const plan = analizarArchivo(editar(archivoBase(), REG1, { I9: 30.5, T9: 41, E10: 'ocho', AH9: 6 }));
  const textos = plan.errores.map((e) => e.mensaje).join('\n');
  assert.match(textos, /I9\): 30\.5 tiene decimales/);
  assert.match(textos, /T9\): 41 está fuera de la escala \(0 a 40\)/);
  assert.match(textos, /E10\): «ocho» no es un número/);
  assert.match(textos, /autoevaluación \(AH9\): 6 está fuera/);
  // El error de autoevaluación solo bloquea si se importa la autoevaluación
  assert.strictEqual(imp.erroresQueBloquean(plan, false).length, 3);
  assert.strictEqual(imp.erroresQueBloquean(plan, true).length, 4);
});

test('acepta números escritos como texto y el ruido de coma flotante de Excel', () => {
  const plan = analizarArchivo(editar(archivoBase(), REG1, { I9: '25', T9: 37.99999999999999 }));
  assert.deepStrictEqual(plan.errores, []);
  const e3 = plan.filas.find((f) => f.estudianteId === 'e3');
  assert.deepStrictEqual(e3.celdas.map((c) => c.nuevo), [25, 38]);
});

test('emparejamiento por nombre exacto normalizado (sin tildes ni mayúsculas)', () => {
  // La exportación deja el nombre en FILIACIÓN; aquí el docente lo reescribe en el registro
  const plan = analizarArchivo(editar(archivoBase(), REG1, { B11: '  PEREZ   quispe ana ', I11: 31 }));
  assert.deepStrictEqual(plan.errores, []);
  assert.strictEqual(plan.filas.find((f) => f.fila === 11).estudianteId, 'e1');
});

test('estudiante desconocido, repetido o sin nombre', () => {
  const plan = analizarArchivo(editar(archivoBase(), REG1, {
    B9: 'Estudiante Inventado', I9: 20, // no existe y tiene notas → error
    B10: 'Pérez Quispe Ana', // repetido con la fila 11
    B12: null, I12: 15, // notas sin nombre
    B13: 'Otro Inventado', // sin notas → solo aviso
  }));
  const textos = plan.errores.map((e) => e.mensaje).join('\n');
  assert.match(textos, /Fila 9: «Estudiante Inventado» no es un estudiante activo/);
  assert.match(textos, /Fila 11: «Pérez Quispe Ana» está repetido \(también en la fila 10\)/);
  assert.match(textos, /Fila 12: tiene notas pero no tiene el nombre/);
  assert.ok(plan.avisos.some((a) => /Fila 13: «Otro Inventado».*se ignora/.test(a)));
  assert.ok(plan.avisos.some((a) => /no están en el archivo/.test(a)));
});

test('nombres ambiguos en el curso: no se adivina', () => {
  const estado = estadoBase();
  estado.estudiantes = [...ESTUDIANTES, { id: 'e4', nombre: 'PEREZ QUISPE ANA' }];
  const plan = analizarArchivo(archivoBase(), estado);
  assert.match(plan.errores.map((e) => e.mensaje).join('\n'), /hay 2 estudiantes con el nombre/);
});

test('la carátula debe coincidir con el curso, paralelo y gestión de la materia', () => {
  const archivo = editar(archivoBase(), 'sheet1', { H22: '5to.', H23: 'B', H24: 2025, H21: 'FÍSICA' });
  const plan = analizarArchivo(archivo);
  const textos = plan.errores.map((e) => e.mensaje).join('\n');
  assert.match(textos, /gestión 2025/);
  assert.match(textos, /5to\./);
  assert.match(textos, /paralelo «B»/);
  assert.ok(plan.avisos.some((a) => /FÍSICA/.test(a)), 'el área distinta es solo un aviso');
});

test('rechaza un archivo que no tiene la estructura del registro oficial', () => {
  assert.throws(() => analizarArchivo(editar(archivoBase(), REG1, { I6: 'OTRA COSA' })), /no tiene la estructura del registro oficial: no se encontró SABER \(I6\)/);
  // Trimestre sin hoja de registro
  const archivos = leerZip(archivoBase());
  archivos.set('xl/workbook.xml', archivos.get('xl/workbook.xml').toString('utf8').replace(/name="REG\. 2TRIM\."/, 'name="OTRA"'));
  assert.throws(() => imp.extraerRegistro(imp.leerLibro(escribirZip(archivos)), 2), /no tiene la hoja «REG\. 2TRIM\.»/);
});

test('respeta el máximo de casillas del sistema', () => {
  const estado = estadoBase();
  estado.casillas.SABER = Array.from({ length: 20 }, (_, i) => ({ id: `a${i + 1}`, orden: i + 1, nombre: null }));
  // 20 casillas en el sistema: el archivo solo usa 10 columnas → no crea nada, sin error
  assert.deepStrictEqual(analizarArchivo(archivoBase(), estado).errores, []);
  estado.casillas.SER = Array.from({ length: 19 }, (_, i) => ({ id: `s${i + 1}`, orden: i + 2, nombre: null }));
  assert.deepStrictEqual(analizarArchivo(archivoBase(), estado).errores, []);
});

test('lee valores guardados como cadenas compartidas y resultados de fórmulas', () => {
  // Simula un archivo guardado por Excel: nombre como resultado de =FILIACION!B7 y nota con fórmula
  const archivos = leerZip(archivoBase());
  const ruta = `xl/worksheets/${REG1}.xml`;
  const xml = archivos.get(ruta).toString('utf8')
    .replace(/<c r="B9"([^>]*)><f>([^<]*)<\/f><\/c>/, '<c r="B9"$1 t="str"><f>$2</f><v>Choque Rojas Eva</v></c>');
  archivos.set(ruta, xml);
  const h = new Hoja(archivos.get(ruta).toString('utf8'));
  h.poner('I9', { formula: '20+5' });
  archivos.set(ruta, h.toString().replace(/(<c r="I9"[^>]*>)<f>20\+5<\/f><\/c>/, '$1<f>20+5</f><v>25</v></c>'));
  const plan = analizarArchivo(escribirZip(archivos));
  assert.deepStrictEqual(plan.errores, []);
  assert.strictEqual(plan.filas.find((f) => f.fila === 9).celdas.find((c) => c.columna === 'I').nuevo, 25);
});

// ── Un archivo antiguo no sobrescribe datos más recientes (2026-11-29) ──
// Cambia la fecha «modificado» (dcterms:modified) del archivo, como al guardarlo en Excel
function conFechaArchivo(buffer, iso) {
  const archivos = leerZip(buffer);
  const core = archivos.get('docProps/core.xml').toString('utf8');
  archivos.set('docProps/core.xml', iso === null
    ? core.replace(/<dcterms:modified[^>]*>[^<]*<\/dcterms:modified>/, '')
    : core.replace(/(<dcterms:modified[^>]*>)[^<]*/, `$1${iso}`));
  return escribirZip(archivos);
}

test('archivo antiguo: no reemplaza una nota modificada en el sistema después de guardar el archivo', () => {
  // El docente cambia SABER de e1 (fila 11) de 30 a 41 en un archivo guardado el 01/11
  const archivo = conFechaArchivo(editar(archivoBase(), REG1, { I11: 41, E10: 7 }), '2026-11-01T12:00:00Z');
  const estado = estadoBase();
  estado.modificadas = new Map([
    ['e1|a1', new Date('2026-11-20T10:00:00Z')], // el sistema la cambió DESPUÉS del archivo
    ['e2|s1', new Date('2026-10-01T10:00:00Z')], // el sistema la cambió ANTES del archivo
  ]);
  const plan = analizarArchivo(archivo, estado);
  const celda = (est, dim) => plan.filas.find((f) => f.estudianteId === est).celdas.find((c) => c.dimension === dim);
  assert.equal(celda('e1', 'SABER').estado, 'protegida', 'se conserva la nota más reciente del sistema');
  assert.equal(celda('e2', 'SER').estado, 'cambia', 'el archivo es más reciente: sí se actualiza');
  assert.equal(plan.resumen.protegidas, 1);
  assert.equal(plan.resumen.cambian, 1);
  assert.ok(plan.avisos.some((a) => /se modificó después/.test(a)));
});

test('archivo sin fecha de guardado: no reemplaza notas registradas, solo completa vacías', () => {
  // e2 (fila 10) tenía SER 8 y no tenía SABER; el archivo pone SER 5 y SABER 20
  const archivo = conFechaArchivo(editar(archivoBase(), REG1, { E10: 5, I10: 20 }), null);
  const plan = analizarArchivo(archivo);
  const fila = plan.filas.find((f) => f.estudianteId === 'e2');
  assert.equal(fila.celdas.find((c) => c.dimension === 'SER').estado, 'protegida');
  assert.equal(fila.celdas.find((c) => c.dimension === 'SABER').estado, 'nueva');
  assert.ok(plan.avisos.some((a) => /no indica cuándo se guardó/.test(a)));
});

test('autoevaluación: también se protege si el sistema la cambió después', () => {
  const archivo = conFechaArchivo(editar(archivoBase(), REG1, { AH11: 2 }), '2026-11-01T12:00:00Z');
  const estado = estadoBase();
  estado.autoModificadas = new Map([['e1', new Date('2026-11-15T08:00:00Z')]]);
  const plan = analizarArchivo(archivo, estado);
  assert.equal(plan.filas.find((f) => f.estudianteId === 'e1').autoevaluacion.estado, 'protegida');
  assert.equal(plan.resumen.autoevaluacion.protegidas, 1);
});
