import { useEffect, useMemo, useState } from 'react';
import {
  FileText, Printer, BarChart3, Users, TrendingUp, CheckCircle2, XCircle, CalendarCheck, Loader2, AlertCircle, BookOpen,
} from 'lucide-react';
import SidebarLayout from '../../components/layout/SidebarLayout';
import BotonRegistroExcel from '../../components/notas/BotonRegistroExcel';
import { MENU_PROFESOR } from '../../constants/menuProfesor';
import { COLOR_DIMENSION } from '../../constants/coloresNotas';
import EscalaNotas from '../../components/notas/EscalaNotas';

import SelectorProgramacion from '../../components/ui/SelectorProgramacion';
import SelectorTrimestre from '../../components/notas/SelectorTrimestre';
import useAsignaciones from '../../hooks/useAsignaciones';
import { getPlanilla, getDatosCentralizador } from '../../services/notas.service';
import { flushSync } from 'react-dom';
import CentralizadorImprimible from '../../components/notas/CentralizadorImprimible';
import { imprimirDocumentoOficial } from '../../utils/impresionOficial';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Reporte de notas y asistencia de UNA materia del docente en un trimestre.
// Usa la misma planilla que el registro de notas: el servidor solo devuelve las
// materias de este docente y sus estudiantes ACTIVOS, con los cálculos oficiales.

// a / b redondeado a entero (0,5 sube), igual que en el resto del sistema
const dividirRedondeando = (a, b) => Math.floor((2 * a + b) / (2 * b));
const promedioEntero = (valores) => (
  valores.length ? dividirRedondeando(valores.reduce((s, v) => s + v, 0), valores.length) : null
);
// % de asistencia: (PRESENTE + JUSTIFICADO + ATRASO) / clases registradas; null si no hubo clases
const porcentajeAsistencia = ({ presentes = 0, justificados = 0, atrasos = 0, total = 0 } = {}) => (
  total > 0 ? dividirRedondeando((presentes + justificados + atrasos) * 100, total) : null
);

// Neutraliza fórmulas en el CSV: una celda que empieza con = + - @ se ejecutaría en Excel
const celdaSegura = (valor) => {
  const texto = String(valor ?? '');
  return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
};

const nombreMateria = (m) => `${m.materia?.nombre ?? '—'} — ${m.curso ? `${m.curso.nivel}° ${m.curso.paralelo}` : '—'}`;

const Kpi = ({ valor, etiqueta, color, icon: Icono, detalle }) => (
  <div className="ios-card p-4 flex items-center gap-3 print:shadow-none print:border print:border-gray-300">
    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 print:hidden" style={{ color, backgroundColor: tinte(color) }}>
      <Icono size={19} />
    </span>
    <div className="min-w-0">
      <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor ?? '—'}</div>
      <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{etiqueta}</div>
      {detalle && <div className="text-[10.5px]" style={{ color: 'var(--ios-secondary)' }}>{detalle}</div>}
    </div>
  </div>
);

