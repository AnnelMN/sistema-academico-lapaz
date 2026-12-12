import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Privacidad from './pages/Privacidad';
import Activar from './pages/Activar';
import PrivateRoute from './routes/PrivateRoute';
import DirectorLayout from './pages/director/DirectorLayout';
import DirectorDashboard from './pages/director/Dashboard';
import Usuarios from './pages/director/Usuarios';
import ProfesorDashboard from './pages/profesor/Dashboard';
import RegistroNotas from './pages/profesor/RegistroNotas';
import RegistroAsistencia from './pages/profesor/RegistroAsistencia';
import PrediccionIA from './pages/profesor/PrediccionIA';
import MiHorario from './pages/profesor/MiHorario';
import ReportesProfesor from './pages/profesor/ReportesProfesor';
import AdminLayout from './pages/administrativo/AdminLayout';
import AdminDashboard from './pages/administrativo/Dashboard';
import Cursos from './pages/administrativo/Cursos';
import Materias from './pages/administrativo/Materias';
import Horarios from './pages/administrativo/Horarios';
import DirectorHorarios from './pages/director/Horarios';
import DirectorNotas from './pages/director/DirectorNotas';
import DirectorAsistencia from './pages/director/DirectorAsistencia';
import DirectorPredicciones from './pages/director/DirectorPredicciones';
import DirectorReportes from './pages/director/DirectorReportes';
import DirectorAjustes from './pages/director/Ajustes';
import Notificaciones from './pages/shared/Notificaciones';
import TwoFactorSetup from './pages/shared/TwoFactorSetup';
import MiPerfil from './pages/shared/MiPerfil';
import AjustesProfesor from './pages/profesor/AjustesProfesor';


import EstudianteDashboard from './pages/estudiante/Dashboard';
import EstudianteLayout from './pages/estudiante/EstudianteLayout';
import Notas from './pages/estudiante/Notas';
import Horario from './pages/estudiante/Horario';
import Asistencia from './pages/estudiante/Asistencia';
import Prediccion from './pages/estudiante/Prediccion';
import MiQR from './pages/estudiante/MiQR';
import { useAuth } from './context/AuthContext';

function App() {
  const { user } = useAuth();

  return (
    <Routes>
      {/* Ruta pública */}
      <Route 
        path="/login" 
        element={user ? <Navigate to="/" replace /> : <Login />} 
      />

      {/* Política de privacidad: pública (con o sin sesión). Google la exige para la API de Gmail */}
      <Route path="/privacidad" element={<Privacidad />} />
      {/* Activación de cuentas nuevas con el enlace de la invitación (pública) */}
      <Route path="/activar" element={<Activar />} />

      {/* Redirección raíz: sin sesión → /login; con sesión → panel de su rol.
          (allowedRoles vacío obliga a PrivateRoute a redirigir según el rol; sin él
          devolvía un <Outlet /> vacío y la página quedaba en blanco) */}
      <Route
        path="/"
        element={
          <PrivateRoute allowedRoles={[]} />
        }
      />

      {/* Rutas protegidas por Rol */}
      <Route element={<PrivateRoute allowedRoles={['DIRECTOR']} />}>
        <Route path="/director" element={<DirectorLayout />}>
          <Route index element={<DirectorDashboard />} />
        <Route path="usuarios" element={<Usuarios />} />
        <Route path="horarios" element={<DirectorHorarios />} />
        <Route path="notas" element={<DirectorNotas />} />
        <Route path="asistencia" element={<DirectorAsistencia />} />
        <Route path="predicciones" element={<DirectorPredicciones />} />
        <Route path="reportes" element={<DirectorReportes />} />
        <Route path="notificaciones" element={<Notificaciones />} />
        <Route path="ajustes" element={<DirectorAjustes />} />
        {/* La auditoría ahora está dentro de Ajustes (enlaces antiguos siguen funcionando) */}
        <Route path="auditoria" element={<Navigate to="/director/ajustes?seccion=auditoria" replace />} />
        </Route>
      </Route>

      <Route element={<PrivateRoute allowedRoles={['PROFESOR']} />}>
        <Route path="/profesor" element={<ProfesorDashboard />} />
        <Route path="/profesor/notas" element={<RegistroNotas />} />
        <Route path="/profesor/asistencia" element={<RegistroAsistencia />} />
        <Route path="/profesor/predicciones" element={<PrediccionIA />} />
        <Route path="/profesor/horario" element={<MiHorario />} />
        <Route path="/profesor/reportes" element={<ReportesProfesor />} />
        <Route path="/profesor/ajustes" element={<AjustesProfesor />} />
      </Route>

      <Route element={<PrivateRoute allowedRoles={['ADMINISTRATIVO']} />}>
        <Route path="/administrativo" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="cursos" element={<Cursos />} />
          <Route path="materias" element={<Materias />} />
          <Route path="horarios" element={<Horarios />} />
          <Route path="ajustes" element={<MiPerfil />} />
        </Route>
      </Route>

      <Route element={<PrivateRoute allowedRoles={['ESTUDIANTE']} />}>
        <Route path="/estudiante" element={<EstudianteLayout />}>
          <Route index element={<EstudianteDashboard />} />
          <Route path="notas" element={<Notas />} />
          <Route path="horario" element={<Horario />} />
          <Route path="asistencia" element={<Asistencia />} />
          <Route path="prediccion" element={<Prediccion />} />
          <Route path="qr" element={<MiQR />} />
          <Route path="ajustes" element={<MiPerfil />} />
        </Route>
      </Route>

      {/* Activación 2FA: cualquier usuario logueado */}
      <Route element={<PrivateRoute allowedRoles={['DIRECTOR', 'PROFESOR', 'ADMINISTRATIVO', 'ESTUDIANTE']} />}>
        <Route path="/2fa-setup" element={<TwoFactorSetup />} />
      </Route>

      {/* Ruta por defecto (404 catch-all) que redirige al login o al dashboard correspondiente */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
