import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Ventana modal de los módulos de notas.
//
// Se dibuja con un portal directamente en <body>. Así no depende de dónde se use:
// si se dibujara dentro de una tarjeta .ios-card, el `transform` que la tarjeta
// aplica al pasar el mouse convertiría a la tarjeta en la referencia del
// `position: fixed` y la ventana saltaría dentro de ella una y otra vez
// (era la causa del parpadeo de «Importar registro desde Excel»).
//
// - Escape o clic en el fondo cierran (salvo `bloqueado`, p. ej. mientras guarda).
// - Bloquea el desplazamiento de la página mientras está abierta.
export default function Modal({
  titulo, subtitulo, icono: Icono, colorIcono = 'var(--ios-blue)',
  onCerrar, bloqueado = false, pie, ancho = 'max-w-4xl', children,
}) {
  const idTitulo = useId();
  const panel = useRef(null);
  // La última versión de onCerrar/bloqueado, sin volver a registrar el evento
  const cerrarRef = useRef(onCerrar);
  const bloqueadoRef = useRef(bloqueado);
  useEffect(() => { cerrarRef.current = onCerrar; bloqueadoRef.current = bloqueado; });

  useEffect(() => {
    const alTeclear = (e) => {
      if (e.key === 'Escape' && !bloqueadoRef.current) { e.stopPropagation(); cerrarRef.current?.(); }
    };
    document.addEventListener('keydown', alTeclear);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const enfocadoAntes = document.activeElement;
    panel.current?.focus();
    return () => {
      document.removeEventListener('keydown', alTeclear);
      document.body.style.overflow = overflowAnterior;
      if (enfocadoAntes instanceof HTMLElement) enfocadoAntes.focus();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !bloqueado) onCerrar?.(); }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className={`w-full ${ancho} max-h-[92vh] flex flex-col outline-none`}
        style={{ backgroundColor: 'var(--ios-surface)', borderRadius: 'var(--ios-radius-lg)', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}
      >
        <div className="flex items-start gap-3 px-5 pt-5 pb-3" style={{ borderBottom: '1px solid var(--ios-separator)' }}>
          {Icono && <Icono size={20} style={{ color: colorIcono }} className="mt-0.5 shrink-0" />}
          <div className="flex-1 min-w-0">
            <h3 id={idTitulo} className="text-[15px] font-semibold" style={{ color: 'var(--ios-label)' }}>{titulo}</h3>
            {subtitulo && <p className="text-[12px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>{subtitulo}</p>}
          </div>
          <button type="button" onClick={onCerrar} disabled={bloqueado} className="p-1.5 rounded-lg hover:opacity-70 disabled:opacity-40" aria-label="Cerrar" style={{ color: 'var(--ios-secondary)' }}>
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {pie && (
          <div className="flex flex-wrap items-center justify-end gap-3 px-5 py-3.5" style={{ borderTop: '1px solid var(--ios-separator)' }}>
            {pie}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
