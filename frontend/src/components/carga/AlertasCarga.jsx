import { AlertTriangle, Info } from 'lucide-react';
import { NIVELES_ALERTA, tinte } from '../../utils/cargaHoraria';

// Alertas de carga horaria (nunca bloquean: solo informan)
export default function AlertasCarga({ alertas = [], conDocente = false }) {
  if (!alertas.length) return null;
  return (
    <ul className="space-y-1.5" aria-live="polite">
      {alertas.map((a, i) => {
        const { color } = NIVELES_ALERTA[a.nivel] || NIVELES_ALERTA.aviso;
        const Icono = a.nivel === 'info' ? Info : AlertTriangle;
        return (
          <li key={`${a.tipo}-${i}`} className="flex items-start gap-2 p-2.5 rounded-xl text-[11.5px] font-semibold"
            style={{ color, backgroundColor: tinte(color, 10) }}>
            <Icono size={14} className="flex-shrink-0 mt-0.5" />
            <span>{conDocente && a.docente ? <><strong>Prof. {a.docente}:</strong> </> : null}{a.mensaje}</span>
          </li>
        );
      })}
    </ul>
  );
}
