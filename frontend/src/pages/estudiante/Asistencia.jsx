import { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle, CalendarCheck, Loader2, XCircle, BookOpen } from 'lucide-react';
import estudianteService from '../../services/estudiante.service';
import Anillo from '../../components/panel/Anillo';
import { ESTADOS_ASISTENCIA, LIMITE_FALTAS } from '../../constants/estadosAsistencia';

const LIMITE_ASISTENCIA_BAJA = 80;
const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const colorDe = (item) => (item.faltas > LIMITE_FALTAS
  ? 'var(--ios-red)'
  : item.porcentaje < LIMITE_ASISTENCIA_BAJA ? 'var(--ios-orange)' : 'var(--ios-green)');

const Asistencia = () => {
  const [asistencia, setAsistencia] = useState([]);
  const [loading, setLoading]       = useState(true);

  useEffect(() => {
    const cargarAsistencia = async () => {
      try {
        setAsistencia(await estudianteService.getMiAsistencia());
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    cargarAsistencia();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando tu asistencia...</p>
      </div>
    );
  }

  const asistenciaGlobal = asistencia.length > 0
    ? Math.round(asistencia.reduce((acc, curr) => acc + curr.porcentaje, 0) / asistencia.length)
    : null;
  const materiasRiesgo = asistencia.filter(a => a.faltas > LIMITE_FALTAS).length;
  const totalClases = asistencia.reduce((acc, a) => acc + a.total, 0);
  const totalFaltas = asistencia.reduce((acc, a) => acc + a.faltas, 0);

  const colorGlobal = asistenciaGlobal !== null && asistenciaGlobal < LIMITE_ASISTENCIA_BAJA ? 'var(--ios-orange)' : 'var(--ios-green)';

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card p-5">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--ios-green-light)', color: 'var(--ios-green)' }}>
            <CalendarCheck size={20} />
          </span>
          <div>
            <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Mi asistencia</h2>
            <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
              Asistencia acumulada de la gestión, materia por materia
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mt-4 text-[11px] font-bold">
          {Object.values(ESTADOS_ASISTENCIA).map(({ codigo, nombre, color }) => (
            <span key={codigo} className="px-2 py-0.5 rounded-md" style={{ color, backgroundColor: tinte(color) }}>
              {codigo} · {nombre}
            </span>
          ))}
          <span className="font-semibold ml-1" style={{ color: 'var(--ios-secondary)' }}>
            · licencia y atraso cuentan como asistencia; solo la falta resta
          </span>
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="ios-card p-5 flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--ios-secondary)' }}>
              Asistencia global
            </div>
            <div className="text-[30px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>
              {asistenciaGlobal === null ? '—' : `${asistenciaGlobal}%`}
            </div>
            <div className="text-[11px] mt-2" style={{ color: 'var(--ios-tertiary)' }}>
              {asistenciaGlobal === null ? 'Aún sin registros' : 'Promedio de tus materias'}
            </div>
          </div>
          {asistenciaGlobal !== null && <Anillo valor={asistenciaGlobal} color={colorGlobal} />}
        </div>

        <div className="ios-card p-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
              <XCircle size={17} />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>Faltas</span>
          </div>
          <div className="text-[30px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{totalFaltas}</div>
          <div className="text-[11px] mt-2" style={{ color: 'var(--ios-tertiary)' }}>En {totalClases} clase{totalClases === 1 ? '' : 's'} registrada{totalClases === 1 ? '' : 's'}</div>
        </div>

        <div className="ios-card p-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={materiasRiesgo > 0
                ? { color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }
                : { color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
              {materiasRiesgo > 0 ? <AlertTriangle size={17} /> : <CheckCircle size={17} />}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>Alertas de faltas</span>
          </div>
          <div className="text-[30px] font-extrabold leading-none" style={{ color: materiasRiesgo > 0 ? 'var(--ios-red)' : 'var(--ios-label)' }}>
            {materiasRiesgo} <span className="text-[15px] font-bold">{materiasRiesgo === 1 ? 'materia' : 'materias'}</span>
          </div>
          <div className="text-[11px] mt-2" style={{ color: 'var(--ios-tertiary)' }}>Con más de {LIMITE_FALTAS} faltas</div>
        </div>
      </div>

      {/* Detalle por materia */}
      <div>
        <h3 className="text-[15px] font-bold mb-3" style={{ color: 'var(--ios-label)' }}>Detalle por materia</h3>
        {asistencia.length === 0 ? (
          <div className="ios-card p-8 text-center">
            <CalendarCheck size={28} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
            <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Aún no hay registros de asistencia.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {asistencia.map((item) => {
              const enRiesgo = item.faltas > LIMITE_FALTAS;
              const color = colorDe(item);
              return (
                <div key={item.materia} className="ios-card p-5" style={enRiesgo ? { boxShadow: `inset 0 0 0 1.5px ${color}` } : undefined}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                        style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                        <BookOpen size={15} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold leading-snug" style={{ color: 'var(--ios-label)' }}>{item.materia}</div>
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                          {item.total} clase{item.total === 1 ? '' : 's'} registrada{item.total === 1 ? '' : 's'}
                        </div>
                      </div>
                    </div>
                    <div className="text-[20px] font-extrabold tabular-nums" style={{ color }}>{item.porcentaje}%</div>
                  </div>

                  <div className="h-2 w-full rounded-full overflow-hidden mt-4" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${item.porcentaje}%`, backgroundColor: color }} />
                  </div>

                  <div className="flex items-center justify-between mt-3 text-[11px] font-semibold">
                    <span style={{ color: item.faltas ? 'var(--ios-red)' : 'var(--ios-secondary)' }}>
                      {item.faltas} falta{item.faltas === 1 ? '' : 's'}
                    </span>
                    {enRiesgo && (
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded-md" style={{ color: 'var(--ios-red)', backgroundColor: tinte('var(--ios-red)') }}>
                        <AlertTriangle size={11} /> Supera el límite
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
};

export default Asistencia;
