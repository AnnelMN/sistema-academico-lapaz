import { useEffect, useState, useCallback } from 'react';
import { Loader2, AlertCircle, History, X, Eye } from 'lucide-react';
import { getMisMaterias } from '../../services/notas.service';
import { getEstudiantesConAsistencia, getHistorialAsistencia } from '../../services/asistencia.service';
import CabeceraAsistencia from '../../components/asistencia/CabeceraAsistencia';
import ResumenAsistenciaDia from '../../components/asistencia/ResumenAsistenciaDia';
import BarraPorcentaje from '../../components/asistencia/BarraPorcentaje';
import { ESTADOS_ASISTENCIA, SIN_MARCAR, LIMITE_FALTAS } from '../../constants/estadosAsistencia';
import { hoyLaPaz } from '../../utils/fechaLaPaz';
import OpcionesProgramacion from '../../components/OpcionesProgramacion';
import { esHistorica, programacionInicial } from '../../utils/programaciones';

const formatDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha inválida';
  return new Intl.DateTimeFormat('es-BO', { dateStyle: 'full', timeZone: 'UTC' }).format(date);
};

const tinte = (color, pct = 14) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Estado como pastilla con su código del registro oficial
const PastillaEstado = ({ estado }) => {
  const cfg = ESTADOS_ASISTENCIA[estado] || SIN_MARCAR;
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full"
      style={{ color: cfg.color, backgroundColor: tinte(cfg.color) }}
    >
      <span className="font-extrabold">{cfg.codigo}</span> {cfg.nombre}
    </span>
  );
};

