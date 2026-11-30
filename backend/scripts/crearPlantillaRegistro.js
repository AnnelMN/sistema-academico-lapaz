/* eslint-disable no-console */
// ════════════════════════════════════════════════════════════════════
// Crea la PLANTILLA del registro oficial (backend/plantillas/registro_oficial.xlsm)
// a partir del registro real de un docente (formato "6to B sociales.xlsm").
//
//   node scripts/crearPlantillaRegistro.js "<ruta al .xlsm real>"
//
// El registro real tiene datos de menores: este script deja la plantilla SIN
// datos personales (nombres, RUDE, CI, asistencia, notas, nombres del director
// y del docente, rutas y autores del archivo) y conserva el formato: estilos,
// logos, fórmulas, gráficos, protección de hojas y macros de navegación.
// Además completa las hojas del 2.º y 3.º trimestre (el original solo trae el 1.º)
// y corrige las referencias rotas (#REF!) del centralizador y los cuadros.
// El archivo real NUNCA se copia al repositorio.
// ════════════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { leerZip, escribirZip } = require('../src/lib/zip');
const { Hoja, desplazarFormula, columnaANumero, escaparXml } = require('../src/lib/hojaXlsx');

const origen = process.argv[2];
if (!origen || !fs.existsSync(origen)) {
  console.error('Uso: node scripts/crearPlantillaRegistro.js "<ruta al registro .xlsm>"');
  process.exit(1);
}
const destino = path.join(__dirname, '..', 'plantillas', 'registro_oficial.xlsm');

const archivos = leerZip(fs.readFileSync(origen));
const leer = (nombre) => archivos.get(nombre).toString('utf8');

