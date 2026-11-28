import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Search, School, Users, Edit2, X, Loader2, CheckCircle, AlertCircle, CalendarClock, Info, Lock, ChevronRight,
} from 'lucide-react';
import { getCursos, createCurso, updateCurso, getEstudiantesCurso } from '../../services/academico.service';

// Gestión de cursos (rol ADMINISTRATIVO). Los datos vienen del servidor:
// GET /api/academico/cursos devuelve cada curso con sus estudiantes activos y materias programadas.

const NIVELES = [1, 2, 3, 4, 5, 6];
const PARALELOS = ['A', 'B', 'C', 'D', 'E', 'F'];
const NOMBRE_NIVEL = { 1: 'Primero', 2: 'Segundo', 3: 'Tercero', 4: 'Cuarto', 5: 'Quinto', 6: 'Sexto' };

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[11px] font-semibold uppercase tracking-wider mb-2';
const nombreCurso = (c) => `${c.nivel}° ${c.paralelo}`;

// "3° A", "3a", "3ro A", "tercero"… → coincide con el curso
const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function coincideBusqueda(curso, texto) {
  const q = normalizar(texto.trim());
  if (!q) return true;
  const compacto = q.replace(/[^0-9a-z]/g, '').replace(/^(\d)(ro|do|er|to|mo|vo)/, '$1');
  const clave = `${curso.nivel}${curso.paralelo}`.toLowerCase().replace(/[^0-9a-z]/g, '');
  const nombre = normalizar(NOMBRE_NIVEL[curso.nivel] || '');
  return clave.includes(compacto) || (compacto.length > 2 && nombre.startsWith(compacto));
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export default function Cursos() {
  const [cursos, setCursos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtroNivel, setFiltroNivel] = useState(null); // null = todos
  const [aviso, setAviso] = useState(null); // { tipo: 'exito' | 'error', texto }

  // Modal: { modo: 'nuevo' } o { modo: 'editar', curso }
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ nivel: null, paralelo: null });
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Lista de estudiantes activos de un curso: { curso, estudiantes, cargando, error }
  const [lista, setLista] = useState(null);
  const [filtroLista, setFiltroLista] = useState('');

  const verEstudiantes = async (curso) => {
    setFiltroLista('');
    setLista({ curso, estudiantes: [], cargando: true, error: '' });
    try {
      const data = await getEstudiantesCurso(curso.id);
      setLista({ curso, estudiantes: data.estudiantes || [], cargando: false, error: '' });
    } catch (err) {
      setLista({ curso, estudiantes: [], cargando: false, error: err.response?.data?.error || 'No se pudo cargar la lista de estudiantes' });
    }
  };

  const cargar = async () => {
    try {
      const data = await getCursos();
      setCursos(data || []);
      setErrorCarga('');
    } catch (err) {
      console.error('Error cargando cursos:', err);
      setErrorCarga(err.response?.data?.error || 'No se pudieron cargar los cursos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let vigente = true;
    getCursos()
      .then((data) => { if (vigente) { setCursos(data || []); setErrorCarga(''); } })
      .catch((err) => vigente && setErrorCarga(err.response?.data?.error || 'No se pudieron cargar los cursos'))
      .finally(() => vigente && setLoading(false));
    return () => { vigente = false; };
  }, []);

  // El aviso de éxito se oculta solo
  useEffect(() => {
    if (aviso?.tipo !== 'exito') return undefined;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const totalActivos = cursos.reduce((s, c) => s + (c.estudiantesActivos ?? 0), 0);

  const filtrados = useMemo(
    () => cursos.filter((c) => (filtroNivel === null || c.nivel === filtroNivel) && coincideBusqueda(c, busqueda)),
    [cursos, filtroNivel, busqueda]
  );

  // Agrupados por nivel (1° a 6°); cualquier otro nivel guardado va en «Otros»
  const grupos = useMemo(() => {
    const lista = NIVELES.map((n) => ({ nivel: n, titulo: `${n}° de secundaria · ${NOMBRE_NIVEL[n]}`, cursos: filtrados.filter((c) => c.nivel === n) }));
    const otros = filtrados.filter((c) => !NIVELES.includes(c.nivel));
    if (otros.length) lista.push({ nivel: 'otros', titulo: 'Otros registros (nivel no válido)', cursos: otros });
    return lista.filter((g) => g.cursos.length);
  }, [filtrados]);

  const abrirNuevo = () => {
    setForm({ nivel: filtroNivel, paralelo: null });
    setErrorForm('');
    setModal({ modo: 'nuevo' });
  };

  const abrirEditar = (curso) => {
    setForm({ nivel: curso.nivel, paralelo: curso.paralelo });
    setErrorForm('');
    setModal({ modo: 'editar', curso });
  };

  const cerrarModal = () => { if (!guardando) setModal(null); };

  const editando = modal?.modo === 'editar' ? modal.curso : null;
  // El nivel no se cambia si el curso ya tiene estudiantes o materias (lo valida también el servidor)
  const nivelBloqueado = Boolean(editando && ((editando.estudiantesTotales ?? 0) > 0 || (editando.materiasProgramadas ?? 0) > 0));
  const ocupado = (nivel, paralelo) => cursos.some((c) => c.nivel === nivel && c.paralelo === paralelo && c.id !== editando?.id);
  const sinCambios = editando && form.nivel === editando.nivel && form.paralelo === editando.paralelo;

  const guardar = async (e) => {
    e.preventDefault();
    setErrorForm('');
    if (!NIVELES.includes(form.nivel)) { setErrorForm('Elige el nivel del curso.'); return; }
    if (!PARALELOS.includes(form.paralelo)) { setErrorForm('Elige el paralelo del curso.'); return; }
    if (ocupado(form.nivel, form.paralelo)) { setErrorForm(`El curso ${form.nivel}° ${form.paralelo} ya está registrado.`); return; }

    setGuardando(true);
    try {
      if (editando) {
        const r = await updateCurso(editando.id, { nivel: form.nivel, paralelo: form.paralelo });
        setAviso({ tipo: 'exito', texto: `Curso actualizado: ${nombreCurso(editando)} ahora es ${nombreCurso(r)}.` });
      } else {
        const r = await createCurso({ nivel: form.nivel, paralelo: form.paralelo });
        setAviso({ tipo: 'exito', texto: `Curso ${nombreCurso(r)} registrado correctamente.` });
      }
      setModal(null);
      await cargar();
    } catch (err) {
      setErrorForm(err.response?.data?.error || 'No se pudo guardar el curso. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando cursos...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
            <School size={20} />
          </span>
          <div>
            <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Cursos</h2>
            <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
              Niveles de 1° a 6° de secundaria y sus paralelos (A a F)
            </p>
          </div>
        </div>
        <button type="button" onClick={abrirNuevo} className="ios-btn-primary text-[13px] flex items-center gap-2" disabled={Boolean(errorCarga)}>
          <Plus size={15} /> Nuevo curso
        </button>
      </div>

      {errorCarga && (
        <div className="p-4 rounded-2xl flex flex-wrap items-center gap-3 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={16} /> {errorCarga}
          <button type="button" onClick={() => { setLoading(true); cargar(); }} className="ml-auto underline">Reintentar</button>
        </div>
      )}

      {aviso && (
        <div
          role="status"
          className="p-3 rounded-2xl flex items-center gap-2 text-[12.5px] font-semibold"
          style={{ color: aviso.tipo === 'exito' ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: aviso.tipo === 'exito' ? 'var(--ios-green-light)' : 'var(--ios-red-light)' }}
        >
          {aviso.tipo === 'exito' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
          <span className="flex-1">{aviso.texto}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X size={14} /></button>
        </div>
      )}

      {!errorCarga && (
        <>
          {/* Indicadores */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: School, texto: 'Cursos registrados', valor: cursos.length, color: 'var(--ios-blue)' },
              { icon: Users, texto: 'Estudiantes activos', valor: totalActivos, color: 'var(--ios-green)' },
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

          {/* Buscador y filtro por nivel */}
          <div className="ios-card p-4 space-y-3">
            <div className="relative">
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar curso: 3° A, 5B, sexto…"
                className="ios-input pl-10"
                aria-label="Buscar curso"
              />
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
            </div>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar por nivel">
              {[null, ...NIVELES].map((n) => {
                const activo = filtroNivel === n;
                const cantidad = n === null ? cursos.length : cursos.filter((c) => c.nivel === n).length;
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
                    {n === null ? 'Todos' : `${n}°`}
                    <span className="text-[10px] px-1.5 rounded-md" style={{ backgroundColor: activo ? 'rgba(255,255,255,0.25)' : 'var(--ios-surface-2)' }}>{cantidad}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cursos agrupados por nivel */}
          {cursos.length === 0 ? (
            <div className="ios-card p-10 text-center">
              <School size={30} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Aún no hay cursos registrados</p>
              <p className="text-[12px] mt-1 mb-4" style={{ color: 'var(--ios-secondary)' }}>Registra el primero con el botón «Nuevo curso».</p>
              <button type="button" onClick={abrirNuevo} className="ios-btn-primary text-[13px] inline-flex items-center gap-2">
                <Plus size={15} /> Nuevo curso
              </button>
            </div>
          ) : grupos.length === 0 ? (
            <div className="ios-card p-8 text-center">
              <Search size={26} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Ningún curso coincide con la búsqueda o el filtro.</p>
              <button type="button" onClick={() => { setBusqueda(''); setFiltroNivel(null); }} className="text-[12px] font-bold mt-2" style={{ color: 'var(--ios-blue)' }}>
                Quitar filtros
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {grupos.map((g) => {
                const activosNivel = g.cursos.reduce((s, c) => s + (c.estudiantesActivos ?? 0), 0);
                return (
                  <section key={g.nivel} aria-label={g.titulo}>
                    <div className="flex items-baseline justify-between gap-2 mb-2.5">
                      <h3 className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>{g.titulo}</h3>
                      <span className="text-[11px] font-medium" style={{ color: 'var(--ios-tertiary)' }}>
                        {plural(g.cursos.length, 'paralelo', 'paralelos')} · {plural(activosNivel, 'estudiante', 'estudiantes')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                      {g.cursos.map((c) => {
                        const valido = NIVELES.includes(c.nivel) && PARALELOS.includes(c.paralelo);
                        return (
                          <div key={c.id} className="ios-card p-4 flex flex-col">
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className="text-[22px] font-extrabold leading-none tracking-tight"
                                style={{ color: valido ? 'var(--ios-blue)' : 'var(--ios-orange)' }}
                              >
                                {nombreCurso(c)}
                              </span>
                              <button
                                type="button"
                                onClick={() => abrirEditar(c)}
                                className="p-1.5 rounded-lg transition-all active:scale-95"
                                style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
                                aria-label={`Editar ${nombreCurso(c)}`}
                                title="Editar"
                              >
                                <Edit2 size={13} />
                              </button>
                            </div>
                            <div className="mt-3 space-y-1 text-[11.5px] font-semibold">
                              {c.estudiantesActivos ? (
                                <button
                                  type="button"
                                  onClick={() => verEstudiantes(c)}
                                  className="w-full flex items-center gap-1.5 -mx-1 px-1 py-0.5 rounded-md text-left transition-all hover:underline"
                                  style={{ color: 'var(--ios-blue)' }}
                                  title={`Ver estudiantes de ${nombreCurso(c)}`}
                                >
                                  <Users size={13} /> {plural(c.estudiantesActivos, 'estudiante', 'estudiantes')}
                                  <ChevronRight size={13} className="ml-auto" />
                                </button>
                              ) : (
                                <div className="flex items-center gap-1.5" style={{ color: 'var(--ios-tertiary)' }}>
                                  <Users size={13} /> 0 estudiantes
                                </div>
                              )}
                              <div className="flex items-center gap-1.5" style={{ color: 'var(--ios-tertiary)' }}>
                                <CalendarClock size={13} /> {plural(c.materiasProgramadas ?? 0, 'materia', 'materias')} en horario
                              </div>
                            </div>
                            {!valido && (
                              <div className="mt-2 text-[10.5px] font-semibold" style={{ color: 'var(--ios-orange)' }}>Revisar: nivel o paralelo no válido</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Lista de estudiantes activos del curso */}
      {lista && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
          role="dialog" aria-modal="true" aria-labelledby="titulo-lista-curso"
          onClick={() => setLista(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl max-h-[85vh] flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}
          >
            <div className="px-6 py-4 flex items-center justify-between gap-3" style={{ borderBottom: '1px solid var(--ios-separator-2)' }}>
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                  <Users size={17} />
                </span>
                <div>
                  <h3 id="titulo-lista-curso" className="text-[16px] font-bold" style={{ color: 'var(--ios-label)' }}>
                    Estudiantes de {nombreCurso(lista.curso)}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                    {lista.cargando ? 'Cargando…' : `${plural(lista.estudiantes.length, 'estudiante activo', 'estudiantes activos')} · orden alfabético`}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setLista(null)} aria-label="Cerrar" className="p-2 rounded-xl" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                <X size={16} />
              </button>
            </div>

            {lista.estudiantes.length > 8 && (
              <div className="px-6 pt-4">
                <div className="relative">
                  <input
                    type="search"
                    value={filtroLista}
                    onChange={(e) => setFiltroLista(e.target.value)}
                    placeholder="Buscar estudiante…"
                    className="ios-input pl-10"
                    aria-label="Buscar estudiante"
                  />
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
                </div>
              </div>
            )}

            <div className="p-4 overflow-y-auto">
              {lista.cargando ? (
                <div className="flex flex-col items-center gap-2 py-8">
                  <Loader2 size={24} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
                  <span className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>Cargando estudiantes…</span>
                </div>
              ) : lista.error ? (
                <div role="alert" className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                  <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> {lista.error}
                </div>
              ) : lista.estudiantes.length === 0 ? (
                <p className="text-center text-[13px] py-8" style={{ color: 'var(--ios-secondary)' }}>Este curso no tiene estudiantes activos.</p>
              ) : (
                <ol className="space-y-1">
                  {lista.estudiantes
                    .map((e, i) => ({ ...e, n: i + 1 }))
                    .filter((e) => normalizar(e.nombre).includes(normalizar(filtroLista.trim())))
                    .map((e) => (
                      <li key={e.id} className="flex items-center gap-3 px-3 py-2 rounded-xl" style={{ backgroundColor: 'var(--ios-bg)' }}>
                        <span className="w-6 text-[11px] font-bold tabular-nums text-right" style={{ color: 'var(--ios-tertiary)' }}>{e.n}</span>
                        <span className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0"
                          style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                          {e.nombre.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}
                        </span>
                        <span className="text-[13px] font-semibold" style={{ color: 'var(--ios-label)' }}>{e.nombre}</span>
                      </li>
                    ))}
                </ol>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal nuevo / editar */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
          role="dialog" aria-modal="true" aria-labelledby="titulo-modal-curso"
          onClick={cerrarModal}>
          <form
            onSubmit={guardar}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}
          >
            <div className="px-6 py-4 flex items-center justify-between gap-3" style={{ borderBottom: '1px solid var(--ios-separator-2)' }}>
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}>
                  {editando ? <Edit2 size={16} /> : <Plus size={18} />}
                </span>
                <div>
                  <h3 id="titulo-modal-curso" className="text-[16px] font-bold" style={{ color: 'var(--ios-label)' }}>
                    {editando ? `Editar ${nombreCurso(editando)}` : 'Nuevo curso'}
                  </h3>
                  {editando && (
                    <p className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                      {plural(editando.estudiantesActivos ?? 0, 'estudiante activo', 'estudiantes activos')} · {plural(editando.materiasProgramadas ?? 0, 'materia', 'materias')} en horario
                    </p>
                  )}
                </div>
              </div>
              <button type="button" onClick={cerrarModal} aria-label="Cerrar" className="p-2 rounded-xl" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-5">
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
                    <span className="flex items-start gap-1.5"><Lock size={12} className="flex-shrink-0 mt-0.5" /> El nivel no se puede cambiar porque el curso tiene estudiantes o materias; sus notas, asistencia y horarios son de ese nivel. Sí puedes cambiar el paralelo.</span>
                  ) : form.nivel ? `${NOMBRE_NIVEL[form.nivel]} de secundaria` : 'Elige de 1° a 6° de secundaria'}
                </div>
              </div>

              {/* Paralelo */}
              <div>
                <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Paralelo</span>
                <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Paralelo">
                  {PARALELOS.map((p) => {
                    const elegido = form.paralelo === p;
                    const existe = form.nivel !== null && ocupado(form.nivel, p);
                    return (
                      <button
                        key={p}
                        type="button"
                        role="radio"
                        aria-checked={elegido}
                        disabled={existe}
                        onClick={() => { setForm((f) => ({ ...f, paralelo: p })); setErrorForm(''); }}
                        className="py-2.5 rounded-xl text-[14px] font-extrabold transition-all disabled:cursor-not-allowed relative"
                        style={elegido
                          ? { color: '#FFFFFF', backgroundColor: 'var(--ios-blue)' }
                          : existe
                            ? { color: 'var(--ios-tertiary)', backgroundColor: 'var(--ios-surface-2)', textDecoration: 'line-through' }
                            : { color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}
                        title={existe ? `${form.nivel}° ${p} ya está registrado` : `Paralelo ${p}`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] mt-1.5 flex items-start gap-1.5" style={{ color: 'var(--ios-tertiary)' }}>
                  <Info size={12} className="flex-shrink-0 mt-0.5" />
                  Los paralelos tachados ya existen en ese nivel.
                </div>
              </div>

              {/* Vista previa */}
              {form.nivel && form.paralelo && (
                <div className="p-3 rounded-2xl text-center" style={{ backgroundColor: 'var(--ios-blue-light)' }}>
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--ios-secondary)' }}>
                    {editando ? 'El curso quedará como' : 'Se registrará el curso'}
                  </div>
                  <div className="text-[24px] font-extrabold" style={{ color: 'var(--ios-blue)' }}>{form.nivel}° {form.paralelo}</div>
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
                  disabled={guardando || !form.nivel || !form.paralelo || sinCambios}
                  className="ios-btn-primary text-[13px] flex items-center gap-2"
                >
                  {guardando && <Loader2 size={14} className="animate-spin" />}
                  {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar curso'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
