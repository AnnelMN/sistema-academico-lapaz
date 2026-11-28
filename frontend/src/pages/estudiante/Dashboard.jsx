import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import estudianteService from '../../services/estudiante.service';
import {
  BookOpen, AlertTriangle, CheckCircle, Info, Loader2, TrendingUp, GraduationCap,
  CalendarCheck, BrainCircuit, QrCode, Clock, ArrowRight,
} from 'lucide-react';
import PrediccionNoDisponible from '../../components/PrediccionNoDisponible';
import BienvenidaPanel from '../../components/panel/BienvenidaPanel';
import Anillo from '../../components/panel/Anillo';
import { prediccionNoDisponible } from '../../constants/ia';

const LIMITE_ASISTENCIA_BAJA = 80;

const Kpi = ({ icon: Icono, etiqueta, valor, detalle, color, fondo, anillo }) => (
  <div className="ios-card p-5 flex items-center gap-3">
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2 mb-3">
        <span className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: fondo, color }}>
          <Icono size={17} />
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: 'var(--ios-secondary)' }}>
          {etiqueta}
        </span>
      </div>
      <div className="text-[26px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>{valor}</div>
      {detalle && <div className="text-[11px] font-medium mt-1.5" style={{ color: 'var(--ios-tertiary)' }}>{detalle}</div>}
    </div>
    {anillo !== undefined && anillo !== null && <Anillo valor={anillo} color={color} tamano={52} />}
  </div>
);

const accesos = [
  { to: '/estudiante/horario', icon: Clock, titulo: 'Mi horario' },
  { to: '/estudiante/asistencia', icon: CalendarCheck, titulo: 'Mi asistencia' },
  { to: '/estudiante/qr', icon: QrCode, titulo: 'Mi código QR' },
];

