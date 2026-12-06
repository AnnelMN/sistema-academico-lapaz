// Selector compacto de trimestre (control segmentado T1 · T2 · T3).
// El trimestre activo lleva un punto verde: solo en él se registran notas.
const ETIQUETA = { 1: '1.er trimestre', 2: '2.º trimestre', 3: '3.er trimestre' };

export default function SelectorTrimestre({ valor, activo, deshabilitado, motivo, onCambiar }) {
  return (
    <div>
      <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>Trimestre</span>
      <div
        role="radiogroup"
        aria-label="Trimestre"
        title={deshabilitado ? motivo : undefined}
        className="inline-flex p-0.5 rounded-xl"
        style={{ backgroundColor: 'var(--ios-bg)', opacity: deshabilitado ? 0.6 : 1 }}
      >
        {[1, 2, 3].map((t) => {
          const elegido = valor === t;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={elegido}
              aria-label={`${ETIQUETA[t]}${activo === t ? ' (activo)' : ''}`}
              title={`${ETIQUETA[t]}${activo === t ? ' · activo: aquí se registran notas' : ' · solo lectura'}`}
              disabled={deshabilitado}
              onClick={() => !elegido && onCambiar(t)}
              className="relative px-3 py-1.5 rounded-[10px] text-[12px] font-bold tabular-nums transition-colors disabled:cursor-not-allowed"
              style={{
                backgroundColor: elegido ? 'var(--ios-surface)' : 'transparent',
                color: elegido ? 'var(--ios-blue)' : 'var(--ios-secondary)',
                boxShadow: elegido ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
              }}
            >
              T{t}
              {activo === t && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--ios-green)' }} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
