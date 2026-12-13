import { useSearchParams } from 'react-router-dom';
import { Clock3, GraduationCap, History, Settings, UserCircle } from 'lucide-react';
import GestionesAcademicas from '../../components/ajustes/GestionesAcademicas';
import CargaHorariaAjustes from '../../components/ajustes/CargaHorariaAjustes';
import Auditoria from './Auditoria';
import MiPerfil from '../shared/MiPerfil';

// Ajustes del Director: reúne la configuración institucional. La auditoría es el
// mismo módulo de siempre (no se duplica); solo cambió de lugar en el menú.
// Los Trimestres están DENTRO de Gestiones académicas (cada gestión tiene los suyos).
const SECCIONES = [
  { id: 'perfil', label: 'Mi perfil', icon: UserCircle, componente: MiPerfil },
  { id: 'gestiones', label: 'Gestiones académicas', icon: GraduationCap, componente: GestionesAcademicas },
  { id: 'carga', label: 'Carga horaria', icon: Clock3, componente: CargaHorariaAjustes },
  { id: 'auditoria', label: 'Auditoría', icon: History, componente: Auditoria },
];

export default function Ajustes() {
  const [params, setParams] = useSearchParams();
  // Enlaces antiguos a «Trimestres» abren Gestiones académicas
  const pedida = params.get('seccion') === 'trimestres' ? 'gestiones' : params.get('seccion');
  const actual = SECCIONES.find((s) => s.id === pedida) || SECCIONES[0];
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
