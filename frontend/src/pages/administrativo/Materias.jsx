import { useEffect, useMemo, useState } from 'react';
import Buscador from '../../components/ui/Buscador';
import { coincide } from '../../utils/texto';
import {
  Plus, Minus, Search, Library, Clock, Edit2, X, Loader2, CheckCircle, AlertCircle, CalendarClock, Lock, BookOpen,
} from 'lucide-react';
import { getMaterias, createMateria, updateMateria } from '../../services/academico.service';

// Gestión de materias (rol ADMINISTRATIVO). Los datos vienen del servidor:
// GET /api/academico/materias devuelve cada materia con el número de horarios en que está programada.

const NIVELES = [1, 2, 3, 4, 5, 6];
const NOMBRE_NIVEL = { 1: 'Primero', 2: 'Segundo', 3: 'Tercero', 4: 'Cuarto', 5: 'Quinto', 6: 'Sexto' };
const CARGA_MIN = 1;
const CARGA_MAX = 40;

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[11px] font-semibold uppercase tracking-wider mb-2';
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const normalizar = (t) => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const FORM_VACIO = { nombre: '', niveles: [], cargaHoraria: 4 };
// Niveles de una materia (las anteriores a la migración 009 solo tienen `nivel`)
const nivelesDe = (m) => (Array.isArray(m.niveles) && m.niveles.length ? [...m.niveles].sort((a, b) => a - b) : [m.nivel]);
const textoNiveles = (lista) => lista.map((n) => `${n}°`).join(', ');

