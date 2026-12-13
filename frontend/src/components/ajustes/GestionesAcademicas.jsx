import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, Archive, CalendarCheck, CheckCircle, Flag, GraduationCap, History, Loader2, Lock, PlayCircle, PlusCircle, UserCheck,
} from 'lucide-react';
import configuracionService from '../../services/configuracion.service';
import { getCursos } from '../../services/academico.service';
import GestionTrimestres from './GestionTrimestres';
import Modal from '../notas/Modal';
import Desplegable from '../ui/Desplegable';

// ════════════════════════════════════════════════════════════════════
// Ajustes del Director → Gestiones académicas (018). Reúne la gestión activa, sus
// tres trimestres (el mismo módulo de Trimestres de siempre), las acciones
// «Finalizar gestión», «Nueva gestión académica» y «Activar», la reinscripción de
// estudiantes reprobados y el historial de gestiones (solo lectura).
// Todas las reglas se validan en el servidor; aquí solo se muestran y confirman.
// ════════════════════════════════════════════════════════════════════

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const ESTADO = {
  ACTIVA: { texto: 'Activa', color: 'var(--ios-green)' },
  PLANIFICADA: { texto: 'Planificada', color: 'var(--ios-orange)' },
  FINALIZADA: { texto: 'Finalizada', color: 'var(--ios-secondary)' },
};
const RESULTADO = {
  PROMOVIDO: { texto: 'Promovidos', color: 'var(--ios-green)' },
  EGRESADO: { texto: 'Egresados', color: 'var(--ios-blue)' },
  REPROBADO: { texto: 'Reprobados', color: 'var(--ios-red)' },
  PENDIENTE: { texto: 'Pendientes de evaluación', color: 'var(--ios-orange)' },
  RETIRADO: { texto: 'Inactivos al cierre', color: 'var(--ios-secondary)' },
};
const NOMBRE_TRIM = { 1: 'Primer trimestre', 2: 'Segundo trimestre', 3: 'Tercer trimestre' };
const fecha = (iso) => (iso ? new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)) : '—');
const fechaHora = (v) => (v ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium' }).format(new Date(v)) : '—');
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
const errorDe = (e, texto) => e?.response?.data?.error || texto;

function Pastilla({ color, children }) {
  return (
    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap" style={{ color, backgroundColor: tinte(color, 14) }}>
      {children}
    </span>
  );
}

function Aviso({ tipo, children }) {
  const exito = tipo === 'exito';
  return (
    <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold"
      style={{ color: exito ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: exito ? 'var(--ios-green-light)' : 'var(--ios-red-light)' }}>
      {exito ? <CheckCircle size={15} className="flex-shrink-0 mt-0.5" /> : <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />} <span>{children}</span>
    </div>
  );
}

function Confirmacion({ marcado, onCambiar, children }) {
  return (
    <label className="flex items-start gap-2 text-[12px] cursor-pointer" style={{ color: 'var(--ios-label)' }}>
      <input type="checkbox" className="mt-0.5" checked={marcado} onChange={(e) => onCambiar(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

// Filtro por resultado + tabla de estudiantes (cierre y nueva gestión)
function FiltroResultados({ resumen, elegido, onElegir, orden }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {orden.filter((r) => resumen[r] > 0 || r === elegido).map((r) => {
        const activo = r === elegido;
        return (
          <button key={r} type="button" onClick={() => onElegir(r)}
            className="px-3 py-1.5 rounded-xl text-[11.5px] font-bold transition-all"
            style={activo ? { backgroundColor: tinte(RESULTADO[r].color, 16), color: RESULTADO[r].color } : { color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
            {RESULTADO[r].texto} · {resumen[r] || 0}
          </button>
        );
      })}
    </div>
  );
}

// ── Finalizar (o ver los resultados de una gestión finalizada) ──────
function ModalCierre({ anio, soloLectura, onCerrar, onFinalizada }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState(null);
  const [confirmado, setConfirmado] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    configuracionService.getCierreGestion(anio)
      .then(setDatos)
      .catch((e) => setError(errorDe(e, 'No se pudo calcular el resultado de la gestión')));
  }, [anio]);

  const orden = ['PROMOVIDO', 'EGRESADO', 'REPROBADO', 'PENDIENTE', 'RETIRADO'];
  const elegido = filtro || (datos?.resumen.PENDIENTE ? 'PENDIENTE' : 'PROMOVIDO');
  const lista = useMemo(() => (datos?.estudiantes || []).filter((e) => e.resultado === elegido), [datos, elegido]);
  const bloqueada = Boolean(datos?.resumen.PENDIENTE);

  const finalizar = async () => {
    setGuardando(true);
    setError('');
    try {
      const r = await configuracionService.finalizarGestion(anio);
      onFinalizada(r.mensaje);
    } catch (e) {
      setError(errorDe(e, 'No se pudo finalizar la gestión'));
      setGuardando(false);
    }
  };

  return (
    <Modal
      titulo={soloLectura ? `Resultados de la gestión ${anio}` : `Finalizar la gestión ${anio}`}
      subtitulo={datos ? `Promoción con hasta ${datos.maxAreasReprobadas} área reprobada (nota anual menor a ${datos.umbral}). ${soloLectura ? 'Gestión finalizada: solo lectura.' : 'Revise antes de confirmar.'}` : undefined}
      icono={soloLectura ? History : Flag}
      colorIcono={soloLectura ? 'var(--ios-blue)' : 'var(--ios-red)'}
      onCerrar={onCerrar}
      bloqueado={guardando}
      pie={soloLectura ? (
        <button type="button" className="ios-btn-ghost text-[12.5px]" onClick={onCerrar}>Cerrar</button>
      ) : (
        <>
          <button type="button" className="ios-btn-ghost text-[12.5px]" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="button" className="ios-btn-primary text-[12.5px] flex items-center gap-2"
            style={{ backgroundColor: 'var(--ios-red)' }}
            disabled={!datos || bloqueada || !confirmado || guardando} onClick={finalizar}>
            {guardando ? <Loader2 size={15} className="animate-spin" /> : <Flag size={15} />} Finalizar gestión {anio}
          </button>
        </>
      )}
    >
      {!datos && !error && <div className="flex justify-center py-10"><Loader2 size={24} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {datos && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {orden.map((r) => (
              <div key={r} className="rounded-xl p-3" style={{ backgroundColor: tinte(RESULTADO[r].color, 8) }}>
                <p className="text-[20px] font-extrabold leading-none" style={{ color: RESULTADO[r].color }}>{datos.resumen[r] || 0}</p>
                <p className="text-[10.5px] font-semibold mt-1" style={{ color: 'var(--ios-secondary)' }}>{RESULTADO[r].texto}</p>
              </div>
            ))}
          </div>

          {!soloLectura && bloqueada && (
            <Aviso tipo="error">
              No se puede finalizar: {datos.resumen.PENDIENTE} estudiante(s) tienen notas anuales pendientes. Complete sus calificaciones en los tres trimestres y vuelva a intentarlo.
            </Aviso>
          )}

          <FiltroResultados resumen={datos.resumen} elegido={elegido} onElegir={setFiltro} orden={orden} />
          <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--ios-separator)' }}>
            <div className="max-h-[42vh] overflow-y-auto">
              <table className="w-full text-[12px]">
                <thead className="sticky top-0" style={{ backgroundColor: 'var(--ios-bg)' }}>
                  <tr style={{ color: 'var(--ios-secondary)' }}>
                    <th className="text-left font-bold px-3 py-2">Estudiante</th>
                    <th className="text-left font-bold px-3 py-2">Curso {anio}</th>
                    <th className="text-left font-bold px-3 py-2">{elegido === 'PENDIENTE' ? 'Áreas con nota pendiente' : 'Áreas reprobadas'}</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-center" style={{ color: 'var(--ios-tertiary)' }}>Sin estudiantes en este grupo.</td></tr>}
                  {lista.map((e) => (
                    <tr key={e.estudianteId} style={{ borderTop: '1px solid var(--ios-separator)' }}>
                      <td className="px-3 py-2 font-semibold" style={{ color: 'var(--ios-label)' }}>{e.nombre}</td>
                      <td className="px-3 py-2" style={{ color: 'var(--ios-secondary)' }}>{e.curso}</td>
                      <td className="px-3 py-2" style={{ color: 'var(--ios-secondary)' }}>
                        {elegido === 'PENDIENTE' ? e.pendientes.join(', ') : (e.reprobadas?.length ? e.reprobadas.join(', ') : (e.areasReprobadas ? `${e.areasReprobadas}` : 'Ninguna'))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {!soloLectura && !bloqueada && (
            <div className="space-y-2 p-4 rounded-xl" style={{ backgroundColor: tinte('var(--ios-red)', 7) }}>
              <p className="text-[12px]" style={{ color: 'var(--ios-label)' }}>
                Al finalizar, la gestión {anio} queda en <strong>solo lectura</strong>: ya no se registran notas, asistencia ni horarios en ella.
                Se conservan todas sus calificaciones, asistencias, reportes, predicciones y notificaciones. No se envía ningún correo.
              </p>
              <Confirmacion marcado={confirmado} onCambiar={setConfirmado}>
                Revisé los resultados y confirmo la finalización de la gestión {anio}.
              </Confirmacion>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// ── Nueva gestión académica (promoción + trimestres) ────────────────
function ModalNuevaGestion({ onCerrar, onCreada }) {
  const [datos, setDatos] = useState(null);
  const [trimestres, setTrimestres] = useState([]);
  const [destinos, setDestinos] = useState({});
  const [filtro, setFiltro] = useState('PROMOVIDO');
  const [confirmado, setConfirmado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    configuracionService.getNuevaGestion()
      .then((d) => {
        setDatos(d);
        setTrimestres(d.trimestresSugeridos);
        setDestinos(Object.fromEntries(d.estudiantes.filter((e) => e.resultado === 'PROMOVIDO').map((e) => [e.estudianteId, e.destinoSugerido || ''])));
      })
      .catch((e) => setError(errorDe(e, 'No se pudo preparar la nueva gestión')));
  }, []);

  const resumen = useMemo(() => {
    const r = {};
    for (const e of datos?.estudiantes || []) r[e.resultado] = (r[e.resultado] || 0) + 1;
    return r;
  }, [datos]);
  const lista = (datos?.estudiantes || []).filter((e) => e.resultado === filtro);
  const sinDestino = (datos?.estudiantes || []).filter((e) => e.resultado === 'PROMOVIDO' && !destinos[e.estudianteId]).length;
  const fechasCompletas = trimestres.length === 3 && trimestres.every((t) => t.fechaInicio && t.fechaFin);
  const cambiarFecha = (t, campo, valor) => setTrimestres((l) => l.map((x) => (x.trimestre === t ? { ...x, [campo]: valor } : x)));

  const crear = async () => {
    setGuardando(true);
    setError('');
    try {
      const r = await configuracionService.crearGestion({ anio: datos.anio, trimestres, destinos });
      onCreada(r.mensaje);
    } catch (e) {
      setError(errorDe(e, 'No se pudo crear la gestión'));
      setGuardando(false);
    }
  };

  return (
    <Modal
      titulo={datos ? `Nueva gestión académica ${datos.anio}` : 'Nueva gestión académica'}
      subtitulo={datos ? `Se crea a partir de la gestión ${datos.gestionAnterior} (finalizada). Queda planificada hasta que la active.` : undefined}
      icono={PlusCircle}
      onCerrar={onCerrar}
      bloqueado={guardando}
      ancho="max-w-5xl"
      pie={(
        <>
          <button type="button" className="ios-btn-ghost text-[12.5px]" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="button" className="ios-btn-primary text-[12.5px] flex items-center gap-2"
            disabled={!datos || !fechasCompletas || sinDestino > 0 || !confirmado || guardando} onClick={crear}>
            {guardando ? <Loader2 size={15} className="animate-spin" /> : <PlusCircle size={15} />} Crear gestión {datos?.anio ?? ''}
          </button>
        </>
      )}
    >
      {!datos && !error && <div className="flex justify-center py-10"><Loader2 size={24} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>}
      {error && <div className="mb-3"><Aviso tipo="error">{error}</Aviso></div>}
      {datos && (
        <div className="space-y-5">
          <section className="space-y-2">
            <h4 className="text-[13px] font-extrabold" style={{ color: 'var(--ios-label)' }}>1. Trimestres de la gestión {datos.anio}</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {trimestres.map((t) => (
                <div key={t.trimestre} className="rounded-xl p-3 space-y-2" style={{ backgroundColor: 'var(--ios-bg)' }}>
                  <p className="text-[12px] font-bold" style={{ color: 'var(--ios-label)' }}>{NOMBRE_TRIM[t.trimestre]}</p>
                  <div>
                    <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`n-ini-${t.trimestre}`}>Inicio</label>
                    <input id={`n-ini-${t.trimestre}`} type="date" className="ios-input text-[12.5px]" value={t.fechaInicio}
                      min={`${datos.anio}-01-01`} max={`${datos.anio}-12-31`} onChange={(e) => cambiarFecha(t.trimestre, 'fechaInicio', e.target.value)} />
                  </div>
                  <div>
                    <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`n-fin-${t.trimestre}`}>Finalización</label>
                    <input id={`n-fin-${t.trimestre}`} type="date" className="ios-input text-[12.5px]" value={t.fechaFin}
                      min={`${datos.anio}-01-01`} max={`${datos.anio}-12-31`} onChange={(e) => cambiarFecha(t.trimestre, 'fechaFin', e.target.value)} />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>Fechas sugeridas: las de {datos.gestionAnterior} un año después. Podrá ajustarlas luego en esta misma sección.</p>
          </section>

          <section className="space-y-2">
            <h4 className="text-[13px] font-extrabold" style={{ color: 'var(--ios-label)' }}>2. Asignaciones y horarios</h4>
            <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
              Se copian de {datos.gestionAnterior} como punto de partida: <strong>{datos.copia.asignaciones}</strong> asignaciones (docente, materia y curso),{' '}
              <strong>{datos.copia.bloques}</strong> bloques de horario y la configuración de carga horaria. Solo de docentes activos.
              La gestión {datos.anio} empieza <strong>sin</strong> calificaciones, casillas, autoevaluaciones, asistencias ni predicciones.
              El Administrativo y el Director pueden actualizar asignaciones y horarios después.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="text-[13px] font-extrabold" style={{ color: 'var(--ios-label)' }}>3. Promoción de estudiantes</h4>
            <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
              Los promovidos pasan al nivel siguiente (por defecto, el mismo paralelo). Egresados, reprobados e inactivos no aparecen en las listas de {datos.anio};
              los reprobados quedan pendientes de que usted autorice su reinscripción en el mismo nivel. Ninguna cuenta ni historial se elimina.
            </p>
            <FiltroResultados resumen={resumen} elegido={filtro} onElegir={setFiltro} orden={['PROMOVIDO', 'EGRESADO', 'REPROBADO', 'RETIRADO']} />
            {sinDestino > 0 && <Aviso tipo="error">Elija el curso de destino de {sinDestino} estudiante(s): no existe el mismo paralelo en el nivel siguiente.</Aviso>}
            <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--ios-separator)' }}>
              <div className="max-h-[36vh] overflow-y-auto">
                <table className="w-full text-[12px]">
                  <thead className="sticky top-0" style={{ backgroundColor: 'var(--ios-bg)' }}>
                    <tr style={{ color: 'var(--ios-secondary)' }}>
                      <th className="text-left font-bold px-3 py-2">Estudiante</th>
                      <th className="text-left font-bold px-3 py-2">Curso {datos.gestionAnterior}</th>
                      <th className="text-left font-bold px-3 py-2">{filtro === 'PROMOVIDO' ? `Curso ${datos.anio}` : 'Áreas reprobadas'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-center" style={{ color: 'var(--ios-tertiary)' }}>Sin estudiantes en este grupo.</td></tr>}
                    {lista.map((e) => (
                      <tr key={e.estudianteId} style={{ borderTop: '1px solid var(--ios-separator)' }}>
                        <td className="px-3 py-1.5 font-semibold" style={{ color: 'var(--ios-label)' }}>{e.nombre}</td>
                        <td className="px-3 py-1.5" style={{ color: 'var(--ios-secondary)' }}>{e.cursoAnterior}</td>
                        <td className="px-3 py-1.5">
                          {filtro === 'PROMOVIDO' ? (
                            <select className="ios-input text-[12px] py-1" aria-label={`Curso ${datos.anio} de ${e.nombre}`}
                              value={destinos[e.estudianteId] || ''} onChange={(ev) => setDestinos((d) => ({ ...d, [e.estudianteId]: ev.target.value }))}>
                              <option value="">Elegir…</option>
                              {datos.cursos.filter((c) => c.nivel === e.nivelAnterior + 1).map((c) => <option key={c.id} value={c.id}>{c.nivel}° {c.paralelo}</option>)}
                            </select>
                          ) : <span style={{ color: 'var(--ios-secondary)' }}>{e.areasReprobadas ?? '—'}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <div className="p-4 rounded-xl" style={{ backgroundColor: 'var(--ios-blue-light)' }}>
            <Confirmacion marcado={confirmado} onCambiar={setConfirmado}>
              Revisé la promoción y los cursos de destino, y confirmo la creación de la gestión {datos.anio}. Quedará planificada (todavía no activa).
            </Confirmacion>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ── Activar ─────────────────────────────────────────────────────────
function ModalActivar({ anio, onCerrar, onActivada }) {
  const [confirmado, setConfirmado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const activar = async () => {
    setGuardando(true);
    setError('');
    try {
      const r = await configuracionService.activarGestion(anio);
      onActivada(r.mensaje);
    } catch (e) {
      setError(errorDe(e, 'No se pudo activar la gestión'));
      setGuardando(false);
    }
  };
  return (
    <Modal titulo={`Activar la gestión ${anio}`} icono={PlayCircle} colorIcono="var(--ios-green)" onCerrar={onCerrar} bloqueado={guardando} ancho="max-w-lg"
      pie={(
        <>
          <button type="button" className="ios-btn-ghost text-[12.5px]" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="button" className="ios-btn-primary text-[12.5px] flex items-center gap-2" disabled={!confirmado || guardando} onClick={activar}>
            {guardando ? <Loader2 size={15} className="animate-spin" /> : <PlayCircle size={15} />} Activar gestión {anio}
          </button>
        </>
      )}>
      <div className="space-y-3">
        {error && <Aviso tipo="error">{error}</Aviso>}
        <p className="text-[12.5px]" style={{ color: 'var(--ios-label)' }}>
          La gestión {anio} pasará a ser la gestión de trabajo de los cuatro roles: el registro de notas y asistencia se habilita según las fechas de sus trimestres.
          Solo puede haber una gestión activa.
        </p>
        <Confirmacion marcado={confirmado} onCambiar={setConfirmado}>Confirmo la activación de la gestión {anio}.</Confirmacion>
      </div>
    </Modal>
  );
}

// ── Reinscripción de reprobados (mismo nivel) ───────────────────────
function Reinscripciones({ pendientes, vigente, onHecho }) {
  const [cursos, setCursos] = useState([]);
  const [elegidos, setElegidos] = useState({});
  const [guardando, setGuardando] = useState(null);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    getCursos().then((c) => setCursos(Array.isArray(c) ? c : (c?.cursos || []))).catch(() => setCursos([]));
  }, []);

  const reinscribir = async (p) => {
    const cursoId = elegidos[p.estudianteId] || cursos.find((c) => c.nivel === p.nivel && c.paralelo === p.paralelo)?.id;
    if (!cursoId) return;
    setGuardando(p.estudianteId);
    setAviso(null);
    try {
      const r = await configuracionService.reinscribirEstudiante(p.estudianteId, cursoId);
      setAviso({ tipo: 'exito', texto: `${p.nombre}: ${r.mensaje}` });
      onHecho();
    } catch (e) {
      setAviso({ tipo: 'error', texto: errorDe(e, 'No se pudo reinscribir') });
    } finally {
      setGuardando(null);
    }
  };

  return (
    <Desplegable icono={UserCheck} titulo="Pendientes de reinscripción"
      resumen={`${pendientes.length} estudiante(s) reprobados o inactivos en ${pendientes[0]?.gestionAnterior ?? ''}: no están en las listas de ${vigente.anio} hasta que autorice su reinscripción`}>
      <div className="px-5 pb-5 space-y-3">
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--ios-separator)' }}>
          <div className="max-h-[50vh] overflow-y-auto">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0" style={{ backgroundColor: 'var(--ios-bg)' }}>
                <tr style={{ color: 'var(--ios-secondary)' }}>
                  <th className="text-left font-bold px-3 py-2">Estudiante</th>
                  <th className="text-left font-bold px-3 py-2">Resultado</th>
                  <th className="text-left font-bold px-3 py-2">Curso anterior</th>
                  <th className="text-left font-bold px-3 py-2">Reinscribir en ({vigente.anio})</th>
                </tr>
              </thead>
              <tbody>
                {pendientes.map((p) => {
                  const opciones = cursos.filter((c) => c.nivel === p.nivel).sort((a, b) => a.paralelo.localeCompare(b.paralelo));
                  const valor = elegidos[p.estudianteId] || opciones.find((c) => c.paralelo === p.paralelo)?.id || '';
                  return (
                    <tr key={p.estudianteId} style={{ borderTop: '1px solid var(--ios-separator)' }}>
                      <td className="px-3 py-1.5 font-semibold" style={{ color: 'var(--ios-label)' }}>
                        {p.nombre}{!p.activo && <span className="ml-1.5"><Pastilla color="var(--ios-secondary)">Cuenta inactiva</Pastilla></span>}
                      </td>
                      <td className="px-3 py-1.5">
                        <Pastilla color={RESULTADO[p.resultado].color}>{p.resultado === 'REPROBADO' ? `Reprobado · ${p.areasReprobadas ?? '?'} áreas` : 'Inactivo al cierre'}</Pastilla>
                      </td>
                      <td className="px-3 py-1.5" style={{ color: 'var(--ios-secondary)' }}>{p.cursoAnterior}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-2">
                          <select className="ios-input text-[12px] py-1" aria-label={`Curso de reinscripción de ${p.nombre}`} value={valor}
                            onChange={(e) => setElegidos((x) => ({ ...x, [p.estudianteId]: e.target.value }))}>
                            {opciones.map((c) => <option key={c.id} value={c.id}>{c.nivel}° {c.paralelo}</option>)}
                          </select>
                          <button type="button" className="ios-btn-ghost text-[11.5px] flex items-center gap-1 whitespace-nowrap" disabled={!valor || guardando !== null} onClick={() => reinscribir(p)}>
                            {guardando === p.estudianteId ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={13} />} Reinscribir
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>La reinscripción es en el mismo nivel. Su historial de {pendientes[0]?.gestionAnterior ?? ''} se conserva con su resultado.</p>
      </div>
    </Desplegable>
  );
}

export default function GestionesAcademicas() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState(null);
  const [seleccionada, setSeleccionada] = useState(null);
  const [modal, setModal] = useState(null); // { tipo: 'finalizar'|'resultados'|'nueva'|'activar', anio }
  const [version, setVersion] = useState(0);

  const cargar = useCallback(() => configuracionService.getGestiones()
    .then((d) => { setDatos(d); setError(''); })
    .catch((e) => setError(errorDe(e, 'No se pudieron cargar las gestiones académicas'))), []);

  useEffect(() => { cargar(); }, [cargar]);

  const terminar = (mensaje) => {
    setModal(null);
    setAviso({ tipo: 'exito', texto: mensaje });
    setSeleccionada(null);
    setVersion((v) => v + 1);
    cargar();
  };

  if (!datos) {
    return error
      ? <Aviso tipo="error">{error}</Aviso>
      : <div className="flex items-center justify-center h-40"><Loader2 size={26} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>;
  }

  const vigente = datos.gestiones.find((g) => g.anio === datos.vigente.anio) || datos.gestiones[0];
  const mostrada = seleccionada ?? vigente?.anio;
  const historial = datos.gestiones.filter((g) => g.anio !== vigente?.anio);
  const estado = ESTADO[vigente?.estado] || ESTADO.FINALIZADA;
  const { finalizar, crear, activar } = datos.acciones;

  return (
    <div className="space-y-4">
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}

      <div className="ios-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <GraduationCap size={19} />
            </span>
            <div>
              <h3 className="text-[16px] font-extrabold" style={{ color: 'var(--ios-label)' }}>Gestiones académicas</h3>
              <p className="text-[12px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                Cada gestión tiene sus propios trimestres, asignaciones, calificaciones y asistencia. Solo una está activa; las finalizadas quedan como historial de solo lectura.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {activar && (
              <button type="button" className="ios-btn-primary text-[12.5px] flex items-center gap-1.5" onClick={() => setModal({ tipo: 'activar', anio: activar })}>
                <PlayCircle size={15} /> Activar gestión {activar}
              </button>
            )}
            <button type="button" className={`${activar ? 'ios-btn-ghost' : 'ios-btn-primary'} text-[12.5px] flex items-center gap-1.5`} disabled={!crear}
              title={crear ? undefined : `Disponible cuando la gestión ${vigente?.anio} esté finalizada`} onClick={() => setModal({ tipo: 'nueva' })}>
              <PlusCircle size={15} /> Nueva gestión académica
            </button>
            {finalizar && (
              <button type="button" className="ios-btn-ghost text-[12.5px] flex items-center gap-1.5" style={{ color: 'var(--ios-red)' }} onClick={() => setModal({ tipo: 'finalizar', anio: finalizar })}>
                <Flag size={15} /> Finalizar gestión {finalizar}
              </button>
            )}
          </div>
        </div>

        {vigente && (
          <div className="rounded-2xl p-4 flex flex-wrap items-center gap-x-6 gap-y-3" style={{ backgroundColor: tinte(estado.color, 7), border: `1px solid ${tinte(estado.color, 25)}` }}>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>
                {vigente.estado === 'ACTIVA' ? 'Gestión académica activa' : vigente.estado === 'PLANIFICADA' ? 'Gestión en preparación' : 'Última gestión'}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[24px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{vigente.anio}</span>
                <Pastilla color={estado.color}>{estado.texto}</Pastilla>
                {vigente.trimestreActivo && <Pastilla color="var(--ios-blue)">{NOMBRE_TRIM[vigente.trimestreActivo]} en curso</Pastilla>}
              </div>
            </div>
            <div className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
              <p><strong style={{ color: 'var(--ios-label)' }}>{vigente.inscritos}</strong> estudiantes inscritos</p>
              <p><strong style={{ color: 'var(--ios-label)' }}>{vigente.asignaciones}</strong> asignaciones docente–materia–curso</p>
            </div>
            {vigente.trimestres.length === 3 && (
              <div className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                <p>Del {fecha(vigente.trimestres[0].fechaInicio)}</p>
                <p>al {fecha(vigente.trimestres[2].fechaFin)}</p>
              </div>
            )}
          </div>
        )}
        {!crear && finalizar && (
          <p className="text-[11px] flex items-center gap-1.5" style={{ color: 'var(--ios-tertiary)' }}>
            <Lock size={12} /> «Nueva gestión académica» se habilita al finalizar la gestión {finalizar}. Para finalizarla, todos los estudiantes activos deben tener su nota anual completa.
          </p>
        )}
      </div>

      {mostrada && (
        <div>
          {mostrada !== vigente?.anio && (
            <div className="flex items-center justify-between gap-2 mb-2 px-1">
              <p className="text-[12px] font-semibold flex items-center gap-1.5" style={{ color: 'var(--ios-secondary)' }}>
                <Archive size={14} /> Consultando la gestión {mostrada} (historial)
              </p>
              <button type="button" className="ios-btn-ghost text-[11.5px]" onClick={() => setSeleccionada(null)}>Volver a {vigente?.anio}</button>
            </div>
          )}
          <GestionTrimestres key={`${mostrada}-${version}`} gestionInicial={mostrada} incrustado onGuardado={cargar} />
        </div>
      )}

      {datos.pendientesReinscripcion.length > 0 && (
        <Reinscripciones pendientes={datos.pendientesReinscripcion} vigente={datos.vigente} onHecho={cargar} />
      )}

      <div className="ios-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <History size={16} style={{ color: 'var(--ios-blue)' }} />
          <h3 className="text-[14px] font-extrabold" style={{ color: 'var(--ios-label)' }}>Historial de gestiones</h3>
        </div>
        {historial.length === 0 ? (
          <p className="text-[12px]" style={{ color: 'var(--ios-tertiary)' }}>Todavía no hay gestiones anteriores. Al crear la siguiente gestión, la {vigente?.anio} quedará aquí con todos sus registros.</p>
        ) : (
          <div className="space-y-2">
            {historial.map((g) => {
              const e = ESTADO[g.estado] || ESTADO.FINALIZADA;
              const r = g.resultados || {};
              return (
                <div key={g.anio} className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-3" style={{ backgroundColor: 'var(--ios-bg)' }}>
                  <div className="flex items-center gap-3">
                    <span className="text-[17px] font-extrabold" style={{ color: 'var(--ios-label)' }}>{g.anio}</span>
                    <Pastilla color={e.color}>{e.texto}</Pastilla>
                    <span className="text-[11.5px]" style={{ color: 'var(--ios-secondary)' }}>
                      {g.inscritos} inscritos{g.estado === 'FINALIZADA' ? ` · ${r.PROMOVIDO || 0} promovidos · ${r.EGRESADO || 0} egresados · ${r.REPROBADO || 0} reprobados` : ''}
                      {g.finalizadaEn ? ` · finalizada el ${fechaHora(g.finalizadaEn)}` : ''}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className="ios-btn-ghost text-[11.5px] flex items-center gap-1" onClick={() => setSeleccionada(g.anio)}>
                      <CalendarCheck size={13} /> Trimestres
                    </button>
                    {g.estado === 'FINALIZADA' && (
                      <button type="button" className="ios-btn-ghost text-[11.5px] flex items-center gap-1" onClick={() => setModal({ tipo: 'resultados', anio: g.anio })}>
                        <History size={13} /> Resultados
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
          Las calificaciones, asistencias, centralizadores, reportes y predicciones de una gestión anterior se consultan eligiendo esa gestión en Notas, Asistencia, Reportes y Predicción IA.
        </p>
      </div>

      {modal?.tipo === 'finalizar' && <ModalCierre anio={modal.anio} onCerrar={() => setModal(null)} onFinalizada={terminar} />}
      {modal?.tipo === 'resultados' && <ModalCierre anio={modal.anio} soloLectura onCerrar={() => setModal(null)} />}
      {modal?.tipo === 'nueva' && <ModalNuevaGestion onCerrar={() => setModal(null)} onCreada={terminar} />}
      {modal?.tipo === 'activar' && <ModalActivar anio={modal.anio} onCerrar={() => setModal(null)} onActivada={terminar} />}
    </div>
  );
}
