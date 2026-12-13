import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrainCircuit, Users, X } from 'lucide-react';
import { getCursos } from '../../services/academico.service';
import { getPrediccionesEstudiantes } from '../../services/predictions.service';
import { getGestiones } from '../../services/notas.service';
import PrediccionNoDisponible from '../../components/PrediccionNoDisponible';
import { InsigniaRiesgo, BarraConfianza, AvisoOrientativo } from '../../components/riesgo/ElementosRiesgo';
import { prediccionNoDisponible } from '../../constants/ia';
import { NIVELES_RIESGO, SIN_PREDICCION, TEXTO_CONFIANZA } from '../../constants/riesgo';
import Buscador from '../../components/ui/Buscador';
import Paginacion from '../../components/ui/Paginacion';
import { Aviso, CampoFiltro, Cargando } from '../../components/ui/Estados';
import usePaginacion from '../../hooks/usePaginacion';
import { coincide, nombreCurso } from '../../utils/texto';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const entero = (v) => (v === null || v === undefined ? null : Math.round(v));

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
};

export default function DirectorPredicciones() {
  const [cursos, setCursos] = useState([]);
  const [predicciones, setPredicciones] = useState([]);
  // gestion '' = la vigente (el servidor nunca mezcla gestiones)
  const [filtros, setFiltros] = useState({ cursoId: '', trimestre: '', gestion: '' });
  const [gestiones, setGestiones] = useState({ gestiones: [], actual: null });
  const [nivel, setNivel] = useState(''); // filtro por categoría (en el navegador)
  const [busqueda, setBusqueda] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noDisponible, setNoDisponible] = useState(false);

  useEffect(() => {
    const cargarCursos = async () => {
      try {
        const data = await getCursos();
        setCursos((data || []).sort((a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo)));
      } catch {
        setError('No se pudieron cargar los cursos');
      }
    };
    cargarCursos();
    getGestiones().then((g) => setGestiones({ gestiones: g?.gestiones || [], actual: g?.actual ?? null })).catch(() => {});
  }, []);

  const cargarPredicciones = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (filtros.cursoId) params.cursoId = filtros.cursoId;
      if (filtros.trimestre) params.trimestre = filtros.trimestre;
      if (filtros.gestion) params.gestion = filtros.gestion;
      const data = await getPrediccionesEstudiantes(params);
      if (prediccionNoDisponible(data)) {
        setNoDisponible(true);
        setPredicciones([]);
      } else {
        setNoDisponible(false);
        setPredicciones(data || []);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudieron cargar las predicciones');
      setPredicciones([]);
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => {
    // Recarga al cambiar curso o trimestre (muestra «Cargando…» mientras tanto)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarPredicciones();
  }, [cargarPredicciones]);

  const conteo = (n) => predicciones.filter((p) => p.nivelRiesgo === n).length;

  const visibles = useMemo(() => {
    return predicciones
      .filter((p) => (!nivel || p.nivelRiesgo === nivel) && coincide(busqueda, p.nombre))
      .sort((a, b) => ((NIVELES_RIESGO[a.nivelRiesgo] || SIN_PREDICCION).orden - (NIVELES_RIESGO[b.nivelRiesgo] || SIN_PREDICCION).orden)
        || String(a.nombre).localeCompare(String(b.nombre)));
  }, [predicciones, nivel, busqueda]);

  const paginacion = usePaginacion(visibles, 25, `${nivel}|${busqueda}|${filtros.cursoId}|${filtros.trimestre}`);

  const tarjetas = [
    { valor: '', texto: 'Estudiantes evaluados', n: predicciones.length, color: 'var(--ios-blue)', icon: Users },
    ...Object.entries(NIVELES_RIESGO).map(([clave, cfg]) => ({ valor: clave, texto: cfg.label, n: conteo(clave), color: cfg.color, icon: cfg.icon })),
  ];

  const encabezado = (
    <div className="ios-card p-5 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: tinte('#8B5CF6'), color: '#8B5CF6' }}>
          <BrainCircuit size={20} />
        </span>
        <div>
          <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Predicción de riesgo académico</h2>
          <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
            Última predicción de cada estudiante según sus notas y asistencia
          </p>
        </div>
      </div>
      <span className="text-[11px] font-bold px-3 py-1.5 rounded-full" style={{ color: 'var(--ios-blue)', backgroundColor: tinte('var(--ios-blue)') }}>
        Orientativa · la decisión es pedagógica
      </span>
    </div>
  );

  if (noDisponible) {
    return (
      <div className="space-y-5">
        {encabezado}
        <PrediccionNoDisponible />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {encabezado}
      <AvisoOrientativo />

      {/* Indicadores (tocar uno filtra la lista) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tarjetas.map(({ valor, texto, n, color, icon: Icono }) => {
          const activo = nivel === valor && (valor !== '' || nivel === '');
          return (
            <button
              key={texto}
              type="button"
              onClick={() => setNivel(valor === nivel ? '' : valor)}
              aria-pressed={valor ? nivel === valor : nivel === ''}
              className="ios-card p-4 flex items-center gap-3 text-left transition-all"
              style={valor && activo ? { boxShadow: `inset 0 0 0 2px ${color}` } : undefined}
            >
              <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
                <Icono size={19} />
              </span>
              <div>
                <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{loading ? '—' : n}</div>
                <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Distribución (proporción de cada nivel entre los evaluados) */}
      {!loading && predicciones.length > 0 && (
        <div className="ios-card p-4">
          <div className="flex h-2.5 rounded-full overflow-hidden gap-[2px]" role="img"
            aria-label={Object.entries(NIVELES_RIESGO).map(([k, cfg]) => `${cfg.label}: ${conteo(k)}`).join(', ')}>
            {Object.entries(NIVELES_RIESGO).map(([k, cfg]) => conteo(k) > 0 && (
              <div key={k} style={{ width: `${(conteo(k) * 100) / predicciones.length}%`, backgroundColor: cfg.color }} title={`${cfg.label}: ${conteo(k)}`} />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5">
            {Object.entries(NIVELES_RIESGO).map(([k, cfg]) => (
              <span key={k} className="flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: 'var(--ios-secondary)' }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cfg.color }} />
                {cfg.label}: <b style={{ color: 'var(--ios-label)' }}>{Math.round((conteo(k) * 100) / predicciones.length)}%</b>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="ios-card p-4 flex flex-wrap gap-3 items-end">
        <CampoFiltro etiqueta="Buscar estudiante" className="flex-1 min-w-[200px]">
          <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Nombre…" etiqueta="Buscar estudiante" />
        </CampoFiltro>
        {gestiones.gestiones.length > 1 && (
          <CampoFiltro etiqueta="Gestión" className="w-32">
            <select value={filtros.gestion || gestiones.actual || ''} onChange={(e) => setFiltros((f) => ({ ...f, gestion: e.target.value }))} className="ios-input w-full text-[12px] py-2.5" aria-label="Gestión">
              {gestiones.gestiones.map((g) => <option key={g} value={g}>{g}{g === gestiones.actual ? ' (actual)' : ''}</option>)}
            </select>
          </CampoFiltro>
        )}
        <CampoFiltro etiqueta="Curso" className="w-40">
          <select value={filtros.cursoId} onChange={(e) => setFiltros((f) => ({ ...f, cursoId: e.target.value }))} className="ios-input w-full text-[12px] py-2.5" aria-label="Curso">
            <option value="">Todos</option>
            {[...new Set(cursos.map((c) => c.nivel))].map((n) => (
              <optgroup key={n} label={`${n}.º de secundaria`}>
                {cursos.filter((c) => c.nivel === n).map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
              </optgroup>
            ))}
          </select>
        </CampoFiltro>
        <CampoFiltro etiqueta="Trimestre" className="w-40">
          <select value={filtros.trimestre} onChange={(e) => setFiltros((f) => ({ ...f, trimestre: e.target.value }))} className="ios-input w-full text-[12px] py-2.5" aria-label="Trimestre">
            <option value="">Todos</option>
            <option value="1">1.er trimestre</option>
            <option value="2">2.º trimestre</option>
            <option value="3">3.er trimestre</option>
          </select>
        </CampoFiltro>
        {nivel && (
          <button type="button" onClick={() => setNivel('')} className="ios-btn-ghost text-[12px] flex items-center gap-1.5">
            <X size={13} /> Quitar filtro «{NIVELES_RIESGO[nivel].label}»
          </button>
        )}
      </div>

      {error && <Aviso>{error}</Aviso>}

      {/* Lista */}
      {loading ? <Cargando texto="Cargando predicciones…" alto="h-48" /> : !error && (
        <div className="ios-card overflow-x-auto p-0">
          <table className="w-full text-left">
            <thead>
              <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                {['Estudiante', 'Curso', 'Trim.', 'Promedio', 'Asistencia', 'Nivel de riesgo', 'Confianza', 'Fecha'].map((t, i) => (
                  <th key={t} className={`px-4 py-3 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${i >= 2 && i !== 5 ? 'text-center' : ''}`}
                    style={{ color: 'var(--ios-secondary)' }} title={t === 'Confianza' ? TEXTO_CONFIANZA : undefined}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-10 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                    {predicciones.length === 0 ? 'No hay predicciones registradas con los filtros seleccionados.' : 'Ningún estudiante coincide con la búsqueda o el filtro.'}
                  </td>
                </tr>
              ) : paginacion.visibles.map((p) => {
                const promedio = entero(p.promedioNotas);
                const asistencia = entero(p.porcentajeAsistencia);
                return (
                  <tr key={p.id} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                    <td className="px-4 py-3 text-[12.5px] font-semibold" style={{ color: 'var(--ios-label)' }}>{p.nombre}</td>
                    <td className="px-4 py-3 text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-secondary)' }}>{p.curso}</td>
                    <td className="px-4 py-3 text-center text-[12px]" style={{ color: 'var(--ios-label)' }}>{p.trimestre ?? '—'}</td>
                    <td className="px-4 py-3 text-center text-[12.5px] font-bold"
                      style={{ color: promedio === null ? 'var(--ios-tertiary)' : promedio >= 51 ? 'var(--ios-green)' : 'var(--ios-red)' }}>
                      {promedio ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-center text-[12.5px] font-bold"
                      style={{ color: asistencia === null ? 'var(--ios-tertiary)' : asistencia >= 80 ? 'var(--ios-green)' : asistencia >= 60 ? 'var(--ios-orange)' : 'var(--ios-red)' }}>
                      {asistencia === null ? '—' : `${asistencia}%`}
                    </td>
                    <td className="px-4 py-3"><InsigniaRiesgo nivel={p.nivelRiesgo} /></td>
                    <td className="px-4 py-3"><div className="flex justify-center"><BarraConfianza valor={p.probabilidad} nivel={p.nivelRiesgo} /></div></td>
                    <td className="px-4 py-3 text-center text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-secondary)' }}>{formatDate(p.generadoEn)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-4 py-3" style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
            <Paginacion pagina={paginacion.pagina} porPagina={paginacion.porPagina} total={paginacion.total} onCambiar={paginacion.setPagina} />
            {paginacion.total <= paginacion.porPagina && visibles.length > 0 && (
              <span className="text-[11.5px] font-medium" style={{ color: 'var(--ios-secondary)' }}>{visibles.length} estudiante{visibles.length === 1 ? '' : 's'}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