const EstudianteDashboard = () => {
  const { user } = useAuth();

  const [notas, setNotas]           = useState([]);
  const [trimestreNotas, setTrimestreNotas] = useState(null);
  const [periodo, setPeriodo]       = useState({ gestion: null, trimestreActivo: null });
  const [asistencia, setAsistencia] = useState([]);
  const [prediccion, setPrediccion] = useState(null);
  const [horario, setHorario]       = useState([]);
  const [loading, setLoading]       = useState(true);

  useEffect(() => {
    const cargarDashboard = async () => {
      try {
        const [notasData, asistenciaData, prediccionData, horarioData] = await Promise.all([
          estudianteService.getMisNotas(), // trimestre activo
          estudianteService.getMiAsistencia(),
          estudianteService.getMiPrediccion(),
          estudianteService.getMiHorario()
        ]);
        // Solo las materias que ya tienen nota en el trimestre
        setNotas((notasData?.materias || [])
          .filter((m) => m.nota)
          .map((m) => ({ id: m.materiaProgramadaId, materia: m.materia, total: m.nota.total, aprobado: m.nota.aprobado })));
        setTrimestreNotas(notasData?.trimestre ?? null);
        setPeriodo({ gestion: notasData?.gestion ?? null, trimestreActivo: notasData?.trimestreActivo ?? null });
        setAsistencia(asistenciaData);
        setPrediccion(prediccionData);
        setHorario(horarioData);
      } catch (error) {
        console.error('Error cargando dashboard de estudiante:', error);
      } finally {
        setLoading(false);
      }
    };
    cargarDashboard();
  }, []);

  const calcularEstadoNota = (aprobado) => (aprobado
    ? { label: 'Aprobado', cls: 'ios-badge ios-badge-success' }
    : { label: 'Reprobado', cls: 'ios-badge ios-badge-danger' });

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>
          Cargando tu portal estudiantil...
        </p>
      </div>
    );
  }

  // Solo notas completas: una «Calificación pendiente» no se promedia ni aprueba
  const completas = notas.filter((n) => n.total !== null);
  const promedioGeneral = completas.length > 0
    ? Math.round(completas.reduce((acc, curr) => acc + curr.total, 0) / completas.length)
    : null;
  const materiasAprobadas = completas.filter(n => n.aprobado).length;
  const pendientes = notas.length - completas.length;
  const asistenciaGlobal  = asistencia.length > 0
    ? Math.round(asistencia.reduce((acc, curr) => acc + curr.porcentaje, 0) / asistencia.length)
    : null;

  // Nivel de riesgo (orientativo)
  const sinPrediccion = prediccionNoDisponible(prediccion);
  let riesgo = { label: 'Sin evaluar', color: 'var(--ios-secondary)', fondo: 'var(--ios-surface-2)' };
  if (sinPrediccion) {
    riesgo = { label: 'No disponible', color: 'var(--ios-secondary)', fondo: 'var(--ios-surface-2)' };
  } else if (prediccion?.nivelRiesgo === 'RIESGO_ALTO') {
    riesgo = { label: 'Riesgo alto', color: 'var(--ios-red)', fondo: 'var(--ios-red-light)' };
  } else if (prediccion?.nivelRiesgo === 'RIESGO_MEDIO') {
    riesgo = { label: 'Riesgo medio', color: 'var(--ios-orange)', fondo: 'var(--ios-orange-light)' };
  } else if (prediccion?.nivelRiesgo === 'SIN_RIESGO') {
    riesgo = { label: 'Sin riesgo', color: 'var(--ios-green)', fondo: 'var(--ios-green-light)' };
  }

  // Tarjeta de recomendación (IA)
  const renderAlertaIA = () => {
    if (sinPrediccion) {
      return <PrediccionNoDisponible compacto />;
    }
    if (!prediccion || prediccion.nivelRiesgo === 'SIN_EVALUAR') {
      return (
        <div className="p-3 rounded-xl text-[12px]" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)' }}>
          El modelo de IA aún no ha evaluado tu perfil.
        </div>
      );
    }
    const caja = (fondo, color, Icono, titulo, texto) => (
      <div className="p-4 rounded-2xl" style={{ backgroundColor: fondo }}>
        <div className="flex items-center gap-2 mb-1.5">
          <Icono size={15} style={{ color }} />
          <span className="text-[13px] font-bold" style={{ color }}>{titulo}</span>
        </div>
        <p className="text-[12px] leading-relaxed" style={{ color: 'var(--ios-label)' }}>{texto}</p>
      </div>
    );
    if (prediccion.nivelRiesgo === 'RIESGO_ALTO') {
      return caja('var(--ios-red-light)', 'var(--ios-red)', AlertTriangle, 'Riesgo Académico Alto', (
        <>
          Probabilidad de reprobación: <strong>{(prediccion.probabilidad * 100).toFixed(1)}%</strong>.
          Tu promedio de {prediccion.promedioNotas?.toFixed(1)} y asistencia de {prediccion.porcentajeAsistencia?.toFixed(1)}% activaron esta alerta. Contacta a tus profesores inmediatamente.
        </>
      ));
    }
    if (prediccion.nivelRiesgo === 'RIESGO_MEDIO') {
      return caja('var(--ios-orange-light)', 'var(--ios-orange)', AlertTriangle, 'Riesgo Académico Medio', (
        <>
          Probabilidad de reprobación: <strong>{(prediccion.probabilidad * 100).toFixed(1)}%</strong>.
          Estás en el límite. Mejora tu constancia y asistencia para evitar caer en riesgo alto.
        </>
      ));
    }
    return caja('var(--ios-green-light)', 'var(--ios-green)', CheckCircle, 'Sin Riesgo Detectado',
      '¡Excelente trabajo! Tus métricas actuales indican un rendimiento seguro. Continúa con este nivel de dedicación.');
  };

  const primerNombre = (user?.nombre || '').trim().split(/\s+/)[0];
  const etiquetas = [
    ...(periodo.gestion ? [`Gestión ${periodo.gestion}`] : []),
    periodo.trimestreActivo ? `Trimestre ${periodo.trimestreActivo} en curso` : 'Sin trimestre activo',
  ];

  return (
    <div className="space-y-5">
      <BienvenidaPanel nombre={primerNombre || 'Estudiante'} etiquetas={etiquetas} />

      {/* Indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi
          icon={TrendingUp} etiqueta="Promedio general"
          valor={promedioGeneral ?? '—'}
          detalle={promedioGeneral === null ? 'Aún sin notas completas' : `Trimestre ${trimestreNotas ?? '—'} · sobre 100`}
          color="var(--ios-blue)" fondo="var(--ios-blue-light)" anillo={promedioGeneral}
        />
        <Kpi
          icon={GraduationCap} etiqueta="Aprobadas"
          valor={completas.length ? `${materiasAprobadas} / ${completas.length}` : '—'}
          detalle={pendientes > 0 ? `${pendientes} calificación${pendientes === 1 ? '' : 'es'} pendiente${pendientes === 1 ? '' : 's'}` : 'Materias con nota completa'}
          color="var(--ios-green)" fondo="var(--ios-green-light)"
          anillo={completas.length ? (materiasAprobadas * 100) / completas.length : null}
        />
        <Kpi
          icon={CalendarCheck} etiqueta="Asistencia"
          valor={asistenciaGlobal === null ? '—' : `${asistenciaGlobal}%`}
          detalle={asistenciaGlobal === null
            ? 'Aún sin registros'
            : asistenciaGlobal < LIMITE_ASISTENCIA_BAJA ? 'Por debajo de lo esperado' : 'Muy bien, sigue así'}
          color={asistenciaGlobal !== null && asistenciaGlobal < LIMITE_ASISTENCIA_BAJA ? 'var(--ios-red)' : 'var(--ios-orange)'}
          fondo={asistenciaGlobal !== null && asistenciaGlobal < LIMITE_ASISTENCIA_BAJA ? 'var(--ios-red-light)' : 'var(--ios-orange-light)'}
          anillo={asistenciaGlobal}
        />
        <Kpi
          icon={BrainCircuit} etiqueta="Mi nivel de riesgo"
          valor={<span style={{ color: riesgo.color }} className="text-[20px]">{riesgo.label}</span>}
          detalle="Orientativo · predicción IA"
          color={riesgo.color} fondo={riesgo.fondo}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Notas del trimestre */}
        <div className="ios-card p-5 lg:col-span-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                <BookOpen size={15} />
              </span>
              <span className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>
                Mis notas · Trimestre {trimestreNotas ?? '—'}
              </span>
            </div>
            <Link to="/estudiante/notas" className="text-[12px] font-bold flex items-center gap-1" style={{ color: 'var(--ios-blue)' }}>
              Ver detalle <ArrowRight size={13} />
            </Link>
          </div>
          {notas.length === 0 ? (
            <div className="text-[13px] py-6 text-center" style={{ color: 'var(--ios-secondary)' }}>
              No hay notas registradas aún.
            </div>
          ) : (
            <div className="space-y-3">
              {notas.map((nota) => {
                const pendiente = nota.total === null;
                const estado = pendiente
                  ? { label: 'Calificación pendiente', cls: 'ios-badge ios-badge-neutral' }
                  : calcularEstadoNota(nota.aprobado);
                return (
                  <div key={nota.id} className="p-3 rounded-2xl" style={{ backgroundColor: 'var(--ios-bg)' }}>
                    <div className="flex justify-between items-center gap-3">
                      <span className="text-[13px] font-semibold min-w-0 truncate" style={{ color: 'var(--ios-label)' }}>
                        {nota.materia}
                      </span>
                      <div className="flex gap-2 items-center flex-shrink-0">
                        {!pendiente && (
                          <span className="text-[15px] font-extrabold" style={{ color: 'var(--ios-label)' }}>{nota.total}</span>
                        )}
                        <span className={estado.cls}>{estado.label}</span>
                      </div>
                    </div>
                    {!pendiente && (
                      <div className="w-full h-1.5 rounded-full overflow-hidden mt-2" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${nota.total}%`, backgroundColor: nota.aprobado ? 'var(--ios-green)' : 'var(--ios-red)' }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 space-y-4">
          {/* Recomendación */}
          <div className="ios-card p-5">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-7 h-7 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                <Info size={15} />
              </span>
              <span className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Recomendación del sistema</span>
            </div>
            {renderAlertaIA()}
            {!sinPrediccion && prediccion && prediccion.nivelRiesgo !== 'SIN_EVALUAR' && (
              <p className="text-[11px] mt-3" style={{ color: 'var(--ios-tertiary)' }}>
                Resultado orientativo: tus profesores y el director toman la decisión final.
              </p>
            )}
          </div>

          {/* Materias y accesos */}
          <div className="ios-card p-5">
            <div className="text-[14px] font-bold mb-1" style={{ color: 'var(--ios-label)' }}>Mis materias</div>
            <div className="text-[12px] mb-3" style={{ color: 'var(--ios-secondary)' }}>
              Tienes {horario.length} materia{horario.length === 1 ? '' : 's'} programada{horario.length === 1 ? '' : 's'}.
            </div>
            <div className="flex flex-wrap gap-1.5 mb-4">
              {horario.slice(0, 6).map(h => (
                <span key={h.id} className="ios-badge ios-badge-info">{h.materia?.nombre}</span>
              ))}
              {horario.length > 6 && (
                <span className="ios-badge ios-badge-neutral">+{horario.length - 6} más</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {accesos.map(({ to, icon: Icono, titulo }) => (
                <Link
                  key={to}
                  to={to}
                  className="flex flex-col items-center gap-1.5 p-3 rounded-2xl text-center transition-all active:scale-95"
                  style={{ backgroundColor: 'var(--ios-bg)' }}
                >
                  <Icono size={18} style={{ color: 'var(--ios-blue)' }} />
                  <span className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--ios-label)' }}>{titulo}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EstudianteDashboard;
