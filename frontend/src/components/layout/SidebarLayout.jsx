import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LogOut, ShieldCheck, Menu, X,
  LayoutDashboard, Clock, CalendarCheck, BookOpen, BrainCircuit, FileBarChart,
  Users, Bell, QrCode, School, Library, Circle, History, Settings,
} from 'lucide-react';
import ThemeToggle from '../ThemeToggle';
import escudo from '../../assets/escudo.png';

// Ícono de cada opción del menú según la última parte de su ruta.
// Así todos los roles muestran íconos sin repetir la lista en cada página.
const iconosPorRuta = {
  notas: BookOpen,
  asistencia: CalendarCheck,
  horario: Clock,
  horarios: Clock,
  predicciones: BrainCircuit,
  prediccion: BrainCircuit,
  reportes: FileBarChart,
  usuarios: Users,
  notificaciones: Bell,
  qr: QrCode,
  cursos: School,
  materias: Library,
  auditoria: History,
  ajustes: Settings,
};

const iconoDe = (item) => {
  if (item.icon) return item.icon;
  const partes = item.path.split('/').filter(Boolean);
  if (partes.length <= 1) return LayoutDashboard; // inicio del rol (/director, /profesor…)
  return iconosPorRuta[partes[partes.length - 1]] || Circle;
};