// ── Cadenas compartidas ─────────────────────────────────────────────
const textoSi = (si) => [...si.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join('');
const sst = [...leer('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => m[1]);

// ── Hojas originales ────────────────────────────────────────────────
const HOJAS = {
  CARATULA: 'sheet1', FILIACION: 'sheet2', CORREOS: 'sheet3', CUADROS: 'sheet4',
  ASIST: 'sheet5', REG: 'sheet6', BOLT: 'sheet7', CENTRAL: 'sheet8',
};
const hojas = {};
for (const [clave, archivo] of Object.entries(HOJAS)) hojas[clave] = new Hoja(leer(`xl/worksheets/${archivo}.xml`));

// Quita el atributo t (tipo del valor guardado) de una celda
const sinTipo = (atributos) => atributos.replace(/\st="[^"]*"/, '');

// 1) Fórmulas compartidas → fórmulas normales, y sin valores guardados
//    (Excel recalcula todo al abrir: fullCalcOnLoad)
function normalizarFormulas(hoja) {
  const maestras = new Map();
  for (const [fila, f] of hoja.filas) {
    for (const [columna, c] of f.celdas) {
      const m = c.interior && /<f\b([^>]*)>([\s\S]*?)<\/f>/.exec(c.interior);
      if (m && /t="shared"/.test(m[1]) && /\sref="/.test(m[1])) {
        maestras.set(/si="(\d+)"/.exec(m[1])[1], { fila, columna, texto: m[2] });
      }
    }
  }
  for (const [fila, f] of hoja.filas) {
    for (const [columna, c] of f.celdas) {
      if (!c.interior || !/<f\b/.test(c.interior)) continue;
      const m = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(c.interior);
      let texto = m[2] ?? '';
      if (/t="shared"/.test(m[1])) {
        const maestra = maestras.get(/si="(\d+)"/.exec(m[1])[1]);
        texto = desplazarFormula(maestra.texto, fila - maestra.fila, columna - maestra.columna);
      }
      f.celdas.set(columna, { atributos: sinTipo(c.atributos), interior: `<f>${texto}</f>` });
    }
  }
}
Object.values(hojas).forEach(normalizarFormulas);

// 2) Borra los valores escritos (no las fórmulas) de un rango
function limpiar(hoja, filaIni, filaFin, colIni, colFin) {
  const [c1, c2] = [columnaANumero(colIni), columnaANumero(colFin)];
  for (let fila = filaIni; fila <= filaFin; fila += 1) {
    const f = hoja.filas.get(fila);
    if (!f) continue;
    for (const [columna, c] of f.celdas) {
      if (columna < c1 || columna > c2 || (c.interior && /<f>/.test(c.interior))) continue;
      f.celdas.set(columna, { atributos: sinTipo(c.atributos), interior: null });
    }
  }
}
limpiar(hojas.CARATULA, 19, 24, 'H', 'P'); // director, docente, área, año, paralelo, gestión
limpiar(hojas.FILIACION, 7, 41, 'B', 'K'); // datos personales de los estudiantes
limpiar(hojas.CORREOS, 3, 40, 'B', 'C');
limpiar(hojas.ASIST, 6, 8, 'E', 'AS'); // actividades, fechas y días
limpiar(hojas.ASIST, 10, 44, 'C', 'AS'); // marcas de asistencia
limpiar(hojas.REG, 8, 8, 'E', 'G'); // nombres de las casillas
limpiar(hojas.REG, 8, 8, 'I', 'R');
limpiar(hojas.REG, 8, 8, 'T', 'AF');
limpiar(hojas.REG, 9, 43, 'C', 'AH'); // notas
limpiar(hojas.BOLT, 12, 46, 'C', 'P');
limpiar(hojas.CENTRAL, 12, 46, 'C', 'I');

// 3) Asistencia: los conteos empezaban en la columna F y dejaban fuera la primera fecha (E)
for (const [, f] of hojas.ASIST.filas) {
  for (const [columna, c] of f.celdas) {
    if (c.interior && /<f>/.test(c.interior)) {
      f.celdas.set(columna, { ...c, interior: c.interior.replace(/\bF(\d+):AS(\d+)\b/g, 'E$1:AS$2') });
    }
  }
}

// ── Hojas del 2.º y 3.º trimestre (copias del 1.º) ─────────────────
const NOMBRES = {
  1: { ASIST: 'Asistencia1', REG: 'REG. 1TRIM.', BOLT: 'BOLT. 1TRIM' },
  2: { ASIST: 'ASIST. 2TRIM.', REG: 'REG. 2TRIM.', BOLT: 'BOLT. 2TRIM.' },
  3: { ASIST: 'ASIST. 3TRIM.', REG: 'REG. 3TRIM.', BOLT: 'BOLT. 3TRIM.' },
};
const ORDINAL = { 2: '2do.', 3: '3er.' };
const refHoja = (nombre) => `'${nombre}'!`;

function copiarTrimestre(hojaOriginal, t) {
  const copia = new Hoja(hojaOriginal.toString());
  for (const [, f] of copia.filas) {
    for (const [columna, c] of f.celdas) {
      if (c.interior && /<f>/.test(c.interior)) {
        let interior = c.interior;
        for (const clave of ['ASIST', 'REG', 'BOLT']) {
          interior = interior.split(escaparXml(refHoja(NOMBRES[1][clave]))).join(escaparXml(refHoja(NOMBRES[t][clave])));
        }
        f.celdas.set(columna, { ...c, interior });
      } else if (/\st="s"/.test(c.atributos)) {
        const texto = textoSi(sst[Number(/<v>(\d+)<\/v>/.exec(c.interior)[1])]);
        if (texto.includes('1er.')) {
          f.celdas.set(columna, {
            atributos: `${sinTipo(c.atributos)} t="inlineStr"`,
            interior: `<is><t xml:space="preserve">${texto.replace('1er.', ORDINAL[t])}</t></is>`,
          });
        }
      }
    }
  }
  return copia;
}
const porTrimestre = { 1: { ASIST: hojas.ASIST, REG: hojas.REG, BOLT: hojas.BOLT } };
for (const t of [2, 3]) {
  porTrimestre[t] = {
    ASIST: copiarTrimestre(hojas.ASIST, t),
    REG: copiarTrimestre(hojas.REG, t),
    BOLT: copiarTrimestre(hojas.BOLT, t),
  };
}

// ── Centralizador y cuadros: referencias al 2.º y 3.º trimestre ─────
for (let fila = 12; fila <= 46; fila += 1) {
  hojas.CENTRAL.poner(`E${fila}`, { formula: `${refHoja(NOMBRES[2].BOLT)}H${fila}` });
  hojas.CENTRAL.poner(`F${fila}`, { formula: `${refHoja(NOMBRES[3].BOLT)}H${fila}` });
}
for (let fila = 5; fila <= 31; fila += 1) {
  const base = hojas.CUADROS.formula(`Q${fila}`);
  if (!base || !base.includes(refHoja(NOMBRES[1].REG))) continue;
  hojas.CUADROS.poner(`U${fila}`, { formula: base.replace(refHoja(NOMBRES[1].REG), refHoja(NOMBRES[2].REG)) });
  hojas.CUADROS.poner(`Y${fila}`, { formula: base.replace(refHoja(NOMBRES[1].REG), refHoja(NOMBRES[3].REG)) });
}
for (const [fila, t] of [[30, 2], [31, 3]]) {
  const rango = `${refHoja(NOMBRES[t].BOLT)}H12:H46`;
  hojas.CUADROS.poner(`E${fila}`, { formula: `COUNTIF(${rango},">=51")` });
  hojas.CUADROS.poner(`H${fila}`, { formula: `COUNTIF(${rango},"<51")-COUNTIF(${rango},"0")` });
}

// El total de estudiantes salía de contar el SEXO (que el sistema no registra):
// se cuenta la lista de la filiación y las divisiones no fallan con 0
hojas.CUADROS.poner('L6', { formula: 'COUNTA(FILIACION!B7:B41)' });
hojas.CUADROS.poner('E7', { formula: 'IF(D9=0,0,(D7*100)/D9)' });
hojas.CUADROS.poner('E8', { formula: 'IF(D9=0,0,(D8*100)/D9)' });
for (const fila of [29, 30, 31]) hojas.CUADROS.poner(`K${fila}`, { formula: `IF($L$6=0,0,(E${fila}*100)/$L$6)` });

// ── Cadenas compartidas: solo las que siguen en uso ─────────────────
const todas = [
  hojas.CARATULA, hojas.FILIACION, hojas.CORREOS, hojas.CUADROS,
  ...[1, 2, 3].flatMap((t) => [porTrimestre[t].ASIST, porTrimestre[t].REG, porTrimestre[t].BOLT]),
  hojas.CENTRAL,
];
const nuevoIndice = new Map();
const nuevasSi = [];
for (const hoja of todas) {
  for (const [, f] of hoja.filas) {
    for (const [columna, c] of f.celdas) {
      if (!/\st="s"/.test(c.atributos) || !c.interior) continue;
      const viejo = Number(/<v>(\d+)<\/v>/.exec(c.interior)[1]);
      if (!nuevoIndice.has(viejo)) { nuevoIndice.set(viejo, nuevasSi.length); nuevasSi.push(sst[viejo]); }
      f.celdas.set(columna, { ...c, interior: `<v>${nuevoIndice.get(viejo)}</v>` });
    }
  }
}
archivos.set('xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${nuevasSi.length}" uniqueCount="${nuevasSi.length}">`
  + nuevasSi.map((si) => `<si>${si}</si>`).join('') + '</sst>');

// ── Escribir las hojas ──────────────────────────────────────────────
const sinPestanaSeleccionada = (xml) => xml.replace(/\stabSelected="1"/g, '');
const xmlHoja = (hoja) => sinPestanaSeleccionada(hoja.toString());

archivos.set('xl/worksheets/sheet1.xml', xmlHoja(hojas.CARATULA).replace('<sheetView ', '<sheetView tabSelected="1" '));
archivos.set('xl/worksheets/sheet2.xml', xmlHoja(hojas.FILIACION));
archivos.set('xl/worksheets/sheet3.xml', xmlHoja(hojas.CORREOS));
archivos.set('xl/worksheets/sheet4.xml', xmlHoja(hojas.CUADROS));
archivos.set('xl/worksheets/sheet5.xml', xmlHoja(hojas.ASIST));
archivos.set('xl/worksheets/sheet6.xml', xmlHoja(hojas.REG));
archivos.set('xl/worksheets/sheet7.xml', xmlHoja(hojas.BOLT));
archivos.set('xl/worksheets/sheet8.xml', xmlHoja(hojas.CENTRAL));

// Copias: sheet9..14 y drawing8..13 (los dibujos tienen el logo y el botón "inicio")
const TIPO_HOJA = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
const TIPO_DIBUJO = 'application/vnd.openxmlformats-officedocument.drawing+xml';
const overrides = [];
const nuevasHojasLibro = []; // { nombre, archivo }
let numHoja = 9;
let numDibujo = 8;
for (const t of [2, 3]) {
  for (const [clave, original] of [['ASIST', 'sheet5'], ['REG', 'sheet6'], ['BOLT', 'sheet7']]) {
    const relsOriginal = leer(`xl/worksheets/_rels/${original}.xml.rels`);
    const relDibujo = /<Relationship [^>]*Target="\.\.\/drawings\/(drawing\d+)\.xml"[^>]*\/>/.exec(relsOriginal);
    const idDibujo = /Id="([^"]+)"/.exec(relDibujo[0])[1];
    const dibujo = `drawing${numDibujo}`;
    archivos.set(`xl/drawings/${dibujo}.xml`, archivos.get(`xl/drawings/${relDibujo[1]}.xml`));
    archivos.set(`xl/drawings/_rels/${dibujo}.xml.rels`, archivos.get(`xl/drawings/_rels/${relDibujo[1]}.xml.rels`));

    const xml = xmlHoja(porTrimestre[t][clave])
      .replace(/<sheetPr codeName="[^"]*"/, '<sheetPr')
      .replace(/(<pageSetup\b[^>]*?)\sr:id="[^"]*"/, '$1');
    archivos.set(`xl/worksheets/sheet${numHoja}.xml`, xml);
    archivos.set(`xl/worksheets/_rels/sheet${numHoja}.xml.rels`, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + `<Relationship Id="${idDibujo}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/${dibujo}.xml"/>`
      + '</Relationships>');
    overrides.push(`<Override PartName="/xl/worksheets/sheet${numHoja}.xml" ContentType="${TIPO_HOJA}"/>`);
    overrides.push(`<Override PartName="/xl/drawings/${dibujo}.xml" ContentType="${TIPO_DIBUJO}"/>`);
    nuevasHojasLibro.push({ nombre: NOMBRES[t][clave], archivo: `sheet${numHoja}` });
    numHoja += 1;
    numDibujo += 1;
  }
}

// ── Libro: orden de hojas, áreas de impresión, recálculo al abrir ───
let rels = leer('xl/_rels/workbook.xml.rels').replace(/<Relationship [^>]*calcChain[^>]*\/>/, '');
nuevasHojasLibro.forEach((h, i) => {
  h.rId = `rIdT${i + 1}`;
  rels = rels.replace('</Relationships>', `<Relationship Id="${h.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${h.archivo}.xml"/></Relationships>`);
});
archivos.set('xl/_rels/workbook.xml.rels', rels);

const orden = [
  ['CARATULA', 4, 'rId1'], ['FILIACION', 6, 'rId2'], ['CORREOS', 37, 'rId3'], ['CUADROS ESTADISTICOS', 36, 'rId4'],
  [NOMBRES[1].ASIST, 9, 'rId5'], [NOMBRES[1].REG, 1, 'rId6'], [NOMBRES[1].BOLT, 3, 'rId7'],
  ...nuevasHojasLibro.map((h, i) => [h.nombre, 40 + i, h.rId]),
  ['CENTRALIZADOR ANUAL', 19, 'rId8'],
];
const indice = (nombre) => orden.findIndex(([n]) => n === nombre);
const areas = [
  [indice('FILIACION'), 'FILIACION!$A$1:$K$41'],
  ...[1, 2, 3].flatMap((t) => [
    [indice(NOMBRES[t].ASIST), `${refHoja(NOMBRES[t].ASIST)}$A$1:$BA$44`],
    [indice(NOMBRES[t].REG), `${refHoja(NOMBRES[t].REG)}$A$1:$AJ$43`],
    [indice(NOMBRES[t].BOLT), `${refHoja(NOMBRES[t].BOLT)}$A$1:$J$46`],
  ]),
  [indice('CENTRALIZADOR ANUAL'), "'CENTRALIZADOR ANUAL'!$A$1:$H$46"],
].sort((a, b) => a[0] - b[0]);

const libro = leer('xl/workbook.xml')
  .replace(/<mc:AlternateContent[\s\S]*?<\/mc:AlternateContent>/, '') // ruta de la computadora del autor
  .replace(/firstSheet="\d+"/, 'firstSheet="0"')
  .replace(/activeTab="\d+"/, 'activeTab="0"')
  .replace(/<sheets>[\s\S]*?<\/sheets>/, `<sheets>${orden.map(([nombre, id, rId]) => `<sheet name="${escaparXml(nombre)}" sheetId="${id}" r:id="${rId}"/>`).join('')}</sheets>`)
  .replace(/<definedNames>[\s\S]*?<\/definedNames>/, '<definedNames>'
    + '<definedName name="AREA" localSheetId="0">CARATULA!$H$23+CARATULA!$R$4:$R$9</definedName>'
    + areas.map(([i, ref]) => `<definedName name="_xlnm.Print_Area" localSheetId="${i}">${escaparXml(ref)}</definedName>`).join('')
    + '</definedNames>')
  .replace(/<calcPr\b([^>]*?)\/>/, (m, attrs) => `<calcPr${attrs.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`);
archivos.set('xl/workbook.xml', libro);

let tipos = leer('[Content_Types].xml').replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, '');
tipos = tipos.replace('</Types>', `${overrides.join('')}</Types>`);
archivos.set('[Content_Types].xml', tipos);
archivos.delete('xl/calcChain.xml');

