// Búsqueda de texto en el servidor: sin distinguir mayúsculas ni tildes
// («maria» encuentra «María») y por palabras («ana 3» exige ambas).
// Usa $queryRaw con plantilla etiquetada (parámetros, nunca texto concatenado).
const MAX_CONSULTA = 100;
const CON_TILDE = 'áàäâéèëêíìïîóòöôúùüûñ';
const SIN_TILDE = 'aaaaeeeeiiiioooouuuun';

// Palabras de la consulta, normalizadas (máx. 6 palabras de 100 caracteres en total)
function palabrasDe(consulta) {
  return String(consulta ?? '')
    .slice(0, MAX_CONSULTA)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    // \ % y _ son especiales en LIKE: se escapan para buscarlos como texto
    .map((p) => `%${p.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
}

// Ids de usuarios cuyo nombre o correo contiene TODAS las palabras; null = sin búsqueda
async function idsUsuariosQueCoinciden(db, consulta) {
  const patrones = palabrasDe(consulta);
  if (!patrones.length) return null;
  const filas = await db.$queryRaw`
    SELECT id FROM usuarios
    WHERE translate(lower(nombre || ' ' || email), ${CON_TILDE}, ${SIN_TILDE}) LIKE ALL (${patrones}::text[])`;
  return filas.map((f) => f.id);
}

module.exports = { palabrasDe, idsUsuariosQueCoinciden, MAX_CONSULTA };
