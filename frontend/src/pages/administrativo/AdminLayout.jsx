import { Outlet } from 'react-router-dom';
import SidebarLayout from '../../components/layout/SidebarLayout';

const menuGroups = [
  {
    title: 'General',
    items: [
      { label: 'Dashboard', path: '/administrativo', exact: true },
    ]
  },
  {
    title: 'Gestión',
    items: [
      { label: 'Cursos',   path: '/administrativo/cursos' },
      { label: 'Materias', path: '/administrativo/materias' },
      { label: 'Horarios', path: '/administrativo/horarios' },
    ]
  }
];

const AdminLayout = () => (
  <SidebarLayout
    menuGroups={menuGroups}
    headerTitle="Panel Administrativo"
    headerSubtitle='Unidad Educativa La Paz "A"'
  >
    <Outlet />
  </SidebarLayout>
);

export default AdminLayout;
