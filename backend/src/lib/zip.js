const zlib = require('zlib');

// ════════════════════════════════════════════════════════════════════
// Lectura y escritura mínima de archivos ZIP (los .xlsx/.xlsm son ZIP).
// Solo lo necesario para la plantilla del registro oficial: sin ZIP64,
// sin cifrado, métodos 0 (sin comprimir) y 8 (deflate). Usa solo zlib de
// Node para no añadir dependencias.
// ════════════════════════════════════════════════════════════════════

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buffer.length; i += 1) crc = TABLA_CRC[(crc ^ buffer[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

const FIRMA_FIN = 0x06054b50;
const FIRMA_CENTRAL = 0x02014b50;
const FIRMA_LOCAL = 0x04034b50;

/**
 * Lee un ZIP y devuelve un Map nombre → Buffer (contenido sin comprimir),
 * en el mismo orden en que aparecen en el archivo.
 *
 * opciones (para archivos que sube un usuario, que no son de confianza):
 *   incluir(nombre) → boolean   solo se descomprimen las partes que devuelven true
 *   maxEntradas                  máximo de entradas en el directorio del ZIP
 *   maxTamano                    máximo de bytes descomprimidos por parte y en total
 *                                (protege contra "bombas ZIP")
 */
function leerZip(buffer, opciones = {}) {
  const { incluir = null, maxEntradas = Infinity, maxTamano = Infinity } = opciones;
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new Error('El archivo no es un ZIP válido');
  let fin = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i -= 1) {
    if (buffer.readUInt32LE(i) === FIRMA_FIN) { fin = i; break; }
  }
  if (fin < 0) throw new Error('El archivo no es un ZIP válido');

  const cantidad = buffer.readUInt16LE(fin + 10);
  let pos = buffer.readUInt32LE(fin + 16);
  if (cantidad > maxEntradas) throw new Error('El ZIP tiene demasiadas partes');
  const archivos = new Map();
  let total = 0;
  for (let n = 0; n < cantidad; n += 1) {
    if (pos + 46 > buffer.length || buffer.readUInt32LE(pos) !== FIRMA_CENTRAL) throw new Error('Directorio central del ZIP dañado');
    const metodo = buffer.readUInt16LE(pos + 10);
    const tamComprimido = buffer.readUInt32LE(pos + 20);
    const largoNombre = buffer.readUInt16LE(pos + 28);
    const largoExtra = buffer.readUInt16LE(pos + 30);
    const largoComentario = buffer.readUInt16LE(pos + 32);
    const local = buffer.readUInt32LE(pos + 42);
    const nombre = buffer.toString('utf8', pos + 46, pos + 46 + largoNombre);
    pos += 46 + largoNombre + largoExtra + largoComentario;
    if (incluir && !incluir(nombre)) continue;

    if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== FIRMA_LOCAL) throw new Error(`Cabecera local dañada: ${nombre}`);
    const inicio = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    if (inicio + tamComprimido > buffer.length) throw new Error(`Parte incompleta en el ZIP: ${nombre}`);
    const datos = buffer.subarray(inicio, inicio + tamComprimido);
    let contenido;
    if (metodo === 0) contenido = Buffer.from(datos);
    else if (metodo === 8) {
      const limite = Number.isFinite(maxTamano) ? { maxOutputLength: maxTamano } : {};
      try {
        contenido = zlib.inflateRawSync(datos, limite);
      } catch (error) {
        if (error.code === 'ERR_BUFFER_TOO_LARGE') throw new Error('El archivo descomprimido es demasiado grande');
        throw new Error(`Parte dañada en el ZIP: ${nombre}`);
      }
    } else throw new Error(`Método de compresión no soportado (${metodo}) en ${nombre}`);
    total += contenido.length;
    if (contenido.length > maxTamano || total > maxTamano) throw new Error('El archivo descomprimido es demasiado grande');
    archivos.set(nombre, contenido);
  }
  return archivos;
}

/**
 * Escribe un ZIP a partir de un Map (o un iterable de pares) nombre → Buffer | string.
 */
function escribirZip(archivos) {
  const locales = [];
  const centrales = [];
  let desplazamiento = 0;
  // Fecha DOS fija (1/1/2026 00:00): el contenido no depende de la hora
  const horaDos = 0;
  const fechaDos = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const [nombre, contenido] of archivos) {
    const datos = Buffer.isBuffer(contenido) ? contenido : Buffer.from(String(contenido), 'utf8');
    const comprimido = zlib.deflateRawSync(datos, { level: 6 });
    const crc = crc32(datos);
    const nombreBuf = Buffer.from(nombre, 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(FIRMA_LOCAL, 0);
    local.writeUInt16LE(20, 4); // versión necesaria
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(horaDos, 10);
    local.writeUInt16LE(fechaDos, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombreBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(FIRMA_CENTRAL, 0);
    central.writeUInt16LE(20, 4); // versión que lo creó
    central.writeUInt16LE(20, 6); // versión necesaria
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(horaDos, 12);
    central.writeUInt16LE(fechaDos, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombreBuf.length, 28);
    central.writeUInt32LE(desplazamiento, 42);

    locales.push(local, nombreBuf, comprimido);
    centrales.push(central, nombreBuf);
    desplazamiento += local.length + nombreBuf.length + comprimido.length;
  }

  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(FIRMA_FIN, 0);
  const cantidad = centrales.length / 2;
  fin.writeUInt16LE(cantidad, 8);
  fin.writeUInt16LE(cantidad, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, directorio, fin]);
}

module.exports = { leerZip, escribirZip, crc32 };
