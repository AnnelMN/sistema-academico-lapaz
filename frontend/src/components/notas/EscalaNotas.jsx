import { COLOR_DIMENSION } from '../../constants/coloresNotas';

const PARTES = [
  { clave: 'SER', texto: 'SER', puntos: 10 },
  { clave: 'SABER', texto: 'SABER', puntos: 45 },
  { clave: 'HACER', texto: 'HACER', puntos: 40 },
  { clave: 'AUTOEVALUACION', texto: 'AUTOEV.', puntos: 5 },
];

// Leyenda de la escala del colegio: SER 10 + SABER 45 + HACER 40 + AUTOEV. 5 = 100
const EscalaNotas = ({ umbral = 51 }) => (
  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
    {PARTES.map(({ clave, texto, puntos }, i) => (
      <span key={clave} className="flex items-center gap-1.5">
        {i > 0 && <span style={{ color: 'var(--ios-tertiary)' }}>+</span>}
        <span
          className="px-2 py-0.5 rounded-md"
          style={{ color: COLOR_DIMENSION[clave], backgroundColor: `color-mix(in srgb, ${COLOR_DIMENSION[clave]} 12%, transparent)` }}
        >
          {texto} {puntos}
        </span>
      </span>
    ))}
    <span style={{ color: 'var(--ios-tertiary)' }}>=</span>
    <span className="px-2 py-0.5 rounded-md" style={{ color: 'var(--ios-label)', backgroundColor: 'var(--ios-surface-2)' }}>100</span>
    <span className="font-semibold ml-1" style={{ color: 'var(--ios-secondary)' }}>· aprueba con {umbral}</span>
    <span className="font-semibold ml-1" style={{ color: 'var(--ios-secondary)' }} title="El docente escribe NP en la casilla: vale 0 y se avisa al tutor">
      · <span style={{ color: 'var(--ios-orange)' }}>NP</span> = no presentó (vale 0)
    </span>
  </div>
);

export default EscalaNotas;