// ── Propiedades del documento sin autores ───────────────────────────
const AUTOR = 'Sistema Académico UE La Paz "A"';
archivos.set('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
  + `<dc:title>Registro pedagógico</dc:title><dc:creator>${escaparXml(AUTOR)}</dc:creator><cp:lastModifiedBy>${escaparXml(AUTOR)}</cp:lastModifiedBy>`
  + '<dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:modified>'
  + '</cp:coreProperties>');
archivos.set('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'
  + '<Application>Microsoft Excel</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop>'
  + '<LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged><AppVersion>16.0300</AppVersion></Properties>');

// Gráficos: sin los valores guardados del curso original (Excel los recalcula)
for (const nombre of [...archivos.keys()].filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n))) {
  archivos.set(nombre, leer(nombre).replace(/<c:numCache>([\s\S]*?)<\/c:numCache>/g,
    (m, interior) => `<c:numCache>${interior.replace(/<c:pt idx="\d+">[\s\S]*?<\/c:pt>/g, '').replace(/<c:ptCount val="\d+"\/>/, '<c:ptCount val="0"/>')}</c:numCache>`));
}

// Macros: la referencia a MSForms guarda la ruta temporal del autor (C:\Users\<usuario>\...).
// Se reemplaza el usuario por X de la misma longitud (los bytes están sin comprimir
// dentro del flujo, así que el binario sigue siendo válido).
const vba = archivos.get('xl/vbaProject.bin').toString('latin1')
  // eslint-disable-next-line no-control-regex
  .replace(/([A-Za-z]:\\Users\\)([^\\\u0000-\u001f]+)(\\)/g, (m, antes, usuario, despues) => `${antes}${'X'.repeat(usuario.length)}${despues}`);
archivos.set('xl/vbaProject.bin', Buffer.from(vba, 'latin1'));

fs.mkdirSync(path.dirname(destino), { recursive: true });
fs.writeFileSync(destino, escribirZip(archivos));
console.log(`Plantilla creada: ${destino}`);
console.log(`Hojas: ${orden.map(([n]) => n).join(' · ')}`);
