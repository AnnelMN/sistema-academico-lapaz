const test = require('node:test');
const assert = require('node:assert');
const { leerZip, escribirZip } = require('../src/lib/zip');
const { Hoja, desplazarFormula } = require('../src/lib/hojaXlsx');
const { generarRegistro, ErrorRegistro } = require('../src/services/registroExcelService');

// Datos FICTICIOS: nunca se usan datos reales de estudiantes en las pruebas
const casilla = (id, nombre) => ({ id, nombre });
const trimestreVacio = () => ({
  iniciado: false, casillas: { SER: [], SABER: [], HACER: [] }, filas: new Map(), fechas: [], asistencia: new Map(),
});
const datosDePrueba = () => {
  const estudiantes = [{ id: 'e1', nombre: 'ESTUDIANTE UNO' }, { id: 'e2', nombre: 'ESTUDIANTE DOS' }];
  const t1 = {
    iniciado: true,
    casillas: {
      SER: [casilla('s1', 'Responsabilidad')],
      SABER: [casilla('a1', 'Examen 1'), casilla('a2', 'Examen 2')],
      HACER: [casilla('h1', 'Carpeta')],
    },
    filas: new Map([
      ['e1', { asistencia: 10, valores: new Map([['s1', 9], ['a1', 30], ['a2', 0], ['h1', 35]]), autoevaluacion: 4, tieneNota: true }],
      // e2: le falta una casilla de SABER → pendiente
      ['e2', { asistencia: null, valores: new Map([['s1', 8], ['a1', 20], ['h1', 30]]), autoevaluacion: null, tieneNota: true }],
    ]),
    fechas: ['2026-02-03', '2026-02-04'],
    asistencia: new Map([['e1', new Map([['2026-02-03', 'P'], ['2026-02-04', 'L']])]]),
  };
  return {
    institucion: { director: 'DIRECTOR DE PRUEBA', docente: 'DOCENTE DE PRUEBA', area: 'MATEMÁTICA', anio: '3ro.', paralelo: 'A', gestion: 2026 },
    estudiantes,
    trimestres: { 1: t1, 2: trimestreVacio(), 3: trimestreVacio() },
  };
};
const hoja = (archivos, n) => new Hoja(archivos.get(`xl/worksheets/sheet${n}.xml`).toString('utf8'));
const textoCelda = (h, ref) => {
  const c = h.celda(ref);
  return c?.interior ? (/<t[^>]*>([\s\S]*?)<\/t>/.exec(c.interior)?.[1] ?? /<v>([^<]*)<\/v>/.exec(c.interior)?.[1]) : null;
};

test('zip: lo que se escribe se vuelve a leer igual', () => {
  const original = new Map([['a.txt', 'hola'], ['carpeta/ñandú.xml', Buffer.from('<x>contenido</x>'.repeat(50))]]);
  const leido = leerZip(escribirZip(original));
  assert.deepStrictEqual([...leido.keys()], ['a.txt', 'carpeta/ñandú.xml']);
  assert.strictEqual(leido.get('a.txt').toString(), 'hola');
  assert.strictEqual(leido.get('carpeta/ñandú.xml').toString(), '<x>contenido</x>'.repeat(50));
});

test('fórmulas: desplaza referencias relativas y respeta $ y textos', () => {
  assert.strictEqual(desplazarFormula('IFERROR(ROUND((AVERAGE(D9:G9)),0),"")', 3, 0), 'IFERROR(ROUND((AVERAGE(D12:G12)),0),"")');
  assert.strictEqual(desplazarFormula("'REG. 1TRIM.'!$D$8+A1", 2, 1), "'REG. 1TRIM.'!$D$8+B3");
  assert.strictEqual(desplazarFormula('IF(AI9>84,"DP9","")', 1, 0), 'IF(AI10>84,"DP9","")');
  assert.strictEqual(desplazarFormula('COUNTIF(F10:AS10,"F")', 1, 0), 'COUNTIF(F11:AS11,"F")');
});

