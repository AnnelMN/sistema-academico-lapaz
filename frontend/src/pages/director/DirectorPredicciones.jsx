import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, AlertCircle, BrainCircuit, Search, Users, X } from 'lucide-react';
import { getCursos } from '../../services/academico.service';
import { getPrediccionesEstudiantes } from '../../services/predictions.service';
import PrediccionNoDisponible from '../../components/PrediccionNoDisponible';
import { InsigniaRiesgo, BarraConfianza, AvisoOrientativo } from '../../components/riesgo/ElementosRiesgo';
import { prediccionNoDisponible } from '../../constants/ia';
import { NIVELES_RIESGO, SIN_PREDICCION, TEXTO_CONFIANZA } from '../../constants/riesgo';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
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
  const [filtros, setFiltros] = useState({ cursoId: '', trimestre: '' });
  const [nivel, setNivel] = useState(''); // filtro por categoría (en el navegador)
  const [busqueda, setBusqueda] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noDisponible, setNoDisponible] = useState(false);

  useEffect(() => {
    const cargarCursos = async () => {
      try {
        const data = await getCursos();
        setCursos(data || []);
      } catch (err) {
        console.error('Error cargando cursos:', err);
      }
    };
    cargarCursos();
  }, []);

  const cargarPredicciones = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (filtros.cursoId) params.cursoId = filtros.cursoId;
      if (filtros.trimestre) params.trimestre = filtros.trimestre;
      const data = await getPrediccionesEstudiantes(params);
      if (prediccionNoDisponible(data)) {
        setNoDisponible(true);
        setPredicciones([]);
      } else {
        setNoDisponible(false);
        setPredicciones(data || []);
      }
    } catch (err) {
      console.error('Error cargando predicciones:', err);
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
    const q = normalizar(busqueda.trim());
    return predicciones
      .filter((p) => (!nivel || p.nivelRiesgo === nivel) && (!q || normalizar(p.nombre).includes(q)))
      .sort((a, b) => ((NIVELES_RIESGO[a.nivelRiesgo] || SIN_PREDICCION).orden - (NIVELES_RIESGO[b.nivelRiesgo] || SIN_PREDICCION).orden)
        || String(a.nombre).localeCompare(String(b.nombre)));
  }, [predicciones, nivel, busqueda]);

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

      {/* Filtros */}
      <div className="ios-card p-4 flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[200px]">
          <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Buscar estudiante</label>
          <div className="relative">
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre…" className="ios-input pl-10 text-[12px]" />
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
          </div>
        </div>
        <div className="w-40">
          <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Curso</label>
          <select value={filtros.cursoId} onChange={(e) => setFiltros((f) => ({ ...f, cursoId: e.target.value }))} className="ios-input w-full text-[12px]">
            <option value="">Todos</option>
            {cursos.map((c) => <option key={c.id} value={c.id}>{c.nivel}° {c.paralelo}</option>)}
          </select>
        </div>
        <div className="w-40">
          <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Trimestre</label>
          <select value={filtros.trimestre} onChange={(e) => setFiltros((f) => ({ ...f, trimestre: e.target.value }))} className="ios-input w-full text-[12px]">
            <option value="">Todos</option>
            <option value="1">1.er trimestre</option>
            <option value="2">2.º trimestre</option>
            <option value="3">3.er trimestre</option>
          </select>
        </div>
        {nivel && (
          <button type="button" onClick={() => setNivel('')} className="ios-btn-ghost text-[12px] flex items-center gap-1.5">
            <X size={13} /> Quitar filtro «{NIVELES_RIESGO[nivel].label}»
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {/* Lista */}
      {loading ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3">
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
          <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando predicciones...</p>
        </div>
      ) : !error && (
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
              ) : visibles.map((p) => {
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
        </div>
      )}
    </div>
  );
}
