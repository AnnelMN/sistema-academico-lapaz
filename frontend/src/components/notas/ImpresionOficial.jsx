import { createPortal } from 'react-dom';
import escudoEstado from '../../assets/registro_escudo_estado.jpeg';
import logoUE from '../../assets/registro_logo_ue.png';

// ════════════════════════════════════════════════════════════════════
// Base de los documentos IMPRIMIBLES con la apariencia del registro oficial
// (plantilla registro_oficial.xlsm, hoja «CENTRALIZADOR ANUAL»): escudo del
// Estado y logo de la U.E. (imágenes de la plantilla), título en Berlin Sans FB,
// datos en Cambria, tabla con encabezado #B7DEE8 y bordes negros, notas en Arial,
// menor a 51 en #9C0006, APROBADO en #16365C y REPROBADO en #9C0006.
// Solo es visible al imprimir, cuando <html> tiene la clase «imprimiendo-oficial».
// ════════════════════════════════════════════════════════════════════

export const ROJO = '#9C0006';
export const AZUL = '#16365C';
export const FILAS_REGISTRO = 35; // filas del registro oficial

const ESTILOS = `
.impresion-oficial { display: none; }
@media print {
  @page { size: A4 portrait; margin: 10mm; }
  html.imprimiendo-oficial, html.imprimiendo-oficial body { background: #fff !important; }
  html.imprimiendo-oficial body > *:not(.impresion-oficial) { display: none !important; }
  html.imprimiendo-oficial .impresion-oficial { display: block; }
}
.impresion-oficial, .impresion-oficial * {
  color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box;
}
.io-cabecera { display: grid; grid-template-columns: 78px 1fr 160px; align-items: end; margin-bottom: 8px; }
.io-cabecera .escudo { width: 70px; height: 70px; object-fit: contain; }
.io-cabecera .logo { width: 158px; height: auto; justify-self: end; }
.io-titulo { font-family: 'Berlin Sans FB', 'Century Gothic', 'Trebuchet MS', sans-serif; font-size: 13.5pt; text-align: center; padding-bottom: 4px; white-space: nowrap; }
.io-datos { width: 100%; border-collapse: collapse; font-family: Cambria, Georgia, 'Times New Roman', serif; font-size: 10.5pt; margin-bottom: 8px; }
.io-datos td { padding: 1px 4px; border: none; }
.io-datos .et { font-weight: 700; white-space: nowrap; }
.io-tabla { width: 100%; border-collapse: collapse; table-layout: fixed; border: 2px solid #000; }
.io-tabla th, .io-tabla td { border: 1px solid #000; }
.io-tabla thead { display: table-header-group; }
.io-tabla thead tr:last-child th { border-bottom: 2px solid #000; }
.io-tabla th { background: #B7DEE8; font-family: Calibri, Carlito, Arial, sans-serif; font-weight: 700; text-align: center; vertical-align: middle; padding: 2px; line-height: 1.1; }
.io-tabla th.g { font-size: 8pt; font-weight: 400; }
.io-tabla th.d { font-size: 7.5pt; font-weight: 400; }
.io-tabla th.p { font-size: 10pt; }
.io-tabla th.v span { writing-mode: vertical-rl; transform: rotate(180deg); display: inline-block; font-size: 9pt; padding: 2px 0; }
.io-tabla td { height: 19px; padding: 0 4px; vertical-align: middle; }
.io-tabla tr { page-break-inside: avoid; break-inside: avoid; }
.io-tabla td.no { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 10pt; text-align: center; }
.io-tabla td.nom { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 11pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-left: 6px; }
.io-tabla td.nt { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; text-align: center; }
.io-tabla td.pr { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; font-weight: 700; text-align: center; }
.io-tabla td.ob { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 9.5pt; font-weight: 700; text-align: center; }
.io-nota { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 8pt; margin-top: 6px; }
`;

/** Celda de nota: entero o vacía; menor a `rojoBajo` en rojo (como el formato condicional del registro). */
export function CeldaNota({ valor, clase = 'nt', rojoBajo = null }) {
  const entero = Number.isInteger(valor);
  return (
    <td className={clase} style={entero && rojoBajo !== null && valor < rojoBajo ? { color: ROJO } : undefined}>
      {entero ? valor : ''}
    </td>
  );
}

/** Texto de la observación como en el centralizador: APROBADO (azul) / REPROBADO (rojo). */
export function Observacion({ nota, umbral = 51, pendiente = false }) {
  if (Number.isInteger(nota)) return nota >= umbral ? <span style={{ color: AZUL }}>APROBADO</span> : <span style={{ color: ROJO }}>REPROBADO</span>;
  return pendiente ? <span style={{ color: '#595959' }}>PENDIENTE</span> : null;
}

/**
 * Documento oficial: cabecera con logos, título, datos (pares [etiqueta, valor] en dos
 * columnas) y el contenido (la tabla). Se dibuja en <body> y solo se ve al imprimir.
 */
export default function ImpresionOficial({ titulo, datos = [], children, nota }) {
  const filas = [];
  for (let i = 0; i < datos.length; i += 2) filas.push([datos[i], datos[i + 1]]);
  return createPortal(
    <div className="impresion-oficial" aria-hidden="true">
      <style>{ESTILOS}</style>
      <div className="io-cabecera">
        <img className="escudo" src={escudoEstado} alt="" />
        <div className="io-titulo">{titulo}</div>
        <img className="logo" src={logoUE} alt="" />
      </div>
      <table className="io-datos">
        <colgroup><col style={{ width: '17%' }} /><col style={{ width: '40%' }} /><col style={{ width: '25%' }} /><col style={{ width: '18%' }} /></colgroup>
        <tbody>
          {filas.map(([a, b], i) => (
            <tr key={i}>
              <td className="et">{a?.[0]}</td><td>{a?.[1]}</td>
              <td className="et">{b?.[0]}</td><td>{b?.[1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {children}
      {nota && <div className="io-nota">{nota}</div>}
    </div>,
    document.body,
  );
}
