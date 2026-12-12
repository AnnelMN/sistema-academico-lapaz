import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Paginación estándar: «Mostrando 1–25 de 1.156» + anterior / siguiente.
 * Sirve tanto para listas paginadas en el navegador (usePaginacion) como en el servidor.
 * No se muestra si todo entra en una página.
 */
export default function Paginacion({ pagina, porPagina, total, onCambiar, className = '' }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (total <= porPagina) return null;
  const desde = (pagina - 1) * porPagina + 1;
  const hasta = Math.min(total, pagina * porPagina);
  const fmt = (n) => n.toLocaleString('es-BO');
  const boton = (habilitado, destino, etiqueta, Icono) => (
    <button
      type="button"
      onClick={() => onCambiar(destino)}
      disabled={!habilitado}
      aria-label={etiqueta}
      title={etiqueta}
      className="w-8 h-8 rounded-xl flex items-center justify-center transition-all disabled:opacity-35"
      style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}
    >
      <Icono size={15} />
    </button>
  );
  return (
    <nav className={`flex items-center justify-between gap-3 flex-wrap ${className}`} aria-label="Paginación">
      <span className="text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--ios-secondary)' }}>
        Mostrando <b style={{ color: 'var(--ios-label)' }}>{fmt(desde)}–{fmt(hasta)}</b> de {fmt(total)}
      </span>
      <div className="flex items-center gap-1.5">
        {boton(pagina > 1, pagina - 1, 'Página anterior', ChevronLeft)}
        <span className="text-[11.5px] font-bold tabular-nums px-2" style={{ color: 'var(--ios-label)' }}>
          {pagina} / {paginas}
        </span>
        {boton(pagina < paginas, pagina + 1, 'Página siguiente', ChevronRight)}
      </div>
    </nav>
  );
}
