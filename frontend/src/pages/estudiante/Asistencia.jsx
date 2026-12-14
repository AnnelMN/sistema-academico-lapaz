import { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle, CheckCircle2, CalendarCheck, Loader2, XCircle } from 'lucide-react';
import estudianteService from '../../services/estudiante.service';
import Anillo from '../../components/panel/Anillo';
import { ESTADOS_ASISTENCIA, LIMITE_FALTAS } from '../../constants/estadosAsistencia';

const LIMITE_ASISTENCIA_BAJA = 80;
const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Estado de cada materia: MISMOS criterios de siempre (más de LIMITE_FALTAS faltas →
// supera el límite; menos de LIMITE_ASISTENCIA_BAJA % → asistencia baja). Solo cambia
// su representación: paleta institucional azul y blanco (.tabla-asistencia en index.css).
const estadoDe = (item) => {
  if (item.faltas > LIMITE_FALTAS) {
    return { texto: 'Supera el límite de faltas', icono: AlertTriangle, barra: 'var(--ta-suave)', color: 'var(--ta-marino)', destacado: true };
  }
  if (item.porcentaje < LIMITE_ASISTENCIA_BAJA) {
    return { texto: 'Asistencia baja', icono: AlertTriangle, barra: 'var(--ta-suave)', color: 'var(--ta-marino)', destacado: false };
  }
  return { texto: 'Asistencia regular', icono: CheckCircle2, barra: 'var(--ta-institucional)', color: 'var(--ta-institucional)', destacado: false };
};
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function EstadoAsistencia({ estado }) {
  const Icono = estado.icono;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold leading-tight"
      style={{ color: estado.color, ...(estado.destacado ? { backgroundColor: 'var(--ta-claro)', border: '1px solid var(--ta-borde)', padding: '2px 8px', borderRadius: 999 } : {}) }}>
      <Icono size={14} strokeWidth={2} className="flex-shrink-0" aria-hidden="true" />
      {estado.texto}
    </span>
  );
}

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

      {/* Detalle por materia: una sola tabla con la paleta institucional */}
      <section className="tabla-asistencia rounded-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--ta-fondo)', border: '1px solid var(--ta-borde)' }}
        aria-labelledby="titulo-asistencia-materia">
        <div className="px-4 py-3.5 sm:px-5" style={{ borderBottom: '1px solid var(--ta-borde)' }}>
          <h3 id="titulo-asistencia-materia" className="text-[14.5px] font-bold leading-tight" style={{ color: 'var(--ta-marino)' }}>Asistencia por materia</h3>
          <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--ta-texto-2)' }}>Seguimiento de asistencia académica</p>
        </div>

        {asistencia.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <CalendarCheck size={22} className="mx-auto mb-2" style={{ color: 'var(--ta-suave)' }} aria-hidden="true" />
            <p className="text-[13px]" style={{ color: 'var(--ta-texto-2)' }}>Aún no hay registros de asistencia.</p>
          </div>
        ) : (
          <table className="w-full table-fixed text-left">
            <caption className="sr-only">Asistencia por materia: asistencias, faltas, porcentaje y estado</caption>
            <colgroup>
              <col />
              <col className="w-[104px] sm:w-[180px]" />
              <col className="hidden sm:table-column w-[230px]" />
            </colgroup>
            <thead style={{ backgroundColor: 'var(--ta-claro)' }}>
              <tr className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ta-texto-2)' }}>
                <th scope="col" className="px-4 sm:px-5 py-2.5 font-semibold">Asignatura</th>
                <th scope="col" className="px-3 sm:px-4 py-2.5 font-semibold">Asistencia</th>
                <th scope="col" className="hidden sm:table-cell px-4 sm:px-5 py-2.5 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody>
              {asistencia.map((item) => {
                const estado = estadoDe(item);
                const asistencias = item.total - item.faltas;
                const ancho = Math.max(0, Math.min(100, item.porcentaje));
                return (
                  <tr key={item.materia} style={{ borderTop: '1px solid var(--ta-borde)' }}>
                    <td className="px-4 sm:px-5 py-3 align-middle">
                      <div className="text-[13px] font-semibold leading-snug break-words" style={{ color: 'var(--ta-marino)' }}>{item.materia}</div>
                      <div className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--ta-texto-2)' }}>
                        {plural(asistencias, 'asistencia', 'asistencias')} · {plural(item.faltas, 'falta', 'faltas')} · {plural(item.total, 'clase', 'clases')}
                      </div>
                      {/* En pantallas pequeñas el estado va bajo la asignatura (no se pierde la columna) */}
                      <div className="sm:hidden mt-1.5"><EstadoAsistencia estado={estado} /></div>
                    </td>
                    <td className="px-3 sm:px-4 py-3 align-middle">
                      <div className="text-[14px] font-bold tabular-nums leading-none" style={{ color: 'var(--ta-marino)' }}>{item.porcentaje}%</div>
                      <div className="h-1 w-full rounded-full overflow-hidden mt-2" style={{ backgroundColor: 'var(--ta-pista)' }}
                        role="progressbar" aria-valuenow={item.porcentaje} aria-valuemin={0} aria-valuemax={100} aria-label={`Asistencia en ${item.materia}`}>
                        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${ancho}%`, backgroundColor: estado.barra }} />
                      </div>
                    </td>
                    <td className="hidden sm:table-cell px-4 sm:px-5 py-3 align-middle"><EstadoAsistencia estado={estado} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
};

export default Asistencia;
