import { useEffect, useMemo, useState } from 'react';
import {
  FileText, Printer, Loader2, BarChart3, Users, TrendingUp, CheckCircle2, XCircle, Clock3, CalendarCheck, AlertTriangle, Filter, Info,
} from 'lucide-react';
import { getProgramaciones } from '../../services/academico.service';
import { getReporteCurso } from '../../services/reportes.service';
import { getGestiones, getDatosCentralizador } from '../../services/notas.service';
import { flushSync } from 'react-dom';
import CentralizadorImprimible, { CentralizadorAnualImprimible } from '../../components/notas/CentralizadorImprimible';
import { imprimirDocumentoOficial } from '../../utils/impresionOficial';
import { Aviso, CampoFiltro, Cargando, EstadoVacio } from '../../components/ui/Estados';
import Desplegable from '../../components/ui/Desplegable';
import { nombreCurso } from '../../utils/texto';

// Reporte del Director: SIEMPRE de una materia en un curso y un período (filtros
// obligatorios). No carga nada hasta elegir los cuatro. Cálculo en el servidor
// (GET /api/reportes/curso): los promedios usan solo notas completas.

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const entero = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.floor(Number(v) + 0.5));
const PERIODOS = [['1', '1.er trimestre'], ['2', '2.º trimestre'], ['3', '3.er trimestre'], ['anual', 'Anual (promedio de los 3)']];
const RIESGO = {
  SIN_RIESGO: { texto: 'Sin riesgo', color: 'var(--ios-green)' },
  RIESGO_MEDIO: { texto: 'Medio', color: 'var(--ios-orange)' },
  RIESGO_ALTO: { texto: 'Alto', color: 'var(--ios-red)' },
};

const Pastilla = ({ color, children }) => (
  <span className="text-[10.5px] font-bold px-2 py-1 rounded-full whitespace-nowrap" style={{ color, backgroundColor: tinte(color) }}>{children}</span>
);