export default function Materias() {
  const [materias, setMaterias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [busqueda, setBusqueda] = useState('');
  // undefined = aún sin elegir (no se lista nada) · null = todas · 1–6 = un nivel
  const [filtroNivel, setFiltroNivel] = useState(undefined);
  const [aviso, setAviso] = useState(null);

  const [modal, setModal] = useState(null); // { modo: 'nuevo' } | { modo: 'editar', materia }
  const [form, setForm] = useState(FORM_VACIO);
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    try {
      setMaterias(await getMaterias() || []);
      setErrorCarga('');
    } catch (err) {
      console.error('Error cargando materias:', err);
      setErrorCarga(err.response?.data?.error || 'No se pudieron cargar las materias');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let vigente = true;
    getMaterias()
      .then((data) => { if (vigente) { setMaterias(data || []); setErrorCarga(''); } })
      .catch((err) => vigente && setErrorCarga(err.response?.data?.error || 'No se pudieron cargar las materias'))
      .finally(() => vigente && setLoading(false));
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (aviso?.tipo !== 'exito') return undefined;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const filtradas = useMemo(() => {
    return materias.filter((m) => (filtroNivel == null || nivelesDe(m).includes(filtroNivel)) && coincide(busqueda, m.nombre));
  }, [materias, filtroNivel, busqueda]);

  const grupos = useMemo(() => {
    const lista = NIVELES.map((n) => ({
      nivel: n,
      titulo: `${n}° de secundaria · ${NOMBRE_NIVEL[n]}`,
      // Una materia habilitada para varios niveles aparece en cada uno (es el mismo registro)
      materias: filtradas.filter((m) => nivelesDe(m).includes(n)).sort((a, b) => a.nombre.localeCompare(b.nombre)),
    }));
    const otras = filtradas.filter((m) => !nivelesDe(m).some((n) => NIVELES.includes(n)));
    if (otras.length) lista.push({ nivel: 'otros', titulo: 'Otros registros (nivel no válido)', materias: otras });
    return lista.filter((g) => g.materias.length);
  }, [filtradas]);

  const programadas = materias.filter((m) => (m.programaciones ?? 0) > 0).length;
  // Sin nivel elegido ni búsqueda no se muestra ningún listado
  const sinElegir = filtroNivel === undefined && !busqueda.trim();

  const abrirNuevo = () => {
    setForm({ ...FORM_VACIO, niveles: filtroNivel ? [filtroNivel] : [] });
    setErrorForm('');
    setModal({ modo: 'nuevo' });
  };
  const abrirEditar = (materia) => {
    setForm({ nombre: materia.nombre, niveles: nivelesDe(materia), cargaHoraria: materia.cargaHoraria });
    setErrorForm('');
    setModal({ modo: 'editar', materia });
  };
  const cerrarModal = () => { if (!guardando) setModal(null); };

  const editando = modal?.modo === 'editar' ? modal.materia : null;
  // Niveles que no se pueden quitar: la materia ya tiene horarios en cursos de ese nivel
  const nivelesFijos = editando?.nivelesConHorario || [];
  // El nombre es único: para otro nivel se agrega el nivel a la materia existente
  const duplicada = normalizar(form.nombre).length >= 2
    ? materias.find((m) => m.id !== editando?.id && normalizar(m.nombre) === normalizar(form.nombre))
    : null;
  const alternarNivel = (n) => {
    if (nivelesFijos.includes(n)) return;
    setForm((f) => ({ ...f, niveles: f.niveles.includes(n) ? f.niveles.filter((x) => x !== n) : [...f.niveles, n].sort((a, b) => a - b) }));
    setErrorForm('');
  };
  const carga = Number(form.cargaHoraria);
  const cargaValida = Number.isInteger(carga) && carga >= CARGA_MIN && carga <= CARGA_MAX;
  const nombreLimpio = form.nombre.trim().replace(/\s+/g, ' ');
  const sinCambios = editando && nombreLimpio === editando.nombre && carga === editando.cargaHoraria
    && form.niveles.join(',') === nivelesDe(editando).join(',');

  const cambiarCarga = (delta) => setForm((f) => {
    const actual = Number.isInteger(Number(f.cargaHoraria)) ? Number(f.cargaHoraria) : CARGA_MIN;
    return { ...f, cargaHoraria: Math.min(CARGA_MAX, Math.max(CARGA_MIN, actual + delta)) };
  });

  const guardar = async (e) => {
    e.preventDefault();
    setErrorForm('');
    if (nombreLimpio.length < 2 || nombreLimpio.length > 80) { setErrorForm('Escribe el nombre de la materia (de 2 a 80 caracteres).'); return; }
    if (!form.niveles.length) { setErrorForm('Elige al menos un nivel para la materia.'); return; }
    if (!cargaValida) { setErrorForm(`La carga horaria debe ser un número entero de ${CARGA_MIN} a ${CARGA_MAX} horas por semana.`); return; }
    if (duplicada) { setErrorForm(`La materia «${duplicada.nombre}» ya está registrada (${textoNiveles(nivelesDe(duplicada))}). Edítala para agregar niveles.`); return; }

    setGuardando(true);
    const datos = { nombre: nombreLimpio, niveles: form.niveles, cargaHoraria: carga };
    try {
      if (editando) {
        const r = await updateMateria(editando.id, datos);
        setAviso({ tipo: 'exito', texto: `Materia «${r.nombre}» actualizada · habilitada para ${textoNiveles(r.niveles)}.` });
      } else {
        const r = await createMateria(datos);
        setAviso({ tipo: 'exito', texto: `Materia «${r.nombre}» registrada · habilitada para ${textoNiveles(r.niveles)}.` });
      }
      setModal(null);
      await cargar();
    } catch (err) {
      setErrorForm(err.response?.data?.error || 'No se pudo guardar la materia. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando materias...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--ios-green-light)', color: 'var(--ios-green)' }}>
            <Library size={20} />
          </span>
          <div>
            <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Materias</h2>
            <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
              Materias de cada nivel con su carga horaria semanal
            </p>
          </div>
        </div>
        <button type="button" onClick={abrirNuevo} className="ios-btn-primary text-[13px] flex items-center gap-2" disabled={Boolean(errorCarga)}>
          <Plus size={15} /> Nueva materia
        </button>
      </div>

      {errorCarga && (
        <div className="p-4 rounded-2xl flex flex-wrap items-center gap-3 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={16} /> {errorCarga}
          <button type="button" onClick={() => { setLoading(true); cargar(); }} className="ml-auto underline">Reintentar</button>
        </div>
      )}

      {aviso && (
        <div role="status" className="p-3 rounded-2xl flex items-center gap-2 text-[12.5px] font-semibold"
          style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
          <CheckCircle size={16} />
          <span className="flex-1">{aviso.texto}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X size={14} /></button>
        </div>
      )}

      {!errorCarga && (
        <>
          {/* Indicadores */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: Library, texto: 'Materias registradas', valor: materias.length, color: 'var(--ios-green)' },
              { icon: CalendarClock, texto: 'Con horario asignado', valor: programadas, color: 'var(--ios-blue)' },
            ].map(({ icon: Icono, texto, valor, color }) => (
              <div key={texto} className="ios-card p-4 flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
                  <Icono size={19} />
                </span>
                <div>
                  <div className="text-[24px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Buscador y filtro */}
          <div className="ios-card p-4 space-y-3">
            <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar materia: matemáticas, física…" etiqueta="Buscar materia" />
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar por nivel">
              {[null, ...NIVELES].map((n) => {
                const activo = filtroNivel === n;
                const cantidad = n === null ? materias.length : materias.filter((m) => nivelesDe(m).includes(n)).length;
                return (
                  <button
                    key={n ?? 'todos'}
                    type="button"
                    role="tab"
                    aria-selected={activo}
                    onClick={() => setFiltroNivel(n)}
                    className="px-3 py-1.5 rounded-xl text-[12px] font-bold flex items-center gap-1.5 transition-all"
                    style={activo
                      ? { backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' }
                      : { backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)' }}
                  >
                    {n === null ? 'Todas' : `${n}°`}
                    <span className="text-[10px] px-1.5 rounded-md" style={{ backgroundColor: activo ? 'rgba(255,255,255,0.25)' : 'var(--ios-surface-2)' }}>{cantidad}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Materias por nivel */}
          {materias.length === 0 ? (
            <div className="ios-card p-10 text-center">
              <Library size={30} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Aún no hay materias registradas</p>
              <p className="text-[12px] mt-1 mb-4" style={{ color: 'var(--ios-secondary)' }}>Registra la primera con el botón «Nueva materia».</p>
              <button type="button" onClick={abrirNuevo} className="ios-btn-primary text-[13px] inline-flex items-center gap-2">
                <Plus size={15} /> Nueva materia
              </button>
            </div>
          ) : sinElegir ? (
            <div className="ios-card p-6 text-center">
              <Library size={24} className="mx-auto mb-2" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[12.5px]" style={{ color: 'var(--ios-secondary)' }}>Elige «Todas» o un nivel para ver las materias y sus horas.</p>
            </div>
          ) : grupos.length === 0 ? (
            <div className="ios-card p-8 text-center">
              <Search size={26} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Ninguna materia coincide con la búsqueda o el filtro.</p>
              <button type="button" onClick={() => { setBusqueda(''); setFiltroNivel(null); }} className="text-[12px] font-bold mt-2" style={{ color: 'var(--ios-blue)' }}>
                Quitar filtros
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {grupos.map((g) => {
                const horas = g.materias.reduce((s, m) => s + (m.cargaHoraria || 0), 0);
                return (
                  <section key={g.nivel} aria-label={g.titulo}>
                    <div className="flex items-baseline justify-between gap-2 mb-2.5">
                      <h3 className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>{g.titulo}</h3>
                      <span className="text-[11px] font-medium" style={{ color: 'var(--ios-tertiary)' }}>
                        {plural(g.materias.length, 'materia', 'materias')} · {plural(horas, 'hora', 'horas')} por semana
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {g.materias.map((m) => (
                        <div key={m.id} className="ios-card p-4 flex flex-col">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                                style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                                <BookOpen size={16} />
                              </span>
                              <div className="min-w-0">
                                <div className="text-[14px] font-bold leading-snug break-words" style={{ color: 'var(--ios-label)' }}>{m.nombre}</div>
                                <div className="text-[11px] font-semibold" style={{ color: 'var(--ios-secondary)' }}>
                                  {nivelesDe(m).length === 1 ? `${nivelesDe(m)[0]}° de secundaria` : `Niveles ${textoNiveles(nivelesDe(m))}`}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => abrirEditar(m)}
                              className="p-1.5 rounded-lg flex-shrink-0 transition-all active:scale-95"
                              style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
                              aria-label={`Editar ${m.nombre}`}
                              title="Editar"
                            >
                              <Edit2 size={13} />
                            </button>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold">
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md" style={{ color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}>
                              <Clock size={11} /> {plural(m.cargaHoraria, 'hora', 'horas')}/semana
                            </span>
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md"
                              style={m.programaciones
                                ? { color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }
                                : { color: 'var(--ios-tertiary)', backgroundColor: 'var(--ios-surface-2)' }}>
                              <CalendarClock size={11} /> {m.programaciones ? plural(m.programaciones, 'horario', 'horarios') : 'Sin horario'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Modal nueva / editar */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
          role="dialog" aria-modal="true" aria-labelledby="titulo-modal-materia"
          onClick={cerrarModal}>
          <form
            onSubmit={guardar}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}
          >
            <div className="px-6 py-4 flex items-center justify-between gap-3" style={{ borderBottom: '1px solid var(--ios-separator-2)' }}>
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                  {editando ? <Edit2 size={16} /> : <Plus size={18} />}
                </span>
                <div className="min-w-0">
                  <h3 id="titulo-modal-materia" className="text-[16px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>
                    {editando ? `Editar ${editando.nombre}` : 'Nueva materia'}
                  </h3>
                  {editando && (
                    <p className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                      {textoNiveles(nivelesDe(editando))} · {editando.programaciones ? `en ${plural(editando.programaciones, 'asignación', 'asignaciones')}` : 'sin horario asignado'}
                    </p>
                  )}
                </div>
              </div>
              <button type="button" onClick={cerrarModal} aria-label="Cerrar" className="p-2 rounded-xl" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Nombre */}
              <div>
                <label htmlFor="nombre-materia" className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Nombre</label>
                <input
                  id="nombre-materia"
                  value={form.nombre}
                  onChange={(e) => { setForm((f) => ({ ...f, nombre: e.target.value })); setErrorForm(''); }}
                  placeholder="Ej. Matemáticas"
                  maxLength={80}
                  className="ios-input"
                  autoFocus
                />
              </div>

              {/* Niveles (uno o varios) */}
              <div>
                <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Niveles habilitados</span>
                <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Niveles">
                  {NIVELES.map((n) => {
                    const elegido = form.niveles.includes(n);
                    const fijo = nivelesFijos.includes(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={elegido}
                        onClick={() => alternarNivel(n)}
                        className="py-2.5 rounded-xl text-[14px] font-extrabold transition-all relative"
                        style={elegido
                          ? { color: '#FFFFFF', backgroundColor: 'var(--ios-blue)', cursor: fijo ? 'not-allowed' : 'pointer' }
                          : { color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}
                        title={fijo ? `Tiene horarios en cursos de ${n}°: no se puede quitar` : `${NOMBRE_NIVEL[n]} de secundaria`}
                      >
                        {n}°
                        {fijo && <Lock size={9} className="absolute top-1 right-1" />}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] mt-1.5" style={{ color: 'var(--ios-tertiary)' }}>
                  {form.niveles.length
                    ? `Se podrá asignar en cursos de ${textoNiveles(form.niveles)} · puedes elegir varios`
                    : 'Elige uno o varios niveles (1° a 6°): la materia se podrá asignar en los cursos de esos niveles.'}
                  {nivelesFijos.length > 0 && (
                    <span className="flex items-start gap-1.5 mt-1"><Lock size={12} className="flex-shrink-0 mt-0.5" /> {textoNiveles(nivelesFijos)} no se puede{nivelesFijos.length > 1 ? 'n' : ''} quitar: ya tiene horarios en cursos de ese nivel.</span>
                  )}
                </div>
              </div>

              {/* Carga horaria */}
              <div>
                <label htmlFor="carga-materia" className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Carga horaria semanal</label>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => cambiarCarga(-1)} disabled={carga <= CARGA_MIN}
                    className="w-11 h-11 rounded-xl flex items-center justify-center disabled:opacity-40"
                    style={{ color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }} aria-label="Una hora menos">
                    <Minus size={16} />
                  </button>
                  <input
                    id="carga-materia"
                    type="number"
                    inputMode="numeric"
                    min={CARGA_MIN}
                    max={CARGA_MAX}
                    step={1}
                    value={form.cargaHoraria}
                    onChange={(e) => { setForm((f) => ({ ...f, cargaHoraria: e.target.value })); setErrorForm(''); }}
                    className="ios-input w-20 text-center text-[16px] font-bold"
                  />
                  <button type="button" onClick={() => cambiarCarga(1)} disabled={carga >= CARGA_MAX}
                    className="w-11 h-11 rounded-xl flex items-center justify-center disabled:opacity-40"
                    style={{ color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }} aria-label="Una hora más">
                    <Plus size={16} />
                  </button>
                  <span className="text-[12px] font-semibold" style={{ color: 'var(--ios-secondary)' }}>horas por semana</span>
                </div>
              </div>

              {duplicada && (
                <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-orange)', backgroundColor: 'var(--ios-orange-light)' }}>
                  <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> Ya existe «{duplicada.nombre}» ({textoNiveles(nivelesDe(duplicada))}). Para usarla en otro nivel, edítala y agrega ese nivel.
                </div>
              )}

              {errorForm && (
                <div role="alert" className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                  <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> {errorForm}
                </div>
              )}

              <div className="flex gap-2 justify-end">
                <button type="button" onClick={cerrarModal} disabled={guardando} className="ios-btn-ghost text-[13px]">Cancelar</button>
                <button
                  type="submit"
                  disabled={guardando || nombreLimpio.length < 2 || !form.niveles.length || !cargaValida || Boolean(duplicada) || sinCambios}
                  className="ios-btn-primary text-[13px] flex items-center gap-2"
                >
                  {guardando && <Loader2 size={14} className="animate-spin" />}
                  {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar materia'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
