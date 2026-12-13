import { BookOpenCheck } from 'lucide-react';
import { ESTADOS_ASIGNACION, tinte } from '../../utils/cargaHoraria';
import Desplegable from '../ui/Desplegable';

// Carga curricular de un curso: por materia, períodos por semana requeridos
// (para ESTE paralelo), programados y pendientes. Datos de horarioDeCurso.
// Sección desplegable, cerrada por defecto (el resumen y los pendientes se ven aun cerrada).
export default function PendientesCurso({ filas, nombreCurso }) {
  if (!Array.isArray(filas) || !filas.length) return null;
  const pendientes = filas.filter((f) => f.estado === 'PENDIENTE');
  const totalPend = pendientes.reduce((s, f) => s + f.pendientes, 0);
  const requeridos = filas.reduce((s, f) => s + (f.requeridos ?? 0), 0);
  const programados = filas.reduce((s, f) => s + f.programados, 0);

  return (
    <Desplegable
      icono={BookOpenCheck}
      titulo={`Carga curricular de ${nombreCurso}`}
      resumen={`Períodos por semana que debe recibir este paralelo en cada materia. ${programados} de ${requeridos} programados.`}
      extra={(
        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full flex-shrink-0 whitespace-nowrap"
          style={totalPend ? { color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') } : { color: 'var(--ios-green)', backgroundColor: tinte('var(--ios-green)') }}>
          {totalPend ? `${totalPend} pendiente(s)` : 'Sin pendientes'}
        </span>
      )}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 pt-3">
        {filas.map((f) => {
          const e = ESTADOS_ASIGNACION[f.estado] || ESTADOS_ASIGNACION.SIN_CURRICULAR;
          const pct = f.requeridos ? Math.min(100, (f.programados / f.requeridos) * 100) : 0;
          return (
            <div key={f.materia.id} className="p-3 rounded-2xl space-y-1.5" style={{ backgroundColor: 'var(--ios-bg)' }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>{f.materia.nombre}</span>
                <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full flex-shrink-0" style={{ color: e.color, backgroundColor: tinte(e.color) }}>
                  {f.estado === 'PENDIENTE' ? `faltan ${f.pendientes}` : f.estado === 'EXCEDE' ? `+${-f.pendientes} de más` : e.texto}
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-surface)' }} aria-hidden="true">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: e.color }} />
              </div>
              <div className="text-[10.5px]" style={{ color: 'var(--ios-secondary)' }}>
                {f.programados} de {f.requeridos ?? '—'} per./sem{f.valorBase ? ' (valor base de Materias)' : ''}
                {f.docente ? ` · Prof. ${f.docente.nombre}` : ' · sin docente'}
              </div>
            </div>
          );
        })}
      </div>
    </Desplegable>
  );
}
