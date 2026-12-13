import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2, Save, CheckCircle, AlertCircle, CalendarClock, X, Trash2, Plus, Edit2, Info, History, Clock, Coffee, MousePointerClick,
} from 'lucide-react';
import {
  getMaterias, getCursos, getDocentes, getHorarioCurso, crearBloqueHorario, actualizarBloqueHorario,
  eliminarBloqueHorario, guardarJornadaCurso, getCargaDocentes,
} from '../../services/academico.service';
import { DIAS_SEMANA } from '../../utils/horario';
import {
  PERIODOS, RECREO, MAX_PERIODOS_BLOQUE, ULTIMOS_PERIODOS, finDe, cruzaRecreo, seSolapan, ordinal, horasDe,
} from '../../utils/periodos';
import SelectorBuscable from '../../components/ui/SelectorBuscable';
import Desplegable from '../../components/ui/Desplegable';
import CuadriculaSemanal from '../../components/horario/CuadriculaSemanal';
import BarraCarga from '../../components/carga/BarraCarga';
import AlertasCarga from '../../components/carga/AlertasCarga';
import PendientesCurso from '../../components/carga/PendientesCurso';
import TablaCargaDocentes from '../../components/carga/TablaCargaDocentes';

// Horario por períodos del Administrativo. Cada clase es un BLOQUE (día + período inicial +
// cantidad) de la asignación académica materia + docente + curso. El servidor valida todo
// de nuevo (recreo, jornada, conflictos de curso y de docente, materia del nivel del curso).
// Carga horaria: el servidor devuelve ALERTAS (exceso de carga autorizada o del máximo,
// carga curricular superada) que se muestran sin impedir el guardado.

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[11px] font-semibold uppercase tracking-wider mb-1.5';
const nombreCurso = (c) => (c ? `${c.nivel}° ${c.paralelo}` : '');
const FORM_VACIO = { materiaId: '', docenteId: '', dia: 'Lunes', periodoInicio: 1, cantidad: 1 };

