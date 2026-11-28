import { useEffect, useMemo, useState } from 'react';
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

const FORM_VACIO = { nombre: '', nivel: null, cargaHoraria: 4 };

export default function Materias() {
  const [materias, setMaterias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtroNivel, setFiltroNivel] = useState(null);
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
    const q = normalizar(busqueda);
    return materias.filter((m) => (filtroNivel === null || m.nivel === filtroNivel) && (!q || normalizar(m.nombre).includes(q)));
  }, [materias, filtroNivel, busqueda]);

  const grupos = useMemo(() => {
    const lista = NIVELES.map((n) => ({
      nivel: n,
      titulo: `${n}° de secundaria · ${NOMBRE_NIVEL[n]}`,
      materias: filtradas.filter((m) => m.nivel === n).sort((a, b) => a.nombre.localeCompare(b.nombre)),
    }));
    const otras = filtradas.filter((m) => !NIVELES.includes(m.nivel));
    if (otras.length) lista.push({ nivel: 'otros', titulo: 'Otros registros (nivel no válido)', materias: otras });
    return lista.filter((g) => g.materias.length);
  }, [filtradas]);

  const programadas = materias.filter((m) => (m.programaciones ?? 0) > 0).length;

  const abrirNuevo = () => {
    setForm({ ...FORM_VACIO, nivel: filtroNivel });
    setErrorForm('');
    setModal({ modo: 'nuevo' });
  };
  const abrirEditar = (materia) => {
    setForm({ nombre: materia.nombre, nivel: materia.nivel, cargaHoraria: materia.cargaHoraria });
    setErrorForm('');
    setModal({ modo: 'editar', materia });
  };
  const cerrarModal = () => { if (!guardando) setModal(null); };

  const editando = modal?.modo === 'editar' ? modal.materia : null;
  const nivelBloqueado = Boolean(editando && (editando.programaciones ?? 0) > 0);
  const duplicada = form.nivel && normalizar(form.nombre).length >= 2
    ? materias.find((m) => m.id !== editando?.id && m.nivel === form.nivel && normalizar(m.nombre) === normalizar(form.nombre))
    : null;
  const carga = Number(form.cargaHoraria);
  const cargaValida = Number.isInteger(carga) && carga >= CARGA_MIN && carga <= CARGA_MAX;
  const nombreLimpio = form.nombre.trim().replace(/\s+/g, ' ');
  const sinCambios = editando && nombreLimpio === editando.nombre && form.nivel === editando.nivel && carga === editando.cargaHoraria;

  const cambiarCarga = (delta) => setForm((f) => {
    const actual = Number.isInteger(Number(f.cargaHoraria)) ? Number(f.cargaHoraria) : CARGA_MIN;
    return { ...f, cargaHoraria: Math.min(CARGA_MAX, Math.max(CARGA_MIN, actual + delta)) };
  });

  const guardar = async (e) => {
    e.preventDefault();
    setErrorForm('');
    if (nombreLimpio.length < 2 || nombreLimpio.length > 80) { setErrorForm('Escribe el nombre de la materia (de 2 a 80 caracteres).'); return; }
    if (!NIVELES.includes(form.nivel)) { setErrorForm('Elige el nivel de la materia.'); return; }
    if (!cargaValida) { setErrorForm(`La carga horaria debe ser un número entero de ${CARGA_MIN} a ${CARGA_MAX} horas por semana.`); return; }
    if (duplicada) { setErrorForm(`La materia «${duplicada.nombre}» de ${form.nivel}° ya está registrada.`); return; }

    setGuardando(true);
    const datos = { nombre: nombreLimpio, nivel: form.nivel, cargaHoraria: carga };
    try {
      if (editando) {
        const r = await updateMateria(editando.id, datos);
        setAviso({ tipo: 'exito', texto: `Materia «${r.nombre}» de ${r.nivel}° actualizada.` });
      } else {
        const r = await createMateria(datos);
        setAviso({ tipo: 'exito', texto: `Materia «${r.nombre}» de ${r.nivel}° registrada correctamente.` });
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
            <div className="relative">
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar materia: matemáticas, física…"
                className="ios-input pl-10"
                aria-label="Buscar materia"
              />
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
            </div>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar por nivel">
              {[null, ...NIVELES].map((n) => {
                const activo = filtroNivel === n;
                const cantidad = n === null ? materias.length : materias.filter((m) => m.nivel === n).length;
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
                                <div className="text-[11px] font-semibold" style={{ color: 'var(--ios-secondary)' }}>{m.nivel}° de secundaria</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => abrirEditar(m)}
                              className="p-1.5 rounded-lg flex-shrink-0 transition-all active:scale-95"
                              style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
                              aria-label={`Editar ${m.nombre} de ${m.nivel}°`}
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
                      {editando.nivel}° · {editando.programaciones ? `en ${plural(editando.programaciones, 'horario', 'horarios')}` : 'sin horario asignado'}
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

              {/* Nivel */}
              <div>
                <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Nivel</span>
                <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Nivel">
                  {NIVELES.map((n) => {
                    const elegido = form.nivel === n;
                    const deshabilitado = nivelBloqueado && n !== editando.nivel;
                    return (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={elegido}
                        disabled={deshabilitado}
                        onClick={() => { setForm((f) => ({ ...f, nivel: n })); setErrorForm(''); }}
                        className="py-2.5 rounded-xl text-[14px] font-extrabold transition-all disabled:cursor-not-allowed"
                        style={elegido
                          ? { color: '#FFFFFF', backgroundColor: 'var(--ios-blue)' }
                          : { color: deshabilitado ? 'var(--ios-separator)' : 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}
                        title={`${NOMBRE_NIVEL[n]} de secundaria`}
                      >
                        {n}°
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] mt-1.5" style={{ color: 'var(--ios-tertiary)' }}>
                  {nivelBloqueado ? (
                    <span className="flex items-start gap-1.5"><Lock size={12} className="flex-shrink-0 mt-0.5" /> El nivel no se puede cambiar porque la materia ya tiene horarios en cursos de {editando.nivel}°. Sí puedes cambiar el nombre y la carga horaria.</span>
                  ) : form.nivel ? `${NOMBRE_NIVEL[form.nivel]} de secundaria` : 'Elige de 1° a 6° de secundaria'}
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
                  <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> Ya existe «{duplicada.nombre}» en {form.nivel}°.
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
                  disabled={guardando || nombreLimpio.length < 2 || !form.nivel || !cargaValida || Boolean(duplicada) || sinCambios}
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
