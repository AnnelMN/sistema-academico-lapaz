import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { coincide } from '../../utils/texto';

const MAX_VISIBLES = 100; // nunca se dibujan miles de opciones: se pide afinar la búsqueda
const ALTO_PANEL = 350;   // alto aproximado del panel (buscador + lista de máx. 18 rem)

/**
 * Selector con buscador (para listas largas: docentes, estudiantes, materias…).
 * opciones: [{ valor, etiqueta, detalle?, grupo?, deshabilitado? }]
 * Teclado: ↑ ↓ para moverse, Enter para elegir, Esc para cerrar.
 */
export default function SelectorBuscable({
  opciones, valor, onCambiar, placeholder = 'Elegir…', etiqueta, id, disabled = false,
  textoVacio = 'Sin resultados', className = '', permitirVacio = false, textoVacioOpcion = 'Ninguno',
}) {
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState('');
  const [activo, setActivo] = useState(0);
  const [posicion, setPosicion] = useState(null); // { left, width, top | bottom }
  const contenedor = useRef(null);
  const boton = useRef(null);
  const panel = useRef(null);
  const lista = useRef(null);
  const idLista = useId();

  const seleccionada = opciones.find((o) => o.valor === valor);

  const filtradas = useMemo(() => {
    const base = opciones.filter((o) => coincide(consulta, o.etiqueta, o.detalle, o.grupo));
    return permitirVacio && !consulta ? [{ valor: '', etiqueta: textoVacioOpcion }, ...base] : base;
  }, [opciones, consulta, permitirVacio, textoVacioOpcion]);
  const visibles = filtradas.slice(0, MAX_VISIBLES);

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => {
      if (!contenedor.current?.contains(e.target) && !panel.current?.contains(e.target)) setAbierto(false);
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierto]);

  // El panel se dibuja en <body> con posición fija: así ninguna tarjeta con
  // overflow oculto lo recorta (antes la lista quedaba invisible y la pantalla
  // parecía congelada). Si no hay espacio abajo, se abre hacia arriba.
  useLayoutEffect(() => {
    if (!abierto) return undefined;
    const ubicar = () => {
      const r = boton.current?.getBoundingClientRect();
      if (!r) return;
      const abajo = window.innerHeight - r.bottom;
      const haciaArriba = abajo < ALTO_PANEL && r.top > abajo;
      const ancho = Math.max(r.width, 260);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8));
      setPosicion(haciaArriba
        ? { left, width: ancho, bottom: window.innerHeight - r.top + 6 }
        : { left, width: ancho, top: r.bottom + 6 });
    };
    ubicar();
    window.addEventListener('resize', ubicar);
    window.addEventListener('scroll', ubicar, true); // también el scroll de contenedores internos
    return () => {
      window.removeEventListener('resize', ubicar);
      window.removeEventListener('scroll', ubicar, true);
    };
  }, [abierto]);

  // Mantiene visible la opción activa al moverse con el teclado
  useEffect(() => {
    lista.current?.querySelector(`[data-indice="${activo}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activo]);

  const abrir = () => {
    if (disabled) return;
    setConsulta('');
    setActivo(Math.max(0, visibles.findIndex((o) => o.valor === valor)));
    setAbierto(true);
  };

  const elegir = (o) => {
    if (!o || o.deshabilitado) return;
    onCambiar(o.valor);
    setAbierto(false);
  };

  const teclado = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActivo((i) => Math.min(visibles.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); elegir(visibles[activo]); }
    else if (e.key === 'Escape') { e.preventDefault(); setAbierto(false); }
  };

  return (
    <div ref={contenedor} className={`relative ${className}`}>
      <button
        ref={boton}
        id={id}
        type="button"
        onClick={() => (abierto ? setAbierto(false) : abrir())}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={etiqueta}
        className="ios-input w-full text-[12px] py-2.5 pl-4 pr-9 text-left flex items-center gap-2 disabled:opacity-60"
      >
        <span className="truncate flex-1" style={{ color: seleccionada ? 'var(--ios-label)' : 'var(--ios-tertiary)' }}>
          {seleccionada ? seleccionada.etiqueta : placeholder}
        </span>
        {seleccionada?.detalle && <span className="truncate text-[11px] hidden sm:inline max-w-[45%]" style={{ color: 'var(--ios-tertiary)' }}>{seleccionada.detalle}</span>}
        <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-secondary)' }} />
      </button>

      {abierto && posicion && createPortal(
        <div
          ref={panel}
          className="fixed z-[1000] rounded-2xl overflow-hidden"
          style={{ ...posicion, backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)', border: '1px solid var(--ios-separator)' }}
        >
          <div className="p-2 relative" style={{ borderBottom: '1px solid var(--ios-separator-2)' }}>
            <Search size={14} className="absolute left-5 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
            <input
              autoFocus
              value={consulta}
              onChange={(e) => { setConsulta(e.target.value); setActivo(0); }}
              onKeyDown={teclado}
              placeholder="Escriba para buscar…"
              aria-controls={idLista}
              aria-label={`Buscar en ${etiqueta || 'la lista'}`}
              autoComplete="off"
              className="w-full rounded-xl py-2 pl-9 pr-3 text-[12.5px] outline-none"
              style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}
            />
          </div>
          <ul ref={lista} id={idLista} role="listbox" className="max-h-72 overflow-y-auto py-1">
            {visibles.length === 0 && (
              <li className="px-4 py-3 text-[12px]" style={{ color: 'var(--ios-secondary)' }}>{textoVacio}</li>
            )}
            {visibles.map((o, i) => {
              const encabezado = o.grupo && o.grupo !== visibles[i - 1]?.grupo ? o.grupo : null;
              const marcado = o.valor === valor;
              return (
                <li key={`${o.valor}-${i}`} role="presentation">
                  {encabezado && (
                    <div className="px-4 pt-2.5 pb-1 text-[9.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-tertiary)' }}>{encabezado}</div>
                  )}
                  <div
                    role="option"
                    aria-selected={marcado}
                    aria-disabled={o.deshabilitado || undefined}
                    data-indice={i}
                    onMouseEnter={() => setActivo(i)}
                    onMouseDown={(e) => { e.preventDefault(); elegir(o); }}
                    className="px-4 py-2 flex items-center gap-2 text-[12.5px] cursor-pointer"
                    style={{
                      backgroundColor: i === activo ? 'var(--ios-blue-light)' : 'transparent',
                      color: o.deshabilitado ? 'var(--ios-tertiary)' : 'var(--ios-label)',
                      cursor: o.deshabilitado ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <span className="flex-1 min-w-0">
                      <span className="block truncate font-semibold">{o.etiqueta}</span>
                      {o.detalle && <span className="block truncate text-[11px]" style={{ color: 'var(--ios-secondary)' }}>{o.detalle}</span>}
                    </span>
                    {marcado && <Check size={14} style={{ color: 'var(--ios-blue)' }} />}
                  </div>
                </li>
              );
            })}
            {filtradas.length > MAX_VISIBLES && (
              <li className="px-4 py-2 text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
                {filtradas.length - MAX_VISIBLES} resultado(s) más: escriba para afinar la búsqueda.
              </li>
            )}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  );
}
