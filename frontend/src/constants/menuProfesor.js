// Menú lateral del docente (mismas opciones en todas sus pantallas)
export const MENU_PROFESOR = [
  {
    title: 'Mi Panel',
    items: [
      { label: 'Dashboard',       path: '/profesor', exact: true },
      { label: 'Registrar notas', path: '/profesor/notas' },
      { label: 'Asistencia',      path: '/profesor/asistencia' },
    ],
  },
  {
    title: 'Consultas',
    items: [
      { label: 'Predicción IA',   path: '/profesor/predicciones' },
      { label: 'Mi horario',      path: '/profesor/horario' },
      { label: 'Reportes',        path: '/profesor/reportes' },
    ],
  },
  {
    title: 'Cuenta',
    items: [
      { label: 'Ajustes',         path: '/profesor/ajustes' },
    ],
  },
];
