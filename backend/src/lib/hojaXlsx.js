// ════════════════════════════════════════════════════════════════════
// Edición de celdas en el XML de una hoja de Excel (xl/worksheets/sheetN.xml)
// sin librerías externas. Conserva el estilo (atributo s) de cada celda, de
// modo que el archivo mantiene el formato de la plantilla.
// ════════════════════════════════════════════════════════════════════

const escaparXml = (texto) => String(texto)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  // Caracteres de control no válidos en XML 1.0
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

const desescaparXml = (texto) => String(texto)
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&amp;/g, '&');

const columnaANumero = (letras) => [...letras].reduce((n, l) => n * 26 + (l.charCodeAt(0) - 64), 0);
const numeroAColumna = (numero) => {
  let n = numero;
  let letras = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
};

const separarRef = (ref) => {
  const m = /^([A-Z]{1,3})(\d+)$/.exec(ref);
  if (!m) throw new Error(`Referencia de celda inválida: ${ref}`);
  return { columna: columnaANumero(m[1]), fila: Number(m[2]) };
};

const atributo = (atributos, nombre) => {
  const m = new RegExp(`\\s${nombre}="([^"]*)"`).exec(atributos);
  return m ? m[1] : null;
};

/**
 * Desplaza las referencias relativas de una fórmula (las que no llevan $),
 * como hace Excel al copiar una celda. Respeta textos entre comillas.
 */
