import { useEffect, useState } from 'react';
import { Loader2, Users, GraduationCap, AlertTriangle, CalendarCheck } from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell,
} from 'recharts';
import { getDirectorDashboard } from '../../services/academico.service';
import { useAuth } from '../../context/AuthContext';
import PrediccionNoDisponible from '../../components/PrediccionNoDisponible';
import BienvenidaPanel from '../../components/panel/BienvenidaPanel';
import Anillo from '../../components/panel/Anillo';

const riskBadgeClass = {
  Alto: 'ios-badge ios-badge-danger',
  Medio: 'ios-badge ios-badge-warning',
};

// Debajo de este porcentaje, el curso se resalta como "necesita atención"
const UMBRAL_CURSO = 75;

const TooltipCurso = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const { label, val } = payload[0].payload;
  return (
    <div
      className="px-3 py-2 rounded-xl text-[12px]"
      style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)', color: 'var(--ios-label)' }}
    >
      <div className="font-bold">{label}</div>
      <div style={{ color: 'var(--ios-secondary)' }}>
        Aprobación: <span className="font-semibold" style={{ color: 'var(--ios-label)' }}>{val}%</span>
      </div>
      {val < UMBRAL_CURSO && (
        <div className="font-semibold mt-0.5" style={{ color: 'var(--ios-orange)' }}>Necesita atención</div>
      )}
    </div>
  );
};

const DirectorDashboard = () => {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const cargarDashboard = async () => {
      try {
        setLoading(true);
        setError('');
        setDashboard(await getDirectorDashboard());
      } catch (err) {
        console.error('Error cargando dashboard del director:', err);
        setError(err.response?.data?.error || 'No se pudo cargar el panel institucional');
      } finally {
        setLoading(false);
      }
    };

    cargarDashboard();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>
          Cargando datos institucionales...
        </p>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div
        className="ios-card p-5 text-[13px] font-semibold"
        style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}
      >
        {error || 'No se pudo cargar el panel institucional'}
      </div>
    );
  }

  const textoTrimestre = dashboard.trimestreActivo
    ? `Trimestre ${dashboard.trimestreActivo} en curso`
    : 'Sin trimestre activo (vacaciones o descanso)';

  const primerNombre = (user?.nombre || '').trim().split(/\s+/)[0];
  const sinPredicciones = dashboard.prediccionesDisponibles === false;

  const kpiData = [
    {
      label: 'Total estudiantes',
      value: dashboard.totalEstudiantes,
      detalle: `Gestión ${dashboard.gestion}`,
      icon: Users,
      color: 'var(--ios-blue)',
      fondo: 'var(--ios-blue-light)',
    },
    {
      label: 'Tasa de aprobación',
      value: `${dashboard.tasaAprobacion}%`,
      detalle: `Toda la gestión ${dashboard.gestion}`,
      icon: GraduationCap,
      color: 'var(--ios-green)',
      fondo: 'var(--ios-green-light)',
      anillo: dashboard.tasaAprobacion,
    },
    {
      label: 'En riesgo alto',
      value: sinPredicciones ? '—' : dashboard.riesgoAlto,
      detalle: sinPredicciones ? 'No disponible por ahora' : 'Última predicción',
      icon: AlertTriangle,
      color: 'var(--ios-red)',
      fondo: 'var(--ios-red-light)',
    },
    {
      label: 'Asistencia media',
      value: `${dashboard.asistenciaMedia}%`,
      detalle: 'Presentes + justificados',
      icon: CalendarCheck,
      color: 'var(--ios-orange)',
      fondo: 'var(--ios-orange-light)',
      anillo: dashboard.asistenciaMedia,
    },
  ];

  return (
    <div className="space-y-5">
      <BienvenidaPanel
        nombre={primerNombre || 'Director'}
        etiquetas={[`Gestión ${dashboard.gestion}`, textoTrimestre]}
      />

      {/* Indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiData.map((kpi) => {
          const Icono = kpi.icon;
          return (
            <div key={kpi.label} className="ios-card p-5 flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-3">
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: kpi.fondo, color: kpi.color }}
                  >
                    <Icono size={17} />
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>
                    {kpi.label}
                  </span>
                </div>
                <div className="text-[30px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>
                  {kpi.value}
                </div>
                <div className="text-[11px] font-medium mt-2" style={{ color: 'var(--ios-tertiary)' }}>
                  {kpi.detalle}
                </div>
              </div>
              {kpi.anillo !== undefined && <Anillo valor={kpi.anillo} color={kpi.color} />}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Aprobación por curso */}
        <div className="ios-card p-5 lg:col-span-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>
              Aprobación por curso
            </div>
            <div className="text-[11px] font-medium" style={{ color: 'var(--ios-secondary)' }}>
              Gestión {dashboard.gestion}
            </div>
          </div>
          {dashboard.cursos.length === 0 ? (
            <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
              Aún no hay notas registradas para calcular la aprobación por curso.
            </p>
          ) : (
            <>
              <div className="h-[240px]" role="img" aria-label="Gráfico de barras: porcentaje de aprobación por curso">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashboard.cursos} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--ios-separator-2)" />
                    <XAxis
                      dataKey="label" tickLine={false} axisLine={false}
                      tick={{ fill: 'var(--ios-secondary)', fontSize: 12, fontWeight: 600 }}
                    />
                    <YAxis
                      domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%"
                      tickLine={false} axisLine={false}
                      tick={{ fill: 'var(--ios-tertiary)', fontSize: 11 }}
                    />
                    <Tooltip content={<TooltipCurso />} cursor={{ fill: 'var(--ios-separator-2)', opacity: 0.5 }} />
                    <Bar dataKey="val" radius={[4, 4, 0, 0]} maxBarSize={36}>
                      {dashboard.cursos.map((curso) => (
                        <Cell
                          key={curso.id}
                          fill={curso.val < UMBRAL_CURSO ? 'var(--ios-orange)' : 'var(--ios-blue)'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-4 mt-3 text-[11px] font-medium" style={{ color: 'var(--ios-secondary)' }}>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--ios-blue)' }} />
                  {UMBRAL_CURSO} % o más
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--ios-orange)' }} />
                  Menos de {UMBRAL_CURSO} % · necesita atención
                </span>
              </div>
            </>
          )}
        </div>

        {/* Estudiantes en riesgo */}
        <div className="ios-card p-5 lg:col-span-2">
          <div className="flex items-center gap-2 mb-4">
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}
            >
              <AlertTriangle size={15} />
            </span>
            <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>
              Estudiantes en riesgo
            </div>
          </div>
          {sinPredicciones ? (
            <PrediccionNoDisponible compacto />
          ) : dashboard.estudiantesRiesgo.length === 0 ? (
            <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
              No hay estudiantes con alertas de riesgo en la última predicción.
            </p>
          ) : (
            <div>
              {dashboard.estudiantesRiesgo.map((student, index) => (
                <div
                  key={student.id}
                  className="flex justify-between items-center gap-3 py-3"
                  style={{
                    borderBottom: index < dashboard.estudiantesRiesgo.length - 1
                      ? '1px solid var(--ios-separator-2)'
                      : 'none',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0"
                      style={{ backgroundColor: 'var(--ios-surface-2)', color: 'var(--ios-secondary)' }}
                    >
                      {(student.name || '').split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate" style={{ color: 'var(--ios-label)' }}>
                        {student.name}
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                        {student.info}
                      </div>
                    </div>
                  </div>
                  <span className={riskBadgeClass[student.risk] || 'ios-badge ios-badge-warning'}>
                    {student.risk}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DirectorDashboard;
