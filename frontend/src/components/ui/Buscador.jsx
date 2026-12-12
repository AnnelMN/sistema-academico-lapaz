import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

/**
 * Campo de búsqueda estándar del sistema.
 * - `retardo` (ms): espera a que la persona deje de escribir antes de avisar
 *   (útil cuando cada búsqueda consulta al servidor). 0 = inmediato.
 * - Botón para limpiar y tecla Esc.
 */
export default function Buscador({
  valor, onCambiar, placeholder = 'Buscar…', retardo = 0, etiqueta = 'Buscar', className = '', autoFocus = false, id,
}) {
  const [texto, setTexto] = useState(valor ?? '');
  const temporizador = useRef(null);
  const ultimoEnviado = useRef(valor ?? '');

  // Si el valor cambia desde afuera (p. ej. «Limpiar filtros»), se refleja aquí
  useEffect(() => {
    if ((valor ?? '') !== ultimoEnviado.current) {
      ultimoEnviado.current = valor ?? '';
      setTexto(valor ?? '');
    }
  }, [valor]);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  const enviar = (nuevo) => {
    ultimoEnviado.current = nuevo;
    onCambiar(nuevo);
  };

  const cambiar = (nuevo) => {
    setTexto(nuevo);
    clearTimeout(temporizador.current);
    if (!retardo || nuevo === '') enviar(nuevo);
    else temporizador.current = setTimeout(() => enviar(nuevo), retardo);
  };

  return (
    <div className={`relative ${className}`}>
      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" size={15} style={{ color: 'var(--ios-tertiary)' }} />
      <input
        id={id}
        type="search"
        value={texto}
        onChange={(e) => cambiar(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && texto) { e.preventDefault(); cambiar(''); } }}
        placeholder={placeholder}
        aria-label={etiqueta}
        autoFocus={autoFocus}
        autoComplete="off"
        className="ios-input pl-10 pr-9 py-2.5 text-[12.5px] [&::-webkit-search-cancel-button]:hidden"
      />
      {texto && (
        <button
          type="button"
          onClick={() => cambiar('')}
          aria-label="Limpiar búsqueda"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full"
          style={{ color: 'var(--ios-tertiary)' }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
