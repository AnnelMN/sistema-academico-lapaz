const test = require('node:test');
const assert = require('node:assert');
const { Hoja } = require('../src/lib/hojaXlsx');
const { Libro, calcularLibro, VACIO } = require('../src/lib/formulasXlsx');

// Libro de una hoja «H» con las celdas indicadas ({ A1: 5, B1: 'texto', C1: { formula } })
const libroCon = (celdas, otras = {}) => {
  const crear = (mapa) => {
    const h = new Hoja('<worksheet><sheetData/></worksheet>');
    for (const [ref, v] of Object.entries(mapa)) h.poner(ref, v);
    return h;
  };
  return new Libro([{ nombre: 'H', hoja: crear(celdas) }, ...Object.entries(otras).map(([nombre, m]) => ({ nombre, hoja: crear(m) }))]);
};
const calc = (formula, celdas = {}, otras = {}) => libroCon({ ...celdas, Z99: { formula } }, otras).celda('H', 26, 99);

test('fórmulas: ROUND redondea la mitad hacia arriba como Excel', () => {
  assert.strictEqual(calc('ROUND(7.5,0)'), 8);
  assert.strictEqual(calc('ROUND(7.45,0)'), 7);
  assert.strictEqual(calc('ROUND(2.675,2)'), 2.68);
  assert.strictEqual(calc('ROUND(-2.5,0)'), -3);
});

test('fórmulas: SUM, AVERAGE y COUNT ignoran textos y vacías en referencias', () => {
  const celdas = { A1: 9, B1: '', C1: 'x', D1: 7 };
  assert.strictEqual(calc('SUM(A1:D1)', celdas), 16);
  assert.strictEqual(calc('AVERAGE(A1:D1)', celdas), 8);
  assert.strictEqual(calc('COUNT(A1:D1)', celdas), 2);
  assert.strictEqual(calc('COUNTA(A1:D1)', celdas), 3);
  assert.strictEqual(calc('IFERROR(AVERAGE(E1:F1),"")'), '');
});

test('fórmulas: IF, comparaciones, COUNTIF e INDEX/MATCH', () => {
  const celdas = { A1: 51, A2: 50, A3: 'F', A4: 'f', A5: 0, B1: 10, B2: 30, B3: 20 };
  assert.strictEqual(calc('IF(A1>50,"APROBADO","REPROBADO")', celdas), 'APROBADO');
  assert.strictEqual(calc('COUNTIF(A1:A5,">=51")', celdas), 1);
  assert.strictEqual(calc('COUNTIF(A1:A5,"<51")-COUNTIF(A1:A5,"0")', celdas), 1);
  assert.strictEqual(calc('COUNTIF(A1:A5,"F")', celdas), 2);
  assert.strictEqual(calc('INDEX(A1:A3,MATCH(MAX(B1:B3),B1:B3,0))', celdas), 50);
  // Una celda vacía equivale a "" y a 0
  assert.strictEqual(calc('IF(C9="",1,2)'), 1);
  assert.strictEqual(calc('C9+1'), 1);
});

test('fórmulas: referencias a otras hojas y referencia a vacía da 0', () => {
  assert.strictEqual(calc("'REG. 1TRIM.'!H9*2", {}, { 'REG. 1TRIM.': { H9: 21 } }), 42);
  assert.strictEqual(calc('FILIACION!B7', {}, { FILIACION: { B7: 'NOMBRE' } }), 'NOMBRE');
  assert.strictEqual(calc('FILIACION!B8', {}, { FILIACION: {} }), 0);
  assert.notStrictEqual(calc('FILIACION!B8', {}, { FILIACION: {} }), VACIO);
});

test('fórmulas: errores y funciones desconocidas', () => {
  assert.strictEqual(calc('1/0').codigo, '#DIV/0!');
  assert.strictEqual(calc('IFERROR(1/0,"x")'), 'x');
  assert.strictEqual(calc('"a"+1').codigo, '#VALUE!');
  assert.strictEqual(calc('NOEXISTE(1)').codigo, '#NAME?');
});

test('fórmulas: calcularLibro guarda el resultado sin cambiar la fórmula ni el estilo', () => {
  const h = new Hoja('<worksheet><sheetData><row r="1"><c r="A1" s="3"><f>B1&amp;"!"</f></c><c r="B1"><v>5</v></c><c r="C1" s="4"><f>B1*2</f></c></row></sheetData></worksheet>');
  const libro = new Libro([{ nombre: 'H', hoja: h }]);
  assert.strictEqual(calcularLibro(libro), 2);
  const xml = h.toString();
  assert.match(xml, /<c r="A1" s="3" t="str"><f>B1&amp;"!"<\/f><v>5!<\/v><\/c>/);
  assert.match(xml, /<c r="C1" s="4"><f>B1\*2<\/f><v>10<\/v><\/c>/);
});
