import { useMemo, useRef, useState } from 'react';
import {
  SlidersHorizontal, Plus, Pencil, Trash2, Check, X, Loader2, CheckCircle, AlertCircle, AlertTriangle, Lock,
} from 'lucide-react';
import Modal from './Modal';
import { guardarCasillas } from '../../services/notas.service';
import { DIMENSIONES, PESOS } from '../../utils/calculoNotas';
import { COLOR_DIMENSION } from '../../constants/coloresNotas';

// «Gestionar casillas»: botón discreto + ventana para agregar, renombrar y eliminar
// las casillas de SER, SABER y HACER del trimestre de la planilla (solo el activo
// es editable; lo valida también el servidor). Cada acción se guarda al instante
// con PUT /api/notas/casillas, que recibe la lista COMPLETA de la dimensión.
// En SER la casilla de asistencia la crea y calcula el sistema.

const MAX_CASILLAS = 20;
const MAX_NOMBRE = 60;
const ETIQUETA_TRIMESTRE = { 1: '1.er', 2: '2.º', 3: '3.er' };
const maximoManual = (dimension) => (dimension === 'SER' ? MAX_CASILLAS - 1 : MAX_CASILLAS);
const EJEMPLO = { SER: 'Responsabilidad', SABER: 'Prueba', HACER: 'Práctica' };
const normalizar = (texto) => texto.trim().replace(/\s+/g, ' ');

const casillasDe = (planilla, dimension) => planilla.casillas
  .filter((c) => c.dimension === dimension && !c.esAsistencia)
  .sort((a, b) => a.orden - b.orden);

function BotonIcono({ titulo, onClick, disabled, color = 'var(--ios-secondary)', children }) {
  return (
    <button
      type="button"
      title={titulo}
      aria-label={titulo}
      disabled={disabled}
      onClick={onClick}
      className="p-1.5 rounded-lg disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10"
      style={{ color }}
    >
      {children}
    </button>
  );
}

