import ImpresionOficial, { CeldaNota, Observacion } from './ImpresionOficial';

// ════════════════════════════════════════════════════════════════════
// Boletín INDIVIDUAL imprimible del estudiante, con la misma apariencia del
// registro oficial. Como el estudiante solo puede ver SUS notas, no se usa el
// centralizador del curso: es la misma tabla del «CENTRALIZADOR ANUAL» con las
// ÁREAS en las filas (1º, 2º y 3º TRIM., PROMEDIO ANUAL y OBSERVACIONES).
// Las notas llegan ya calculadas por el servidor (GET /api/estudiante/notas).
// materias: [{ materia, trimestres: {1,2,3}, anual: { nota, pendiente, parcial } }]
// ════════════════════════════════════════════════════════════════════

export default function BoletinEstudianteImprimible({ datos, materias, umbral = 51 }) {
  if (!datos) return null;
  return (
    <ImpresionOficial
      titulo="BOLETÍN DE CALIFICACIONES"
      datos={[
        ['ESTUDIANTE:', datos.estudiante], ['GESTIÓN:', datos.gestion],
        ['DIRECTOR(A):', datos.director], ['AÑO DE ESCOLARIDAD:', datos.anio],
        ['UNIDAD EDUCATIVA:', datos.unidadEducativa], ['PARALELO:', datos.paralelo],
      ]}
      nota="El promedio anual se calcula cuando los tres trimestres están completos. Resultado de evaluación orientativo hasta el cierre de la gestión."
    >
      <table className="io-tabla">
        <colgroup>
          <col style={{ width: '5%' }} /><col style={{ width: '44%' }} />
          <col style={{ width: '6.5%' }} /><col style={{ width: '6.5%' }} /><col style={{ width: '6.5%' }} />
          <col style={{ width: '7%' }} /><col style={{ width: '24.5%' }} />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2} style={{ fontSize: '11pt' }}>No.</th>
            <th rowSpan={2} style={{ fontSize: '13pt' }}>ÁREAS</th>
            <th colSpan={3} className="g">PROMEDIOS TRIMESTRALES</th>
            <th rowSpan={2} className="v"><span>PROMEDIO ANUAL</span></th>
            <th rowSpan={2} style={{ fontSize: '12pt' }}>OBSERVACIONES</th>
          </tr>
          <tr>
            {['1º TRIM.', '2º TRIM.', '3º TRIM.'].map((t) => <th key={t} className="v"><span style={{ fontSize: '8pt' }}>{t}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {materias.length === 0 ? (
            <tr><td colSpan={7} className="no">Sin áreas registradas en esta gestión.</td></tr>
          ) : materias.map((m, i) => {
            const anual = m.anual && !m.anual.pendiente && !m.anual.parcial ? m.anual.nota : null;
            return (
              <tr key={m.materiaProgramadaId || i}>
                <td className="no">{i + 1}</td>
                <td className="nom">{m.materia}</td>
                <CeldaNota valor={m.trimestres?.[1]} rojoBajo={umbral} />
                <CeldaNota valor={m.trimestres?.[2]} rojoBajo={umbral} />
                <CeldaNota valor={m.trimestres?.[3]} rojoBajo={umbral} />
                <CeldaNota valor={anual} clase="pr" rojoBajo={umbral} />
                <td className="ob"><Observacion nota={anual} umbral={umbral} pendiente={Boolean(m.anual?.pendiente)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ImpresionOficial>
  );
}
