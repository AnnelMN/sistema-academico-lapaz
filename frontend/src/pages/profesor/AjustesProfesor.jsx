import SidebarLayout from '../../components/layout/SidebarLayout';
import { MENU_PROFESOR } from '../../constants/menuProfesor';
import MiPerfil from '../shared/MiPerfil';

// Ajustes del docente: su perfil, seguridad y sus cursos y materias asignadas
export default function AjustesProfesor() {
  return (
    <SidebarLayout menuGroups={MENU_PROFESOR} headerTitle="Ajustes" headerSubtitle="Mi perfil y mi cuenta">
      <MiPerfil />
    </SidebarLayout>
  );
}
