import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, School, Users, UserX, Eye, ListOrdered } from 'lucide-react';
import { getProgramaciones, getHorarioCurso, getGestionesAcademicas } from '../../services/academico.service';
import SelectorBuscable from '../../components/ui/SelectorBuscable';
import Desplegable from '../../components/ui/Desplegable';
import { Aviso, CampoFiltro, Cargando, EstadoVacio } from '../../components/ui/Estados';
import { DIAS_SEMANA } from '../../utils/horario';
import { itemsDeAsignaciones, ordinal, finDe, horasDe } from '../../utils/periodos';
import CuadriculaSemanal from '../../components/horario/CuadriculaSemanal';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const nombreCurso = (c) => (c ? `${c.nivel}° ${c.paralelo}` : '—');

const Kpi = ({ icon: Icono, texto, valor, color }) => (
  <div className="ios-card p-4 flex items-center gap-3">
    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
      <Icono size={19} />
    </span>
    <div>
      <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
      <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
    </div>
  </div>
);

export default function DirectorHorarios() {
  const [datos, setDatos] = useState({ gestion: null, lista: [] }); // asignaciones de UNA gestión
  const [gestiones, setGestiones] = useState([]);
  const [gestion, setGestion] = useState(null);
  const [error, setError] = useState('');
  const [vista, setVista] = useState('curso'); // 'curso' | 'docente'
  const [cursoId, setCursoId] = useState('');
  const [docenteId, setDocenteId] = useState('');
  const [jornadaInfo, setJornadaInfo] = useState(null); // { cursoId, gestion, jornada }

  // Gestiones disponibles (la actual primero si tiene asignaciones)
  useEffect(() => {
    getGestionesAcademicas()
      .then((g) => {
        setGestiones(g.gestiones?.length ? g.gestiones : [g.actual]);
        setGestion(g.gestiones?.includes(g.actual) ? g.actual : (g.gestiones?.[0] ?? g.actual));
      })
      .catch((err) => setError(err.response?.data?.error || 'No se pudieron cargar los horarios'));
  }, []);

  // Solo las asignaciones de la gestión elegida (no las de todos los años)
  useEffect(() => {
    if (!gestion) return undefined;
    let vigente = true;
    getProgramaciones(null, gestion)
      .then((lista) => { if (vigente) { setDatos({ gestion, lista: lista || [] }); setError(''); } })
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudieron cargar los horarios'));
    return () => { vigente = false; };
  }, [gestion]);

  const loading = !error && (gestion === null || datos.gestion !== gestion);
  const programaciones = datos.lista;
  const gestionSel = gestion;
  const deLaGestion = programaciones;

  // Docentes con clases en la gestión (para la vista por docente)
  const docentes = useMemo(() => {
    const mapa = new Map();
    deLaGestion.forEach((p) => p.docenteId && p.docente?.usuario && mapa.set(p.docenteId, {
      valor: p.docenteId, etiqueta: p.docente.usuario.nombre,
      detalle: p.docente.usuario.activo === false ? 'Desactivado' : undefined,
    }));
    return [...mapa.values()].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta));
  }, [deLaGestion]);
  const docenteSel = docentes.some((d) => d.valor === docenteId) ? docenteId : (docentes[0]?.valor ?? '');

  const cursos = useMemo(() => {
    const mapa = new Map();
    deLaGestion.forEach((p) => p.curso && mapa.set(p.cursoId, p.curso));
    return [...mapa.entries()]
      .map(([id, c]) => ({ id, ...c }))
      .sort((a, b) => a.nivel - b.nivel || String(a.paralelo).localeCompare(String(b.paralelo)));
  }, [deLaGestion]);
  const cursoSel = cursos.some((c) => c.id === cursoId) ? cursoId : (cursos[0]?.id ?? '');

  // Jornada del curso (7 u 8 períodos por día) en la gestión en curso
  useEffect(() => {
    if (!cursoSel) return undefined;
    let vigente = true;
    getHorarioCurso(cursoSel)
      .then((h) => vigente && setJornadaInfo({ cursoId: cursoSel, gestion: h.gestion, jornada: h.jornada }))
      .catch(() => vigente && setJornadaInfo(null));
    return () => { vigente = false; };
  }, [cursoSel]);

  const porDocente = vista === 'docente';
  const jornadaCurso = !porDocente && jornadaInfo && jornadaInfo.cursoId === cursoSel && jornadaInfo.gestion === gestionSel ? jornadaInfo.jornada : {};
  const delCurso = porDocente
    ? deLaGestion.filter((p) => p.docenteId === docenteSel)
    : deLaGestion.filter((p) => p.cursoId === cursoSel);

  // Bloques por períodos: por curso (materia + docente) o por docente (materia + curso)
  const items = itemsDeAsignaciones(delCurso, (p) => {
    const inactivo = p.docente?.usuario?.activo === false;
    return {
      titulo: p.materia?.nombre ?? '—',
      clave: p.materia?.nombre,
      detalle: porDocente
        ? nombreCurso(p.curso)
        : `${p.docente?.usuario?.nombre?.split(' ').slice(0, 2).join(' ') || 'Sin docente'}${inactivo ? ' (inactivo)' : ''}`,
      inactivo,
      aviso: inactivo ? 'Docente desactivado: el horario se conserva como historial y no ocupa el espacio del curso' : undefined,
    };
  });
  // Asignaciones registradas con el horario anterior (sin períodos)
  const sinPeriodos = delCurso.filter((p) => !(p.bloques || []).length);

  const docentesActivos = new Set(deLaGestion.filter((p) => p.docente?.usuario?.activo !== false).map((p) => p.docenteId)).size;
  const conDocenteInactivo = deLaGestion.filter((p) => p.docente?.usuario?.activo === false).length;

  const ordenItem = (i) => `${DIAS_SEMANA.indexOf(i.dia)}|${String(i.periodoInicio).padStart(2, '0')}`;

  if (error) return <Aviso>{error}</Aviso>;

  return (
    <div className="space-y-5">
      {/* Encabezado y filtros */}
      <div className="ios-card overflow-hidden">
        <div className="p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <CalendarClock size={20} />
            </span>
            <div>
              <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Horarios</h2>
              <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                Materias, docentes y horas de cada curso
              </p>
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 rounded-full"
            style={{ color: 'var(--ios-blue)', backgroundColor: tinte('var(--ios-blue)') }}>
            <Eye size={14} /> Solo consulta · los asigna el Administrativo
          </span>
        </div>
        <div className="px-5 py-4 flex flex-wrap gap-3 items-end border-t"
          style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}>
          {gestiones.length > 1 && (
            <CampoFiltro etiqueta="Gestión" className="w-28">
              <select value={gestionSel ?? ''} onChange={(e) => setGestion(Number(e.target.value))} className="ios-input w-full text-[12px] py-2.5" aria-label="Gestión">
                {gestiones.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </CampoFiltro>
          )}
          <CampoFiltro etiqueta="Ver horario de">
            <div role="radiogroup" aria-label="Ver horario de" className="inline-flex p-0.5 rounded-xl" style={{ backgroundColor: 'var(--ios-bg)' }}>
              {[['curso', 'Un curso'], ['docente', 'Un docente']].map(([v, t]) => (
                <button key={v} type="button" role="radio" aria-checked={vista === v} onClick={() => setVista(v)}
                  className="px-3 py-2 rounded-[10px] text-[12px] font-bold transition-colors"
                  style={{ backgroundColor: vista === v ? 'var(--ios-surface)' : 'transparent', color: vista === v ? 'var(--ios-blue)' : 'var(--ios-secondary)', boxShadow: vista === v ? '0 1px 3px rgba(0,0,0,0.12)' : 'none' }}>
                  {t}
                </button>
              ))}
            </div>
          </CampoFiltro>
          {porDocente ? (
            <CampoFiltro etiqueta="Docente" className="w-full sm:w-72">
              <SelectorBuscable opciones={docentes} valor={docenteSel} onCambiar={setDocenteId} etiqueta="Docente"
                placeholder={docentes.length ? 'Elegir docente…' : 'Sin docentes'} disabled={loading || !docentes.length} />
            </CampoFiltro>
          ) : (
            <CampoFiltro etiqueta="Curso" className="w-40">
              <select value={cursoSel} onChange={(e) => setCursoId(e.target.value)} className="ios-input w-full text-[12px] py-2.5" disabled={loading || !cursos.length} aria-label="Curso">
                {[...new Set(cursos.map((c) => c.nivel))].map((n) => (
                  <optgroup key={n} label={`${n}.º de secundaria`}>
                    {cursos.filter((c) => c.nivel === n).map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
                  </optgroup>
                ))}
              </select>
            </CampoFiltro>
          )}
        </div>
      </div>

      {/* Indicadores de la gestión */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi icon={CalendarClock} texto={`Clases asignadas${gestionSel ? ` · ${gestionSel}` : ''}`} valor={deLaGestion.length} color="var(--ios-blue)" />
        <Kpi icon={School} texto="Cursos con horario" valor={cursos.length} color="var(--ios-green)" />
        <Kpi icon={Users} texto="Docentes con clases" valor={docentesActivos} color="var(--ios-orange)" />
        <Kpi icon={UserX} texto="Clases con docente inactivo" valor={conDocenteInactivo} color="var(--ios-red)" />
      </div>

      {loading ? <Cargando texto="Cargando horarios…" /> : programaciones.length === 0 ? (
        <EstadoVacio icono={CalendarClock} titulo="No hay horarios registrados" texto={`Sin asignaciones en la gestión ${gestionSel}.`} />
      ) : (
        <>
          {/* Cuadrícula del curso */}
          <div className="ios-card p-4 sm:p-5">
            <div className="text-[14px] font-bold mb-0.5" style={{ color: 'var(--ios-label)' }}>
              Horario semanal · {porDocente ? (docentes.find((d) => d.valor === docenteSel)?.etiqueta || '—') : nombreCurso(cursos.find((c) => c.id === cursoSel))}
            </div>
            <div className="text-[11px] mb-3" style={{ color: 'var(--ios-secondary)' }}>
              Cada color es una materia{porDocente ? ' · debajo, el curso' : ''}
            </div>
            <CuadriculaSemanal items={items} jornada={jornadaCurso} />
          </div>

          {/* Detalle: compacto y cerrado (la cuadrícula ya muestra lo mismo); destaca las materias sin períodos */}
          <Desplegable icono={ListOrdered} titulo="Detalle de clases"
            resumen={`${items.length} bloque(s) en el horario${sinPeriodos.length ? ` · ${sinPeriodos.length} materia(s) sin períodos asignados` : ''}`}
            extra={sinPeriodos.length > 0 && (
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') }}>
                {sinPeriodos.length} sin períodos
              </span>
            )}>
            <div className="pt-3 space-y-3">
              {sinPeriodos.length > 0 && (
                <div className="p-3 rounded-xl text-[12px]" style={{ backgroundColor: tinte('var(--ios-orange)', 9) }}>
                  <div className="font-bold mb-1" style={{ color: 'var(--ios-orange)' }}>Asignadas sin períodos en el horario (no aparecen en la cuadrícula)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {sinPeriodos.map((p) => (
                      <span key={p.id} className="px-2 py-1 rounded-lg text-[11.5px]" style={{ backgroundColor: 'var(--ios-surface)', color: 'var(--ios-label)' }}
                        title="El Administrativo puede asignarle períodos en Horarios">
                        <strong>{p.materia?.nombre}</strong> · {porDocente ? nombreCurso(p.curso) : (p.docente?.usuario?.nombre?.split(' ').slice(0, 2).join(' ') || 'Sin docente')}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
                {DIAS_SEMANA.map((dia) => {
                  const delDia = items.filter((i) => i.dia === dia).sort((x, y) => ordenItem(x).localeCompare(ordenItem(y)));
                  return (
                    <div key={dia}>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>{dia}</div>
                      {delDia.length === 0 ? (
                        <div className="text-[11.5px]" style={{ color: 'var(--ios-tertiary)' }}>Sin clases</div>
                      ) : (
                        <ul className="space-y-1">
                          {delDia.map((i) => (
                            <li key={i.id} className="text-[11.5px] leading-tight" style={{ opacity: i.inactivo ? 0.6 : 1 }}>
                              <span className="font-bold tabular-nums" style={{ color: 'var(--ios-blue)' }}>
                                {ordinal(i.periodoInicio)}{i.cantidad > 1 ? `–${ordinal(finDe(i.periodoInicio, i.cantidad))}` : ''}
                              </span>{' '}
                              <span style={{ color: 'var(--ios-label)' }}>{i.titulo}</span>
                              <span className="block text-[10.5px]" style={{ color: 'var(--ios-secondary)' }}>{i.detalle} · {horasDe(i.periodoInicio, i.cantidad)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </Desplegable>
        </>
      )}
    </div>
  );
}
