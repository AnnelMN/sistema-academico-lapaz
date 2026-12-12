import { useCallback, useEffect, useState } from 'react';
import {
  Loader2, FileText, BarChart3, Users, TrendingUp, CheckCircle2, XCircle, Clock3, CalendarCheck,
  AlertTriangle, RefreshCw, School, Library,
} from 'lucide-react';
import { getCursos, getMaterias } from '../../services/academico.service';
import { getReporteConsolidado } from '../../services/reportes.service';
import { getGestiones } from '../../services/notas.service';
import { Aviso, CampoFiltro, Cargando } from '../../components/ui/Estados';
import { nombreCurso } from '../../utils/texto';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
// Redondeo del sistema (0,5 sube) para mostrar enteros
const entero = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.floor(Number(v) + 0.5));
const nivelesDe = (m) => (m.niveles?.length ? m.niveles : [m.nivel]);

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
  const [gestiones, setGestiones] = useState([new Date().getFullYear()]);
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
        const [cursosData, materiasData, g] = await Promise.all([
          getCursos(),
          getMaterias(),
          getGestiones().catch(() => null),
        ]);
        setCursos((cursosData || []).sort((a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo)));
        setMaterias((materiasData || []).sort((a, b) => a.nombre.localeCompare(b.nombre)));
        // Gestiones con datos (no una lista fija de años)
        if (g?.gestiones?.length) setGestiones([...new Set([...g.gestiones, g.actual])].sort((a, b) => b - a));
      } catch {
        setError('No se pudieron cargar los cursos y materias');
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
      r.activo === false ? `${r.estudiante} (inactivo)` : r.estudiante,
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

  // Filtros dependientes: al elegir un curso solo se ofrecen las materias de su grado
  const cursoElegido = cursos.find((c) => c.id === filtros.cursoId);
  const materiasDisponibles = cursoElegido ? materias.filter((m) => nivelesDe(m).includes(cursoElegido.nivel)) : materias;
  const elegirCurso = (cursoId) => setFiltros((f) => {
    const curso = cursos.find((c) => c.id === cursoId);
    const materia = materias.find((m) => m.id === f.materiaId);
    const sigueValida = !curso || !materia || nivelesDe(materia).includes(curso.nivel);
    return { ...f, cursoId, materiaId: sigueValida ? f.materiaId : '' };
  });
  const hayFiltros = filtros.cursoId || filtros.materiaId || filtros.trimestre;

  const resumen = reporte?.resumen;
  const porCurso = reporte?.porCurso || [];
  const porMateria = reporte?.porMateria || [];
  const recientes = reporte?.recientes || [];

  const sinPrediccion = resumen?.prediccionesDisponibles === false;
  const indicadores = [
    { icon: Users, texto: 'Estudiantes con notas', valor: resumen?.totalEstudiantesConNotas ?? 0, color: 'var(--ios-blue)' },
    { icon: TrendingUp, texto: 'Promedio general', valor: entero(resumen?.promedioNotas) ?? '—', detalle: 'sobre 100', color: 'var(--ios-blue)' },
    { icon: CheckCircle2, texto: 'Notas aprobadas', valor: resumen?.aprobados ?? 0, detalle: 'por materia y trimestre', color: 'var(--ios-green)' },
    { icon: XCircle, texto: 'Notas reprobadas', valor: resumen?.reprobados ?? 0, detalle: 'por materia y trimestre', color: 'var(--ios-red)' },
    { icon: Clock3, texto: 'Calificaciones pendientes', valor: resumen?.notasPendientes ?? 0, color: 'var(--ios-secondary)' },
    {
      icon: CalendarCheck, texto: 'Asistencia media',
      valor: resumen?.asistenciaRegistros ? `${entero(resumen.asistenciaPromedio) ?? 0}%` : '—',
      detalle: resumen?.asistenciaRegistros === 0 ? 'Sin registros' : (filtros.trimestre ? `del ${{ 1: '1.er', 2: '2.º', 3: '3.er' }[filtros.trimestre]} trimestre` : 'de la gestión'),
      color: 'var(--ios-orange)',
    },
    { icon: AlertTriangle, texto: 'Estudiantes en riesgo alto', valor: sinPrediccion ? '—' : (resumen?.riesgoAlto ?? 0), detalle: sinPrediccion ? 'Predicción no disponible' : 'Orientativo', color: 'var(--ios-red)' },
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
          <CampoFiltro etiqueta="Gestión">
            <select value={filtros.gestion} onChange={(e) => setFiltros((f) => ({ ...f, gestion: e.target.value }))} className="ios-input w-full text-[12px] py-2.5" aria-label="Gestión">
              {gestiones.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Curso">
            <select value={filtros.cursoId} onChange={(e) => elegirCurso(e.target.value)} className="ios-input w-full text-[12px] py-2.5" aria-label="Curso">
              <option value="">Todos los cursos</option>
              {[...new Set(cursos.map((c) => c.nivel))].map((n) => (
                <optgroup key={n} label={`${n}.º de secundaria`}>
                  {cursos.filter((c) => c.nivel === n).map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
                </optgroup>
              ))}
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Materia">
            <select value={filtros.materiaId} onChange={(e) => setFiltros((f) => ({ ...f, materiaId: e.target.value }))} className="ios-input w-full text-[12px] py-2.5" aria-label="Materia">
              <option value="">{cursoElegido ? `Todas las de ${cursoElegido.nivel}°` : 'Todas las materias'}</option>
              {materiasDisponibles.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}{cursoElegido ? '' : ` (${nivelesDe(m).map((n) => `${n}°`).join(', ')})`}</option>
              ))}
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Trimestre">
            <select value={filtros.trimestre} onChange={(e) => setFiltros((f) => ({ ...f, trimestre: e.target.value }))} className="ios-input w-full text-[12px] py-2.5" aria-label="Trimestre">
              <option value="">Todos los trimestres</option>
              <option value="1">1.er trimestre</option>
              <option value="2">2.º trimestre</option>
              <option value="3">3.er trimestre</option>
            </select>
          </CampoFiltro>
        </div>
        {hayFiltros && (
          <div className="px-5 pb-3 -mt-1 text-right" style={{ backgroundColor: 'var(--ios-surface-2)' }}>
            <button type="button" className="text-[11.5px] font-bold" style={{ color: 'var(--ios-blue)' }}
              onClick={() => setFiltros((f) => ({ ...f, cursoId: '', materiaId: '', trimestre: '' }))}>
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {error && <Aviso>{error}</Aviso>}

      {loading ? <Cargando texto="Cargando reporte…" alto="h-48" /> : !error && (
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
              { titulo: 'Por curso', icon: School, filas: porCurso, columnas: ['Curso', 'Estudiantes', 'Promedio', 'Notas aprobadas', 'Riesgo alto'] },
              { titulo: 'Por materia', icon: Library, filas: porMateria, columnas: ['Materia', 'Estudiantes', 'Promedio', 'Notas aprobadas', 'Riesgo alto'] },
            ].map(({ titulo, icon: Icono, filas, columnas }) => (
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
                          <td className="px-4 py-3 text-center text-[12px]" style={{ color: 'var(--ios-label)' }} title={`${f.notasRegistradas} nota(s) completa(s)`}>{f.estudiantes}</td>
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
                    <td className="px-4 py-2.5 text-[12px] font-semibold" style={{ color: 'var(--ios-label)' }}>
                      {r.estudiante}
                      {r.activo === false && <span className="ios-badge ios-badge-neutral ml-1.5" title="Estudiante desactivado: su nota queda congelada">Inactivo</span>}
                    </td>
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