function Ventana({ planilla, materia, onCerrar, onGuardado }) {
  const [dimension, setDimension] = useState('SER');
  const [nuevo, setNuevo] = useState('');
  const [renombrando, setRenombrando] = useState(null); // { id, texto }
  const [porEliminar, setPorEliminar] = useState(null);  // casilla con notas a confirmar
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(null);              // { tipo: 'exito' | 'error', texto }
  const campoNuevo = useRef(null);

  // Notas registradas por casilla (estudiantes visibles en la planilla)
  const notasPorCasilla = useMemo(() => {
    const m = new Map();
    for (const e of planilla.estudiantes) {
      for (const [id, v] of Object.entries(e.valores || {})) {
        if (v !== null && v !== undefined) m.set(id, (m.get(id) || 0) + 1);
      }
    }
    return m;
  }, [planilla]);

  const lista = casillasDe(planilla, dimension);
  const lleno = lista.length >= maximoManual(dimension);
  const ocupado = guardando;

  const cambiarDimension = (d) => {
    setDimension(d); setRenombrando(null); setPorEliminar(null); setAviso(null); setNuevo('');
  };

  // Envía al servidor la lista completa de UNA dimensión
  const enviar = async (listaNueva, { confirmarEliminacion = false, textoExito }) => {
    setGuardando(true);
    setAviso(null);
    try {
      const nueva = await guardarCasillas({
        materiaProgramadaId: planilla.materiaProgramadaId,
        casillas: { [dimension]: listaNueva },
        ...(confirmarEliminacion ? { confirmarEliminacion: true } : {}),
      });
      onGuardado(nueva);
      setAviso({ tipo: 'exito', texto: textoExito });
      return true;
    } catch (err) {
      setAviso({ tipo: 'error', texto: err.response?.data?.error || 'No se pudo guardar la casilla. Revisa tu conexión e inténtalo de nuevo.' });
      return false;
    } finally {
      setGuardando(false);
    }
  };

  const validarNombre = (texto, idPropio = null) => {
    const nombre = normalizar(texto);
    if (!nombre) return { error: 'Escribe el nombre de la casilla (por ejemplo, «Prueba 1»).' };
    const repetido = lista.some((c) => c.id !== idPropio && normalizar(c.nombre || '').toLowerCase() === nombre.toLowerCase());
    if (repetido) return { error: `Ya existe una casilla «${nombre}» en ${dimension}.` };
    return { nombre };
  };

  const agregar = async (e) => {
    e.preventDefault();
    if (ocupado || lleno) return;
    const { nombre, error } = validarNombre(nuevo);
    if (error) { setAviso({ tipo: 'error', texto: error }); return; }
    const ok = await enviar(
      [...lista.map((c) => ({ id: c.id, nombre: c.nombre })), { nombre }],
      { textoExito: `Casilla «${nombre}» agregada a ${dimension}.` }
    );
    if (ok) {
      setNuevo('');                       // campos limpios para la siguiente casilla
      requestAnimationFrame(() => campoNuevo.current?.focus());
    }
  };

  const confirmarRenombre = async () => {
    if (!renombrando || ocupado) return;
    const { nombre, error } = validarNombre(renombrando.texto, renombrando.id);
    if (error) { setAviso({ tipo: 'error', texto: error }); return; }
    const ok = await enviar(
      lista.map((c) => ({ id: c.id, nombre: c.id === renombrando.id ? nombre : c.nombre })),
      { textoExito: `Casilla renombrada a «${nombre}».` }
    );
    if (ok) setRenombrando(null);
  };

  const eliminar = async (casilla, conNotas) => {
    const nombreVisible = casilla.nombre || 'sin nombre';
    const ok = await enviar(
      lista.filter((c) => c.id !== casilla.id).map((c) => ({ id: c.id, nombre: c.nombre })),
      { confirmarEliminacion: conNotas, textoExito: `Casilla «${nombreVisible}» eliminada de ${dimension}.` }
    );
    if (ok) setPorEliminar(null);
  };

  // Sin notas: se elimina directamente. Con notas: primero se pide confirmación.
  const pedirEliminar = (casilla) => {
    setRenombrando(null);
    setAviso(null);
    const tieneNotas = casilla.calificada || (notasPorCasilla.get(casilla.id) || 0) > 0;
    if (tieneNotas) setPorEliminar(casilla);
    else eliminar(casilla, false);
  };

  const subtitulo = `${materia ? `${materia.curso.nivel}° ${materia.curso.paralelo} — ${materia.materia.nombre} · ` : ''}${ETIQUETA_TRIMESTRE[planilla.trimestre]} trimestre (activo)`;

  return (
    <Modal
      titulo="Gestionar casillas"
      subtitulo={subtitulo}
      icono={SlidersHorizontal}
      onCerrar={onCerrar}
      bloqueado={guardando}
      ancho="max-w-xl"
      pie={<button type="button" className="ios-btn-primary text-[12px]" onClick={onCerrar} disabled={guardando}>Listo</button>}
    >
      <div className="space-y-4">
        {/* Dimensiones */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl" role="tablist" style={{ backgroundColor: 'var(--ios-surface-2)' }}>
          {DIMENSIONES.map((d) => {
            const n = casillasDe(planilla, d).length + (d === 'SER' ? 1 : 0);
            const activa = d === dimension;
            return (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={activa}
                disabled={guardando}
                onClick={() => cambiarDimension(d)}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[12px] font-bold transition-colors"
                style={{
                  backgroundColor: activa ? 'var(--ios-surface)' : 'transparent',
                  color: activa ? COLOR_DIMENSION[d] : 'var(--ios-secondary)',
                  boxShadow: activa ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                {d} <span className="text-[10.5px] font-semibold opacity-70">{n}</span>
              </button>
            );
          })}
        </div>

        <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>
          Cada casilla de <b style={{ color: COLOR_DIMENSION[dimension] }}>{dimension}</b> se califica con enteros de 0 a {PESOS[dimension]}.
          La nota de {dimension} es el promedio redondeado de sus casillas{dimension === 'SER' ? '; la asistencia se calcula sola, sobre 10' : ''}.
        </p>

        {/* Agregar */}
        <form onSubmit={agregar} className="flex items-center gap-2">
          <input
            ref={campoNuevo}
            className="ios-input flex-1 text-[12.5px] py-2"
            value={nuevo}
            maxLength={MAX_NOMBRE}
            disabled={ocupado || lleno}
            placeholder={lleno ? `Máximo ${maximoManual(dimension)} casillas en ${dimension}` : `Ej. ${EJEMPLO[dimension]} ${lista.length + 1}`}
            aria-label={`Nombre de la nueva casilla de ${dimension}`}
            onChange={(e) => { setNuevo(e.target.value); if (aviso?.tipo === 'error') setAviso(null); }}
          />
          <button type="submit" className="ios-btn-primary text-[12px] flex items-center gap-1.5 shrink-0" disabled={ocupado || lleno || !normalizar(nuevo)}>
            {guardando && !renombrando && !porEliminar ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Agregar
          </button>
        </form>

        {aviso && (
          <div
            role={aviso.tipo === 'error' ? 'alert' : 'status'}
            className="px-3 py-2 rounded-xl flex items-center gap-2 text-[12px] font-medium"
            style={{
              backgroundColor: aviso.tipo === 'exito' ? 'var(--ios-green-light)' : 'var(--ios-red-light)',
              color: aviso.tipo === 'exito' ? 'var(--ios-green)' : 'var(--ios-red)',
            }}
          >
            {aviso.tipo === 'exito' ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
            {aviso.texto}
          </div>
        )}

        {/* Lista */}
        <ul className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--ios-separator)' }}>
          {dimension === 'SER' && (
            <li className="flex items-center gap-2 px-3 py-2 text-[12.5px]" style={{ color: 'var(--ios-tertiary)', backgroundColor: 'var(--ios-surface-2)' }}>
              <Lock size={13} className="shrink-0" />
              <span className="flex-1">Asistencia</span>
              <span className="text-[11px]">automática · sobre 10</span>
            </li>
          )}
          {lista.length === 0 && (
            <li className="px-3 py-6 text-center text-[12px]" style={{ color: 'var(--ios-tertiary)' }}>
              Todavía no hay casillas en {dimension}. Mientras no haya ninguna, {dimension} queda «pendiente».
            </li>
          )}
          {lista.map((c, i) => {
            const nombreVisible = c.nombre || `Casilla ${i + 1}`;
            const notas = notasPorCasilla.get(c.id) || 0;
            const conNotas = c.calificada || notas > 0;
            const borde = { borderTop: i > 0 || dimension === 'SER' ? '1px solid var(--ios-separator)' : 'none' };

            if (porEliminar?.id === c.id) {
              return (
                <li key={c.id} className="p-3 space-y-2.5 text-[12px]" style={{ ...borde, backgroundColor: 'var(--ios-red-light)' }}>
                  <div className="flex items-start gap-2" style={{ color: 'var(--ios-label)' }}>
                    <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--ios-red)' }} />
                    <div>
                      <b>¿Eliminar «{nombreVisible}» de {dimension}?</b>
                      <p className="mt-1 leading-relaxed">
                        Tiene <b>{notas || 'varias'} calificación{notas === 1 ? '' : 'es'}</b> registrada{notas === 1 ? '' : 's'}. Si la eliminas:
                      </p>
                      <ul className="list-disc pl-4 mt-1 space-y-0.5 leading-relaxed">
                        <li>esas notas se borran definitivamente (no se pueden recuperar desde el sistema);</li>
                        <li>la nota de {dimension} y el total del trimestre se recalculan para todo el curso;</li>
                        <li>el cambio queda registrado en la auditoría con tu nombre.</li>
                      </ul>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className="ios-btn-ghost text-[12px] py-1.5" disabled={guardando} onClick={() => setPorEliminar(null)}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="ios-btn-primary text-[12px] py-1.5 flex items-center gap-1.5"
                      style={{ background: 'var(--ios-red)' }}
                      disabled={guardando}
                      onClick={() => eliminar(c, true)}
                    >
                      {guardando ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                      {guardando ? 'Eliminando…' : 'Sí, eliminar casilla y notas'}
                    </button>
                  </div>
                </li>
              );
            }

            if (renombrando?.id === c.id) {
              return (
                <li key={c.id} className="flex items-center gap-1.5 px-2 py-1.5" style={borde}>
                  <span className="text-[10.5px] font-bold w-7 text-center shrink-0" style={{ color: 'var(--ios-tertiary)' }}>C{i + 1}</span>
                  <input
                    autoFocus
                    className="ios-input flex-1 text-[12.5px] py-1.5"
                    value={renombrando.texto}
                    maxLength={MAX_NOMBRE}
                    disabled={guardando}
                    aria-label={`Nuevo nombre de ${nombreVisible}`}
                    onChange={(e) => setRenombrando({ id: c.id, texto: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); confirmarRenombre(); }
                      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRenombrando(null); }
                    }}
                  />
                  {guardando ? (
                    <Loader2 size={15} className="animate-spin mx-2" style={{ color: 'var(--ios-blue)' }} />
                  ) : (
                    <>
                      <BotonIcono titulo="Guardar nombre" onClick={confirmarRenombre} color="var(--ios-green)"><Check size={16} strokeWidth={2.6} /></BotonIcono>
                      <BotonIcono titulo="Cancelar" onClick={() => setRenombrando(null)}><X size={16} /></BotonIcono>
                    </>
                  )}
                </li>
              );
            }

            return (
              <li key={c.id} className="flex items-center gap-1.5 px-2 py-1.5" style={borde}>
                <span className="text-[10.5px] font-bold w-7 text-center shrink-0" style={{ color: 'var(--ios-tertiary)' }}>C{i + 1}</span>
                <span className="flex-1 min-w-0 truncate text-[12.5px]" style={{ color: c.nombre ? 'var(--ios-label)' : 'var(--ios-tertiary)' }} title={nombreVisible}>
                  {nombreVisible}
                </span>
                {conNotas && (
                  <span className="text-[10.5px] px-1.5 py-0.5 rounded-md shrink-0" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-surface-2)' }}>
                    {notas ? `${notas} nota${notas === 1 ? '' : 's'}` : 'con notas'}
                  </span>
                )}
                <BotonIcono
                  titulo={`Renombrar ${nombreVisible}`}
                  disabled={ocupado || Boolean(porEliminar)}
                  onClick={() => { setPorEliminar(null); setAviso(null); setRenombrando({ id: c.id, texto: c.nombre || '' }); }}
                >
                  <Pencil size={14} />
                </BotonIcono>
                <BotonIcono
                  titulo={`Eliminar ${nombreVisible}`}
                  disabled={ocupado || Boolean(porEliminar)}
                  onClick={() => pedirEliminar(c)}
                  color={conNotas ? 'var(--ios-red)' : 'var(--ios-secondary)'}
                >
                  <Trash2 size={14} />
                </BotonIcono>
              </li>
            );
          })}
        </ul>

        <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
          {lista.length + (dimension === 'SER' ? 1 : 0)} de {MAX_CASILLAS} casillas en {dimension}. Una casilla nueva queda vacía: hasta calificarla,
          {` ${dimension}`} se muestra «pendiente». Una casilla sin notas se elimina al instante; si tiene notas, se pide confirmación.
        </p>
      </div>
    </Modal>
  );
}

/**
 * Botón «Gestionar casillas» + ventana. onGuardado(planilla) recibe la planilla
 * que devuelve el servidor tras cada cambio.
 */
export default function GestionarCasillas({ planilla, materia, deshabilitado, motivo, onGuardado }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button
        type="button"
        className="ios-btn-ghost text-[12px] flex items-center gap-2"
        onClick={() => setAbierta(true)}
        disabled={deshabilitado}
        title={deshabilitado ? motivo : 'Agregar, renombrar o eliminar casillas de SER, SABER y HACER'}
      >
        <SlidersHorizontal size={14} /> Gestionar casillas
      </button>
      {abierta && (
        <Ventana planilla={planilla} materia={materia} onCerrar={() => setAbierta(false)} onGuardado={onGuardado} />
      )}
    </>
  );
}
