import { Fragment, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Download, AlertTriangle, CheckCircle, Info, ChevronDown, ChevronRight, Loader2, BookOpen, TrendingUp, GraduationCap, Clock3,
} from 'lucide-react';
import estudianteService from '../../services/estudiante.service';
import Desplegable from '../../components/ui/Desplegable';
import BoletinEstudianteImprimible from '../../components/notas/BoletinEstudianteImprimible';
import { imprimirDocumentoOficial } from '../../utils/impresionOficial';
import PrediccionNoDisponible from '../../components/PrediccionNoDisponible';
import { prediccionNoDisponible } from '../../constants/ia';
import EscalaNotas from '../../components/notas/EscalaNotas';
import { COLOR_DIMENSION } from '../../constants/coloresNotas';

// Mis notas: SER 10 · SABER 45 · HACER 40 · AUTOEVALUACIÓN 5 = 100 (aprueba con 51).
// Muestra el detalle de mis casillas, los totales de cada trimestre y la nota anual.
// Exportar PDF imprime SOLO el boletín oficial (1.º, 2.º y 3.º trimestre por materia,
// formato del centralizador del registro .xlsm); la pantalla nunca se imprime.

const ETIQUETA_TRIMESTRE = { 1: '1.er', 2: '2.º', 3: '3.er' };
const DIMENSIONES = [
  { clave: 'SER', puntos: 10, color: COLOR_DIMENSION.SER },
  { clave: 'SABER', puntos: 45, color: COLOR_DIMENSION.SABER },
  { clave: 'HACER', puntos: 40, color: COLOR_DIMENSION.HACER },
];

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Nota final como «pastilla» verde (aprobado) o roja (reprobado)
const PastillaNota = ({ valor, aprobado }) => (
  <span
    className="inline-block min-w-[40px] px-2 py-1 rounded-lg text-[14px] font-extrabold tabular-nums"
    style={{ color: aprobado ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: tinte(aprobado ? 'var(--ios-green)' : 'var(--ios-red)', 14) }}
  >
    {valor}
  </span>
);

const estado = (aprobado) => (aprobado
  ? { label: 'Aprobado', cls: 'ios-badge ios-badge-success' }
  : { label: 'Reprobado', cls: 'ios-badge ios-badge-danger' });