export default function ReportesProfesor() {
  // Solo SUS asignaciones, una gestión a la vez (antes solo se veía la gestión actual)
  const asignaciones = useAsignaciones();
  const { valor: materiaId, setValor: setMateriaId, periodo } = asignaciones;
  const materias = asignaciones.cargando ? null : asignaciones.programaciones;
  const [trimestreElegido, setTrimestre] = useState(null);
  const trimestre = trimestreElegido ?? (periodo?.trimestre || 1);
  const [datos, setDatos] = useState(null); // { clave, planilla }
  const [errorPlanilla, setError] = useState('');
  const error = asignaciones.error || errorPlanilla;

  const clave = materiaId && trimestre ? `${materiaId}|${trimestre}` : null;

  useEffect(() => {
    if (!clave) return undefined;
    let vigente = true;
    getPlanilla(materiaId, trimestre)
      .then((planilla) => { if (vigente) { setError(''); setDatos({ clave, planilla }); } })
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudo cargar el reporte'));
    return () => { vigente = false; };
  }, [clave, materiaId, trimestre]);

  const planilla = datos?.clave === clave ? datos.planilla : null;
  const materia = materias?.find((m) => m.id === materiaId);

  const filas = useMemo(() => (planilla?.estudiantes || []).map((e, i) => ({
    n: i + 1,
    nombre: e.nombre,
    tieneNota: e.tieneNota,
    // completa: con nota final · pendiente: evaluación iniciada pero falta alguna casilla o la autoevaluación
    completa: e.tieneNota && e.total !== null,
    pendiente: e.tieneNota && e.total === null,
    ser: e.ser,
    saber: e.saber,
    hacer: e.hacer,
    autoevaluacion: e.autoevaluacion,
    total: e.total,
    aprobado: e.aprobado,
    asistencia: porcentajeAsistencia(e.asistencia),
    faltas: e.asistencia?.ausentes ?? 0,
    clases: e.asistencia?.total ?? 0,
  })), [planilla]);

  const resumen = useMemo(() => {
    const conNota = filas.filter((f) => f.completa);
    const conAsistencia = filas.filter((f) => f.asistencia !== null);
    return {
      estudiantes: filas.length,
      promedio: promedioEntero(conNota.map((f) => f.total)),
      aprobados: conNota.filter((f) => f.aprobado).length,
      reprobados: conNota.filter((f) => !f.aprobado).length,
      sinNota: filas.filter((f) => !f.tieneNota).length,
      pendientes: filas.filter((f) => f.pendiente).length,
      asistencia: promedioEntero(conAsistencia.map((f) => f.asistencia)),
    };
  }, [filas]);

  // Imprimir / PDF: centralizador trimestral con el formato del registro oficial
  // (no la pantalla). Solo se dibuja mientras se imprime.
  const [impresion, setImpresion] = useState(null); // datos institucionales
  const [preparando, setPreparando] = useState(false);
  const imprimirCentralizador = async () => {
    if (!planilla || !materiaId) return;
    setPreparando(true);
    try {
      const datosInst = await getDatosCentralizador(materiaId);
      flushSync(() => setImpresion(datosInst));
      await imprimirDocumentoOficial();
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo preparar el centralizador para imprimir');
    } finally {
      setPreparando(false);
    }
  };

  const exportarCSV = () => {
    if (!filas.length || !materia) return;
    const encabezado = ['N°', 'Estudiante', 'SER (10)', 'SABER (45)', 'HACER (40)', 'AUTOEVALUACIÓN (5)', 'Total (100)', 'Estado', 'Asistencia (%)', 'Faltas', 'Clases'];
    const cuerpo = filas.map((f) => [
      f.n, f.nombre,
      f.tieneNota ? (f.ser ?? 'Pendiente') : '', f.tieneNota ? (f.saber ?? 'Pendiente') : '', f.tieneNota ? (f.hacer ?? 'Pendiente') : '',
      f.autoevaluacion ?? (f.tieneNota ? 'Pendiente' : ''), f.completa ? f.total : '',
      f.completa ? (f.aprobado ? 'Aprobado' : 'Reprobado') : f.pendiente ? 'Calificación pendiente' : 'Sin notas',
      f.asistencia ?? '', f.faltas, f.clases,
    ]);
    const csv = '﻿' + [encabezado, ...cuerpo]
      .map((fila) => fila.map((c) => `"${celdaSegura(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    const curso = materia.curso ? `${materia.curso.nivel}${materia.curso.paralelo}` : 'curso';
    a.download = `reporte_${(materia.materia?.nombre || 'materia').replace(/\s+/g, '_')}_${curso}_T${trimestre}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <SidebarLayout
      menuGroups={MENU_PROFESOR}
      headerTitle="Reportes"
      headerSubtitle="Notas y asistencia de tus materias"
    >
      <div className="space-y-5">
        {error && (
          <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold print:hidden" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}

        {!materias && !error && (
          <div className="flex flex-col items-center justify-center h-48 gap-3">
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
            <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando tus materias...</p>
          </div>
        )}

        {materias && materias.length === 0 && (
          <div className="ios-card p-8 text-center">
            <BookOpen size={28} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
            <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Aún no tienes materias asignadas en esta gestión.</p>
          </div>
        )}

        {materias && materias.length > 0 && (
          <>
            {/* Encabezado, filtros y acciones (no se imprimen) */}
            <div className="ios-card overflow-hidden print:hidden">
              <div className="p-5 flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                    <BarChart3 size={20} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>
                        {materia?.materia?.nombre ?? 'Reporte'}
                      </h2>
                      {materia?.curso && (
                        <span className="text-[12px] font-bold px-2.5 py-0.5 rounded-lg" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                          {materia.curso.nivel}° {materia.curso.paralelo}
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                      Trimestre {trimestre}{materia?.gestion ? ` · Gestión ${materia.gestion}` : ''} · solo estudiantes activos
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <BotonRegistroExcel materia={materia} className="ios-btn-ghost text-[12px] flex items-center gap-2" />
                  <button type="button" onClick={exportarCSV} disabled={!filas.length} className="ios-btn-ghost text-[12px] flex items-center gap-2">
                    <FileText size={14} /> Exportar CSV
                  </button>
                  <button type="button" onClick={imprimirCentralizador} disabled={!planilla || preparando} className="ios-btn-primary text-[12px] flex items-center gap-2"
                    title="Imprime el centralizador del trimestre con el formato del registro oficial">
                    {preparando ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />} Imprimir / PDF
                  </button>
                </div>
              </div>
              <div className="px-5 pb-4"><EscalaNotas umbral={planilla?.umbralAprobacion ?? 51} /></div>
              <div className="px-5 py-4 flex flex-wrap gap-3 items-end border-t" style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}>
                <SelectorProgramacion
                  className="flex-1 min-w-[260px]"
                  programaciones={materias}
                  valor={materiaId}
                  onCambiar={setMateriaId}
                  gestiones={asignaciones.gestiones}
                  gestion={asignaciones.gestion}
                  onCambiarGestion={asignaciones.setGestion}
                />
                <SelectorTrimestre
                  valor={trimestre}
                  activo={periodo?.gestion === materia?.gestion ? (periodo?.trimestre ?? null) : null}
                  onCambiar={setTrimestre}
                />
              </div>
            </div>

            {/* Encabezado que solo aparece al imprimir */}
            <div className="hidden print:block text-center mb-4">
              <div className="text-[16px] font-bold">Unidad Educativa La Paz "A" — Reporte de notas y asistencia</div>
              {materia && (
                <div className="text-[12px]">
                  {nombreMateria(materia)} · Trimestre {trimestre} · Gestión {materia.gestion}
                </div>
              )}
            </div>

            {!planilla && !error && (
              <div className="flex flex-col items-center justify-center h-40 gap-3">
                <Loader2 size={26} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
                <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando reporte...</p>
              </div>
            )}

            {planilla && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <Kpi icon={Users} valor={resumen.estudiantes} etiqueta="Estudiantes" color="var(--ios-blue)" />
                  <Kpi icon={TrendingUp} valor={resumen.promedio} etiqueta="Promedio" detalle="sobre 100" color="var(--ios-blue)" />
                  <Kpi icon={CheckCircle2} valor={resumen.aprobados} etiqueta="Aprobados" color="var(--ios-green)" />
                  <Kpi icon={XCircle} valor={resumen.reprobados} etiqueta="Reprobados"
                    detalle={resumen.pendientes ? `${resumen.pendientes} pendiente${resumen.pendientes === 1 ? '' : 's'}` : null} color="var(--ios-red)" />
                  <Kpi icon={CalendarCheck} valor={resumen.asistencia === null ? null : `${resumen.asistencia}%`} etiqueta="Asistencia" color="var(--ios-orange)" />
                </div>

                <div className="ios-card overflow-x-auto p-0 print:shadow-none print:border print:border-gray-300">
                  <table className="w-full text-left">
                    <thead>
                      <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                        {[
                          ['N°', null], ['Estudiante', null], ['SER', '/10', COLOR_DIMENSION.SER], ['SABER', '/45', COLOR_DIMENSION.SABER],
                          ['HACER', '/40', COLOR_DIMENSION.HACER], ['AUTO', '/5', COLOR_DIMENSION.AUTOEVALUACION], ['Total', '/100'],
                          ['Estado', null], ['Asistencia', null], ['Faltas', null],
                        ].map(([t, sub, color], i) => (
                          <th key={t} className={`px-3 py-3 text-[10px] font-extrabold uppercase tracking-wider ${i >= 2 ? 'text-center' : ''}`}
                            style={{ color: color || 'var(--ios-secondary)' }}>
                            {t}{sub && <><br /><span className="font-semibold">{sub}</span></>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filas.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="text-center py-8 text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                            No hay estudiantes activos en este curso.
                          </td>
                        </tr>
                      ) : filas.map((f) => (
                        <tr key={f.n} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                          <td className="px-3 py-2.5 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{f.n}</td>
                          <td className="px-3 py-2.5 text-[12.5px] font-semibold" style={{ color: 'var(--ios-label)' }}>{f.nombre}</td>
                          {[f.tieneNota ? (f.ser ?? 'Pend.') : '—', f.tieneNota ? (f.saber ?? 'Pend.') : '—', f.tieneNota ? (f.hacer ?? 'Pend.') : '—', f.autoevaluacion ?? '—'].map((v, i) => (
                            <td key={i} className="px-3 py-2.5 text-center text-[12px]" style={{ color: typeof v === 'number' ? 'var(--ios-label)' : 'var(--ios-tertiary)' }}>{v}</td>
                          ))}
                          <td className="px-3 py-2.5 text-center">
                            {f.completa ? (
                              <span className="inline-block min-w-[38px] px-2 py-0.5 rounded-lg text-[13px] font-extrabold tabular-nums"
                                style={{ color: f.aprobado ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: tinte(f.aprobado ? 'var(--ios-green)' : 'var(--ios-red)', 14) }}>
                                {f.total}
                              </span>
                            ) : <span style={{ color: 'var(--ios-tertiary)' }}>—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {f.completa ? (
                              <span className={f.aprobado ? 'ios-badge ios-badge-success' : 'ios-badge ios-badge-danger'}>
                                {f.aprobado ? 'Aprobado' : 'Reprobado'}
                              </span>
                            ) : <span className="ios-badge ios-badge-neutral">{f.pendiente ? 'Calificación pendiente' : 'Sin notas'}</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center text-[12px] font-semibold"
                            style={{ color: f.asistencia === null ? 'var(--ios-tertiary)' : f.asistencia < 80 ? 'var(--ios-red)' : 'var(--ios-label)' }}>
                            {f.asistencia === null ? 'Sin clases' : `${f.asistencia}%`}
                          </td>
                          <td className="px-3 py-2.5 text-center text-[12px] font-semibold" style={{ color: f.faltas ? 'var(--ios-red)' : 'var(--ios-label)' }}>{f.faltas}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
                  Notas calculadas por el sistema con la escala SER 10 + SABER 45 + HACER 40 + AUTOEVALUACIÓN 5 (aprobado con {planilla.umbralAprobacion ?? 51} o más).
                  La asistencia cuenta presente, atraso y licencia (solo la falta resta). Solo se incluyen estudiantes activos.
                </p>
              </>
            )}
          </>
        )}
      </div>
      {impresion && planilla && (
        <CentralizadorImprimible datos={impresion} filas={filas} trimestre={trimestre} umbral={planilla.umbralAprobacion ?? 51} />
      )}
    </SidebarLayout>
  );
}
