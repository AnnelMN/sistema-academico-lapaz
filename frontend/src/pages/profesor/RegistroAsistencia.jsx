import { useState, useEffect, useCallback } from 'react';
import SidebarLayout from '../../components/layout/SidebarLayout';
import SelectorProgramacion from '../../components/ui/SelectorProgramacion';
import Buscador from '../../components/ui/Buscador';
import { CampoFiltro } from '../../components/ui/Estados';
import useAsignaciones from '../../hooks/useAsignaciones';
import { coincide } from '../../utils/texto';
import { getEstudiantesConAsistencia, registrarAsistencia } from '../../services/asistencia.service';
import { Save, CheckCircle, AlertCircle, Info, Users, ClipboardList, QrCode, Loader2, AlertTriangle } from 'lucide-react';
import EscanerQR from '../../components/asistencia/EscanerQR';
import CabeceraAsistencia from '../../components/asistencia/CabeceraAsistencia';
import ResumenAsistenciaDia from '../../components/asistencia/ResumenAsistenciaDia';
import BarraPorcentaje from '../../components/asistencia/BarraPorcentaje';
import { MENU_PROFESOR } from '../../constants/menuProfesor';
import { ESTADOS_ASISTENCIA, LIMITE_FALTAS } from '../../constants/estadosAsistencia';
import { hoyLaPaz } from '../../utils/fechaLaPaz';

// ─── Helpers ─────────────────────────────────
// Fecha de hoy en La Paz (no en UTC)
const today = hoyLaPaz;

const tinte = (color, pct = 16) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Botones P / F / A / L de cada estudiante
function AsistenciaToggle({ estado, onChange, nombre }) {
  return (
    <div className="inline-flex gap-1 p-1 rounded-xl" style={{ backgroundColor: 'var(--ios-bg)' }} role="group" aria-label={`Asistencia de ${nombre}`}>
      {Object.entries(ESTADOS_ASISTENCIA).map(([key, cfg]) => {
        const activo = estado === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            title={cfg.nombre}
            aria-label={cfg.nombre}
            aria-pressed={activo}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[12px] font-extrabold transition-all active:scale-95"
            style={activo
              ? { color: cfg.color, backgroundColor: tinte(cfg.color, 18), boxShadow: `inset 0 0 0 1.5px ${cfg.color}` }
              : { color: 'var(--ios-tertiary)', backgroundColor: 'transparent' }}
          >
            {cfg.codigo}
          </button>
        );
      })}
    </div>
  );
}

