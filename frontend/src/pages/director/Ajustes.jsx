import { useSearchParams } from 'react-router-dom';
import { CalendarRange, Clock3, History, Settings, UserCircle } from 'lucide-react';
import GestionTrimestres from '../../components/ajustes/GestionTrimestres';
import CargaHorariaAjustes from '../../components/ajustes/CargaHorariaAjustes';
import Auditoria from './Auditoria';
import MiPerfil from '../shared/MiPerfil';

// Ajustes del Director: reúne la configuración institucional. La auditoría es el
// mismo módulo de siempre (no se duplica); solo cambió de lugar en el menú.
const SECCIONES = [
  { id: 'perfil', label: 'Mi perfil', icon: UserCircle, componente: MiPerfil },
  { id: 'trimestres', label: 'Trimestres', icon: CalendarRange, componente: GestionTrimestres },
  { id: 'carga', label: 'Carga horaria', icon: Clock3, componente: CargaHorariaAjustes },
  { id: 'auditoria', label: 'Auditoría', icon: History, componente: Auditoria },
];

export default function Ajustes() {
  const [params, setParams] = useSearchParams();
  const actual = SECCIONES.find((s) => s.id === params.get('seccion')) || SECCIONES[0];
  const Componente = actual.componente;

  return (
    <div className="space-y-5">
      <div className="ios-card p-2 flex flex-wrap items-center gap-1">
        <span className="hidden sm:flex items-center gap-2 px-3 text-[13px] font-extrabold" style={{ color: 'var(--ios-label)' }}>
          <Settings size={16} /> Ajustes
        </span>
        {SECCIONES.map((s) => {
          const Icono = s.icon;
          const elegida = s.id === actual.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setParams({ seccion: s.id })}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-bold transition-all"
              style={elegida
                ? { backgroundColor: 'var(--ios-active-bg)', color: 'var(--ios-active-text)', boxShadow: 'var(--ios-active-shadow)' }
                : { color: 'var(--ios-secondary)' }}
              aria-current={elegida ? 'page' : undefined}
            >
              <Icono size={15} /> {s.label}
            </button>
          );
        })}
      </div>
      <Componente />
    </div>
  );
}