function DetalleCasillas({ materia }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3">
      {DIMENSIONES.map(({ clave, puntos, color }) => {
        const resultado = !materia.nota ? null : materia.nota[clave.toLowerCase()];
        return (
          <div key={clave} className="rounded-2xl p-3" style={{ backgroundColor: 'var(--ios-surface)', borderTop: `3px solid ${color}` }}>
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color }}>{clave} · {puntos}</span>
              <span className="text-[12px] font-bold" style={{ color: resultado === null || resultado === undefined ? 'var(--ios-tertiary)' : 'var(--ios-label)' }}>
                {!materia.nota ? 'sin notas' : resultado === null ? 'pendiente' : `${resultado} pts`}
              </span>
            </div>
            {materia.detalle[clave].length === 0 ? (
              <div className="text-[12px]" style={{ color: 'var(--ios-tertiary)' }}>El profesor aún no creó casillas.</div>
            ) : (
              <ul className="space-y-2">
                {materia.detalle[clave].map((c, i) => (
                  <li key={`${clave}-${i}`} className="text-[12px]" style={{ color: c.cuenta ? 'var(--ios-label)' : 'var(--ios-tertiary)' }}>
                    <div className="flex justify-between gap-2">
                      <span className="min-w-0">
                        {c.esAsistencia ? 'Asistencia' : (c.nombre || `Casilla ${i + (clave === 'SER' ? 0 : 1)}`)}
                        {c.esAsistencia && c.asistencia?.total > 0 && (
                          <span style={{ color: 'var(--ios-tertiary)' }}> ({c.asistencia.presentes + c.asistencia.justificados} de {c.asistencia.total}{c.asistencia.atrasos > 0 ? ` · ${c.asistencia.atrasos} atraso${c.asistencia.atrasos > 1 ? 's' : ''}` : ''})</span>
                        )}
                      </span>
                      <span className="font-semibold flex-shrink-0" style={!c.cuenta && !c.esAsistencia ? { color: 'var(--ios-orange)' } : undefined}>
                        {c.noPresentado ? `No presentó · 0/${puntos}` : c.cuenta ? `${c.valor}/${puntos}` : (c.esAsistencia ? 'sin listas aún' : 'pendiente')}
                      </span>
                    </div>
                    {c.cuenta && (
                      <div className="w-full h-1 rounded-full overflow-hidden mt-1" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, (c.valor / puntos) * 100)}%`, backgroundColor: color }} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

const Notas = () => {
  const [trimestre, setTrimestre] = useState(null); // null = trimestre activo
  // Gestión consultada (historial): null = la vigente; solo las gestiones en que estuvo inscrito
  const [gestion, setGestion] = useState(null);
  const [gestiones, setGestiones] = useState([]);
  const [datos, setDatos] = useState(null);
  const [prediccion, setPrediccion] = useState(null);
  const [error, setError] = useState('');
  const [abierta, setAbierta] = useState(null);
  // Secciones desplegables (cerradas por defecto; siguen abiertas al cambiar de trimestre)
  const [verDetalle, setVerDetalle] = useState(false);
  const [verResumen, setVerResumen] = useState(false);
  // Exportar PDF: boletín con la apariencia del registro oficial (no la pantalla)
  const [boletin, setBoletin] = useState(null);
  const [preparando, setPreparando] = useState(false);
  const [errorPDF, setErrorPDF] = useState('');
  const exportarPDF = async () => {
    if (!datos?.materias) return;
    setPreparando(true);
    setErrorPDF('');
    try {
      const encabezado = boletin?.gestion === datos.gestion ? boletin : await estudianteService.getDatosBoletin(datos.gestion);
      flushSync(() => setBoletin(encabezado));
      await imprimirDocumentoOficial();
    } catch {
      setErrorPDF('No se pudo preparar el boletín para imprimir. Inténtalo de nuevo.');
    } finally {
      setPreparando(false);
    }
  };

  // Ctrl+P también imprime solo el boletín (si ya está preparado), nunca la pantalla
  useEffect(() => {
    if (!boletin) return undefined;
    const html = document.documentElement;
    const antes = () => html.classList.add('imprimiendo-oficial');
    const despues = () => html.classList.remove('imprimiendo-oficial');
    window.addEventListener('beforeprint', antes);
    window.addEventListener('afterprint', despues);
    return () => {
      window.removeEventListener('beforeprint', antes);
      window.removeEventListener('afterprint', despues);
      despues();
    };
  }, [boletin]);

  useEffect(() => {
    let vigente = true;
    estudianteService.getDatosBoletin(gestion).then((d) => vigente && setBoletin(d)).catch(() => {});
    return () => { vigente = false; };
  }, [gestion]);

  useEffect(() => {
    let vigente = true;
    estudianteService.getMisGestiones().then((g) => vigente && setGestiones(g?.gestiones || [])).catch(() => {});
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    let vigente = true;
    Promise.all([
      estudianteService.getMisNotas(trimestre, gestion),
      estudianteService.getMiPrediccion(gestion).catch(() => null),
    ])
      .then(([notas, pred]) => {
        if (!vigente) return;
        setDatos(notas);
        setPrediccion(pred);
        setError('');
      })
      .catch(() => vigente && setError('No se pudieron cargar tus notas'));
    return () => { vigente = false; };
  }, [trimestre, gestion]);

  const cargando = !datos || (trimestre !== null && datos.trimestre !== trimestre) || (gestion !== null && datos.gestion !== gestion);

  if (error) {
    return (
      <div className="ios-card p-5 text-[13px] font-semibold" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>{error}</div>
    );
  }
  if (cargando) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando tus notas...</p>
      </div>
    );
  }

  const { materias } = datos;

  // Resumen del trimestre (solo notas completas; las pendientes no se promedian)
  const completas = materias.filter((m) => m.nota && !m.nota.pendiente);
  const aprobadas = completas.filter((m) => m.nota.aprobado).length;
  const pendientesTrim = materias.filter((m) => m.nota?.pendiente).length;
  const promedioTrim = completas.length
    ? Math.floor((2 * completas.reduce((acc, m) => acc + m.nota.total, 0) + completas.length) / (2 * completas.length))
    : null;
  const resumenTrim = [
    { icon: TrendingUp, etiqueta: 'Promedio del trimestre', valor: promedioTrim ?? '—', color: 'var(--ios-blue)' },
    { icon: GraduationCap, etiqueta: 'Materias aprobadas', valor: completas.length ? `${aprobadas} / ${completas.length}` : '—', color: 'var(--ios-green)' },
    { icon: Clock3, etiqueta: 'Calificaciones pendientes', valor: pendientesTrim, color: 'var(--ios-secondary)' },
  ];

  return (
    <div className="space-y-5 print:hidden">
      {/* Encabezado */}
      <div className="ios-card overflow-hidden">
        <div className="p-5 flex flex-wrap justify-between items-start gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <BookOpen size={20} />
            </span>
            <div>
              <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Mis notas</h2>
              <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                Gestión {datos.gestion} · {ETIQUETA_TRIMESTRE[datos.trimestre]} trimestre
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {gestiones.length > 1 && (
              <select
                value={datos.gestion}
                onChange={(e) => { setGestion(Number(e.target.value)); setTrimestre(null); setAbierta(null); }}
                className="ios-input text-[13px]"
                aria-label="Gestión"
              >
                {gestiones.map((g) => (
                  <option key={g.gestion} value={g.gestion}>Gestión {g.gestion} · {g.curso}</option>
                ))}
              </select>
            )}
            <select
              value={datos.trimestre}
              onChange={(e) => { setTrimestre(Number(e.target.value)); setAbierta(null); }}
              className="ios-input text-[13px]"
              aria-label="Trimestre"
            >
              {[1, 2, 3].map((t) => (
                <option key={t} value={t}>{ETIQUETA_TRIMESTRE[t]} trimestre{datos.trimestreActivo === t ? ' (actual)' : ''}</option>
              ))}
            </select>
            <button onClick={exportarPDF} disabled={preparando} className="ios-btn-ghost text-[13px] flex items-center gap-1.5"
              title="Boletín de calificaciones con el formato del registro oficial">
              <Download size={14} /> {preparando ? 'Preparando…' : 'Exportar PDF'}
            </button>
          </div>
        </div>
        {errorPDF && (
          <div role="alert" className="mx-5 mb-3 p-3 rounded-xl text-[12px] font-semibold" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>{errorPDF}</div>
        )}
        <div className="px-5 pb-4">
          <EscalaNotas umbral={datos.umbralAprobacion} />
        </div>
      </div>

      {materias.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {resumenTrim.map(({ icon: Icono, etiqueta, valor, color }) => (
            <div key={etiqueta} className="ios-card px-4 py-3 flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
                <Icono size={17} />
              </span>
              <div>
                <div className="text-[20px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
                <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{etiqueta}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detalle de calificaciones por materia (desplegable) */}
      <Desplegable
        icono={BookOpen}
        titulo="Detalle de calificaciones por materia"
        resumen={`SER, SABER, HACER y autoevaluación · ${ETIQUETA_TRIMESTRE[datos.trimestre]} trimestre`}
        abierto={verDetalle}
        onCambiar={setVerDetalle}
      >
      <div className="overflow-x-auto -mx-5 mt-2">
        <table className="ios-table">
          <thead>
            <tr>
              <th>Materia</th>
              {DIMENSIONES.map((d) => (
                <th key={d.clave} className="text-center" style={{ color: d.color }}>{d.clave} ({d.puntos})</th>
              ))}
              <th className="text-center" style={{ color: COLOR_DIMENSION.AUTOEVALUACION }}>Autoev. (5)</th>
              <th className="text-center font-bold">Total (100)</th>
              <th className="text-center">Estado</th>
            </tr>
          </thead>
          <tbody>
            {materias.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-10" style={{ color: 'var(--ios-secondary)' }}>
                  Tu curso aún no tiene materias programadas.
                </td>
              </tr>
            ) : materias.map((m) => {
              const est = m.nota && !m.nota.pendiente ? estado(m.nota.aprobado) : null;
              const celda = (v) => (v === null || v === undefined ? <span style={{ color: 'var(--ios-tertiary)' }}>Pend.</span> : v);
              const abiertaAqui = abierta === m.materiaProgramadaId;
              return (
                <Fragment key={m.materiaProgramadaId}>
                  <tr
                    className="cursor-pointer"
                    onClick={() => setAbierta(abiertaAqui ? null : m.materiaProgramadaId)}
                    style={abiertaAqui ? { backgroundColor: 'var(--ios-blue-light)' } : undefined}
                  >
                    <td className="font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <span style={{ color: 'var(--ios-blue)' }}>{abiertaAqui ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                        {m.materia}
                      </span>
                      {m.docente && <div className="text-[11px] font-normal" style={{ color: 'var(--ios-tertiary)' }}>{m.docente}</div>}
                    </td>
                    {m.nota ? (
                      <>
                        <td className="text-center">{celda(m.nota.ser)}</td>
                        <td className="text-center">{celda(m.nota.saber)}</td>
                        <td className="text-center">{celda(m.nota.hacer)}</td>
                        <td className="text-center">{celda(m.nota.autoevaluacion)}</td>
                        {m.nota.pendiente ? (
                          <td colSpan={2} className="text-center">
                            <span className="ios-badge ios-badge-neutral">Calificación pendiente</span>
                          </td>
                        ) : (
                          <>
                            <td className="text-center"><PastillaNota valor={m.nota.total} aprobado={m.nota.aprobado} /></td>
                            <td className="text-center"><span className={est.cls}>{est.label}</span></td>
                          </>
                        )}
                      </>
                    ) : (
                      <td colSpan={6} className="text-center text-[12px]" style={{ color: 'var(--ios-tertiary)' }}>
                        Sin notas registradas en este trimestre
                      </td>
                    )}
                  </tr>
                  {abiertaAqui && (
                    <tr>
                      <td colSpan={7} style={{ backgroundColor: 'var(--ios-bg)' }}>
                        <DetalleCasillas materia={m} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2.5 p-3.5 mt-3 rounded-2xl text-[11.5px] leading-relaxed" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-label)' }}>
        <Info size={15} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-blue)' }} />
        <p>
          <strong>Toca una materia</strong> para ver el detalle de tus casillas. Cada dimensión es el promedio de sus casillas, redondeado.
          Mientras falte calificar alguna casilla o la autoevaluación, verás «Calificación pendiente».
        </p>
      </div>
      </Desplegable>

      {/* Resumen anual (desplegable) */}
      {materias.length > 0 && (
        <Desplegable
          icono={GraduationCap}
          titulo={`Resumen de la gestión ${datos.gestion}`}
          resumen="1.er, 2.º y 3.er trimestre y nota anual por materia"
          abierto={verResumen}
          onCambiar={setVerResumen}
        >
        <div className="overflow-x-auto -mx-5 mt-2">
          <table className="ios-table">
            <thead>
              <tr>
                <th>Materia</th>
                <th className="text-center">1.er trim.</th>
                <th className="text-center">2.º trim.</th>
                <th className="text-center">3.er trim.</th>
                <th className="text-center font-bold">Nota anual</th>
              </tr>
            </thead>
            <tbody>
              {materias.map((m) => (
                <tr key={m.materiaProgramadaId}>
                  <td className="font-semibold">{m.materia}</td>
                  {[1, 2, 3].map((t) => (
                    <td key={t} className="text-center">
                      {m.trimestresPendientes?.includes(t) ? <span style={{ color: 'var(--ios-tertiary)' }}>Pend.</span> : (m.trimestres[t] ?? '—')}
                    </td>
                  ))}
                  <td className="text-center font-bold" style={{ color: m.anual.nota === null ? 'var(--ios-tertiary)' : undefined }}>
                    {m.anual.pendiente
                      ? <span className="text-[11px] font-normal">Pendiente</span>
                      : m.anual.nota === null || m.anual.nota === undefined
                        ? '—'
                        : <PastillaNota valor={m.anual.nota} aprobado={m.anual.nota >= datos.umbralAprobacion} />}
                    {m.anual.nota !== null && m.anual.parcial && (
                      <span className="block text-[10px] font-normal" style={{ color: 'var(--ios-tertiary)' }}>
                        parcial ({m.anual.trimestresConNota} de 3)
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </Desplegable>
      )}

      {/* Bloque IA */}
      {prediccionNoDisponible(prediccion) && <PrediccionNoDisponible compacto />}
      {prediccion && !prediccionNoDisponible(prediccion) && prediccion.nivelRiesgo !== 'SIN_EVALUAR' && (
        <div className="ios-card p-5 flex items-start gap-4">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{
              backgroundColor:
                prediccion.nivelRiesgo === 'RIESGO_ALTO' ? 'var(--ios-red-light)' :
                prediccion.nivelRiesgo === 'RIESGO_MEDIO' ? 'var(--ios-orange-light)' :
                'var(--ios-green-light)'
            }}
          >
            {prediccion.nivelRiesgo === 'RIESGO_ALTO' ? (
              <AlertTriangle size={20} style={{ color: 'var(--ios-red)' }} />
            ) : prediccion.nivelRiesgo === 'RIESGO_MEDIO' ? (
              <Info size={20} style={{ color: 'var(--ios-orange)' }} />
            ) : (
              <CheckCircle size={20} style={{ color: 'var(--ios-green)' }} />
            )}
          </div>
          <div>
            <h3 className="text-[14px] font-semibold mb-1" style={{ color: 'var(--ios-label)' }}>
              Análisis Predictivo de Rendimiento
            </h3>
            <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
              Basado en tu historial académico y asistencia, el modelo de IA estima que tu nivel actual es de{' '}
              <strong style={{
                color:
                  prediccion.nivelRiesgo === 'RIESGO_ALTO' ? 'var(--ios-red)' :
                  prediccion.nivelRiesgo === 'RIESGO_MEDIO' ? 'var(--ios-orange)' :
                  'var(--ios-green)'
              }}>
                {prediccion.nivelRiesgo.replace('_', ' ')}
              </strong>.
            </p>
            <div className="mt-1.5 text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
              Confianza del modelo en esta categoría: {Math.round(prediccion.probabilidad * 100)}% (no es la probabilidad de reprobar) · resultado orientativo: tus profesores y el director toman la decisión final.
            </div>
          </div>
        </div>
      )}
      {boletin && (
        <BoletinEstudianteImprimible datos={boletin} materias={materias} umbral={datos.umbralAprobacion ?? 51} />
      )}
    </div>
  );
};

export default Notas;