const Iniciales = ({ nombre }) => (
  <span
    className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0"
    style={{ backgroundColor: 'var(--ios-surface-2)', color: 'var(--ios-secondary)' }}
  >
    {(nombre || '').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
  </span>
);

// ─── Main Component ───────────────────────────
export default function RegistroAsistencia() {
  // Solo SUS asignaciones (el servidor filtra por docente), una gestión a la vez
  const asignaciones = useAsignaciones();
  const { programaciones: materias, valor: materiaId, setValor: setMateriaId } = asignaciones;
  const [busqueda, setBusqueda]       = useState('');
  const [fecha, setFecha]             = useState(today());
  const [estudiantes, setEstudiantes] = useState([]);
  const [loading, setLoading]         = useState(false);
  const [saving, setSaving]           = useState(false);
  const [message, setMessage]         = useState(null);
  const [modo, setModo]               = useState('manual'); // 'manual' | 'qr'

  // Cargar estudiantes y asistencia del día
  const cargarEstudiantes = useCallback(async () => {
    if (!materiaId || !fecha) return;
    try {
      setLoading(true);
      const data = await getEstudiantesConAsistencia(materiaId, fecha);
      // Si el estudiante no tiene asistencia hoy, inicializar como null (Sin marcar)
      setEstudiantes(data.map(est => ({ ...est })));
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'No se pudo cargar la lista del curso' });
    } finally {
      setLoading(false);
    }
  }, [materiaId, fecha]);

  useEffect(() => {
    // Recarga la lista al cambiar de materia o fecha (muestra «Cargando…» mientras tanto)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarEstudiantes();
  }, [cargarEstudiantes]);

  const handleEstadoChange = (idx, nuevoEstado) => {
    setEstudiantes(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], estadoHoy: nuevoEstado };
      return updated;
    });
  };

  const marcarTodosPresente = () => {
    setEstudiantes(prev => prev.map(est => ({ ...est, estadoHoy: 'PRESENTE' })));
  };

  const handleGuardar = async () => {
    const sinMarcar = estudiantes.filter(e => e.estadoHoy === null);
    if (sinMarcar.length > 0) {
      setMessage({ type: 'error', text: `Faltan marcar ${sinMarcar.length} estudiante(s) antes de guardar.` });
      return;
    }

    try {
      setSaving(true);
      setMessage({ type: 'info', text: 'Guardando asistencia...' });

      await registrarAsistencia({
        materiaProgramadaId: materiaId,
        fecha,
        registros: estudiantes.map(est => ({
          estudianteId: est.id,
          estado: est.estadoHoy
        }))
      });

      setMessage({ type: 'success', text: `Asistencia del ${fecha} guardada correctamente` });
      // Recargar para actualizar porcentajes y faltas acumuladas
      await cargarEstudiantes();
    } catch (err) {
      console.error('Error guardando asistencia:', err);
      setMessage({ type: 'error', text: 'Error al guardar la asistencia' });
    } finally {
      setSaving(false);
      setTimeout(() => setMessage(null), 4000);
    }
  };

  const materiaActual = materias.find((m) => m.id === materiaId);
  // Buscador: oculta filas; el número de lista y el índice para marcar se conservan
  const visibles = estudiantes.map((est, idx) => ({ est, idx })).filter(({ est }) => coincide(busqueda, est.nombre));
  const colorMensaje = message?.type === 'success' ? 'var(--ios-green)' : message?.type === 'error' ? 'var(--ios-red)' : 'var(--ios-blue)';

  // ─── Render ─────────────────────────────────
  return (
    <SidebarLayout
      menuGroups={MENU_PROFESOR}
      headerTitle="Asistencia"
      headerSubtitle="Registro diario por materia y curso"
    >
      <div className="space-y-5">

        {/* Modalidad de registro: manual (P/F/A/L) o rápido por QR (solo PRESENTE) */}
        <div className="inline-flex gap-1 p-1 rounded-2xl" style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow)' }} role="tablist">
          {[
            { id: 'manual', label: 'Registro manual', Icono: ClipboardList },
            { id: 'qr',     label: 'Registro mediante QR', Icono: QrCode },
          ].map(({ id, label, Icono }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={modo === id}
              onClick={() => {
                if (id === 'manual' && modo === 'qr') cargarEstudiantes(); // muestra lo registrado por QR
                setModo(id);
              }}
              className="px-4 py-2 rounded-xl text-[12px] font-bold flex items-center gap-2 transition-all"
              style={modo === id
                ? { backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' }
                : { color: 'var(--ios-secondary)' }}
            >
              <Icono size={15} /> {label}
            </button>
          ))}
        </div>

        {modo === 'qr' ? (
          <EscanerQR
            materias={materias}
            materiaId={materiaId}
            onCambiarMateria={setMateriaId}
            onVolver={() => { cargarEstudiantes(); setModo('manual'); }}
          />
        ) : (<>

        <CabeceraAsistencia
          materia={materiaActual}
          fecha={fecha}
          filtros={(
            <>
              <SelectorProgramacion
                className="flex-1 min-w-[260px]"
                programaciones={materias}
                valor={materiaId}
                onCambiar={setMateriaId}
                gestiones={asignaciones.gestiones}
                gestion={asignaciones.gestion}
                onCambiarGestion={asignaciones.setGestion}
                deshabilitado={asignaciones.cargando}
              />
              <CampoFiltro etiqueta="Fecha">
                <input
                  type="date"
                  value={fecha}
                  max={today()}
                  onChange={e => setFecha(e.target.value)}
                  className="ios-input text-[12px] py-2.5"
                  aria-label="Fecha"
                />
              </CampoFiltro>
            </>
          )}
        >
          <button
            type="button"
            onClick={marcarTodosPresente}
            disabled={loading}
            className="ios-btn-ghost text-[12px] flex items-center gap-2"
          >
            <Users size={14} /> Marcar todos presente
          </button>
          <button
            type="button"
            onClick={handleGuardar}
            disabled={saving || loading}
            className="ios-btn-primary text-[12px] flex items-center gap-2"
          >
            <Save size={14} /> {saving ? 'Guardando...' : 'Guardar asistencia'}
          </button>
        </CabeceraAsistencia>

        {/* Mensaje */}
        {message && (
          <div
            className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold"
            style={{ color: colorMensaje, backgroundColor: tinte(colorMensaje, 12) }}
          >
            {message.type === 'success' ? <CheckCircle size={15} /> :
             message.type === 'error'   ? <AlertCircle size={15} /> :
                                          <Info size={15} />}
            {message.text}
          </div>
        )}

        {!loading && estudiantes.length > 0 && <ResumenAsistenciaDia estudiantes={estudiantes} />}

        {!loading && estudiantes.length > 8 && (
          <div className="flex justify-end">
            <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar estudiante…" etiqueta="Buscar estudiante" className="w-full sm:w-64" />
          </div>
        )}

        {/* Lista del curso */}
        <div className="ios-card overflow-x-auto p-0">
          <table className="w-full text-left">
            <thead>
              <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                {['N° · Estudiante', 'Asistencia de hoy', 'Asistencia acumulada', 'Faltas'].map((t, i) => (
                  <th
                    key={t}
                    className={`px-4 py-3 text-[10px] font-bold uppercase tracking-wider ${i === 1 || i === 3 ? 'text-center' : ''}`}
                    style={{ color: 'var(--ios-secondary)' }}
                  >
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="4" className="px-5 py-10">
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
                      <span className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>Cargando estudiantes...</span>
                    </div>
                  </td>
                </tr>
              ) : visibles.length === 0 ? (
                <tr>
                  <td colSpan="4" className="px-5 py-10 text-center text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                    {estudiantes.length ? `Ningún estudiante coincide con «${busqueda}».` : (materias.length || asignaciones.cargando ? 'No hay estudiantes registrados en este curso.' : 'No tienes materias asignadas en esta gestión.')}
                  </td>
                </tr>
              ) : (
                visibles.map(({ est, idx }) => {
                  const enRiesgo = est.faltas > LIMITE_FALTAS;
                  return (
                    <tr
                      key={est.id}
                      style={{
                        borderTop: '1px solid var(--ios-separator-2)',
                        backgroundColor: enRiesgo ? tinte('var(--ios-red)', 7) : undefined,
                      }}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="w-5 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{idx + 1}</span>
                          <Iniciales nombre={est.nombre} />
                          <span className="text-[12.5px] font-semibold" style={{ color: 'var(--ios-label)' }}>{est.nombre}</span>
                          {enRiesgo && (
                            <span
                              className="flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md uppercase tracking-wide"
                              style={{ color: 'var(--ios-red)', backgroundColor: tinte('var(--ios-red)', 14) }}
                              title={`Supera el límite de ${LIMITE_FALTAS} faltas`}
                            >
                              <AlertTriangle size={11} /> Límite
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-center">
                          <AsistenciaToggle
                            estado={est.estadoHoy}
                            nombre={est.nombre}
                            onChange={nuevoEstado => handleEstadoChange(idx, nuevoEstado)}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <BarraPorcentaje porcentaje={est.porcentajeAsistencia} />
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className="text-[13px] font-extrabold" style={{ color: enRiesgo ? 'var(--ios-red)' : 'var(--ios-label)' }}>
                          {est.faltas}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        </>)}
      </div>
    </SidebarLayout>
  );
}
