import ImpresionOficial, { CeldaNota, Observacion, FILAS_REGISTRO } from './ImpresionOficial';

// ════════════════════════════════════════════════════════════════════
// Centralizadores IMPRIMIBLES con la apariencia del registro oficial (.xlsm):
//   · CentralizadorImprimible: un trimestre, columnas de la hoja «BOLT. nTRIM»
//     (SER 10, SABER 45, HACER 40, AUTOEVALUACIÓN 5, PROMEDIO, OBSERVACIONES).
//   · CentralizadorAnualImprimible: hoja «CENTRALIZADOR ANUAL» (1º, 2º y 3º
//     TRIM., PROMEDIO ANUAL y OBSERVACIONES).
// Las notas llegan ya calculadas por el servidor; aquí no se recalcula nada.
// filas: [{ n, nombre, ser, saber, hacer, autoevaluacion, total, completa, pendiente }]
// filasAnual: [{ n, nombre, t1, t2, t3, anual, pendiente }]
// ════════════════════════════════════════════════════════════════════

const TITULO_TRIMESTRE = { 1: '1er. TRIMESTRE', 2: '2do. TRIMESTRE', 3: '3er. TRIMESTRE' };

const datosEncabezado = (d) => [
  ['DIRECTOR(A):', d.director], ['GESTIÓN:', d.gestion],
  ['DOCENTE:', d.docente], ['AÑO DE ESCOLARIDAD:', d.anio],
  ['ÁREA:', d.area], ['PARALELO:', d.paralelo],
];

// Filas vacías numeradas hasta completar las 35 del registro
const FilasVacias = ({ desde, columnas }) => Array.from({ length: Math.max(0, FILAS_REGISTRO - desde) }, (_, i) => (
  <tr key={`v${i}`}>
    <td className="no">{desde + i + 1}</td>
    {Array.from({ length: columnas - 1 }, (__, k) => <td key={k} className={k === 0 ? 'nom' : undefined} />)}
  </tr>
));

export default function CentralizadorImprimible({ datos, filas, trimestre, umbral = 51 }) {
  if (!datos) return null;
  return (
    <ImpresionOficial titulo={`CENTRALIZADOR DE CALIFICACIONES ${TITULO_TRIMESTRE[trimestre]}`} datos={datosEncabezado(datos)}>
      <table className="io-tabla">
        <colgroup>
          <col style={{ width: '5%' }} /><col style={{ width: '43%' }} />
          <col style={{ width: '6.5%' }} /><col style={{ width: '6.5%' }} /><col style={{ width: '6.5%' }} />
          <col style={{ width: '8.5%' }} /><col style={{ width: '6%' }} /><col style={{ width: '18%' }} />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={3} style={{ fontSize: '11pt' }}>No.</th>
            <th rowSpan={3} style={{ fontSize: '13pt' }}>NOMINA DE ESTUDIANTES</th>
            <th colSpan={3} className="g">VALORACIÓN CUANTITATIVA</th>
            <th rowSpan={2} className="d">AUTOEVAL-<br />UACIÓN</th>
            <th rowSpan={3} className="v"><span>PROMEDIO</span></th>
            <th rowSpan={3} style={{ fontSize: '11pt' }}>OBSERVACIONES</th>
          </tr>
          <tr><th className="d">SER</th><th className="d">SABER</th><th className="d">HACER</th></tr>
          <tr><th className="p">10</th><th className="p">45</th><th className="p">40</th><th className="p">5</th></tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.n}>
              <td className="no">{f.n}</td>
              <td className="nom">{f.nombre}</td>
              <CeldaNota valor={f.ser} /><CeldaNota valor={f.saber} /><CeldaNota valor={f.hacer} /><CeldaNota valor={f.autoevaluacion} />
              <CeldaNota valor={f.completa ? f.total : null} clase="pr" rojoBajo={umbral} />
              <td className="ob"><Observacion nota={f.completa ? f.total : null} umbral={umbral} pendiente={f.pendiente} /></td>
            </tr>
          ))}
          <FilasVacias desde={filas.length} columnas={8} />
        </tbody>
      </table>
    </ImpresionOficial>
  );
}

export function CentralizadorAnualImprimible({ datos, filas, umbral = 51 }) {
  if (!datos) return null;
  return (
    <ImpresionOficial titulo="CENTRALIZADOR ANUAL DE CALIFICACIONES" datos={datosEncabezado(datos)}>
      <table className="io-tabla">
        <colgroup>
          <col style={{ width: '5%' }} /><col style={{ width: '44%' }} />
          <col style={{ width: '6.5%' }} /><col style={{ width: '6.5%' }} /><col style={{ width: '6.5%' }} />
          <col style={{ width: '7%' }} /><col style={{ width: '24.5%' }} />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2} style={{ fontSize: '11pt' }}>No.</th>
            <th rowSpan={2} style={{ fontSize: '13pt' }}>NOMINA DE ESTUDIANTES</th>
            <th colSpan={3} className="g">PROMEDIOS TRIMESTRALES</th>
            <th rowSpan={2} className="v"><span>PROMEDIO ANUAL</span></th>
            <th rowSpan={2} style={{ fontSize: '12pt' }}>OBSERVACIONES</th>
          </tr>
          <tr>
            {['1º TRIM.', '2º TRIM.', '3º TRIM.'].map((t) => <th key={t} className="v"><span style={{ fontSize: '8pt' }}>{t}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.n}>
              <td className="no">{f.n}</td>
              <td className="nom">{f.nombre}</td>
              <CeldaNota valor={f.t1} rojoBajo={umbral} /><CeldaNota valor={f.t2} rojoBajo={umbral} /><CeldaNota valor={f.t3} rojoBajo={umbral} />
              <CeldaNota valor={f.anual} clase="pr" rojoBajo={umbral} />
              <td className="ob"><Observacion nota={f.anual} umbral={umbral} pendiente={f.pendiente} /></td>
            </tr>
          ))}
          <FilasVacias desde={filas.length} columnas={7} />
        </tbody>
      </table>
    </ImpresionOficial>
  );
}