function desplazarFormula(formula, dFilas, dColumnas) {
  if (!dFilas && !dColumnas) return formula;
  const partes = formula.split(/("(?:[^"]|"")*"|'(?:[^']|'')*')/);
  return partes.map((parte, i) => {
    if (i % 2 === 1) return parte; // texto o nombre de hoja entre comillas
    return parte.replace(/(^|[^A-Za-z0-9_.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g,
      (todo, antes, fijaCol, col, fijaFila, fila) => {
        const nuevaCol = fijaCol ? col : numeroAColumna(columnaANumero(col) + dColumnas);
        const nuevaFila = fijaFila ? fila : String(Number(fila) + dFilas);
        return `${antes}${fijaCol}${nuevaCol}${fijaFila}${nuevaFila}`;
      });
  }).join('');
}

/**
 * Hoja de cálculo editable. Se analiza una sola vez (filas y celdas en mapas)
 * y se vuelve a serializar con toString().
 */
class Hoja {
  constructor(xml) {
    const inicio = xml.search(/<sheetData\s*\/>|<sheetData>/);
    if (inicio < 0) throw new Error('La hoja no tiene sheetData');
    const vacia = /^<sheetData\s*\/>/.exec(xml.slice(inicio));
    const finEtiqueta = vacia ? inicio + vacia[0].length : xml.indexOf('</sheetData>', inicio) + '</sheetData>'.length;
    this.antes = xml.slice(0, inicio);
    this.despues = xml.slice(finEtiqueta);
    const contenido = vacia ? '' : xml.slice(inicio + '<sheetData>'.length, finEtiqueta - '</sheetData>'.length);

    this.filas = new Map(); // número → { atributos, celdas: Map(columna → { atributos, interior }) }
    const reFila = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
    let m;
    while ((m = reFila.exec(contenido))) {
      const numero = Number(atributo(m[1], 'r'));
      const celdas = new Map();
      const reCelda = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let c;
      while ((c = reCelda.exec(m[2] || ''))) {
        const { columna } = separarRef(atributo(c[1], 'r'));
        celdas.set(columna, { atributos: c[1], interior: c[2] ?? null });
      }
      this.filas.set(numero, { atributos: m[1], celdas });
    }
  }

  celda(ref) {
    const { columna, fila } = separarRef(ref);
    return this.filas.get(fila)?.celdas.get(columna) || null;
  }

  // Texto de la fórmula de una celda (sin '=') o null
  formula(ref) {
    const c = this.celda(ref);
    const m = c?.interior && /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(c.interior);
    return m ? desescaparXml(m[1]) : null;
  }

  /**
   * Valor guardado en una celda (para LEER archivos subidos):
   *   { tipo: 'vacio' }
   *   { tipo: 'numero', valor, formula }   formula: true si el valor es el último
   *   { tipo: 'texto', valor, formula }    resultado guardado de una fórmula
   *   { tipo: 'error', valor, formula }    (#REF!, #DIV/0!…)
   * cadenas: lista de cadenas compartidas (leerCadenasCompartidas).
   * Nunca evalúa fórmulas: solo lee lo que Excel dejó guardado.
   */
  valor(ref, cadenas = []) {
    const c = this.celda(ref);
    if (!c || !c.interior) return { tipo: 'vacio' };
    const formula = /<f\b/.test(c.interior);
    const tipo = atributo(c.atributos, 't');
    if (tipo === 'inlineStr') {
      const texto = textoDeNodo(c.interior);
      return texto.trim() ? { tipo: 'texto', valor: texto, formula } : { tipo: 'vacio' };
    }
    const m = /<v>([\s\S]*?)<\/v>/.exec(c.interior);
    if (!m) return { tipo: 'vacio', formula };
    const crudo = desescaparXml(m[1]);
    if (tipo === 's') {
      const texto = cadenas[Number(crudo)] ?? '';
      return texto.trim() ? { tipo: 'texto', valor: texto, formula } : { tipo: 'vacio' };
    }
    if (tipo === 'str') return crudo.trim() ? { tipo: 'texto', valor: crudo, formula } : { tipo: 'vacio', formula };
    if (tipo === 'e') return { tipo: 'error', valor: crudo, formula };
    if (tipo === 'b') return { tipo: 'texto', valor: crudo === '1' ? 'VERDADERO' : 'FALSO', formula };
    const numero = Number(crudo);
    return Number.isFinite(numero) ? { tipo: 'numero', valor: numero, formula } : { tipo: 'texto', valor: crudo, formula };
  }

  estilo(ref) {
    const c = this.celda(ref);
    return c ? atributo(c.atributos, 's') : null;
  }

  /**
   * Escribe una celda conservando su estilo.
   * valor: null (vacía) · número · texto · { formula: '...' } (sin '=')
   */
  poner(ref, valor) {
    const { columna, fila } = separarRef(ref);
    if (!this.filas.has(fila)) this.filas.set(fila, { atributos: ` r="${fila}"`, celdas: new Map() });
    const datosFila = this.filas.get(fila);
    const anterior = datosFila.celdas.get(columna);
    const s = anterior ? atributo(anterior.atributos, 's') : null;
    const base = ` r="${ref}"${s !== null ? ` s="${s}"` : ''}`;

    if (valor === null || valor === undefined || valor === '') {
      datosFila.celdas.set(columna, { atributos: base, interior: null });
    } else if (typeof valor === 'number') {
      if (!Number.isFinite(valor)) throw new Error(`Valor numérico inválido en ${ref}`);
      datosFila.celdas.set(columna, { atributos: base, interior: `<v>${valor}</v>` });
    } else if (typeof valor === 'object' && typeof valor.formula === 'string') {
      datosFila.celdas.set(columna, { atributos: base, interior: `<f>${escaparXml(valor.formula)}</f>` });
    } else {
      datosFila.celdas.set(columna, {
        atributos: `${base} t="inlineStr"`,
        interior: `<is><t xml:space="preserve">${escaparXml(valor)}</t></is>`,
      });
    }
  }

  toString() {
    const filas = [...this.filas.entries()].sort((a, b) => a[0] - b[0]).map(([, f]) => {
      // spans es solo una pista de rendimiento: se quita porque las celdas pueden cambiar
      const atributos = f.atributos.replace(/\sspans="[^"]*"/, '');
      const celdas = [...f.celdas.entries()].sort((a, b) => a[0] - b[0])
        .map(([, c]) => (c.interior === null ? `<c${c.atributos}/>` : `<c${c.atributos}>${c.interior}</c>`))
        .join('');
      return celdas ? `<row${atributos}>${celdas}</row>` : `<row${atributos}/>`;
    }).join('');
    return `${this.antes}<sheetData>${filas}</sheetData>${this.despues}`;
  }
}

// Texto de un nodo <si> o <is> (une los fragmentos <t> del texto enriquecido;
// ignora las anotaciones fonéticas <rPh>)
function textoDeNodo(xml) {
  return [...String(xml).replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map((m) => desescaparXml(m[1])).join('');
}

// Lista de cadenas compartidas de xl/sharedStrings.xml
function leerCadenasCompartidas(xml) {
  if (!xml) return [];
  return [...String(xml).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => (m[1] ? textoDeNodo(m[1]) : ''));
}

module.exports = {
  Hoja,
  leerCadenasCompartidas,
  textoDeNodo,
  escaparXml,
  desescaparXml,
  columnaANumero,
  numeroAColumna,
  separarRef,
  desplazarFormula,
};
