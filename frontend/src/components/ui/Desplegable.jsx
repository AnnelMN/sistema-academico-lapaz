import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Sección desplegable (cerrada por defecto) con el estilo institucional.
 * titulo: texto principal · resumen: una línea opcional que se ve aun cerrada
 * icono: componente de lucide-react · extra: contenido a la derecha del título (p. ej. una pastilla)
 * tarjeta: false para usarla dentro de otra tarjeta (sin fondo ni sombra propios)
 * abierto + onCambiar (opcionales): estado controlado por el padre, p. ej. para que
 * siga abierta aunque el contenido se vuelva a cargar
 */
export default function Desplegable({
  titulo, resumen, icono: Icono, extra, children, abiertoInicial = false, tarjeta = true, className = '',
  abierto: abiertoControlado, onCambiar,
}) {
  const [abiertoPropio, setAbiertoPropio] = useState(abiertoInicial);
  const controlado = typeof abiertoControlado === 'boolean';
  const abierto = controlado ? abiertoControlado : abiertoPropio;
  const alternar = () => (controlado ? onCambiar?.(!abierto) : setAbiertoPropio((a) => !a));
  const idContenido = useId();
  return (
    <section className={`${tarjeta ? 'ios-card' : 'rounded-2xl'} overflow-hidden ${className}`}
      style={tarjeta ? undefined : { border: '1px solid var(--ios-separator-2)' }}>
      <button
        type="button"
        onClick={alternar}
        aria-expanded={abierto}
        aria-controls={idContenido}
        className="w-full flex items-center gap-3 px-5 py-4 text-left transition-colors hover:brightness-[0.98]"
      >
        {Icono && (
          <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}>
            <Icono size={16} />
          </span>
        )}
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>{titulo}</span>
          {resumen && <span className="block text-[11.5px] truncate" style={{ color: 'var(--ios-secondary)' }}>{resumen}</span>}
        </span>
        {extra}
        <ChevronDown size={16} className={`flex-shrink-0 transition-transform ${abierto ? 'rotate-180' : ''}`} style={{ color: 'var(--ios-secondary)' }} />
      </button>
      {abierto && (
        <div id={idContenido} className="px-5 pb-5 pt-1" style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
          {children}
        </div>
      )}
    </section>
  );
}