test('hoja: escribir conserva el estilo y escapa el texto', () => {
  const h = new Hoja('<worksheet><sheetData><row r="2" spans="1:3"><c r="B2" s="7" t="s"><v>3</v></c></row></sheetData></worksheet>');
  h.poner('B2', 'A & <B>');
  h.poner('C5', 12);
  h.poner('A2', { formula: 'IF(B2<51,"R","A")' });
  const xml = h.toString();
  assert.match(xml, /<c r="A2"><f>IF\(B2&lt;51,&quot;R&quot;,&quot;A&quot;\)<\/f><\/c><c r="B2" s="7" t="inlineStr"><is><t xml:space="preserve">A &amp; &lt;B&gt;<\/t><\/is><\/c>/);
  assert.match(xml, /<row r="5"><c r="C5"><v>12<\/v><\/c><\/row>/);
});

test('registro: llena carátula, filiación, notas, asistencia y fórmulas con la regla de pendiente', () => {
  const archivos = leerZip(generarRegistro(datosDePrueba()));
  assert.ok(archivos.has('xl/vbaProject.bin'), 'conserva las macros');

  const caratula = hoja(archivos, 1);
  assert.strictEqual(textoCelda(caratula, 'H20'), 'DOCENTE DE PRUEBA');
  assert.strictEqual(textoCelda(caratula, 'H22'), '3ro.');
  assert.strictEqual(textoCelda(caratula, 'H24'), '2026');

  assert.strictEqual(textoCelda(hoja(archivos, 2), 'B8'), 'ESTUDIANTE DOS');

  const reg = hoja(archivos, 6);
  assert.strictEqual(textoCelda(reg, 'I8'), 'Examen 1');
  assert.strictEqual(textoCelda(reg, 'D9'), '10'); // asistencia
  assert.strictEqual(textoCelda(reg, 'J9'), '0'); // un 0 sí se escribe
  assert.strictEqual(reg.formula('H9'), 'IF(COUNT(D9:E9)<2,"",ROUND(AVERAGE(D9:E9),0))');
  assert.strictEqual(reg.formula('S9'), 'IF(COUNT(I9:J9)<2,"",ROUND(AVERAGE(I9:J9),0))');
  // e2 sin listas de asistencia: SER solo cuenta su casilla
  assert.strictEqual(reg.formula('H10'), 'IF(COUNT(E10:E10)<1,"",ROUND(AVERAGE(E10:E10),0))');
  assert.strictEqual(textoCelda(reg, 'J10'), null);
  assert.match(reg.formula('AJ10'), /^IF\(AI10="","PENDIENTE"/);

  const asis = hoja(archivos, 5);
  assert.strictEqual(textoCelda(asis, 'E7'), String(46056)); // 03/02/2026
  assert.strictEqual(textoCelda(asis, 'E8'), 'M');
  assert.strictEqual(textoCelda(asis, 'F10'), 'L');
  assert.match(asis.formula('AT10'), /E10:AS10/);

  const central = hoja(archivos, 8);
  assert.strictEqual(central.formula('G12'), 'IF(COUNT(D12)<1,"",ROUND(AVERAGE(D12),0))');
  assert.strictEqual(central.formula('E12'), "'BOLT. 2TRIM.'!H12");
});

test('registro: rechaza lo que no cabe en el formato oficial', () => {
  const datos = datosDePrueba();
  datos.trimestres[1].casillas.SER = ['x1', 'x2', 'x3', 'x4'].map((id) => casilla(id, id));
  assert.throws(() => generarRegistro(datos), (e) => e instanceof ErrorRegistro && e.status === 422 && /SER/.test(e.message));

  const muchos = datosDePrueba();
  muchos.estudiantes = Array.from({ length: 36 }, (_, i) => ({ id: `e${i}`, nombre: `E${i}` }));
  assert.throws(() => generarRegistro(muchos), (e) => e instanceof ErrorRegistro && e.status === 422);
});

test('filiación: escribe el SEXO (F/M) desde el perfil y deja en blanco lo que no se guarda', () => {
  const { leerZip: leer } = require('../src/lib/zip');
  const { Hoja: H } = require('../src/lib/hojaXlsx');
  const vacioT = () => ({ iniciado: false, casillas: { SER: [], SABER: [], HACER: [] }, filas: new Map(), fechas: [], asistencia: new Map() });
  const buffer = generarRegistro({
    institucion: { director: 'D', docente: 'P', area: 'MATEMÁTICA', anio: '3ro.', paralelo: 'A', gestion: 2026 },
    estudiantes: [{ id: 'a', nombre: 'Ana Ficticia', sexo: 'F' }, { id: 'b', nombre: 'Beto Ficticio', sexo: 'M' }, { id: 'c', nombre: 'Cami Ficticie', sexo: '' }],
    trimestres: { 1: vacioT(), 2: vacioT(), 3: vacioT() },
  });
  const archivos = leer(buffer);
  const filiacion = new H(archivos.get('xl/worksheets/sheet2.xml').toString('utf8'));
  const texto = (ref) => filiacion.toString().match(new RegExp(`<c r="${ref}"[^>]*>(?:<is><t[^>]*>([^<]*)</t></is>)?`))?.[1] ?? null;
  assert.equal(texto('B7'), 'Ana Ficticia');
  assert.equal(texto('C7'), 'F');
  assert.equal(texto('C8'), 'M');
  assert.ok(!texto('C9'), 'sin dato de sexo queda en blanco');
  assert.ok(!texto('D7') && !texto('E7'), 'RUDE y C.I. quedan en blanco');
});

// Excel abre lo descargado en «Vista protegida» (p. ej. desde incógnito) y ahí
// NO recalcula: muestra solo el resultado guardado de cada fórmula. Por eso el
// archivo debe traer esos resultados (antes boletines y centralizador salían vacíos).
test('registro: guarda el resultado de las fórmulas para la Vista protegida', () => {
  const { hojasDelLibro } = require('../src/lib/formulasXlsx');
  const { leerCadenasCompartidas } = require('../src/lib/hojaXlsx');
  const archivos = leerZip(generarRegistro(datosDePrueba()));
  const cadenas = leerCadenasCompartidas(archivos.get('xl/sharedStrings.xml')?.toString('utf8'));
  const valor = (n, ref) => hoja(archivos, n).valor(ref, cadenas);

  // Ninguna fórmula queda sin resultado ni con error
  for (const { archivo } of hojasDelLibro(archivos)) {
    const xml = archivos.get(archivo).toString('utf8');
    assert.doesNotMatch(xml, /<\/f><\/c>|<f\/>/, `${archivo}: fórmula sin resultado`);
    assert.doesNotMatch(xml, /t="e"/, `${archivo}: fórmula con error`);
  }

  // e1 T1: SER (10, 9) → 10 · SABER (30, 0) → 15 · HACER 35 · autoevaluación 4 → 64
  assert.deepStrictEqual(valor(6, 'B9'), { tipo: 'texto', valor: 'ESTUDIANTE UNO', formula: true });
  assert.strictEqual(valor(6, 'H9').valor, 10);
  assert.strictEqual(valor(6, 'S9').valor, 15);
  assert.strictEqual(valor(6, 'AI9').valor, 64);
  assert.strictEqual(valor(6, 'AJ9').valor, 'DA'); // 51 a 68
  // Boletín del 1.er trimestre
  assert.strictEqual(valor(7, 'B12').valor, 'ESTUDIANTE UNO');
  assert.strictEqual(valor(7, 'D12').valor, 10);
  assert.strictEqual(valor(7, 'H12').valor, 64);
  // e2 pendiente: total vacío y «PENDIENTE»
  assert.strictEqual(valor(7, 'H13').tipo, 'vacio');
  assert.strictEqual(valor(6, 'AJ10').valor, 'PENDIENTE');
  // Centralizador: nombre, nota del T1 y anual con los trimestres registrados
  assert.strictEqual(valor(8, 'B12').valor, 'ESTUDIANTE UNO');
  assert.strictEqual(valor(8, 'D12').valor, 64);
  assert.strictEqual(valor(8, 'G12').valor, 64);
  assert.strictEqual(valor(8, 'G13').tipo, 'vacio');
});