export default function Horarios() {
  const [cursos, setCursos] = useState([]);
  const [materias, setMaterias] = useState([]);
  const [docentes, setDocentes] = useState([]);
  const [cursoId, setCursoId] = useState('');
  const [horario, setHorario] = useState(null);
  const [cargandoCatalogos, setCargandoCatalogos] = useState(true);
  const [cargandoHorario, setCargandoHorario] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState(null);

  const [modal, setModal] = useState(null); // { modo: 'nuevo' | 'editar' | 'antigua', bloque?, antigua? }
  const [form, setForm] = useState(FORM_VACIO);
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const [guardandoJornada, setGuardandoJornada] = useState('');
  const [carga, setCarga] = useState(null); // { parametros, docentes: [resumen] }
  const [alertasCarga, setAlertasCarga] = useState([]);

  // Carga horaria de los docentes (se actualiza tras cada cambio del horario)
  const cargarCarga = useCallback(() => getCargaDocentes()
    .then(setCarga)
    .catch(() => setCarga(null)), []);
  useEffect(() => { cargarCarga(); }, [cargarCarga]);

  // Catálogos
  useEffect(() => {
    let vigente = true;
    Promise.all([getCursos(), getMaterias(), getDocentes()])
      .then(([cs, ms, ds]) => {
        if (!vigente) return;
        const validos = (cs || []).filter((c) => c.nivel >= 1 && c.nivel <= 6);
        setCursos(validos);
        setMaterias(ms || []);
        setDocentes(ds || []);
        setCursoId((actual) => actual || validos[0]?.id || '');
      })
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudieron cargar los cursos, materias y docentes'))
      .finally(() => vigente && setCargandoCatalogos(false));
    return () => { vigente = false; };
  }, []);

  const cargarHorario = useCallback(async (id) => {
    if (!id) return;
    setCargandoHorario(true);
    try {
      setHorario(await getHorarioCurso(id));
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo cargar el horario del curso');
    } finally {
      setCargandoHorario(false);
    }
  }, []);

  useEffect(() => {
    // Recarga al cambiar de curso (muestra «Cargando…» mientras tanto)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cursoId) cargarHorario(cursoId);
  }, [cursoId, cargarHorario]);

  useEffect(() => {
    if (aviso?.tipo !== 'exito') return undefined;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const curso = cursos.find((c) => c.id === cursoId);
  const horarioActual = horario?.curso?.id === cursoId ? horario : null;
  const jornada = horarioActual?.jornada || {};
  const bloques = useMemo(() => horarioActual?.bloques || [], [horarioActual]);
  const activos = bloques.filter((b) => b.docente.activo);

  const items = bloques.map((b) => ({
    ...b,
    titulo: b.materia.nombre,
    clave: b.materia.nombre,
    detalle: `Prof. ${b.docente.nombre.split(' ').slice(0, 2).join(' ')}${b.docente.activo ? '' : ' (inactivo)'}`,
    inactivo: !b.docente.activo,
    aviso: b.docente.activo ? undefined : 'Docente desactivado: este espacio se puede asignar a otro docente',
  }));

  const disponibles = DIAS_SEMANA.reduce((s, d) => s + (jornada[d] ?? 8), 0);
  const ocupados = activos.reduce((s, b) => s + b.cantidad, 0);
  // Niveles de una materia (las anteriores a la migración 009 solo tienen `nivel`)
  const nivelesDe = (m) => (Array.isArray(m.niveles) && m.niveles.length ? m.niveles : [m.nivel]);
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre);
  // Habilitadas para el nivel del curso; las demás se muestran deshabilitadas con su explicación
  const materiasDelNivel = materias.filter((m) => curso && nivelesDe(m).includes(curso.nivel)).sort(porNombre);
  const materiasDeOtrosNiveles = materias.filter((m) => curso && !nivelesDe(m).includes(curso.nivel)).sort(porNombre);
  const textoNiveles = (m) => nivelesDe(m).map((n) => `${n}°`).join(', ');

  // ── Formulario ─────────────────────────────────────────────────────
  const editando = modal?.modo === 'editar' ? modal.bloque : null;
  const antigua = modal?.modo === 'antigua' ? modal.antigua : null;

  const abrirNuevo = (dia = 'Lunes', periodo = 1) => {
    setForm({ ...FORM_VACIO, dia, periodoInicio: periodo, materiaId: materiasDelNivel[0]?.id || '', docenteId: '' });
    setErrorForm(''); setConfirmarQuitar(false);
    setModal({ modo: 'nuevo' });
  };
  const abrirEditar = (bloque) => {
    setForm({ materiaId: bloque.materia.id, docenteId: bloque.docente.id, dia: bloque.dia, periodoInicio: bloque.periodoInicio, cantidad: bloque.cantidad });
    setErrorForm(''); setConfirmarQuitar(false);
    setModal({ modo: 'editar', bloque });
  };
  const abrirAntigua = (a) => {
    setForm({ ...FORM_VACIO, materiaId: a.materia.id, docenteId: a.docente.id });
    setErrorForm(''); setConfirmarQuitar(false);
    setModal({ modo: 'antigua', antigua: a });
  };
  const cerrarModal = () => { if (!guardando) setModal(null); };

  const ultimoDelDia = jornada[form.dia] ?? 8;
  // Motivo por el que una cantidad no se puede elegir (o null si se puede)
  const motivoCantidad = (cantidad) => {
    const inicio = Number(form.periodoInicio);
    if (finDe(inicio, cantidad) > ultimoDelDia) return `excede la jornada (hasta el ${ordinal(ultimoDelDia)})`;
    if (cruzaRecreo(inicio, cantidad)) return 'cruza el recreo';
    const choque = activos.find((b) => b.id !== editando?.id && b.dia === form.dia && seSolapan(b, { periodoInicio: inicio, cantidad }));
    if (choque) return `${choque.materia.nombre} ocupa el ${ordinal(choque.periodoInicio)}${choque.cantidad > 1 ? `–${ordinal(finDe(choque.periodoInicio, choque.cantidad))}` : ''}`;
    return null;
  };
  const motivoActual = motivoCantidad(Number(form.cantidad));

  // Carga del docente elegido y cómo quedaría con este bloque (el servidor la recalcula)
  const cargaDe = (id) => carga?.docentes?.find((d) => d.docenteId === id) || null;
  const docenteForm = antigua ? antigua.docente.id : form.docenteId;
  const cargaElegido = cargaDe(docenteForm);
  const semanasMes = carga?.parametros?.semanasPorMes ?? 4;
  const deltaPeriodos = editando && editando.docente.id === docenteForm
    ? Number(form.cantidad) - editando.cantidad
    : Number(form.cantidad);
  const proyectadaMes = cargaElegido ? cargaElegido.programadaMes + deltaPeriodos * semanasMes : null;
  const limiteProyeccion = cargaElegido
    ? (cargaElegido.excepcion ? cargaElegido.maximoMes : (cargaElegido.autorizadaMes ?? cargaElegido.maximoMes))
    : null;
  const proyeccionExcede = proyectadaMes !== null && (proyectadaMes > limiteProyeccion || proyectadaMes > cargaElegido.maximoMes);
  // Opciones del selector de docente: primero quienes dictan la materia elegida
  const materiaElegida = (editando || antigua)?.materia?.id || form.materiaId;
  const nombreMateriaElegida = materias.find((m) => m.id === materiaElegida)?.nombre;
  const opcionesDocentes = docentes
    .map((d) => {
      const r = cargaDe(d.id);
      const dicta = (d.materiasIds || []).includes(materiaElegida);
      return {
        valor: d.id,
        etiqueta: d.usuario?.nombre,
        detalle: [r ? `${r.programadaMes}/${r.autorizadaMes ?? '—'} h/mes` : null, d.especialidad].filter(Boolean).join(' · '),
        grupo: dicta ? `Dictan ${nombreMateriaElegida || 'la materia'}` : 'Otros docentes',
        dicta,
      };
    })
    .sort((a, b) => Number(b.dicta) - Number(a.dicta) || a.etiqueta.localeCompare(b.etiqueta));

  const guardar = async (e) => {
    e.preventDefault();
    setErrorForm('');
    if (!editando && !form.materiaId) { setErrorForm('Elige la materia.'); return; }
    if (!form.docenteId) { setErrorForm('Elige el docente.'); return; }
    if (motivoActual) { setErrorForm(`No se puede: el bloque ${motivoActual}.`); return; }
    setGuardando(true);
    const posicion = { dia: form.dia, periodoInicio: Number(form.periodoInicio), cantidad: Number(form.cantidad) };
    try {
      if (editando) {
        const r = await actualizarBloqueHorario(editando.id, { ...posicion, docenteId: form.docenteId });
        setAlertasCarga(r.alertas || []);
        setAviso({ tipo: 'exito', texto: `${r.materia.nombre}: ${r.dia.toLowerCase()}, ${ordinal(r.periodoInicio)}${r.cantidad > 1 ? `–${ordinal(finDe(r.periodoInicio, r.cantidad))}` : ''} período (${horasDe(r.periodoInicio, r.cantidad)}). Cambios guardados.` });
      } else {
        const r = await crearBloqueHorario({
          cursoId, materiaId: form.materiaId, docenteId: form.docenteId, ...posicion,
          ...(antigua ? { asignacionId: antigua.asignacionId } : {}),
        });
        setAlertasCarga(r.alertas || []);
        setAviso({ tipo: 'exito', texto: `${r.materia.nombre} asignada en ${nombreCurso(curso)}: ${r.dia.toLowerCase()}, ${ordinal(r.periodoInicio)}${r.cantidad > 1 ? `–${ordinal(finDe(r.periodoInicio, r.cantidad))}` : ''} período (${horasDe(r.periodoInicio, r.cantidad)}).` });
      }
      setModal(null);
      await Promise.all([cargarHorario(cursoId), cargarCarga()]);
    } catch (err) {
      setErrorForm(err.response?.data?.error || 'No se pudo guardar el horario. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async () => {
    setGuardando(true);
    try {
      await eliminarBloqueHorario(editando.id);
      setAviso({ tipo: 'exito', texto: `Se quitó ${editando.materia.nombre} del ${editando.dia.toLowerCase()} (${horasDe(editando.periodoInicio, editando.cantidad)}). Sus notas y asistencia se conservan.` });
      setModal(null);
      setAlertasCarga([]);
      await Promise.all([cargarHorario(cursoId), cargarCarga()]);
    } catch (err) {
      setErrorForm(err.response?.data?.error || 'No se pudo quitar el bloque.');
    } finally {
      setGuardando(false);
      setConfirmarQuitar(false);
    }
  };

  const cambiarJornada = async (dia, ultimoPeriodo) => {
    if ((jornada[dia] ?? 8) === ultimoPeriodo) return;
    setGuardandoJornada(dia);
    try {
      await guardarJornadaCurso({ cursoId, dia, ultimoPeriodo });
      setAviso({ tipo: 'exito', texto: `${nombreCurso(curso)}: el ${dia.toLowerCase()} la jornada termina en el ${ordinal(ultimoPeriodo)} período (${PERIODOS[ultimoPeriodo - 1].fin}).` });
      await cargarHorario(cursoId);
    } catch (err) {
      setAviso({ tipo: 'error', texto: err.response?.data?.error || 'No se pudo cambiar la jornada.' });
    } finally {
      setGuardandoJornada('');
    }
  };

  // ── Vista ──────────────────────────────────────────────────────────
  if (cargandoCatalogos) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando horarios...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card overflow-hidden">
        <div className="p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <CalendarClock size={20} />
            </span>
            <div>
              <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Horarios por períodos</h2>
              <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                6 a 8 períodos al día · recreo {RECREO.inicio}–{RECREO.fin} · salida máxima 13:15{horarioActual ? ` · Gestión ${horarioActual.gestion}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => abrirNuevo()} disabled={!curso || !horarioActual} className="ios-btn-primary text-[13px] flex items-center gap-2">
            <Plus size={15} /> Asignar horario
          </button>
        </div>
        <div className="px-5 py-4 flex flex-wrap gap-3 items-end border-t" style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}>
          <div className="w-44">
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Curso y paralelo</label>
            <select value={cursoId} onChange={(e) => setCursoId(e.target.value)} className="ios-input w-full text-[12px] py-2.5" disabled={!cursos.length} aria-label="Curso y paralelo">
              {[...new Set(cursos.map((c) => c.nivel))].sort((a, b) => a - b).map((n) => (
                <optgroup key={n} label={`${n}.º de secundaria`}>
                  {cursos.filter((c) => c.nivel === n).sort((a, b) => a.paralelo.localeCompare(b.paralelo)).map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          {horarioActual && (
            <div className="flex flex-wrap gap-4 text-[12px] font-semibold pb-2" style={{ color: 'var(--ios-secondary)' }}>
              <span><strong style={{ color: 'var(--ios-label)' }}>{ocupados}</strong> de {disponibles} períodos asignados</span>
              <span><strong style={{ color: 'var(--ios-label)' }}>{new Set(activos.map((b) => b.materia.id)).size}</strong> materias</span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={15} /> {error}
        </div>
      )}
      {aviso && (
        <div role="status" className="p-3 rounded-2xl flex items-start gap-2 text-[12.5px] font-semibold"
          style={{ color: aviso.tipo === 'exito' ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: aviso.tipo === 'exito' ? 'var(--ios-green-light)' : 'var(--ios-red-light)' }}>
          {aviso.tipo === 'exito' ? <CheckCircle size={16} className="flex-shrink-0 mt-0.5" /> : <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />}
          <span className="flex-1">{aviso.texto}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X size={14} /></button>
        </div>
      )}

      {alertasCarga.length > 0 && (
        <div className="ios-card p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-bold" style={{ color: 'var(--ios-label)' }}>Alertas de carga horaria</span>
            <button type="button" onClick={() => setAlertasCarga([])} aria-label="Cerrar alertas" style={{ color: 'var(--ios-secondary)' }}><X size={14} /></button>
          </div>
          <AlertasCarga alertas={alertasCarga} conDocente />
        </div>
      )}

      {cursos.length === 0 && !error && (
        <div className="ios-card p-8 text-center text-[13px]" style={{ color: 'var(--ios-secondary)' }}>No hay cursos registrados. Regístralos primero en Cursos.</div>
      )}

      {curso && (cargandoHorario && !horarioActual ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3">
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
          <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando el horario de {nombreCurso(curso)}...</p>
        </div>
      ) : horarioActual && (
        <>
          {/* Jornada por día (desplegable, cerrada por defecto) */}
          <Desplegable
            icono={Clock}
            titulo={`Jornada de ${nombreCurso(curso)}`}
            resumen={DIAS_SEMANA.map((d) => `${d.slice(0, 3)} ${jornada[d] ?? 8}`).join(' · ') + ' períodos'}
          >
            <p className="text-[11px] pt-3 mb-3" style={{ color: 'var(--ios-tertiary)' }}>
              Períodos 1.º–4.º siempre; después del recreo, 2, 3 o 4 períodos (jornada de 6, 7 u 8 períodos).
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {DIAS_SEMANA.map((d) => (
                <div key={d} className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--ios-bg)' }}>
                  <div className="text-[11px] font-bold mb-1.5" style={{ color: 'var(--ios-label)' }}>{d}</div>
                  <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label={`Jornada del ${d}`}>
                    {ULTIMOS_PERIODOS.map((u) => {
                      const elegido = (jornada[d] ?? 8) === u;
                      return (
                        <button key={u} type="button" role="radio" aria-checked={elegido} disabled={guardandoJornada === d}
                          onClick={() => cambiarJornada(d, u)}
                          className="py-1.5 rounded-lg text-[11px] font-bold transition-all"
                          style={elegido ? { backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' } : { color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-surface)' }}
                          title={`${u} períodos: termina en el ${ordinal(u)} período (${PERIODOS[u - 1].fin})`}
                          aria-label={`${u} períodos`}>
                          {guardandoJornada === d && elegido ? '…' : u}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[10px] mt-1 text-center" style={{ color: 'var(--ios-tertiary)' }}>sale {PERIODOS[(jornada[d] ?? 8) - 1].fin}</div>
                </div>
              ))}
            </div>
          </Desplegable>

          {/* Cuadrícula */}
          <div className="ios-card p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Horario semanal · {nombreCurso(curso)}</div>
              <div className="text-[11px] flex items-center gap-1.5" style={{ color: 'var(--ios-secondary)' }}>
                <MousePointerClick size={13} /> Toca un período libre para asignar o una clase para editarla
              </div>
            </div>
            <CuadriculaSemanal items={items} jornada={jornada} onElegirEspacio={(d, p) => abrirNuevo(d, p)} onElegirBloque={abrirEditar}
              seleccion={modal && modal.modo !== 'editar' ? { dia: form.dia, periodoInicio: Number(form.periodoInicio), cantidad: Number(form.cantidad) } : null} />
          </div>

          {/* Carga curricular del curso y carga de los docentes */}
          <PendientesCurso filas={horarioActual.cargaCurricular} nombreCurso={nombreCurso(curso)} />
          {carga && <TablaCargaDocentes docentes={carga.docentes} parametros={carga.parametros} />}

          {/* Asignaciones con el horario antiguo */}
          {horarioActual.sinPeriodos.length > 0 && (
            <div className="ios-card p-5">
              <div className="flex items-start gap-2 mb-1">
                <History size={16} className="mt-0.5" style={{ color: 'var(--ios-orange)' }} />
                <div>
                  <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Asignaciones con el horario anterior (sin períodos)</div>
                  <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                    Se registraron con horas del sistema anterior, que no equivalen a los períodos actuales. Se conservan con sus notas y asistencia;
                    asígnales períodos para que aparezcan en la cuadrícula.
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                {horarioActual.sinPeriodos.map((a) => (
                  <div key={a.asignacionId} className="p-3 rounded-2xl flex items-center gap-3" style={{ backgroundColor: 'var(--ios-bg)' }}>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>{a.materia.nombre}</div>
                      <div className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                        Prof. {a.docente.nombre}{a.docente.activo ? '' : ' (inactivo)'} · antes «{a.horarioAntiguo || 'sin horario'}»
                      </div>
                      <div className="text-[10.5px]" style={{ color: 'var(--ios-tertiary)' }}>
                        {a.registros.notas} nota(s) · {a.registros.casillas} casilla(s) · {a.registros.asistencias} asistencia(s)
                      </div>
                    </div>
                    {a.docente.activo ? (
                      <button type="button" onClick={() => abrirAntigua(a)} className="ios-btn-ghost text-[12px] flex items-center gap-1.5 flex-shrink-0">
                        <Plus size={13} /> Asignar períodos
                      </button>
                    ) : (
                      <span className="text-[10.5px] font-semibold flex-shrink-0" style={{ color: 'var(--ios-tertiary)' }}>Historial</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ))}

      {/* Modal asignar / editar */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
          role="dialog" aria-modal="true" aria-labelledby="titulo-modal-horario" onClick={cerrarModal}>
          <form onSubmit={guardar} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-3xl max-h-[92vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}>
            <div className="px-6 py-4 flex items-center justify-between gap-3" style={{ borderBottom: '1px solid var(--ios-separator-2)' }}>
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}>
                  {editando ? <Edit2 size={16} /> : <Plus size={18} />}
                </span>
                <div className="min-w-0">
                  <h3 id="titulo-modal-horario" className="text-[16px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>
                    {editando ? `Editar ${editando.materia.nombre}` : antigua ? `Asignar períodos a ${antigua.materia.nombre}` : 'Asignar horario'}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>Curso {nombreCurso(curso)}</p>
                </div>
              </div>
              <button type="button" onClick={cerrarModal} aria-label="Cerrar" className="p-2 rounded-xl" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Materia y docente */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="materia-horario">Materia</label>
                  {editando || antigua ? (
                    <div className="ios-input text-[12px] font-semibold" style={{ color: 'var(--ios-label)' }}>{(editando || antigua).materia.nombre}</div>
                  ) : (
                    <select id="materia-horario" value={form.materiaId} onChange={(e) => { setForm((f) => ({ ...f, materiaId: e.target.value })); setErrorForm(''); }} className="ios-input w-full text-[12px]">
                      {materiasDelNivel.length === 0 && <option value="">Ninguna materia habilitada para {curso?.nivel}°</option>}
                      {materiasDelNivel.length > 0 && (
                        <optgroup label={`Habilitadas para ${curso?.nivel}°`}>
                          {materiasDelNivel.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                        </optgroup>
                      )}
                      {materiasDeOtrosNiveles.length > 0 && (
                        <optgroup label={`No habilitadas para ${curso?.nivel}°`}>
                          {materiasDeOtrosNiveles.map((m) => <option key={m.id} value={m.id} disabled>{m.nombre} (solo {textoNiveles(m)})</option>)}
                        </optgroup>
                      )}
                    </select>
                  )}
                  {!editando && !antigua && (
                    <div className="text-[10.5px] mt-1" style={{ color: materiasDelNivel.length ? 'var(--ios-tertiary)' : 'var(--ios-orange)' }}>
                      {materiasDelNivel.length
                        ? `${materiasDelNivel.length} habilitada${materiasDelNivel.length === 1 ? '' : 's'} para ${curso?.nivel}°`
                          + (materiasDeOtrosNiveles.length ? ` · ${materiasDeOtrosNiveles.length} de otros niveles (habilítalas en Materias)` : '')
                        : `Ninguna materia está habilitada para ${curso?.nivel}°. Agrega el nivel ${curso?.nivel}° a las materias en Materias.`}
                    </div>
                  )}
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="docente-horario">Docente</label>
                  {antigua ? (
                    <div className="ios-input text-[12px] font-semibold" style={{ color: 'var(--ios-label)' }}>{antigua.docente.nombre}</div>
                  ) : (
                    <SelectorBuscable
                      id="docente-horario"
                      etiqueta="Docente"
                      opciones={opcionesDocentes}
                      valor={form.docenteId}
                      onCambiar={(id) => { setForm((f) => ({ ...f, docenteId: id })); setErrorForm(''); }}
                      placeholder="Buscar docente…"
                    />
                  )}
                  {editando && <div className="text-[10.5px] mt-1" style={{ color: 'var(--ios-tertiary)' }}>Cambiarlo aplica a todos los períodos de la materia en el curso</div>}
                </div>
              </div>

              {/* Carga horaria del docente elegido (solo aviso: no impide guardar) */}
              {cargaElegido && (
                <div className="p-3 rounded-2xl space-y-2" style={{ backgroundColor: 'var(--ios-bg)' }}>
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>Carga de Prof. {cargaElegido.nombre}</div>
                  <BarraCarga r={cargaElegido} compacta />
                  {deltaPeriodos !== 0 && (
                    <div className="text-[11.5px] font-semibold flex items-start gap-1.5" style={{ color: proyeccionExcede ? 'var(--ios-red)' : 'var(--ios-label)' }}>
                      {proyeccionExcede ? <AlertCircle size={13} className="flex-shrink-0 mt-0.5" /> : <Info size={13} className="flex-shrink-0 mt-0.5" />}
                      <span>
                        Con este cambio: {proyectadaMes} h/mes ({deltaPeriodos > 0 ? '+' : ''}{deltaPeriodos * semanasMes} h)
                        {cargaElegido.autorizadaMes !== null ? ` de ${cargaElegido.autorizadaMes} autorizadas` : ' · sin carga autorizada registrada'}
                        {proyeccionExcede ? '. Se puede guardar, pero quedará una alerta de exceso.' : '.'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Día */}
              <div>
                <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Día</span>
                <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Día">
                  {DIAS_SEMANA.map((d) => {
                    const elegido = form.dia === d;
                    return (
                      <button key={d} type="button" role="radio" aria-checked={elegido}
                        onClick={() => { setForm((f) => ({ ...f, dia: d })); setErrorForm(''); }}
                        className="py-2 rounded-xl text-[12px] font-bold transition-all"
                        style={elegido ? { color: '#FFFFFF', backgroundColor: 'var(--ios-blue)' } : { color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}>
                        {d.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Período inicial */}
              <div>
                <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Período inicial</span>
                <div className="grid grid-cols-9 gap-1" role="radiogroup" aria-label="Período inicial">
                  {PERIODOS.map((p) => {
                    const elegido = Number(form.periodoInicio) === p.numero;
                    const fuera = p.numero > ultimoDelDia;
                    const ocupado = activos.some((b) => b.id !== editando?.id && b.dia === form.dia && seSolapan(b, { periodoInicio: p.numero, cantidad: 1 }));
                    const boton = (
                      <button key={p.numero} type="button" role="radio" aria-checked={elegido} disabled={fuera || ocupado}
                        onClick={() => { setForm((f) => ({ ...f, periodoInicio: p.numero, cantidad: 1 })); setErrorForm(''); }}
                        className="py-1.5 rounded-xl text-center transition-all disabled:cursor-not-allowed"
                        style={elegido ? { color: '#FFFFFF', backgroundColor: 'var(--ios-blue)' }
                          : (fuera || ocupado) ? { color: 'var(--ios-tertiary)', backgroundColor: 'var(--ios-surface-2)', opacity: 0.55 }
                            : { color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}
                        title={fuera ? 'Fuera de la jornada' : ocupado ? 'Ocupado' : `${p.inicio}–${p.fin}`}>
                        <div className="text-[13px] font-extrabold leading-none">{p.numero}</div>
                        <div className="text-[8.5px] font-semibold mt-0.5 tabular-nums">{p.inicio}</div>
                      </button>
                    );
                    return p.numero === RECREO.despuesDe + 1
                      ? [<div key="recreo" className="flex items-center justify-center rounded-xl" style={{ backgroundColor: tinte('var(--ios-orange)', 12), color: 'var(--ios-orange)' }} title={`Recreo ${RECREO.inicio}–${RECREO.fin}`}><Coffee size={13} /></div>, boton]
                      : boton;
                  })}
                </div>
              </div>

              {/* Cantidad */}
              <div>
                <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Períodos consecutivos</span>
                <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Cantidad de períodos">
                  {Array.from({ length: MAX_PERIODOS_BLOQUE }, (_, i) => i + 1).map((n) => {
                    const motivo = motivoCantidad(n);
                    const elegido = Number(form.cantidad) === n;
                    return (
                      <button key={n} type="button" role="radio" aria-checked={elegido} disabled={Boolean(motivo)}
                        onClick={() => { setForm((f) => ({ ...f, cantidad: n })); setErrorForm(''); }}
                        className="py-2 rounded-xl text-[12px] font-bold transition-all disabled:cursor-not-allowed"
                        style={elegido ? { color: '#FFFFFF', backgroundColor: 'var(--ios-blue)' }
                          : motivo ? { color: 'var(--ios-tertiary)', backgroundColor: 'var(--ios-surface-2)', opacity: 0.55 }
                            : { color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}
                        title={motivo ? `No disponible: ${motivo}` : undefined}>
                        {n} {n === 1 ? 'período' : 'períodos'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Vista previa */}
              <div className="p-3 rounded-2xl flex items-center gap-3" style={{ backgroundColor: motivoActual ? 'var(--ios-orange-light)' : 'var(--ios-blue-light)' }}>
                <Info size={16} style={{ color: motivoActual ? 'var(--ios-orange)' : 'var(--ios-blue)' }} />
                <div className="text-[12.5px]" style={{ color: 'var(--ios-label)' }}>
                  <strong>{form.dia}</strong> · {ordinal(Number(form.periodoInicio))}{Number(form.cantidad) > 1 ? `–${ordinal(finDe(Number(form.periodoInicio), Number(form.cantidad)))}` : ''} período
                  {!motivoActual && <> · {horasDe(Number(form.periodoInicio), Number(form.cantidad))} · un solo bloque</>}
                  {motivoActual && <> · <span style={{ color: 'var(--ios-orange)' }}>{motivoActual}</span></>}
                </div>
              </div>

              {errorForm && (
                <div role="alert" className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                  <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> {errorForm}
                </div>
              )}

              {confirmarQuitar ? (
                <div className="p-3 rounded-2xl space-y-2" style={{ backgroundColor: 'var(--ios-red-light)' }}>
                  <p className="text-[12px] font-semibold" style={{ color: 'var(--ios-red)' }}>
                    ¿Quitar {editando.materia.nombre} del {editando.dia.toLowerCase()} ({horasDe(editando.periodoInicio, editando.cantidad)})? Las notas y la asistencia de la materia se conservan.
                  </p>
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setConfirmarQuitar(false)} className="ios-btn-ghost text-[12px]" disabled={guardando}>No</button>
                    <button type="button" onClick={quitar} disabled={guardando} className="text-[12px] font-bold px-4 py-2 rounded-xl text-white" style={{ backgroundColor: 'var(--ios-red)' }}>
                      Sí, quitar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 justify-end">
                  {editando && (
                    <button type="button" onClick={() => setConfirmarQuitar(true)} disabled={guardando} className="mr-auto text-[12px] font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
                      style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                      <Trash2 size={13} /> Quitar del horario
                    </button>
                  )}
                  <button type="button" onClick={cerrarModal} disabled={guardando} className="ios-btn-ghost text-[13px]">Cancelar</button>
                  <button type="submit" disabled={guardando || Boolean(motivoActual) || !form.docenteId || (!editando && !form.materiaId)} className="ios-btn-primary text-[13px] flex items-center gap-2">
                    {guardando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar horario'}
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
