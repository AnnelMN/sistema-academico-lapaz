import { ESTADOS_CARGA, tinte } from '../../utils/cargaHoraria';

// Barra de carga de un docente: programada frente a autorizada (marca) y al máximo.
// `r` es un resumen del servidor (programadaMes, autorizadaMes, disponibleMes, maximoMes, estado…).
export default function BarraCarga({ r, compacta = false }) {
  if (!r) return null;
  const estado = ESTADOS_CARGA[r.estado] || ESTADOS_CARGA.DENTRO;
  const tope = Math.max(r.maximoMes || 1, r.programadaMes, r.autorizadaMes || 0);
  const pct = (v) => `${Math.min(100, (v / tope) * 100)}%`;
  const excede = r.autorizadaMes !== null && r.programadaMes > r.autorizadaMes;

  return (
    <div className="space-y-1.5">
      {!compacta && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[11.5px]">
          <span style={{ color: 'var(--ios-label)' }}>
            <strong>{r.programadaMes}</strong> h/mes programadas
            <span style={{ color: 'var(--ios-secondary)' }}> ({r.programadaSemana} per./sem)</span>
          </span>
          <span className="font-bold px-2 py-0.5 rounded-full text-[10.5px]" style={{ color: estado.color, backgroundColor: tinte(estado.color) }}>
            {estado.texto}
          </span>
        </div>
      )}
      <div
        className="relative h-2.5 rounded-full overflow-hidden"
        style={{ backgroundColor: 'var(--ios-bg)' }}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={tope}
        aria-valuenow={r.programadaMes}
        aria-label={`Carga programada ${r.programadaMes} horas al mes${r.autorizadaMes !== null ? ` de ${r.autorizadaMes} autorizadas` : ''}`}
      >
        <div className="absolute inset-y-0 left-0 rounded-full transition-all"
          style={{ width: pct(Math.min(r.programadaMes, r.autorizadaMes ?? r.programadaMes)), backgroundColor: excede ? 'var(--ios-orange)' : estado.color }} />
        {excede && (
          <div className="absolute inset-y-0 rounded-r-full" style={{ left: pct(r.autorizadaMes), width: `calc(${pct(r.programadaMes)} - ${pct(r.autorizadaMes)})`, backgroundColor: 'var(--ios-red)' }} />
        )}
        {r.autorizadaMes !== null && (
          <div className="absolute inset-y-0 w-[2px]" style={{ left: pct(r.autorizadaMes), backgroundColor: 'var(--ios-label)' }} title={`Autorizada: ${r.autorizadaMes} h/mes`} />
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-[10.5px]" style={{ color: 'var(--ios-secondary)' }}>
        <span>Autorizada: <strong style={{ color: 'var(--ios-label)' }}>{r.autorizadaMes ?? '—'}</strong>{r.autorizadaMes !== null && ' h/mes'}</span>
        <span>
          Disponible:{' '}
          <strong style={{ color: r.disponibleMes !== null && r.disponibleMes < 0 ? 'var(--ios-red)' : 'var(--ios-label)' }}>
            {r.disponibleMes ?? '—'}
          </strong>
          {r.disponibleMes !== null && ' h/mes'}
        </span>
        <span>Máximo: {r.maximoMes} h/mes{r.excepcion ? ' (excepción)' : ''}</span>
      </div>
    </div>
  );
}