export default function DirectorReportes() {
  const [gestiones, setGestiones] = useState([]);
  const [asignaciones, setAsignaciones] = useState([]); // de la gestión elegida
  const [filtros, setFiltros] = useState({ gestion: '', cursoId: '', materiaId: '', periodo: '' });
  const [resultado, setResultado] = useState({ clave: '', datos: null, error: '' });
  const [errorCarga, setErrorCarga] = useState('');

  // Gestiones con datos (no un año fijo): la actual por defecto
  useEffect(() => {
    getGestiones()
      .then((g) => {
        const lista = [...new Set([...(g?.gestiones || []), g?.actual].filter(Boolean))].sort((a, b) => b - a);
        setGestiones(lista);
        setFiltros((f) => ({ ...f, gestion: String(g?.actual ?? lista[0] ?? '') }));
      })
      .catch(() => setErrorCarga('No se pudieron cargar las gestiones'));
  }, []);

  // Cursos y materias ASIGNADOS en la gestión (solo combinaciones que existen)
  useEffect(() => {
    if (!filtros.gestion) return undefined;
    let vigente = true;
    getProgramaciones(null, Number(filtros.gestion))
      .then((lista) => vigente && setAsignaciones(lista || []))
      .catch(() => vigente && setErrorCarga('No se pudieron cargar los cursos y materias'));
    return () => { vigente = false; };
  }, [filtros.gestion]);

  const cursos = useMemo(() => {
    const mapa = new Map();
    asignaciones.forEach((a) => a.curso && mapa.set(a.cursoId, { id: a.cursoId, ...a.curso }));
    return [...mapa.values()].sort((a, b) => a.nivel - b.nivel || String(a.paralelo).localeCompare(String(b.paralelo)));
  }, [asignaciones]);
  const materias = useMemo(() => {
    const mapa = new Map();
    asignaciones.filter((a) => a.cursoId === filtros.cursoId).forEach((a) => a.materia && mapa.set(a.materiaId, { id: a.materiaId, nombre: a.materia.nombre }));
    return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [asignaciones, filtros.cursoId]);

  const completos = Boolean(filtros.gestion && filtros.cursoId && filtros.materiaId && filtros.periodo);

  // Solo se consulta cuando están los cuatro filtros. «cargando» se deduce: el último
  // resultado recibido no corresponde a los filtros actuales.
  const clave = completos ? [filtros.gestion, filtros.cursoId, filtros.materiaId, filtros.periodo].join('|') : '';
  useEffect(() => {
    if (!clave) return undefined;
    let vigente = true;
    getReporteCurso({ gestion: filtros.gestion, cursoId: filtros.cursoId, materiaId: filtros.materiaId, periodo: filtros.periodo })
      .then((d) => vigente && setResultado({ clave, datos: d, error: '' }))
      .catch((e) => vigente && setResultado({ clave, datos: null, error: e.response?.data?.error || 'No se pudo cargar el reporte' }));
    return () => { vigente = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps -- clave resume los filtros
  const cargando = Boolean(clave) && resultado.clave !== clave;
  const reporte = !cargando && clave ? resultado.datos : null;
  const error = errorCarga || (!cargando && clave ? resultado.error : '');

  const cambiar = (campo, valor) => setFiltros((f) => {
    const nuevo = { ...f, [campo]: valor };
    if (campo === 'gestion') { nuevo.cursoId = ''; nuevo.materiaId = ''; }
    if (campo === 'cursoId') nuevo.materiaId = '';
    return nuevo;
  });

  const anual = filtros.periodo === 'anual';
  const r = reporte?.resumen;
  const filas = completos ? (reporte?.filas || []) : [];
  const umbral = reporte?.umbralAprobacion ?? 51;

  // Imprimir / PDF: centralizador (trimestral o anual) con la apariencia del registro
  // oficial. Como el registro, solo estudiantes activos; notas tal como las calculó el servidor.
  const [impresion, setImpresion] = useState(null); // { datos, filas, anual, trimestre }
  const [preparando, setPreparando] = useState(false);
  const imprimirPDF = async () => {
    const asignacion = asignaciones.find((a) => a.cursoId === filtros.cursoId && a.materiaId === filtros.materiaId && a.docente?.usuario?.activo !== false)
      || asignaciones.find((a) => a.cursoId === filtros.cursoId && a.materiaId === filtros.materiaId);
    if (!asignacion) return;
    setPreparando(true);
    try {
      const datosInst = await getDatosCentralizador(asignacion.id);
      const activos = filas.filter((f) => f.activo);
      const filasImp = activos.map((f, i) => (anual
        ? { n: i + 1, nombre: f.estudiante, t1: f.t1, t2: f.t2, t3: f.t3, anual: f.nota, pendiente: f.pendiente }
        : { n: i + 1, nombre: f.estudiante, ser: f.ser, saber: f.saber, hacer: f.hacer, autoevaluacion: f.autoevaluacion, total: f.nota, completa: !f.pendiente, pendiente: f.pendiente }));
      flushSync(() => setImpresion({ datos: datosInst, filas: filasImp, anual, trimestre: Number(filtros.periodo) || null }));
      await imprimirDocumentoOficial();
    } catch (e) {
      setErrorCarga(e.response?.data?.error || 'No se pudo preparar el centralizador para imprimir');
    } finally {
      setPreparando(false);
    }
  };

  const exportarCSV = () => {
    const celda = (v) => {
      const t = String(v ?? '');
      return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
    };
    const cab = anual
      ? ['Estudiante', 'T1', 'T2', 'T3', 'Nota anual', 'Estado', 'Riesgo (IA)']
      : ['Estudiante', 'SER (10)', 'SABER (45)', 'HACER (40)', 'AUTOEVALUACIÓN (5)', 'Total (100)', 'Estado', 'Riesgo (IA)'];
    const cuerpo = filas.map((f) => [
      f.activo ? f.estudiante : `${f.estudiante} (inactivo)`,
      ...(anual ? [f.t1, f.t2, f.t3] : [f.ser, f.saber, f.hacer, f.autoevaluacion]),
      f.nota ?? 'Pendiente', f.pendiente ? 'Calificación pendiente' : f.aprobado ? 'Aprobado' : 'Reprobado',
      RIESGO[f.riesgo]?.texto ?? '',
    ]);
    const csv = [cab, ...cuerpo].map((fila) => fila.map(celda).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    const f = reporte.filtros;
    a.href = url;
    a.download = `reporte_${f.curso.replace(/\W+/g, '')}_${f.materia.replace(/\W+/g, '_')}_${f.gestion}_${anual ? 'anual' : `T${f.periodo}`}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const indicadores = r ? [
    { icon: Users, texto: 'Estudiantes', valor: r.estudiantes, detalle: r.inactivos ? `${r.inactivos} inactivo(s)` : 'del curso', color: 'var(--ios-blue)' },
    { icon: Clock3, texto: 'Calificaciones pendientes', valor: r.pendientes, detalle: 'sin nota completa', color: 'var(--ios-secondary)' },
    { icon: TrendingUp, texto: anual ? 'Promedio anual del curso' : 'Promedio del curso', valor: entero(r.promedio) ?? '—', detalle: `sobre 100 · ${r.conNota} nota(s) completa(s)`, color: 'var(--ios-blue)' },
    { icon: CheckCircle2, texto: 'Aprobados', valor: r.aprobados, detalle: `con ${umbral} o más`, color: 'var(--ios-green)' },
    { icon: XCircle, texto: 'Reprobados', valor: r.reprobados, detalle: `menos de ${umbral}`, color: 'var(--ios-red)' },
    { icon: CalendarCheck, texto: 'Asistencia media', valor: r.asistenciaRegistros ? `${entero(r.asistenciaPromedio)}%` : '—', detalle: r.asistenciaRegistros ? 'de esta materia' : 'Sin registros', color: 'var(--ios-orange)' },
    { icon: AlertTriangle, texto: 'Riesgo alto (IA)', valor: r.prediccionesDisponibles ? r.riesgoAlto : '—', detalle: 'orientativo', color: 'var(--ios-red)' },
  ] : [];

  const th = 'px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap';

  return (
    <div className="space-y-5">
      {/* Encabezado y filtros obligatorios */}
      <div className="ios-card">
        <div className="p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <BarChart3 size={20} />
            </span>
            <div>
              <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Reportes</h2>
              <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>Notas, aprobación y asistencia de una materia en un curso</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportarCSV} disabled={!completos || cargando || !filas.length} className="ios-btn-ghost text-[12px] flex items-center gap-2"
              title="Exporta a CSV la tabla del reporte">
              <FileText size={14} /> Exportar (CSV)
            </button>
            <button type="button" onClick={imprimirPDF} disabled={!completos || cargando || !filas.length || preparando} className="ios-btn-primary text-[12px] flex items-center gap-2"
              title={anual ? 'Centralizador anual con el formato del registro oficial' : 'Centralizador del trimestre con el formato del registro oficial'}>
              {preparando ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />} Imprimir / PDF
            </button>
          </div>
        </div>
        <div className="px-5 py-4 grid grid-cols-2 lg:grid-cols-4 gap-3 border-t rounded-b-[inherit]" style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}>
          <CampoFiltro etiqueta="Gestión *">
            <select value={filtros.gestion} onChange={(e) => cambiar('gestion', e.target.value)} className="ios-input w-full text-[12px] py-2.5" aria-label="Gestión">
              {gestiones.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Curso *">
            <select value={filtros.cursoId} onChange={(e) => cambiar('cursoId', e.target.value)} className="ios-input w-full text-[12px] py-2.5" aria-label="Curso" disabled={!cursos.length}>
              <option value="">{cursos.length ? 'Elegir curso…' : 'Sin cursos con asignaciones'}</option>
              {[...new Set(cursos.map((c) => c.nivel))].map((n) => (
                <optgroup key={n} label={`${n}.º de secundaria`}>
                  {cursos.filter((c) => c.nivel === n).map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
                </optgroup>
              ))}
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Materia *">
            <select value={filtros.materiaId} onChange={(e) => cambiar('materiaId', e.target.value)} className="ios-input w-full text-[12px] py-2.5" aria-label="Materia" disabled={!filtros.cursoId}>
              <option value="">{filtros.cursoId ? 'Elegir materia…' : 'Primero elija el curso'}</option>
              {materias.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Trimestre *">
            <select value={filtros.periodo} onChange={(e) => cambiar('periodo', e.target.value)} className="ios-input w-full text-[12px] py-2.5" aria-label="Trimestre">
              <option value="">Elegir…</option>
              {PERIODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </CampoFiltro>
        </div>
      </div>

      {error && <Aviso>{error}</Aviso>}

      {!completos ? (
        <EstadoVacio icono={Filter} titulo="Elija los filtros para ver el reporte" texto="Gestión, curso, materia y trimestre (o «Anual») son obligatorios." />
      ) : cargando ? <Cargando texto="Cargando reporte…" alto="h-48" /> : reporte && !reporte.asignada ? (
        <EstadoVacio icono={Filter} titulo="Esta materia no está asignada a este curso" texto={`Sin asignación de ${reporte.filtros.materia} en ${reporte.filtros.curso} para la gestión ${reporte.filtros.gestion}.`} />
      ) : reporte && !error && (
        <>
          <div className="text-[12px] font-semibold flex flex-wrap gap-x-3 gap-y-1" style={{ color: 'var(--ios-secondary)' }}>
            <span style={{ color: 'var(--ios-label)' }}>{reporte.filtros.curso} · {reporte.filtros.materia} · {Object.fromEntries(PERIODOS)[filtros.periodo]} · {reporte.filtros.gestion}</span>
            {reporte.docentes.length > 0 && <span>Docente: {reporte.docentes.join(', ')}</span>}
          </div>

          {/* Indicadores */}
          <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            {indicadores.map(({ icon: Icono, texto, valor, detalle, color }) => (
              <div key={texto} className="ios-card p-3.5">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}><Icono size={16} /></span>
                  <div className="text-[20px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wide mt-2 leading-tight" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
                <div className="text-[10.5px] truncate" style={{ color: 'var(--ios-secondary)' }}>{detalle}</div>
              </div>
            ))}
          </div>

          {/* Tabla por estudiante */}
          <div className="ios-card overflow-x-auto p-0">
            <table className="w-full text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)' }}>
                  <th className={th}>Estudiante</th>
                  {(anual ? ['T1', 'T2', 'T3', 'Anual'] : ['Ser /10', 'Saber /45', 'Hacer /40', 'Autoev. /5', 'Total']).map((t) => <th key={t} className={`${th} text-center`}>{t}</th>)}
                  <th className={`${th} text-center`}>Estado</th>
                  <th className={`${th} text-center`}>Riesgo (IA)</th>
                </tr>
              </thead>
              <tbody>
                {filas.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-10 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>No hay estudiantes en este curso.</td></tr>
                ) : filas.map((f) => {
                  const valores = anual ? [f.t1, f.t2, f.t3] : [f.ser, f.saber, f.hacer, f.autoevaluacion];
                  const colorNota = f.pendiente ? 'var(--ios-tertiary)' : f.aprobado ? 'var(--ios-green)' : 'var(--ios-red)';
                  return (
                    <tr key={f.estudianteId} style={{ borderTop: '1px solid var(--ios-separator-2)', opacity: f.activo ? 1 : 0.7 }}>
                      <td className="px-3 py-2.5 text-[12px] font-semibold" style={{ color: 'var(--ios-label)' }}>
                        {f.estudiante}
                        {!f.activo && <span className="ios-badge ios-badge-neutral ml-1.5" title="Estudiante desactivado: su nota queda congelada">Inactivo</span>}
                      </td>
                      {valores.map((v, i) => (
                        <td key={i} className="px-3 py-2.5 text-center text-[12px] tabular-nums"
                          style={{ color: v === null ? 'var(--ios-tertiary)' : anual && v < umbral ? 'var(--ios-red)' : 'var(--ios-label)' }}>{v ?? 'Pend.'}</td>
                      ))}
                      <td className="px-3 py-2.5 text-center text-[13px] font-extrabold tabular-nums" style={{ color: colorNota }}>{f.nota ?? '—'}</td>
                      <td className="px-3 py-2.5 text-center">
                        {f.pendiente ? <Pastilla color="var(--ios-secondary)">Pendiente</Pastilla> : <Pastilla color={colorNota}>{f.aprobado ? 'Aprobado' : 'Reprobado'}</Pastilla>}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {RIESGO[f.riesgo] ? <Pastilla color={RIESGO[f.riesgo].color}>{RIESGO[f.riesgo].texto}</Pastilla> : <span className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Desplegable icono={Info} titulo="¿Cómo se calculan los indicadores?" resumen="Estudiantes, pendientes, promedio y nota anual">
            <ul className="pt-3 space-y-1.5 text-[12px] leading-relaxed list-disc pl-5" style={{ color: 'var(--ios-secondary)' }}>
              <li><strong style={{ color: 'var(--ios-label)' }}>Estudiantes:</strong> los activos del curso, más los desactivados que tienen nota en esta materia (su nota queda congelada).</li>
              <li><strong style={{ color: 'var(--ios-label)' }}>Calificaciones pendientes:</strong> estudiantes sin nota completa en el período (falta alguna casilla, componente o la autoevaluación). En «Anual», basta que falte un trimestre.</li>
              <li><strong style={{ color: 'var(--ios-label)' }}>Promedio del curso:</strong> promedio de las notas completas de esta tabla (las pendientes no cuentan), redondeado a entero. Es del curso, no de un estudiante.</li>
              <li><strong style={{ color: 'var(--ios-label)' }}>Nota anual:</strong> promedio de T1, T2 y T3 redondeado (0,5 sube); solo si los tres están completos.</li>
              <li><strong style={{ color: 'var(--ios-label)' }}>Asistencia media:</strong> clases con presente, atraso o licencia sobre las registradas en esta materia; solo la falta resta.</li>
              <li><strong style={{ color: 'var(--ios-label)' }}>Riesgo (IA):</strong> última predicción del modelo para el estudiante. Es orientativa.</li>
            </ul>
          </Desplegable>
        </>
      )}
      {impresion && (impresion.anual
        ? <CentralizadorAnualImprimible datos={impresion.datos} filas={impresion.filas} umbral={umbral} />
        : <CentralizadorImprimible datos={impresion.datos} filas={impresion.filas} trimestre={impresion.trimestre} umbral={umbral} />)}
    </div>
  );
}