const SidebarLayout = ({
  children,
  menuGroups,
  headerTitle,
  headerSubtitle,
  headerRightContent
}) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuAbierto, setMenuAbierto] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const today = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });

  const cerrarMenu = () => setMenuAbierto(false);

  return (
    <div className="flex h-screen overflow-hidden font-sans p-3 sm:p-4 gap-4 print:block print:h-auto print:overflow-visible print:p-0" style={{ backgroundColor: 'var(--ios-bg)' }}>

      {/* Fondo oscuro detrás del menú en celular */}
      {menuAbierto && (
        <div
          className="fixed inset-0 z-40 md:hidden print:hidden"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          onClick={cerrarMenu}
          aria-hidden="true"
        />
      )}

      {/* ── Sidebar ─────────────────────────────────────────── */}
      <aside
        className={`w-[240px] flex flex-col flex-shrink-0 rounded-3xl overflow-hidden transition-transform duration-300 print:hidden
          fixed inset-y-3 left-3 z-50 md:static md:z-auto md:translate-x-0
          ${menuAbierto ? 'translate-x-0' : '-translate-x-[120%]'}`}
        style={{
          backgroundColor: 'var(--ios-surface)',
          boxShadow: 'var(--soft-shadow-flat)',
          border: '1px solid rgba(255, 255, 255, 0.7)'
        }}
      >
        {/* Escudo / Institución */}
        <div className="px-5 pt-5 pb-4">
          <div className="flex items-center gap-3">
            <img
              src={escudo}
              alt='Escudo de la U.E. La Paz "A"'
              className="h-12 w-auto flex-shrink-0 object-contain"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-extrabold leading-tight tracking-tight" style={{ color: 'var(--ios-label)' }}>
                U.E. La Paz &quot;A&quot;
              </div>
              <div className="text-[10px] font-semibold mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                Gestión Académica
              </div>
            </div>
            <button
              type="button"
              onClick={cerrarMenu}
              className="md:hidden p-1.5 rounded-lg"
              style={{ color: 'var(--ios-secondary)' }}
              aria-label="Cerrar menú"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Franja tricolor (cinta de la bandera del escudo) */}
        <div className="flex h-[3px] mx-5 rounded-full overflow-hidden" aria-hidden="true">
          <span className="flex-1" style={{ backgroundColor: '#D52B1E' }} />
          <span className="flex-1" style={{ backgroundColor: '#F9E300' }} />
          <span className="flex-1" style={{ backgroundColor: '#007934' }} />
        </div>

        {/* Navegación */}
        <nav className="flex-1 overflow-y-auto px-3.5 py-4">
          {menuGroups.map((group, groupIndex) => (
            <div key={groupIndex} className="mb-5">
              <h3
                className="px-3 text-[10px] font-bold uppercase tracking-[1.3px] mb-2"
                style={{ color: 'var(--ios-tertiary)' }}
              >
                {group.title}
              </h3>
              <ul className="space-y-1">
                {group.items.map((item, itemIndex) => {
                  const Icono = iconoDe(item);
                  return (
                    <li key={itemIndex}>
                      <NavLink
                        to={item.path}
                        end={item.exact}
                        onClick={cerrarMenu}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2.5 rounded-2xl text-[13px] font-semibold transition-all duration-200 ${
                            isActive ? 'shadow-md' : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/40'
                          }`
                        }
                        style={({ isActive }) => isActive
                          ? {
                              backgroundColor: 'var(--ios-active-bg)',
                              color: 'var(--ios-active-text)',
                              boxShadow: 'var(--ios-active-shadow)'
                            }
                          : { color: 'var(--ios-secondary)' }
                        }
                      >
                        <Icono size={17} strokeWidth={2} className="flex-shrink-0" />
                        {item.label}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Usuario + cerrar sesión */}
        <div className="px-4 pb-4 pt-3 border-t" style={{ borderColor: 'var(--ios-separator-2)' }}>
          <div className="flex items-center gap-2.5 p-2 rounded-2xl mb-2" style={{ backgroundColor: 'var(--ios-surface-2)' }}>
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[11px] text-white flex-shrink-0 shadow-sm"
              style={{ background: 'linear-gradient(135deg, var(--ios-blue), var(--ios-blue-dark))' }}
            >
              {getInitials(user?.nombre)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>
                {user?.nombre || 'Usuario'}
              </div>
              <div className="text-[10px] font-semibold truncate" style={{ color: 'var(--ios-secondary)' }}>
                {user?.rol}
              </div>
            </div>
          </div>

          <div className="px-2 py-1 text-[10px] capitalize font-medium mb-1" style={{ color: 'var(--ios-tertiary)' }}>
            {today}
          </div>

          <NavLink
            to="/2fa-setup"
            onClick={cerrarMenu}
            className="flex items-center justify-center gap-2 w-full px-3 py-2 mb-2 rounded-xl text-[12px] font-bold transition-all active:scale-95"
            style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
          >
            <ShieldCheck size={14} />
            Seguridad 2FA
          </NavLink>

          <button
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl text-[12px] font-bold transition-all active:scale-95 cursor-pointer"
            style={{ color: 'var(--ios-secondary)' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--ios-red)'; e.currentTarget.style.backgroundColor = 'var(--ios-red-light)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--ios-secondary)'; e.currentTarget.style.backgroundColor = 'transparent'; }}
          >
            <LogOut size={14} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* ── Contenido principal ────────────────────────────────── */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden rounded-3xl print:block print:overflow-visible print:rounded-none" style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--soft-shadow-flat)', border: '1px solid rgba(255, 255, 255, 0.7)' }}>

        {/* Encabezado superior (computadora) */}
        <header
          className="px-6 py-4 flex justify-between items-center gap-4 flex-shrink-0 border-b hidden md:flex print:hidden"
          style={{
            backgroundColor: 'var(--ios-surface)',
            borderColor: 'var(--ios-separator-2)',
          }}
        >
          <div className="min-w-0">
            <h1 className="text-[18px] font-extrabold tracking-tight" style={{ color: 'var(--ios-label)' }}>
              {headerTitle}
            </h1>
            {headerSubtitle && (
              <p className="text-[12px] font-medium mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                {headerSubtitle}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            {headerRightContent}
            <ThemeToggle showLabel={true} />
          </div>
        </header>

        {/* Área con desplazamiento */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 print:overflow-visible print:p-0" style={{ backgroundColor: 'var(--ios-bg)' }}>
          {/* Encabezado en celular */}
          <div className="md:hidden mb-5 flex items-center gap-3 print:hidden">
            <button
              type="button"
              onClick={() => setMenuAbierto(true)}
              className="p-2 rounded-xl flex-shrink-0"
              style={{ backgroundColor: 'var(--ios-surface)', color: 'var(--ios-label)', boxShadow: 'var(--ios-shadow)' }}
              aria-label="Abrir menú"
            >
              <Menu size={20} />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-[17px] font-extrabold truncate" style={{ color: 'var(--ios-label)' }}>{headerTitle}</h1>
              {headerSubtitle && (
                <p className="text-[12px] font-medium truncate" style={{ color: 'var(--ios-secondary)' }}>{headerSubtitle}</p>
              )}
            </div>
            <ThemeToggle showLabel={false} />
          </div>
          {children}
        </div>
      </main>

    </div>
  );
};

export default SidebarLayout;
