import { useEffect, useState } from 'react';
import { Clock3, Loader2 } from 'lucide-react';
import perfilService from '../../services/perfil.service';
import BarraCarga from './BarraCarga';
import AlertasCarga from './AlertasCarga';
import { ESTADOS_ASIGNACION, tinte } from '../../utils/cargaHoraria';

// Carga horaria del propio docente (Mi horario y Mi perfil). Solo lectura.
export default function ResumenCargaDocente({ detalle = true }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    perfilService.miCargaHoraria()
      .then((d) => { if (vigente) setR(d); })
      .catch((e) => { if (vigente) setError(e.response?.data?.error || 'No se pudo cargar tu carga horaria'); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, []);

  return (
    <section className="ios-card p-5 space-y-4" aria-labelledby="titulo-mi-carga">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
          <Clock3 size={19} />
        </span>
        <div>
          <h3 id="titulo-mi-carga" className="text-[15px] font-extrabold" style={{ color: 'var(--ios-label)' }}>Mi carga horaria {r ? `· ${r.gestion}` : ''}</h3>
          <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
            1 período = 1 hora pedagógica · mes de {r?.parametros?.semanasPorMes ?? 4} semanas (lunes a viernes)
          </p>
        </div>
      </div>

      {cargando && <div className="flex justify-center py-4"><Loader2 size={22} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>}
      {error && <p className="text-[12px] font-semibold" style={{ color: 'var(--ios-red)' }}>{error}</p>}

      {r && (
        <>
          <BarraCarga r={r} />
          {r.designaciones.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {r.designaciones.map((d) => (
                <span key={d.id} className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}>
                  {d.tipoTexto}: {d.horasMes} h/mes
                </span>
              ))}
            </div>
          )}
          <AlertasCarga alertas={r.alertas} />

          {detalle && Array.isArray(r.asignaciones) && r.asignaciones.length > 0 && (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-[12px]">
                <caption className="sr-only">Períodos por semana de cada asignación frente a su carga curricular</caption>
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-left" style={{ color: 'var(--ios-secondary)' }}>
                    <th className="px-2 py-1.5 font-bold">Curso</th>
                    <th className="px-2 py-1.5 font-bold">Materia</th>
                    <th className="px-2 py-1.5 font-bold text-right">Programados</th>
                    <th className="px-2 py-1.5 font-bold text-right">Curricular</th>
                    <th className="px-2 py-1.5 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {r.asignaciones.map((a) => {
                    const e = ESTADOS_ASIGNACION[a.estado] || ESTADOS_ASIGNACION.SIN_CURRICULAR;
                    return (
                      <tr key={a.asignacionId} style={{ borderTop: '1px solid var(--ios-separator)' }}>
                        <td className="px-2 py-1.5 font-bold" style={{ color: 'var(--ios-label)' }}>{a.curso.nivel}° {a.curso.paralelo}</td>
                        <td className="px-2 py-1.5" style={{ color: 'var(--ios-label)' }}>{a.materia.nombre}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{a.programados}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{a.requeridos ?? '—'}</td>
                        <td className="px-2 py-1.5">
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full" style={{ color: e.color, backgroundColor: tinte(e.color) }}>
                            {a.estado === 'PENDIENTE' ? `faltan ${a.pendientes}` : a.estado === 'EXCEDE' ? `+${-a.pendientes}` : e.texto}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
