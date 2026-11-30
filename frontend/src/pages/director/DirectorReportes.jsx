import { useCallback, useEffect, useState } from 'react';
import {
  Loader2, AlertCircle, FileText, BarChart3, Users, TrendingUp, CheckCircle2, XCircle, Clock3, CalendarCheck,
  AlertTriangle, RefreshCw, School, Library,
} from 'lucide-react';
import { getCursos, getMaterias } from '../../services/academico.service';
import { getReporteConsolidado } from '../../services/reportes.service';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
// Redondeo del sistema (0,5 sube) para mostrar enteros
const entero = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.floor(Number(v) + 0.5));
const ANIO_ACTUAL = new Date().getFullYear();
const GESTIONES = Array.from({ length: ANIO_ACTUAL - 2024 + 2 }, (_, i) => 2024 + i);

const formatDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha inválida';
  return new Intl.DateTimeFormat('es-BO', { dateStyle: 'short' }).format(date);
};

// Barra de aprobados / reprobados de una fila (curso o materia)
const BarraAprobacion = ({ aprobados = 0, reprobados = 0 }) => {
  const total = aprobados + reprobados;
  if (!total) return <span className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>Sin notas completas</span>;
  const pct = Math.round((aprobados * 100) / total);
  return (
    <div className="flex items-center gap-2 min-w-[140px]" title={`${aprobados} aprobado(s) y ${reprobados} reprobado(s)`}>
      <div className="flex-1 h-2 rounded-full overflow-hidden flex gap-[2px]" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
        {aprobados > 0 && <div style={{ width: `${pct}%`, backgroundColor: 'var(--ios-green)' }} />}
        {reprobados > 0 && <div style={{ width: `${100 - pct}%`, backgroundColor: 'var(--ios-red)' }} />}
      </div>
      <span className="text-[11px] font-bold tabular-nums w-16 text-right" style={{ color: 'var(--ios-label)' }}>
        {aprobados}<span style={{ color: 'var(--ios-tertiary)' }}> / {total}</span>
      </span>
    </div>
  );
};

const PastillaNota = ({ r }) => {
  if (r.pendiente) {
    return <span className="text-[10.5px] font-bold px-2 py-1 rounded-full whitespace-nowrap" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-surface-2)' }}>Calificación pendiente</span>;
  }
  const color = r.aprobado ? 'var(--ios-green)' : 'var(--ios-red)';
  return <span className="text-[10.5px] font-bold px-2 py-1 rounded-full" style={{ color, backgroundColor: tinte(color) }}>{r.aprobado ? 'Aprobado' : 'Reprobado'}</span>;
};