export default function DirectorAsistencia() {
  const [materias, setMaterias] = useState([]);
  const [materiaId, setMateriaId] = useState('');
  const [fecha, setFecha] = useState(hoyLaPaz());
  const [estudiantes, setEstudiantes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [historialOpen, setHistorialOpen] = useState(false);
  const [historialEstudiante, setHistorialEstudiante] = useState(null);
  const [historialData, setHistorialData] = useState([]);
  const [historialLoading, setHistorialLoading] = useState(false);

  useEffect(() => {
    const cargarMaterias = async () => {
      try {
        const data = await getMisMaterias();
        setMaterias(data || []);
        if (data.length > 0) setMateriaId(programacionInicial(data));
      } catch (err) {
        console.error('Error cargando materias:', err);
        setError('No se pudieron cargar las materias');
      }
    };
    cargarMaterias();
  }, []);

  const cargarAsistencia = useCallback(async () => {
    if (!materiaId || !fecha) return;
    try {
      setLoading(true);
      setError('');
      const data = await getEstudiantesConAsistencia(materiaId, fecha);
      setEstudiantes(data || []);
    } catch (err) {
      console.error('Error cargando asistencia:', err);
      setError(err.response?.data?.error || 'No se pudo cargar la asistencia');
      setEstudiantes([]);
    } finally {
      setLoading(false);
    }
  }, [materiaId, fecha]);

  useEffect(() => {
    // Recarga la lista al cambiar de materia o fecha (muestra «Cargando…» mientras tanto)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarAsistencia();
  }, [cargarAsistencia]);

  const abrirHistorial = async (estudiante) => {
    setHistorialEstudiante(estudiante);
    setHistorialLoading(true);
    try {
      const data = await getHistorialAsistencia(estudiante.id, materiaId);
      setHistorialData(data || []);
    } catch (err) {
      console.error('Error cargando historial:', err);
      setHistorialData([]);
      setError(err.response?.data?.error || 'No se pudo cargar el historial');
    } finally {
      setHistorialLoading(false);
      setHistorialOpen(true);
    }
  };

  const programacionSel = materias.find((m) => m.id === materiaId);
  const materiaHistorial = programacionSel
    ? `${programacionSel.materia?.nombre ?? ''} — ${programacionSel.curso?.nivel}° ${programacionSel.curso?.paralelo}`
    : '';

  const cerrarHistorial = () => {
    setHistorialOpen(false);
    setHistorialEstudiante(null);
    setHistorialData([]);
  };

  return (<>
    <div className="space-y-5">
      <CabeceraAsistencia
        materia={programacionSel}
        fecha={fecha}
        docente={programacionSel?.docente?.usuario?.nombre}
        estado={(
          <span
            className="flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 rounded-full"
            style={{ color: 'var(--ios-blue)', backgroundColor: tinte('var(--ios-blue)', 12) }}
          >
            <Eye size={14} /> Solo consulta
          </span>
        )}
        filtros={(
          <>
            <div className="flex-1 min-w-[240px]">
              <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>
                Materia y curso
              </label>
              <select value={materiaId} onChange={(e) => setMateriaId(e.target.value)} className="ios-input w-full text-[12px]">
                <OpcionesProgramacion programaciones={materias} />
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>
                Fecha
              </label>
              <input
                type="date"
                value={fecha}
                max={hoyLaPaz()}
                onChange={(e) => setFecha(e.target.value)}
                className="ios-input text-[12px]"
              />
            </div>
          </>
        )}
      />

      {esHistorica(programacionSel) && (
        <div className="p-3 rounded-xl flex items-start gap-2 text-[12px]" style={{ backgroundColor: 'var(--ios-orange-light)', color: 'var(--ios-label)' }}>
          <AlertCircle size={15} className="shrink-0 mt-0.5" style={{ color: 'var(--ios-orange)' }} />
          <span>
            <b>Asignación histórica:</b> su docente está desactivado, así que muestra los registros de antes (por lo general de estudiantes ya
            desactivados). Los datos actuales de los estudiantes activos están en la asignación vigente de este curso
            {programacionSel?.curso ? ` (${programacionSel.curso.nivel}° ${programacionSel.curso.paralelo})` : ''}, en «Asignaciones vigentes».
          </span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3">
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
          <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando asistencia...</p>
        </div>
      ) : (
        <>
          {estudiantes.length > 0 && <ResumenAsistenciaDia estudiantes={estudiantes} />}

          <div className="ios-card overflow-x-auto p-0">
            <table className="w-full text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                  {['N° · Estudiante', 'Estado del día', 'Asistencia acumulada', 'Faltas', 'Historial'].map((t, i) => (
                    <th
                      key={t}
                      className={`px-4 py-3 text-[10px] font-bold uppercase tracking-wider ${i === 1 || i >= 3 ? 'text-center' : ''}`}
                      style={{ color: 'var(--ios-secondary)' }}
                    >
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {estudiantes.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-4 py-10 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                      No hay estudiantes registrados en este curso y fecha.
                    </td>
                  </tr>
                ) : (
                  estudiantes.map((est, idx) => {
                    const enRiesgo = est.faltas > LIMITE_FALTAS;
                    return (
                      <tr
                        key={est.id}
                        style={{ borderTop: '1px solid var(--ios-separator-2)', backgroundColor: enRiesgo ? tinte('var(--ios-red)', 7) : undefined }}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-5 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{idx + 1}</span>
                            <span className="text-[12.5px] font-semibold" style={{ color: 'var(--ios-label)' }}>{est.nombre}</span>
                            {est.activo === false && (
                              <span className="ios-badge ios-badge-neutral" title="Estudiante desactivado: se muestra su historial">Inactivo</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center"><PastillaEstado estado={est.estadoHoy} /></td>
                        <td className="px-4 py-3"><BarraPorcentaje porcentaje={est.porcentajeAsistencia} /></td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-[13px] font-extrabold" style={{ color: est.faltas > 0 ? 'var(--ios-red)' : 'var(--ios-label)' }}>
                            {est.faltas}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => abrirHistorial(est)}
                            className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition-all active:scale-95"
                            style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
                          >
                            <History size={13} /> Ver historial
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>

    {historialOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`Historial de ${historialEstudiante?.nombre ?? ''}`}>
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={cerrarHistorial} />
        <div
          className="relative z-10 w-full max-w-2xl rounded-3xl p-5 flex flex-col"
          style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}
        >
          <div className="flex justify-between items-start gap-3 mb-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                <History size={18} />
              </span>
              <div className="min-w-0">
                <h3 className="text-[16px] font-extrabold truncate" style={{ color: 'var(--ios-label)' }}>
                  {historialEstudiante?.nombre}
                </h3>
                <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>Historial · {materiaHistorial}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={cerrarHistorial}
              className="p-2 rounded-xl"
              style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </div>

          {!historialLoading && historialData.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {Object.entries(ESTADOS_ASISTENCIA).map(([clave, cfg]) => {
                const n = historialData.filter((h) => h.estado === clave).length;
                return (
                  <span key={clave} className="text-[11px] font-bold px-2 py-0.5 rounded-md" style={{ color: cfg.color, backgroundColor: tinte(cfg.color) }}>
                    {cfg.plural}: {n}
                  </span>
                );
              })}
            </div>
          )}

          <div className="overflow-y-auto max-h-[60vh] rounded-2xl" style={{ backgroundColor: 'var(--ios-bg)' }}>
            {historialLoading ? (
              <div className="p-6 flex flex-col items-center justify-center gap-2">
                <Loader2 size={24} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
                <span className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>Cargando historial...</span>
              </div>
            ) : historialData.length === 0 ? (
              <div className="p-6 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                Sin registros de asistencia en esta materia.
              </div>
            ) : (
              <ul>
                {historialData.map((h, i) => (
                  <li
                    key={h.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12px]"
                    style={{ borderTop: i ? '1px solid var(--ios-separator-2)' : 'none' }}
                  >
                    <span className="capitalize" style={{ color: 'var(--ios-label)' }}>{formatDate(h.fecha)}</span>
                    <PastillaEstado estado={h.estado} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    )}
  </>);
}
