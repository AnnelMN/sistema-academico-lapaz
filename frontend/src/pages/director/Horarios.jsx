import { useEffect, useMemo, useState } from 'react';
import { Loader2, CalendarClock, School, Users, UserX, Eye } from 'lucide-react';
import { getProgramaciones, getHorarioCurso } from '../../services/academico.service';
import { DIAS_SEMANA } from '../../utils/horario';
import { itemsDeAsignaciones, ordinal, finDe, horasDe } from '../../utils/periodos';
import CuadriculaSemanal from '../../components/horario/CuadriculaSemanal';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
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
  const [programaciones, setProgramaciones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [gestion, setGestion] = useState(null);
  const [cursoId, setCursoId] = useState('');
  const [jornadaInfo, setJornadaInfo] = useState(null); // { cursoId, gestion, jornada }

  useEffect(() => {
    const cargar = async () => {
      try {
        setLoading(true);
        setError('');
        const data = await getProgramaciones();
        setProgramaciones(data || []);
      } catch (err) {
        console.error('Error cargando horarios:', err);
        setError(err.response?.data?.error || 'No se pudieron cargar los horarios');
      } finally {
        setLoading(false);
      }
    };

    cargar();
  }, []);

  const gestiones = useMemo(
    () => [...new Set(programaciones.map((p) => p.gestion))].sort((a, b) => b - a),
    [programaciones]
  );
  const gestionSel = gestion ?? gestiones[0] ?? null;
  const deLaGestion = useMemo(
    () => programaciones.filter((p) => p.gestion === gestionSel),
    [programaciones, gestionSel]
  );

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

  const jornadaCurso = jornadaInfo && jornadaInfo.cursoId === cursoSel && jornadaInfo.gestion === gestionSel ? jornadaInfo.jornada : {};
  const delCurso = deLaGestion.filter((p) => p.cursoId === cursoSel);

  // Bloques por períodos de las asignaciones del curso
  const items = itemsDeAsignaciones(delCurso, (p) => {
    const inactivo = p.docente?.usuario?.activo === false;
    return {
      titulo: p.materia?.nombre ?? '—',
      clave: p.materia?.nombre,
      detalle: `${p.docente?.usuario?.nombre?.split(' ').slice(0, 2).join(' ') || 'Sin docente'}${inactivo ? ' (inactivo)' : ''}`,
      inactivo,
      aviso: inactivo ? 'Docente desactivado: el horario se conserva como historial y no ocupa el espacio del curso' : undefined,
    };
  });
  // Asignaciones registradas con el horario anterior (sin períodos)
  const sinPeriodos = delCurso.filter((p) => !(p.bloques || []).length);

  const docentesActivos = new Set(deLaGestion.filter((p) => p.docente?.usuario?.activo !== false).map((p) => p.docenteId)).size;
  const conDocenteInactivo = deLaGestion.filter((p) => p.docente?.usuario?.activo === false).length;

  const ordenItem = (i) => `${DIAS_SEMANA.indexOf(i.dia)}|${String(i.periodoInicio).padStart(2, '0')}`;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando horarios...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ios-card p-5 text-[13px] font-semibold" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>
        {error}
      </div>
    );
  }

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
          <div className="w-44">
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Curso</label>
            <select value={cursoSel} onChange={(e) => setCursoId(e.target.value)} className="ios-input w-full text-[12px]" disabled={!cursos.length}>
              {cursos.map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
            </select>
          </div>
          {gestiones.length > 1 && (
            <div className="w-36">
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Gestión</label>
              <select value={gestionSel ?? ''} onChange={(e) => setGestion(Number(e.target.value))} className="ios-input w-full text-[12px]">
                {gestiones.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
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

      {programaciones.length === 0 ? (
        <div className="ios-card p-8 text-center text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
          No hay horarios registrados.
        </div>
      ) : (
        <>
          {/* Cuadrícula del curso */}
          <div className="ios-card p-4 sm:p-5">
            <div className="text-[14px] font-bold mb-0.5" style={{ color: 'var(--ios-label)' }}>
              Horario semanal · {nombreCurso(cursos.find((c) => c.id === cursoSel))}
            </div>
            <div className="text-[11px] mb-3" style={{ color: 'var(--ios-secondary)' }}>Cada color es una materia</div>
            <CuadriculaSemanal items={items} jornada={jornadaCurso} />
          </div>

          {/* Lista del curso */}
          <div className="ios-card overflow-x-auto p-0">
            <div className="px-5 pt-4 pb-2 text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Detalle de clases</div>
            <table className="w-full text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                  {['Día y hora', 'Materia', 'Docente'].map((t) => (
                    <th key={t} className="px-5 py-2.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...items].sort((x, y) => ordenItem(x).localeCompare(ordenItem(y))).map((i) => (
                  <tr key={i.id} style={{ borderTop: '1px solid var(--ios-separator-2)', opacity: i.inactivo ? 0.6 : 1 }}>
                    <td className="px-5 py-2.5 text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--ios-label)' }}>
                      {i.dia} · {ordinal(i.periodoInicio)}{i.cantidad > 1 ? `–${ordinal(finDe(i.periodoInicio, i.cantidad))}` : ''} período
                      <span className="block text-[10.5px] font-medium" style={{ color: 'var(--ios-tertiary)' }}>{horasDe(i.periodoInicio, i.cantidad)}</span>
                    </td>
                    <td className="px-5 py-2.5 text-[12px]" style={{ color: 'var(--ios-label)' }}>{i.titulo}</td>
                    <td className="px-5 py-2.5 text-[12px]" style={{ color: 'var(--ios-label)' }}>
                      {i.detalle}
                    </td>
                  </tr>
                ))}
                {sinPeriodos.map((p) => (
                  <tr key={p.id} style={{ borderTop: '1px solid var(--ios-separator-2)', opacity: 0.75 }}>
                    <td className="px-5 py-2.5 text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-tertiary)' }}>
                      Horario anterior: {p.horario || 'sin horario'}
                    </td>
                    <td className="px-5 py-2.5 text-[12px]" style={{ color: 'var(--ios-label)' }}>{p.materia?.nombre}</td>
                    <td className="px-5 py-2.5 text-[12px]" style={{ color: 'var(--ios-label)' }}>
                      {p.docente?.usuario?.nombre || 'Sin docente'}
                      <span className="ios-badge ios-badge-neutral ml-2" title="Registrada con el horario anterior: el Administrativo puede asignarle períodos">Sin períodos</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