export default function DirectorReportes() {
  const [cursos, setCursos] = useState([]);
  const [materias, setMaterias] = useState([]);
  const [reporte, setReporte] = useState(null);
  const [filtros, setFiltros] = useState({
    cursoId: '',
    materiaId: '',
    trimestre: '',
    gestion: String(new Date().getFullYear()),
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const cargar = async () => {
      try {
        const [cursosData, materiasData] = await Promise.all([
          getCursos(),
          getMaterias(),
        ]);
        setCursos(cursosData || []);
        setMaterias(materiasData || []);
      } catch (err) {
        console.error('Error cargando catálogos:', err);
      }
    };
    cargar();
  }, []);

  const cargarReporte = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (filtros.cursoId) params.cursoId = filtros.cursoId;
      if (filtros.materiaId) params.materiaId = filtros.materiaId;
      if (filtros.trimestre) params.trimestre = filtros.trimestre;
      if (filtros.gestion) params.gestion = filtros.gestion;
      const data = await getReporteConsolidado(params);
      setReporte(data);
    } catch (err) {
      console.error('Error cargando reporte:', err);
      setError(err.response?.data?.error || 'No se pudo cargar el reporte');
      setReporte(null);
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => {
    // Recarga al cambiar los filtros (muestra «Cargando…» mientras tanto)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarReporte();
  }, [cargarReporte]);

  const [exportando, setExportando] = useState(false);

  // Exporta TODAS las notas del filtro (el servidor las envía con ?exportar=1)
  const exportarCSV = async () => {
    if (!reporte?.recientes?.length) return;
    setExportando(true);
    let todas;
    try {
      const params = { exportar: '1' };
      if (filtros.cursoId) params.cursoId = filtros.cursoId;
      if (filtros.materiaId) params.materiaId = filtros.materiaId;
      if (filtros.trimestre) params.trimestre = filtros.trimestre;
      if (filtros.gestion) params.gestion = filtros.gestion;
      todas = (await getReporteConsolidado(params)).todas || [];
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo exportar el reporte');
      setExportando(false);
      return;
    }
    setExportando(false);
    const filas = todas.map((r) => [
      r.estudiante,
      r.curso,
      r.materia,
      r.trimestre,
      r.ser ?? 'Pendiente',
      r.saber ?? 'Pendiente',
      r.hacer ?? 'Pendiente',
      r.autoevaluacion ?? 'Pendiente',
      r.total ?? '',
      r.pendiente ? 'Calificación pendiente' : r.aprobado ? 'Aprobado' : 'Reprobado',
      formatDate(r.creadoEn),
    ]);
    // Neutraliza fórmulas: una celda que empieza con = + - @ se ejecutaría en Excel
    const celdaSegura = (valor) => {
      const texto = String(valor ?? '');
      return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
    };
    const csv = [
      ['Estudiante', 'Curso', 'Materia', 'Trimestre', 'SER (10)', 'SABER (45)', 'HACER (40)', 'AUTOEVALUACIÓN (5)', 'Total (100)', 'Estado', 'Fecha'],
      ...filas,
    ]
      .map((fila) => fila.map((c) => `"${celdaSegura(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    // Marca UTF-8 al inicio: sin ella Excel muestra mal las tildes
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_notas_${filtros.gestion}_${filtros.trimestre ? `T${filtros.trimestre}` : 'todos_los_trimestres'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const resumen = reporte?.resumen;
  const porCurso = reporte?.porCurso || [];
  const porMateria = reporte?.porMateria || [];
  const recientes = reporte?.recientes || [];

  const sinPrediccion = resumen?.prediccionesDisponibles === false;
  const indicadores = [
    { icon: Users, texto: 'Estudiantes con notas', valor: resumen?.totalEstudiantesConNotas ?? 0, color: 'var(--ios-blue)' },
    { icon: TrendingUp, texto: 'Promedio general', valor: entero(resumen?.promedioNotas) ?? '—', detalle: 'sobre 100', color: 'var(--ios-blue)' },
    { icon: CheckCircle2, texto: 'Aprobados', valor: resumen?.aprobados ?? 0, color: 'var(--ios-green)' },
    { icon: XCircle, texto: 'Reprobados', valor: resumen?.reprobados ?? 0, color: 'var(--ios-red)' },
    { icon: Clock3, texto: 'Calificaciones pendientes', valor: resumen?.notasPendientes ?? 0, color: 'var(--ios-secondary)' },
    { icon: CalendarCheck, texto: 'Asistencia media', valor: resumen ? `${entero(resumen.asistenciaPromedio) ?? 0}%` : '—', color: 'var(--ios-orange)' },
    { icon: AlertTriangle, texto: 'Riesgo alto', valor: sinPrediccion ? '—' : (resumen?.riesgoAlto ?? 0), detalle: sinPrediccion ? 'Predicción no disponible' : 'Orientativo', color: 'var(--ios-red)' },
    { icon: BarChart3, texto: 'Notas completas', valor: resumen?.totalNotas ?? 0, detalle: `Aprueba con ${resumen?.umbralAprobacion ?? 51}`, color: '#8B5CF6' },
  ];

  const cabeceraTabla = (titulos, centrar = () => true) => (
    <thead>
      <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
        {titulos.map((t, i) => (
          <th key={t} className={`px-4 py-3 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${centrar(i) ? 'text-center' : ''}`}
            style={{ color: 'var(--ios-secondary)' }}>{t}</th>
        ))}
      </tr>
    </thead>
  );

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card overflow-hidden">
        <div className="p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <BarChart3 size={20} />
            </span>
            <div>
              <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Reporte consolidado</h2>
              <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                Notas, aprobación y asistencia por curso, materia y trimestre
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={cargarReporte} disabled={loading} className="ios-btn-ghost text-[12px] flex items-center gap-2">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualizar
            </button>
            <button type="button" onClick={exportarCSV} disabled={loading || exportando || !recientes.length} className="ios-btn-primary text-[12px] flex items-center gap-2"
              title="Exporta a CSV todas las notas con los filtros elegidos">
              {exportando ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} {exportando ? 'Exportando…' : 'Exportar notas (CSV)'}
            </button>
          </div>
        </div>
        <div className="px-5 py-4 grid grid-cols-2 lg:grid-cols-4 gap-3 border-t" style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Gestión</label>
            <select value={filtros.gestion} onChange={(e) => setFiltros((f) => ({ ...f, gestion: e.target.value }))} className="ios-input w-full text-[12px]">
              {GESTIONES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Curso</label>
            <select value={filtros.cursoId} onChange={(e) => setFiltros((f) => ({ ...f, cursoId: e.target.value }))} className="ios-input w-full text-[12px]">
              <option value="">Todos los cursos</option>
              {cursos.map((c) => <option key={c.id} value={c.id}>{c.nivel}° {c.paralelo}</option>)}
            </select>
          </div>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Materia</label>
            <select value={filtros.materiaId} onChange={(e) => setFiltros((f) => ({ ...f, materiaId: e.target.value }))} className="ios-input w-full text-[12px]">
              <option value="">Todas las materias</option>
              {[...materias].sort((x, y) => x.nivel - y.nivel || x.nombre.localeCompare(y.nombre)).map((m) => (
                <option key={m.id} value={m.id}>{m.nombre} ({(m.niveles?.length ? m.niveles : [m.nivel]).map((n) => `${n}°`).join(', ')})</option>
              ))}
            </select>
          </div>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Trimestre</label>
            <select value={filtros.trimestre} onChange={(e) => setFiltros((f) => ({ ...f, trimestre: e.target.value }))} className="ios-input w-full text-[12px]">
              <option value="">Todos los trimestres</option>
              <option value="1">1.er trimestre</option>
              <option value="2">2.º trimestre</option>
              <option value="3">3.er trimestre</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3">
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
          <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando reporte...</p>
        </div>
      ) : !error && (
        <>
          {/* Indicadores */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {indicadores.map(({ icon: Icono, texto, valor, detalle, color }) => (
              <div key={texto} className="ios-card p-4 flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
                  <Icono size={19} />
                </span>
                <div className="min-w-0">
                  <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide mt-1 truncate" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
                  {detalle && <div className="text-[10.5px] truncate" style={{ color: 'var(--ios-secondary)' }}>{detalle}</div>}
                </div>
              </div>
            ))}
          </div>

          {/* Por curso y por materia */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {[
              { titulo: 'Por curso', icon: School, filas: porCurso, columnas: ['Curso', 'Estudiantes', 'Promedio', 'Aprobados', 'Riesgo alto'], conEstudiantes: true },
              { titulo: 'Por materia', icon: Library, filas: porMateria, columnas: ['Materia', 'Notas', 'Promedio', 'Aprobados', 'Riesgo alto'], conEstudiantes: false },
            ].map(({ titulo, icon: Icono, filas, columnas, conEstudiantes }) => (
              <div key={titulo} className="ios-card overflow-x-auto p-0">
                <div className="px-5 pt-4 pb-3 flex items-center gap-2">
                  <Icono size={16} style={{ color: 'var(--ios-blue)' }} />
                  <span className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>{titulo}</span>
                </div>
                <table className="w-full text-left">
                  {cabeceraTabla(columnas, (i) => i > 0 && i !== 3)}
                  <tbody>
                    {filas.length === 0 ? (
                      <tr><td colSpan={5} className="px-4 py-8 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>Sin datos con los filtros seleccionados.</td></tr>
                    ) : filas.map((f) => {
                      const promedio = f.notasRegistradas ? entero(f.promedio) : null;
                      return (
                        <tr key={f.id} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                          <td className="px-4 py-3 text-[12.5px] font-semibold" style={{ color: 'var(--ios-label)' }}>{f.label}</td>
                          <td className="px-4 py-3 text-center text-[12px]" style={{ color: 'var(--ios-label)' }}>{conEstudiantes ? f.estudiantes : f.notasRegistradas}</td>
                          <td className="px-4 py-3 text-center text-[12.5px] font-bold"
                            style={{ color: promedio === null ? 'var(--ios-tertiary)' : promedio >= (resumen?.umbralAprobacion ?? 51) ? 'var(--ios-green)' : 'var(--ios-red)' }}>
                            {promedio ?? '—'}
                          </td>
                          <td className="px-4 py-3"><BarraAprobacion aprobados={f.aprobados} reprobados={f.reprobados} /></td>
                          <td className="px-4 py-3 text-center text-[12px] font-semibold" style={{ color: f.riesgoAlto ? 'var(--ios-red)' : 'var(--ios-tertiary)' }}>
                            {f.riesgoAlto ?? '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Últimas notas registradas */}
          <div className="ios-card overflow-x-auto p-0">
            <div className="px-5 pt-4 pb-3">
              <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Últimas notas registradas</div>
              <div className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                Las {recientes.length} más recientes de {reporte?.totalNotasFiltro ?? recientes.length} con estos filtros · el CSV incluye todas
              </div>
            </div>
            <table className="w-full text-left">
              {cabeceraTabla(['Estudiante', 'Curso', 'Materia', 'Trim.', 'Ser /10', 'Saber /45', 'Hacer /40', 'Autoev. /5', 'Total', 'Estado', 'Fecha'], (i) => i >= 3)}
              <tbody>
                {recientes.length === 0 ? (
                  <tr><td colSpan="11" className="px-4 py-10 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>No hay notas registradas con los filtros seleccionados.</td></tr>
                ) : recientes.map((r) => (
                  <tr key={r.id} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                    <td className="px-4 py-2.5 text-[12px] font-semibold" style={{ color: 'var(--ios-label)' }}>{r.estudiante}</td>
                    <td className="px-4 py-2.5 text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-secondary)' }}>{r.curso}</td>
                    <td className="px-4 py-2.5 text-[12px]" style={{ color: 'var(--ios-label)' }}>{r.materia}</td>
                    <td className="px-4 py-2.5 text-center text-[12px]">{r.trimestre}</td>
                    {[r.ser, r.saber, r.hacer, r.autoevaluacion].map((v, i) => (
                      <td key={i} className="px-2 py-2.5 text-center text-[12px]" style={{ color: v === null || v === undefined ? 'var(--ios-tertiary)' : 'var(--ios-label)' }}>{v ?? 'Pend.'}</td>
                    ))}
                    <td className="px-4 py-2.5 text-center text-[13px] font-extrabold"
                      style={{ color: r.total === null || r.total === undefined ? 'var(--ios-tertiary)' : r.aprobado ? 'var(--ios-green)' : 'var(--ios-red)' }}>
                      {r.total ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-center"><PastillaNota r={r} /></td>
                    <td className="px-4 py-2.5 text-center text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-secondary)' }}>{formatDate(r.creadoEn)}</td>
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
