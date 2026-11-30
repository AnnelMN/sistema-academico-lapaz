import { Info } from 'lucide-react';
import { NIVELES_RIESGO, SIN_PREDICCION, TEXTO_CONFIANZA } from '../../constants/riesgo';

const tinte = (color, pct = 13) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Pastilla con el nivel de riesgo (o «Sin predicción aún»)
export function InsigniaRiesgo({ nivel }) {
  const cfg = NIVELES_RIESGO[nivel] || SIN_PREDICCION;
  const Icono = cfg.icon;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap"
      style={{ color: cfg.color, backgroundColor: tinte(cfg.color) }}>
      <Icono size={12} /> {cfg.label}
    </span>
  );
}

// Barra de confianza del modelo (0–1)
export function BarraConfianza({ valor, nivel }) {
  if (valor === null || valor === undefined) return <span style={{ color: 'var(--ios-tertiary)' }}>—</span>;
  const color = (NIVELES_RIESGO[nivel] || SIN_PREDICCION).color;
  const pct = Math.round(valor * 100);
  return (
    <div className="flex items-center gap-2 w-28" title={TEXTO_CONFIANZA}>
      <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className="text-[11px] font-bold w-9 text-right tabular-nums" style={{ color: 'var(--ios-label)' }}>{pct}%</span>
    </div>
  );
}

// Aviso de supervisión humana (regla de negocio 7)
export function AvisoOrientativo({ quien = 'el docente o el director' }) {
  return (
    <div className="flex gap-3 p-4 rounded-2xl text-[12px] leading-relaxed" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-label)' }}>
      <Info size={17} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-blue)' }} />
      <p>
        La predicción es <strong>orientativa</strong>: estima si el estudiante podría terminar el año con áreas reprobadas
        (riesgo medio: 1 o 2; riesgo alto: 3 o más) a partir de su promedio y asistencia en <strong>todas sus materias</strong>,
        las áreas que hoy reprueba, su curso y el trimestre. La decisión pedagógica es siempre de {quien}.
        La <strong>confianza</strong> indica qué tan seguro está el modelo de su respuesta; no es la probabilidad de reprobar.
      </p>
    </div>
  );
}
