// Utilidades de texto para buscadores: sin distinguir mayúsculas ni tildes
// («Maria» encuentra «María»; «matematica» encuentra «Matemáticas»).

export const normalizar = (valor) => String(valor ?? '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .trim();

// true si TODAS las palabras de la consulta aparecen en alguno de los campos
// («ana 3 a» encuentra a «Ana Condori» de «3° A»).
export function coincide(consulta, ...campos) {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;
  const texto = campos.map(normalizar).join(' ');
  return palabras.every((p) => texto.includes(p));
}

// Filtra una lista con una consulta; `campos(item)` devuelve los textos a revisar
export const filtrarPorTexto = (lista, consulta, campos) => (
  normalizar(consulta) ? lista.filter((item) => coincide(consulta, ...[].concat(campos(item)))) : lista
);

// «3° A», con el mismo formato en todo el sistema
export const nombreCurso = (curso) => (curso ? `${curso.nivel}° ${curso.paralelo}` : '');
