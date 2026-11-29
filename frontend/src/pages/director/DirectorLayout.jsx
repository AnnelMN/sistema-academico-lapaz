import { Outlet } from 'react-router-dom';
import SidebarLayout from '../../components/layout/SidebarLayout';

const menuGroups = [
  {
    title: 'General',
    items: [
      { label: 'Dashboard',     path: '/director',              exact: true },
      { label: 'Horarios',      path: '/director/horarios' },
      { label: 'Asistencia',    path: '/director/asistencia' },
      { label: 'Notas',         path: '/director/notas' },
      { label: 'Predicción IA', path: '/director/predicciones' },
      { label: 'Reportes',      path: '/director/reportes' },
    ]
  },
  {
    title: 'Administración',
    items: [
      { label: 'Usuarios',       path: '/director/usuarios' },
      { label: 'Notificaciones', path: '/director/notificaciones' },
      { label: 'Auditoría',      path: '/director/auditoria' },
    ]
  }
];

const DirectorLayout = () => (
  <SidebarLayout
    menuGroups={menuGroups}
    headerTitle="Panel del Director"
    headerSubtitle='Unidad Educativa La Paz "A"'
  >
    <Outlet />
  </SidebarLayout>
);

export default DirectorLayout;
