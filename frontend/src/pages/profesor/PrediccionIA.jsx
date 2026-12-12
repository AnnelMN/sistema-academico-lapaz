import { useEffect, useMemo, useState } from 'react';
import { BrainCircuit, Users, Loader2, AlertCircle, X, BookOpen } from 'lucide-react';
import Buscador from '../../components/ui/Buscador';
import Paginacion from '../../components/ui/Paginacion';
import { CampoFiltro } from '../../components/ui/Estados';
import usePaginacion from '../../hooks/usePaginacion';
import { coincide } from '../../utils/texto';
import SidebarLayout from '../../components/layout/SidebarLayout';
import PrediccionNoDisponible from '../../components/PrediccionNoDisponible';
import { InsigniaRiesgo, BarraConfianza, AvisoOrientativo } from '../../components/riesgo/ElementosRiesgo';
import { getPrediccionesProfesor } from '../../services/predictions.service';
import { prediccionNoDisponible } from '../../constants/ia';
import { MENU_PROFESOR } from '../../constants/menuProfesor';
import { NIVELES_RIESGO, SIN_PREDICCION, TEXTO_CONFIANZA } from '../../constants/riesgo';

// Riesgo académico de los estudiantes de los cursos del docente.
// El servidor solo devuelve estudiantes de SUS cursos y predicciones del modelo vigente.

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const formatoFecha = (v) => (v ? new Date(v).toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit' }) : '—');
const porcentaje = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`);

const Kpi = ({ valor, etiqueta, color, icon: Icono, activo, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="ios-card p-4 flex items-center gap-3 text-left transition-all"
    style={activo ? { boxShadow: `inset 0 0 0 2px ${color}` } : undefined}
    aria-pressed={activo}
  >
    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
      <Icono size={19} />
    </span>
    <div>
      <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
      <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{etiqueta}</div>
    </div>
  </button>
);

export default function PrediccionIA() {
  const [materiaId, setMateriaId] = useState('');
  const [datos, setDatos] = useState(null);       // { materiaId, respuesta }
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('');       // '' | nivel | 'SIN_PREDICCION'
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    let vigente = true;
    getPrediccionesProfesor(materiaId)
      .then((respuesta) => vigente && (setDatos({ materiaId, respuesta }), setError('')))
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudieron cargar las predicciones'));
    return () => { vigente = false; };
  }, [materiaId]);

  const respuesta = datos?.materiaId === materiaId ? datos.respuesta : null;
  const noDisponible = prediccionNoDisponible(respuesta);

  const visibles = useMemo(() => {
    const lista = (respuesta?.estudiantes || []).filter((e) => coincide(busqueda, e.nombre, e.curso));
    if (!filtro) return lista;
    return lista.filter((e) => (filtro === 'SIN_PREDICCION' ? e.nivelRiesgo === null : e.nivelRiesgo === filtro));
  }, [respuesta, filtro, busqueda]);

  const alternar = (valor) => setFiltro((f) => (f === valor ? '' : valor));
  const r = respuesta?.resumen;

  const ordenados = useMemo(() => [...visibles].sort((a, b) => ((NIVELES_RIESGO[a.nivelRiesgo] || SIN_PREDICCION).orden - (NIVELES_RIESGO[b.nivelRiesgo] || SIN_PREDICCION).orden)
    || String(a.nombre).localeCompare(String(b.nombre))), [visibles]);
  const paginacion = usePaginacion(ordenados, 25, `${materiaId}|${filtro}|${busqueda}`);

  return (
    <SidebarLayout
      menuGroups={MENU_PROFESOR}
      headerTitle="Predicción IA"
      headerSubtitle={respuesta?.gestion ? `Riesgo de mis estudiantes · Gestión ${respuesta.gestion}` : 'Riesgo de mis estudiantes'}
    >
      <div className="space-y-5">
        {error && (
          <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}

        {noDisponible ? (
          <PrediccionNoDisponible />
        ) : !respuesta && !error ? (
          <div className="flex flex-col items-center justify-center h-48 gap-3">
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
            <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando predicciones…</p>
          </div>
        ) : respuesta && (
          <>
            {/* Encabezado y filtro por materia */}
            <div className="ios-card overflow-hidden">
              <div className="p-5 flex items-start gap-3">
                <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: tinte('#8B5CF6'), color: '#8B5CF6' }}>
                  <BrainCircuit size={20} />
                </span>
                <div>
                  <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Riesgo académico de mis estudiantes</h2>
                  <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                    Solo estudiantes de tus cursos · se actualiza al registrar notas o asistencia
                  </p>
                </div>
              </div>
              <div className="px-5 py-4 flex flex-wrap gap-3 items-end border-t" style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}>
                <CampoFiltro etiqueta="Curso y materia" htmlFor="materia" className="flex-1 min-w-[220px]">
                  <select id="materia" className="ios-input w-full text-[12px] py-2.5" value={materiaId} onChange={(e) => setMateriaId(e.target.value)}>
                    <option value="">Todos mis cursos</option>
                    {[...new Set(respuesta.materias.map((m) => m.curso))].map((curso) => (
                      <optgroup key={curso} label={curso}>
                        {respuesta.materias.filter((m) => m.curso === curso).map((m) => (
                          <option key={m.id} value={m.id}>{m.materia}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </CampoFiltro>
                <CampoFiltro etiqueta="Buscar estudiante" className="flex-1 min-w-[200px]">
                  <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Nombre o curso…" etiqueta="Buscar estudiante" />
                </CampoFiltro>
                {filtro && (
                  <button type="button" className="ios-btn-ghost text-[12px] flex items-center gap-1.5" onClick={() => setFiltro('')}>
                    <X size={13} /> Quitar filtro
                  </button>
                )}
              </div>
            </div>

            <AvisoOrientativo quien="el docente" />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Kpi valor={r.alto} etiqueta="Riesgo alto" color={NIVELES_RIESGO.RIESGO_ALTO.color} icon={NIVELES_RIESGO.RIESGO_ALTO.icon} activo={filtro === 'RIESGO_ALTO'} onClick={() => alternar('RIESGO_ALTO')} />
              <Kpi valor={r.medio} etiqueta="Riesgo medio" color={NIVELES_RIESGO.RIESGO_MEDIO.color} icon={NIVELES_RIESGO.RIESGO_MEDIO.icon} activo={filtro === 'RIESGO_MEDIO'} onClick={() => alternar('RIESGO_MEDIO')} />
              <Kpi valor={r.sinRiesgo} etiqueta="Sin riesgo" color={NIVELES_RIESGO.SIN_RIESGO.color} icon={NIVELES_RIESGO.SIN_RIESGO.icon} activo={filtro === 'SIN_RIESGO'} onClick={() => alternar('SIN_RIESGO')} />
              <Kpi valor={r.sinPrediccion} etiqueta="Sin predicción aún" color={SIN_PREDICCION.color} icon={SIN_PREDICCION.icon} activo={filtro === 'SIN_PREDICCION'} onClick={() => alternar('SIN_PREDICCION')} />
            </div>

            <div className="ios-card overflow-x-auto p-0">
              {respuesta.estudiantes.length === 0 ? (
                <div className="p-8 text-center text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
                  <Users size={24} className="mx-auto mb-2" style={{ color: 'var(--ios-tertiary)' }} />
                  No tienes estudiantes en tus cursos de esta gestión.
                </div>
              ) : (
                <table className="w-full text-left">
                  <thead>
                    <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                      {['Estudiante', 'Curso', 'Nivel de riesgo', 'Confianza', 'Promedio general', 'Asistencia general', 'Actualizado'].map((t, i) => (
                        <th key={t} className={`px-4 py-3 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${i >= 4 ? 'text-center' : ''}`}
                          style={{ color: 'var(--ios-secondary)' }} title={t === 'Confianza' ? TEXTO_CONFIANZA : undefined}>
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {paginacion.visibles.map((e) => (
                      <tr key={e.estudianteId} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                        <td className="px-4 py-3 text-[12.5px] font-semibold" style={{ color: 'var(--ios-label)' }}>{e.nombre}</td>
                        <td className="px-4 py-3 text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-secondary)' }}>{e.curso}</td>
                        <td className="px-4 py-3">
                          {e.nivelRiesgo ? <InsigniaRiesgo nivel={e.nivelRiesgo} />
                            : <span className="text-[11.5px]" style={{ color: 'var(--ios-tertiary)' }}>Sin notas registradas aún</span>}
                        </td>
                        <td className="px-4 py-3"><BarraConfianza valor={e.probabilidad} nivel={e.nivelRiesgo} /></td>
                        <td className="px-4 py-3 text-center text-[12.5px] font-bold"
                          style={{ color: e.promedioNotas === null ? 'var(--ios-tertiary)' : Math.round(e.promedioNotas) >= 51 ? 'var(--ios-green)' : 'var(--ios-red)' }}>
                          {e.promedioNotas === null ? '—' : Math.round(e.promedioNotas)}
                        </td>
                        <td className="px-4 py-3 text-center text-[12.5px] font-semibold" style={{ color: 'var(--ios-label)' }}>{porcentaje(e.porcentajeAsistencia)}</td>
                        <td className="px-4 py-3 text-center text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-secondary)' }}>
                          {e.trimestre ? `T${e.trimestre} · ${formatoFecha(e.generadoEn)}` : '—'}
                        </td>
                      </tr>
                    ))}
                    {ordenados.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                        Ningún estudiante con este filtro.
                      </td></tr>
                    )}
                  </tbody>
                </table>
              )}
              {paginacion.total > paginacion.porPagina && (
                <div className="px-4 py-3" style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                  <Paginacion pagina={paginacion.pagina} porPagina={paginacion.porPagina} total={paginacion.total} onCambiar={paginacion.setPagina} />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
              <BookOpen size={13} />
              Promedio y asistencia generales: de todas las materias del estudiante, no solo las tuyas.
            </div>
          </>
        )}
      </div>
    </SidebarLayout>
  );
}
