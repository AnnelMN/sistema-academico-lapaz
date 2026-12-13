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

  // Indicadores compactos: icono + valor + etiqueta en una sola fila
  const indicadores = [
    {
      clave: 'global', etiqueta: 'Asistencia global', icono: CalendarCheck,
      valor: asistenciaGlobal === null ? '—' : `${asistenciaGlobal}%`,
      detalle: asistenciaGlobal === null ? 'Aún sin registros' : 'Promedio de tus materias',
      color: colorGlobal, anillo: asistenciaGlobal,
    },
    {
      clave: 'faltas', etiqueta: 'Faltas', icono: XCircle, color: 'var(--ios-red)',
      valor: totalFaltas,
      detalle: `En ${totalClases} clase${totalClases === 1 ? '' : 's'} registrada${totalClases === 1 ? '' : 's'}`,
    },
    {
      clave: 'alertas', etiqueta: 'Alertas de faltas',
      icono: materiasRiesgo > 0 ? AlertTriangle : CheckCircle,
      color: materiasRiesgo > 0 ? 'var(--ios-red)' : 'var(--ios-green)',
      valor: <>{materiasRiesgo} <span className="text-[12px] font-bold">{materiasRiesgo === 1 ? 'materia' : 'materias'}</span></>,
      colorValor: materiasRiesgo > 0 ? 'var(--ios-red)' : undefined,
      detalle: `Con más de ${LIMITE_FALTAS} faltas`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Encabezado */}
      <div className="ios-card px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: 'var(--ios-green-light)', color: 'var(--ios-green)' }}>
              <CalendarCheck size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[16px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Mi asistencia</h2>
              <p className="text-[11.5px] font-medium mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                Asistencia acumulada de la gestión, materia por materia
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
            {Object.values(ESTADOS_ASISTENCIA).map(({ codigo, nombre, color }) => (
              <span key={codigo} className="px-2 py-0.5 rounded-md" style={{ color, backgroundColor: tinte(color) }}>
                {codigo} · {nombre}
              </span>
            ))}
          </div>
        </div>
        <p className="text-[11px] mt-2" style={{ color: 'var(--ios-tertiary)' }}>
          Licencia y atraso cuentan como asistencia; solo la falta resta.
        </p>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {indicadores.map(({ clave, etiqueta, icono: Icono, valor, colorValor, detalle, color, anillo }) => (
          <div key={clave} className="ios-card px-4 py-3 flex items-center gap-3">
            {anillo !== undefined && anillo !== null ? (
              <Anillo valor={anillo} color={color} tamano={40} />
            ) : (
              <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color, 14) }}>
                <Icono size={18} />
              </span>
            )}
            <div className="min-w-0">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider truncate" style={{ color: 'var(--ios-secondary)' }}>{etiqueta}</div>
              <div className="text-[22px] font-extrabold leading-tight tabular-nums" style={{ color: colorValor || 'var(--ios-label)' }}>{valor}</div>
              <div className="text-[10.5px] truncate" style={{ color: 'var(--ios-tertiary)' }}>{detalle}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Detalle por materia */}
      <div>
        <h3 className="text-[14px] font-bold mb-2.5" style={{ color: 'var(--ios-label)' }}>Detalle por materia</h3>
        {asistencia.length === 0 ? (
          <div className="ios-card p-6 text-center">
            <CalendarCheck size={24} className="mx-auto mb-2" style={{ color: 'var(--ios-tertiary)' }} />
            <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Aún no hay registros de asistencia.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {asistencia.map((item) => {
              const enRiesgo = item.faltas > LIMITE_FALTAS;
              const color = colorDe(item);
              return (
                <div key={item.materia} className="ios-card px-4 py-3" style={enRiesgo ? { boxShadow: `inset 0 0 0 1.5px ${color}` } : undefined}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                        <BookOpen size={13} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold leading-snug truncate" style={{ color: 'var(--ios-label)' }} title={item.materia}>{item.materia}</div>
                        <div className="text-[10.5px]" style={{ color: 'var(--ios-secondary)' }}>
                          {item.total} clase{item.total === 1 ? '' : 's'} registrada{item.total === 1 ? '' : 's'}
                        </div>
                      </div>
                    </div>
                    <div className="text-[17px] font-extrabold tabular-nums flex-shrink-0" style={{ color }}>{item.porcentaje}%</div>
                  </div>

                  <div className="h-1.5 w-full rounded-full overflow-hidden mt-2.5" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${item.porcentaje}%`, backgroundColor: color }} />
                  </div>

                  <div className="flex items-center justify-between mt-2 text-[10.5px] font-semibold">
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
