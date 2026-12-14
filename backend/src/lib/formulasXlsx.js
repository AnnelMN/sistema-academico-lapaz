// ════════════════════════════════════════════════════════════════════
// Cálculo de las fórmulas de un libro de Excel para guardar su RESULTADO
// (valor en caché, <v>) junto a cada fórmula.
//
// Por qué: Excel abre los archivos descargados de internet en «Vista
// protegida» y ahí NO recalcula; muestra solo los resultados guardados. Sin
// ellos, promedios, boletines y centralizador se ven vacíos hasta que el
// usuario pulsa «Habilitar edición» (o si Excel ya confiaba en el archivo).
// Al abrirlo con la edición habilitada, Excel vuelve a calcular todo
// (fullCalcOnLoad), así que las fórmulas siguen siendo la fuente de verdad.
//
// Cubre las funciones y operadores de la plantilla del registro oficial:
// IF, IFERROR, ROUND, SUM, AVERAGE, COUNT, COUNTA, COUNTIF, INDEX, MATCH,
// MAX, MIN, + - * / ^ &, comparaciones y referencias a otras hojas.
// Una función desconocida da #NAME? (la prueba lo detecta).
// ════════════════════════════════════════════════════════════════════

const { numeroAColumna, columnaANumero, escaparXml, desescaparXml } = require('./hojaXlsx');

const VACIO = Symbol('vacio');

class ErrorExcel {
  constructor(codigo) { this.codigo = codigo; }
}
const ERR = {
  VALOR: new ErrorExcel('#VALUE!'),
  DIV0: new ErrorExcel('#DIV/0!'),
  NA: new ErrorExcel('#N/A'),
  NOMBRE: new ErrorExcel('#NAME?'),
  REF: new ErrorExcel('#REF!'),
};
const esError = (v) => v instanceof ErrorExcel;

// ── Análisis léxico ──────────────────────────────────────────────────
const RE_REF = /^\$?([A-Z]{1,3})\$?(\d+)/;

function leerRef(texto) {
  const m = RE_REF.exec(texto);
  return m ? { largo: m[0].length, col: columnaANumero(m[1]), fila: Number(m[2]) } : null;
}

