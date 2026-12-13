// Datos institucionales de la CARÁTULA del registro oficial (plantillas/registro_oficial.xlsm),
// para los documentos imprimibles (centralizadores y boletín). Solo lectura; se cachea.
const fs = require('fs');
const path = require('path');
const { leerZip } = require('./zip');
const { Hoja } = require('./hojaXlsx');

const ANIO_ESCOLARIDAD = ['1ro.', '2do.', '3ro.', '4to.', '5to.', '6to.'];
let cache = null;

function datosCaratula() {
  if (cache) return cache;
  const zip = leerZip(fs.readFileSync(path.join(__dirname, '..', '..', 'plantillas', 'registro_oficial.xlsm')));
  const cadenas = [...zip.get('xl/sharedStrings.xml').toString('utf8').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join(''));
  const hoja = new Hoja(zip.get('xl/worksheets/sheet1.xml').toString('utf8'));
  const v = (ref) => String(hoja.valor(ref, cadenas)?.valor ?? '').replace(/&quot;/g, '"').trim();
  cache = { unidadEducativa: v('E8'), nombreUE: v('H16'), departamento: v('H14'), distrito: v('H15'), turno: v('H17'), nivel: v('H18') };
  return cache;
}

const anioEscolaridad = (nivel) => ANIO_ESCOLARIDAD[nivel - 1] || `${nivel}°`;

module.exports = { datosCaratula, anioEscolaridad };
