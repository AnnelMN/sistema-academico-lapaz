import { CheckCircle2, XCircle, Clock3, FileCheck2, CircleDashed } from 'lucide-react';
import { ESTADOS_ASISTENCIA, SIN_MARCAR } from '../../constants/estadosAsistencia';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const ICONOS = {
  PRESENTE: CheckCircle2,
  AUSENTE: XCircle,
  ATRASO: Clock3,
  JUSTIFICADO: FileCheck2,
  SIN_MARCAR: CircleDashed,
};

// Resumen del día: tarjetas por estado y una barra con la proporción de cada uno.
// estudiantes: [{ estadoHoy: 'PRESENTE' | 'AUSENTE' | 'ATRASO' | 'JUSTIFICADO' | null }]
const ResumenAsistenciaDia = ({ estudiantes }) => {
  const total = estudiantes.length;
  const filas = [
    ...Object.entries(ESTADOS_ASISTENCIA).map(([clave, cfg]) => ({
      clave, ...cfg, valor: estudiantes.filter((e) => e.estadoHoy === clave).length,
    })),
    { clave: 'SIN_MARCAR', ...SIN_MARCAR, valor: estudiantes.filter((e) => e.estadoHoy === null || e.estadoHoy === undefined).length },
  ];

  return (
    <div className="ios-card p-4 space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {filas.map(({ clave, codigo, plural, color, valor }) => {
          const Icono = ICONOS[clave];
          return (
            <div key={clave} className="flex items-center gap-3 p-2.5 rounded-2xl" style={{ backgroundColor: 'var(--ios-bg)' }}>
              <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
                <Icono size={17} />
              </span>
              <div className="min-w-0">
                <div className="text-[20px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
                <div className="text-[10px] font-semibold uppercase tracking-wide mt-1 truncate" style={{ color: 'var(--ios-tertiary)' }}>
                  {clave === 'SIN_MARCAR' ? plural : `${plural} (${codigo})`}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {total > 0 && (
        <div
          className="flex h-2.5 rounded-full overflow-hidden gap-[2px]"
          role="img"
          aria-label={filas.filter((f) => f.valor).map((f) => `${f.plural}: ${f.valor}`).join(', ')}
          style={{ backgroundColor: 'var(--ios-separator-2)' }}
        >
          {filas.filter((f) => f.valor > 0).map((f) => (
            <div
              key={f.clave}
              title={`${f.plural}: ${f.valor} de ${total}`}
              style={{
                width: `${(f.valor / total) * 100}%`,
                backgroundColor: f.clave === 'SIN_MARCAR' ? 'var(--ios-separator)' : f.color,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ResumenAsistenciaDia;