function tokenizar(formula) {
  const tokens = [];
  let i = 0;
  const resto = () => formula.slice(i);

  // Referencia (o rango) desde la posición actual, con hoja opcional
  const empujarRef = (hoja) => {
    const a = leerRef(resto());
    if (!a) throw new Error(`Referencia inválida en: ${formula}`);
    i += a.largo;
    if (formula[i] === ':') {
      const b = leerRef(formula.slice(i + 1));
      if (!b) throw new Error(`Rango inválido en: ${formula}`);
      i += 1 + b.largo;
      tokens.push({ t: 'rango', hoja, c1: Math.min(a.col, b.col), f1: Math.min(a.fila, b.fila), c2: Math.max(a.col, b.col), f2: Math.max(a.fila, b.fila) });
    } else {
      tokens.push({ t: 'ref', hoja, col: a.col, fila: a.fila });
    }
  };

  while (i < formula.length) {
    const ch = formula[i];
    if (/\s/.test(ch)) { i += 1; continue; }

    if (ch === '"') {
      let j = i + 1;
      let texto = '';
      while (j < formula.length) {
        if (formula[j] === '"') {
          if (formula[j + 1] === '"') { texto += '"'; j += 2; continue; }
          break;
        }
        texto += formula[j];
        j += 1;
      }
      tokens.push({ t: 'str', v: texto });
      i = j + 1;
      continue;
    }

    if (ch === "'") {
      let j = i + 1;
      let hoja = '';
      while (j < formula.length) {
        if (formula[j] === "'") {
          if (formula[j + 1] === "'") { hoja += "'"; j += 2; continue; }
          break;
        }
        hoja += formula[j];
        j += 1;
      }
      if (formula[j + 1] !== '!') throw new Error(`Hoja sin referencia en: ${formula}`);
      i = j + 2;
      empujarRef(hoja);
      continue;
    }

    let m = /^([A-Za-z_][A-Za-z0-9_.]*)!/.exec(resto());
    if (m) { i += m[0].length; empujarRef(m[1]); continue; }

    m = /^([A-Z][A-Z0-9.]*)\(/i.exec(resto());
    if (m) { tokens.push({ t: 'fn', v: m[1].toUpperCase() }); i += m[0].length; continue; }

    m = /^(TRUE|FALSE)(?![A-Za-z0-9_])/i.exec(resto());
    if (m) { tokens.push({ t: 'bool', v: m[1].toUpperCase() === 'TRUE' }); i += m[0].length; continue; }

    if (RE_REF.test(resto()) && !/^\$?[A-Z]{1,3}\$?\d+[A-Za-z_(]/.test(resto())) { empujarRef(null); continue; }

    m = /^\d+(\.\d+)?([eE][+-]?\d+)?|^\.\d+/.exec(resto());
    if (m) { tokens.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }

    m = /^(<=|>=|<>|[-+*/^&=<>%(),])/.exec(resto());
    if (m) { tokens.push({ t: 'op', v: m[1] }); i += m[0].length; continue; }

    m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(resto());
    if (m) { tokens.push({ t: 'nombre', v: m[0] }); i += m[0].length; continue; }

    throw new Error(`Carácter no reconocido «${ch}» en: ${formula}`);
  }
  return tokens;
}

// ── Análisis sintáctico (precedencia de Excel) ───────────────────────
// comparación < & < + - < * / < ^ < signo < %
function analizar(formula) {
  const tokens = tokenizar(formula);
  let p = 0;
  const ver = () => tokens[p];
  const esOp = (v) => ver()?.t === 'op' && ver().v === v;
  const esperar = (v) => {
    if (!esOp(v)) throw new Error(`Se esperaba «${v}» en: ${formula}`);
    p += 1;
  };

  const binario = (siguiente, ops) => () => {
    let izq = siguiente();
    while (ver()?.t === 'op' && ops.includes(ver().v)) {
      const op = tokens[p++].v;
      izq = { t: 'bin', op, a: izq, b: siguiente() };
    }
    return izq;
  };

  let comparacion;
  const primario = () => {
    const tk = tokens[p++];
    if (!tk) throw new Error(`Fórmula incompleta: ${formula}`);
    if (['num', 'str', 'bool', 'ref', 'rango', 'nombre'].includes(tk.t)) return tk;
    if (tk.t === 'fn') {
      const args = [];
      if (!esOp(')')) {
        for (;;) {
          // Argumento omitido (p. ej. IF(A1,,1))
          if (esOp(',') || esOp(')')) args.push({ t: 'omitido' });
          else args.push(comparacion());
          if (esOp(',')) { p += 1; continue; }
          break;
        }
      }
      esperar(')');
      return { t: 'fn', nombre: tk.v, args };
    }
    if (tk.t === 'op' && tk.v === '(') {
      const e = comparacion();
      esperar(')');
      return e;
    }
    throw new Error(`Elemento inesperado en: ${formula}`);
  };
  const porcentaje = () => {
    let e = primario();
    while (esOp('%')) { p += 1; e = { t: 'bin', op: '/', a: e, b: { t: 'num', v: 100 } }; }
    return e;
  };
  const signo = () => {
    if (esOp('-')) { p += 1; return { t: 'neg', a: signo() }; }
    if (esOp('+')) { p += 1; return signo(); }
    return porcentaje();
  };
  const potencia = binario(signo, ['^']);
  const producto = binario(potencia, ['*', '/']);
  const suma = binario(producto, ['+', '-']);
  const concatenacion = binario(suma, ['&']);
  comparacion = binario(concatenacion, ['=', '<>', '<', '>', '<=', '>=']);

  const arbol = comparacion();
  if (p !== tokens.length) throw new Error(`Sobran elementos en: ${formula}`);
  return arbol;
}

// ── Conversiones con las reglas de Excel ─────────────────────────────
function aNumero(v) {
  if (esError(v)) return v;
  if (typeof v === 'number') return v;
  if (v === VACIO) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const texto = String(v).trim();
  if (texto === '') return ERR.VALOR;
  const n = Number(texto);
  return Number.isFinite(n) ? n : ERR.VALOR;
}

const aTexto = (v) => {
  if (v === VACIO) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
};

function aLogico(v) {
  if (esError(v)) return v;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v === VACIO) return false;
  const t = String(v).toUpperCase();
  if (t === 'TRUE') return true;
  if (t === 'FALSE') return false;
  return ERR.VALOR;
}

// Orden de Excel: números < textos < lógicos; textos sin distinguir mayúsculas
function comparar(a, b) {
  let x = a;
  let y = b;
  if (x === VACIO && y === VACIO) return 0;
  if (x === VACIO) x = typeof y === 'number' ? 0 : typeof y === 'boolean' ? false : '';
  if (y === VACIO) y = typeof x === 'number' ? 0 : typeof x === 'boolean' ? false : '';
  const rango = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  if (rango(x) !== rango(y)) return rango(x) - rango(y);
  if (typeof x === 'string') {
    const X = x.toUpperCase();
    const Y = y.toUpperCase();
    return X < Y ? -1 : X > Y ? 1 : 0;
  }
  const nx = Number(x);
  const ny = Number(y);
  return nx < ny ? -1 : nx > ny ? 1 : 0;
}

// ROUND de Excel: la mitad se aleja del cero (2,5 → 3; -2,5 → -3)
function redondear(x, digitos) {
  const f = 10 ** digitos;
  const y = Number((Math.abs(x) * f).toPrecision(15));
  return (Math.sign(x) * Math.round(y)) / f;
}

// ── Libro: hojas por nombre y evaluación con caché ───────────────────
class Libro {
  /**
   * hojas: [{ nombre, hoja }] (hoja = instancia de Hoja)
   * cadenas: cadenas compartidas (xl/sharedStrings.xml)
   */
  constructor(hojas, cadenas = []) {
    this.hojas = new Map(hojas.map(({ nombre, hoja }) => [nombre.toUpperCase(), hoja]));
    this.cadenas = cadenas;
    this.valores = new Map();
    this.arboles = new Map();
    this.enCurso = new Set();
  }

  hoja(nombre) {
    return this.hojas.get(String(nombre).toUpperCase()) || null;
  }

  // Valor de una celda: constante o resultado de su fórmula
  celda(nombreHoja, col, fila) {
    const clave = `${nombreHoja.toUpperCase()}!${col}:${fila}`;
    if (this.valores.has(clave)) return this.valores.get(clave);
    const hoja = this.hoja(nombreHoja);
    if (!hoja) return ERR.REF;
    const ref = `${numeroAColumna(col)}${fila}`;
    const formula = hoja.formula(ref);
    let valor;
    if (formula === null) {
      const v = hoja.valor(ref, this.cadenas);
      if (v.tipo === 'numero') valor = v.valor;
      else if (v.tipo === 'texto') valor = /^(VERDADERO|FALSO)$/.test(v.valor) && /\st="b"/.test(hoja.celda(ref).atributos) ? v.valor === 'VERDADERO' : v.valor;
      else if (v.tipo === 'error') valor = new ErrorExcel(v.valor);
      else valor = VACIO;
    } else {
      // Referencia circular (la plantilla permite iteración): se toma 0
      if (this.enCurso.has(clave)) return 0;
      this.enCurso.add(clave);
      try {
        valor = this.evaluar(this.arbol(formula), nombreHoja);
        if (valor === VACIO) valor = 0; // =A1 con A1 vacía muestra 0
      } finally {
        this.enCurso.delete(clave);
      }
    }
    this.valores.set(clave, valor);
    return valor;
  }

  arbol(formula) {
    if (!this.arboles.has(formula)) this.arboles.set(formula, analizar(formula));
    return this.arboles.get(formula);
  }

  // Lista de { valor, deRef } de un argumento (los rangos y referencias se recorren)
  valoresDe(nodo, hojaActual) {
    if (nodo.t === 'ref') return [{ valor: this.celda(nodo.hoja || hojaActual, nodo.col, nodo.fila), deRef: true }];
    if (nodo.t === 'rango') {
      const lista = [];
      for (let f = nodo.f1; f <= nodo.f2; f += 1) {
        for (let c = nodo.c1; c <= nodo.c2; c += 1) lista.push({ valor: this.celda(nodo.hoja || hojaActual, c, f), deRef: true });
      }
      return lista;
    }
    return [{ valor: this.evaluar(nodo, hojaActual), deRef: false }];
  }

  // Números de los argumentos (SUM, AVERAGE, MAX, MIN): en referencias se
  // ignoran textos y vacías; los valores escritos en la fórmula se convierten
  numeros(args, hojaActual) {
    const lista = [];
    for (const arg of args) {
      for (const { valor, deRef } of this.valoresDe(arg, hojaActual)) {
        if (esError(valor)) return valor;
        if (deRef) {
          if (typeof valor === 'number') lista.push(valor);
        } else {
          const n = aNumero(valor);
          if (esError(n)) return n;
          lista.push(n);
        }
      }
    }
    return lista;
  }

  evaluar(nodo, hojaActual) {
    switch (nodo.t) {
      case 'num': case 'str': case 'bool': return nodo.v;
      case 'omitido': return VACIO;
      case 'nombre': return ERR.NOMBRE;
      case 'ref': return this.celda(nodo.hoja || hojaActual, nodo.col, nodo.fila);
      case 'rango':
        // Un rango suelto como valor: solo si es una sola celda
        return nodo.c1 === nodo.c2 && nodo.f1 === nodo.f2 ? this.celda(nodo.hoja || hojaActual, nodo.c1, nodo.f1) : ERR.VALOR;
      case 'neg': {
        const n = aNumero(this.evaluar(nodo.a, hojaActual));
        return esError(n) ? n : -n;
      }
      case 'bin': return this.binario(nodo, hojaActual);
      case 'fn': return this.funcion(nodo, hojaActual);
      default: throw new Error(`Nodo desconocido: ${nodo.t}`);
    }
  }

  binario({ op, a, b }, hojaActual) {
    const x = this.evaluar(a, hojaActual);
    if (esError(x)) return x;
    const y = this.evaluar(b, hojaActual);
    if (esError(y)) return y;
    if (op === '&') return aTexto(x) + aTexto(y);
    if (['=', '<>', '<', '>', '<=', '>='].includes(op)) {
      const c = comparar(x, y);
      return { '=': c === 0, '<>': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[op];
    }
    const nx = aNumero(x);
    if (esError(nx)) return nx;
    const ny = aNumero(y);
    if (esError(ny)) return ny;
    switch (op) {
      case '+': return nx + ny;
      case '-': return nx - ny;
      case '*': return nx * ny;
      case '/': return ny === 0 ? ERR.DIV0 : nx / ny;
      case '^': return nx ** ny;
      default: throw new Error(`Operador desconocido: ${op}`);
    }
  }

  funcion({ nombre, args }, hojaActual) {
    const ev = (i) => (args[i] ? this.evaluar(args[i], hojaActual) : VACIO);
    switch (nombre) {
      case 'IF': {
        const c = aLogico(ev(0));
        if (esError(c)) return c;
        if (c) return args.length > 1 ? ev(1) : true;
        return args.length > 2 ? ev(2) : false;
      }
      case 'IFERROR': {
        const v = ev(0);
        return esError(v) ? ev(1) : v;
      }
      case 'ROUND': {
        const x = aNumero(ev(0));
        if (esError(x)) return x;
        const d = aNumero(ev(1));
        if (esError(d)) return d;
        return redondear(x, Math.trunc(d));
      }
      case 'SUM': {
        const n = this.numeros(args, hojaActual);
        return esError(n) ? n : n.reduce((s, x) => s + x, 0);
      }
      case 'AVERAGE': {
        const n = this.numeros(args, hojaActual);
        if (esError(n)) return n;
        return n.length ? n.reduce((s, x) => s + x, 0) / n.length : ERR.DIV0;
      }
      case 'MAX': case 'MIN': {
        const n = this.numeros(args, hojaActual);
        if (esError(n)) return n;
        if (!n.length) return 0;
        return nombre === 'MAX' ? Math.max(...n) : Math.min(...n);
      }
      case 'COUNT':
        return args.flatMap((a) => this.valoresDe(a, hojaActual))
          .filter(({ valor, deRef }) => typeof valor === 'number' || (!deRef && !esError(aNumero(valor)) && valor !== VACIO)).length;
      case 'COUNTA':
        return args.flatMap((a) => this.valoresDe(a, hojaActual)).filter(({ valor }) => valor !== VACIO).length;
      case 'COUNTIF': {
        const criterio = ev(1);
        if (esError(criterio)) return criterio;
        const cumple = criterioCountif(criterio);
        return this.valoresDe(args[0], hojaActual).filter(({ valor }) => cumple(valor)).length;
      }
      case 'INDEX': {
        const rango = args[0];
        if (!rango || (rango.t !== 'rango' && rango.t !== 'ref')) return ERR.VALOR;
        const r = { c1: rango.c1 ?? rango.col, f1: rango.f1 ?? rango.fila, c2: rango.c2 ?? rango.col, f2: rango.f2 ?? rango.fila };
        let fila = aNumero(ev(1));
        let columna = args.length > 2 ? aNumero(ev(2)) : 1;
        if (esError(fila)) return fila;
        if (esError(columna)) return columna;
        // Rango de una sola fila: el primer índice es la columna
        if (r.f1 === r.f2 && args.length === 2) { columna = fila; fila = 1; }
        fila = Math.trunc(fila) || 1;
        columna = Math.trunc(columna) || 1;
        if (fila < 1 || columna < 1 || r.f1 + fila - 1 > r.f2 || r.c1 + columna - 1 > r.c2) return ERR.REF;
        const v = this.celda(rango.hoja || hojaActual, r.c1 + columna - 1, r.f1 + fila - 1);
        return v === VACIO ? 0 : v;
      }
      case 'MATCH': {
        const buscado = ev(0);
        if (esError(buscado)) return buscado;
        const tipo = args.length > 2 ? aNumero(ev(2)) : 1;
        const lista = this.valoresDe(args[1], hojaActual).map(({ valor }) => valor);
        if (tipo === 0) {
          const i = lista.findIndex((v) => !esError(v) && v !== VACIO && typeof v === typeof buscado && comparar(v, buscado) === 0);
          return i < 0 ? ERR.NA : i + 1;
        }
        // Coincidencia aproximada (lista ordenada): no la usa la plantilla
        let pos = -1;
        lista.forEach((v, i) => {
          if (v !== VACIO && !esError(v) && (tipo > 0 ? comparar(v, buscado) <= 0 : comparar(v, buscado) >= 0)) pos = i;
        });
        return pos < 0 ? ERR.NA : pos + 1;
      }
      default:
        return ERR.NOMBRE;
    }
  }
}

// Criterio de COUNTIF: "F", ">=51", "<51", "0", 5…
function criterioCountif(criterio) {
  if (typeof criterio === 'number') return (v) => typeof v === 'number' && v === criterio;
  const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(aTexto(criterio));
  const op = m[1] || '=';
  const operando = m[2];
  const numero = operando.trim() !== '' && Number.isFinite(Number(operando)) ? Number(operando) : null;

  if (numero !== null) {
    const prueba = { '=': (x) => x === numero, '<>': (x) => x !== numero, '<': (x) => x < numero, '>': (x) => x > numero, '<=': (x) => x <= numero, '>=': (x) => x >= numero }[op];
    return (v) => {
      if (typeof v === 'number') return prueba(v);
      if (op === '<>') return true;
      // "=5" también cuenta el texto "5"
      return op === '=' && typeof v === 'string' && v.trim() !== '' && Number(v) === numero;
    };
  }

  // Texto con comodines * y ? (~ escapa)
  const patron = new RegExp(`^${operando.replace(/~([*?~])|([*?])|([.+^${}()|[\]\\])/g, (t, esc, comodin, especial) => {
    if (esc) return `\\${esc}`;
    if (comodin) return comodin === '*' ? '[\\s\\S]*' : '[\\s\\S]';
    return `\\${especial}`;
  })}$`, 'i');
  if (op === '=' || op === '<>') {
    const coincide = (v) => {
      if (operando === '') return v === VACIO || v === '';
      return typeof v === 'string' && patron.test(v);
    };
    return op === '=' ? coincide : (v) => !coincide(v);
  }
  return (v) => {
    if (typeof v !== 'string') return false;
    const c = comparar(v, operando);
    return { '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[op];
  };
}

// ── Escritura de los resultados en cada celda con fórmula ────────────
function resultadoXml(valor) {
  if (esError(valor)) return { t: 'e', v: valor.codigo };
  if (typeof valor === 'boolean') return { t: 'b', v: valor ? '1' : '0' };
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return { t: 'e', v: '#NUM!' };
    return { t: null, v: String(Number(valor.toPrecision(15))) };
  }
  if (valor === VACIO) return { t: null, v: '0' };
  return { t: 'str', v: escaparXml(valor) };
}

/**
 * Calcula todas las fórmulas de las hojas y guarda su resultado en caché
 * (la fórmula no cambia). Devuelve la cantidad de fórmulas calculadas.
 */
function calcularLibro(libro) {
  let total = 0;
  for (const [nombre, hoja] of libro.hojas) {
    for (const [fila, datos] of hoja.filas) {
      for (const [col, celda] of datos.celdas) {
        if (!celda.interior || !/<f\b/.test(celda.interior)) continue;
        const { t, v } = resultadoXml(libro.celda(nombre, col, fila));
        const formula = /<f\b[^>]*\/>|<f\b[^>]*>[\s\S]*?<\/f>/.exec(celda.interior)[0];
        celda.atributos = celda.atributos.replace(/\st="[^"]*"/, '') + (t ? ` t="${t}"` : '');
        celda.interior = `${formula}<v>${v}</v>`;
        total += 1;
      }
    }
  }
  return total;
}

/**
 * Hojas del libro en el orden de workbook.xml: [{ nombre, archivo }]
 * (archivo = 'xl/worksheets/sheetN.xml').
 */
function hojasDelLibro(archivos) {
  const libro = archivos.get('xl/workbook.xml').toString('utf8');
  const rels = archivos.get('xl/_rels/workbook.xml.rels').toString('utf8');
  const destinos = new Map();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\sId="([^"]*)"/.exec(m[0])?.[1];
    const destino = /\sTarget="([^"]*)"/.exec(m[0])?.[1];
    if (id && destino) destinos.set(id, destino.replace(/^\/?(xl\/)?/, 'xl/'));
  }
  return [...libro.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    nombre: desescaparXml(/\sname="([^"]*)"/.exec(m[0])[1]),
    archivo: destinos.get(/\sr:id="([^"]*)"/.exec(m[0])[1]),
  })).filter((h) => h.archivo?.startsWith('xl/worksheets/'));
}

module.exports = {
  Libro,
  calcularLibro,
  hojasDelLibro,
  analizar,
  ErrorExcel,
  VACIO,
};
