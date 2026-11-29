import { Outlet } from 'react-router-dom';
import SidebarLayout from '../../components/layout/SidebarLayout';

const menuGroups = [
  {
    title: 'Mi Portal',
    items: [
      { label: 'Inicio',        path: '/estudiante',            exact: true },
      { label: 'Mis notas',     path: '/estudiante/notas' },
      { label: 'Mi horario',    path: '/estudiante/horario' },
      { label: 'Mi asistencia', path: '/estudiante/asistencia' },
      { label: 'Mi código QR',  path: '/estudiante/qr' },
      { label: 'Mi predicción', path: '/estudiante/prediccion' },
    ]
  },
  {
    title: 'Cuenta',
    items: [
      { label: 'Ajustes',       path: '/estudiante/ajustes' },
    ]
  }
];

const EstudianteLayout = () => (
  <SidebarLayout
    menuGroups={menuGroups}
    headerTitle="Mi portal"
    headerSubtitle='Unidad Educativa La Paz "A"'
  >
    <Outlet />
  </SidebarLayout>
);

export default EstudianteLayout;
