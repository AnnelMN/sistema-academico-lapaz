// ════════════════════════════════════════════════════════════════════
// Fotos de perfil: solo JPEG, pequeñas y SIN metadatos.
// El navegador ya reduce la foto a 256 px; aquí se valida de verdad (no se confía
// en el cliente): firma JPEG, estructura de segmentos y tamaño. Se eliminan los
// segmentos APP1–APP15 y COM (EXIF con ubicación GPS, fecha, modelo de cámara,
// miniaturas…), que no hacen falta para mostrar la imagen.
// ════════════════════════════════════════════════════════════════════

const MAX_BYTES_FOTO = 256 * 1024;

class ErrorImagen extends Error {
  constructor(mensaje) { super(mensaje); this.status = 400; }
}

/**
 * Devuelve un Buffer JPEG limpio (sin APP1–APP15 ni COM) o lanza ErrorImagen.
 */
function limpiarJpeg(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) throw new ErrorImagen('No se recibió ninguna imagen');
  if (buffer.length > MAX_BYTES_FOTO) throw new ErrorImagen('La foto es demasiado grande (máximo 256 KB)');
  if (buffer[0] !== 0xFF || buffer[1] !== 0xD8) throw new ErrorImagen('La foto debe ser una imagen JPEG');

  const partes = [buffer.subarray(0, 2)]; // SOI
  let pos = 2;
  while (pos < buffer.length) {
    if (buffer[pos] !== 0xFF) throw new ErrorImagen('La imagen JPEG está dañada');
    const marcador = buffer[pos + 1];
    if (marcador === 0xD9) { partes.push(buffer.subarray(pos, pos + 2)); pos += 2; break; } // EOI
    if (marcador === 0xDA) { // SOS: desde aquí van los datos de la imagen hasta el final
      partes.push(buffer.subarray(pos));
      pos = buffer.length;
      break;
    }
    if (pos + 4 > buffer.length) throw new ErrorImagen('La imagen JPEG está incompleta');
    const largo = buffer.readUInt16BE(pos + 2);
    if (largo < 2 || pos + 2 + largo > buffer.length) throw new ErrorImagen('La imagen JPEG está dañada');
    const esMetadato = (marcador >= 0xE1 && marcador <= 0xEF) || marcador === 0xFE;
    if (!esMetadato) partes.push(buffer.subarray(pos, pos + 2 + largo));
    pos += 2 + largo;
  }
  const limpio = Buffer.concat(partes);
  if (!limpio.includes(Buffer.from([0xFF, 0xDA]))) throw new ErrorImagen('La imagen JPEG está incompleta');
  return limpio;
}

module.exports = { limpiarJpeg, ErrorImagen, MAX_BYTES_FOTO };
