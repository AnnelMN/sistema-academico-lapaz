import { useEffect, useState } from 'react';
import { MonitorSmartphone, Trash2, Loader2 } from 'lucide-react';
import authService from '../../services/auth.service';

// Dispositivos de confianza de la cuenta: navegadores en los que no se pide el
// código de 6 dígitos durante 15 días. Solo Director, Administrativo y Docente
// (el servidor lo valida; para el Estudiante no se muestra nada).
const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

export default function DispositivosConfianza({ email }) {
  const [estado, setEstado] = useState({ cargando: true, disponible: false, dias: 15, lista: [] });
  const [error, setError] = useState('');
  const [quitando, setQuitando] = useState(null); // id | 'todos'

  const aplicar = (r) => setEstado({ cargando: false, disponible: r.disponible, dias: r.dias, lista: r.dispositivos || [] });
  const aplicarError = (e) => {
    setEstado((s) => ({ ...s, cargando: false, disponible: true }));
    setError(e.response?.data?.error || 'No se pudieron cargar los dispositivos de confianza');
  };
  const cargar = () => authService.listarDispositivos().then(aplicar, aplicarError);

  useEffect(() => {
    let vigente = true;
    authService.listarDispositivos().then((r) => vigente && aplicar(r), (e) => vigente && aplicarError(e));
    return () => { vigente = false; };
  }, []);

  const quitar = async (id) => {
    setError('');
    setQuitando(id ?? 'todos');
    try {
      if (id) await authService.quitarDispositivo(id);
      else await authService.quitarDispositivos(email);
      await cargar();
    } catch (e) {
      setError(e.response?.data?.error || 'No se pudo quitar el dispositivo');
    } finally {
      setQuitando(null);
    }
  };

  if (estado.cargando || !estado.disponible) return null;

  return (
    <div className="mt-6 pt-5" style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
          <MonitorSmartphone size={16} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Dispositivos de confianza</div>
          <p className="text-[12px] mt-0.5 leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>
            Al escribir el código puedes marcar «Confiar en este dispositivo»: en ese navegador no se pedirá el código durante {estado.dias} días.
            Quita los que ya no uses.
          </p>

          {estado.lista.length === 0 ? (
            <p className="text-[12px] mt-3" style={{ color: 'var(--ios-tertiary)' }}>No tienes dispositivos de confianza.</p>
          ) : (
            <ul className="mt-3 rounded-xl overflow-hidden" style={{ border: '1px solid var(--ios-separator)' }}>
              {estado.lista.map((d, i) => (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2.5" style={{ borderTop: i ? '1px solid var(--ios-separator)' : 'none' }}>
                  <div className="flex-1 min-w-0">
                    <div className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--ios-label)' }}>{d.nombre || 'Navegador'}</div>
                    <div className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                      Desde {fecha(d.creadoEn)} · vence {fecha(d.expiraEn)}{d.ultimoUsoEn ? ` · último ingreso ${fecha(d.ultimoUsoEn)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => quitar(d.id)}
                    disabled={Boolean(quitando)}
                    className="p-1.5 rounded-lg disabled:opacity-40"
                    style={{ color: 'var(--ios-red)' }}
                    title="Dejar de confiar en este dispositivo"
                    aria-label={`Dejar de confiar en ${d.nombre || 'este dispositivo'}`}
                  >
                    {quitando === d.id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {estado.lista.length > 1 && (
            <button
              type="button"
              onClick={() => quitar(null)}
              disabled={Boolean(quitando)}
              className="mt-3 text-[12px] font-bold px-4 py-2 rounded-xl flex items-center gap-2 disabled:opacity-50"
              style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}
            >
              {quitando === 'todos' && <Loader2 size={13} className="animate-spin" />} Quitar todos
            </button>
          )}

          {error && <p className="text-[12px] mt-2 font-medium" style={{ color: 'var(--ios-red)' }}>{error}</p>}
        </div>
      </div>
    </div>
  );
}
