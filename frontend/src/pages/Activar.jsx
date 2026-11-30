import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Lock, ArrowLeft, Mail } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import authService from '../services/auth.service';
import escudo from '../assets/escudo.png';
import './Login.css';

// Activación de una cuenta nueva con el enlace de la invitación (página pública).
// El token va en el fragmento (#token=…): el navegador no lo envía en la URL al
// servidor ni a otros sitios; solo se manda en el cuerpo de la solicitud.
const ROLES = { DIRECTOR: 'Dirección', PROFESOR: 'Docente', ADMINISTRATIVO: 'Personal administrativo', ESTUDIANTE: 'Estudiante' };
const leerToken = () => new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') || '';

export default function Activar() {
  const [token] = useState(leerToken);
  const [cuenta, setCuenta] = useState(null);
  // cargando | listo | invalido | hecho (sin enlace completo: inválido desde el inicio)
  const [estado, setEstado] = useState(() => (token ? 'cargando' : 'invalido'));
  const [error, setError] = useState(() => (token ? '' : 'El enlace está incompleto. Ábralo de nuevo desde el correo de invitación.'));
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const [ver, setVer] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    // Quita el token de la barra de direcciones (y del historial del navegador)
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    if (!token) return;
    authService.verificarInvitacion(token)
      .then((c) => { setCuenta(c); setEstado('listo'); })
      .catch((e) => { setEstado('invalido'); setError(e.response?.data?.error || 'No se pudo verificar el enlace'); });
  }, [token]);

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    if (clave.length < 10 || !/[A-Za-z]/.test(clave) || !/\d/.test(clave)) { setError('La contraseña debe tener al menos 10 caracteres, una letra y un número'); return; }
    if (clave !== repetir) { setError('Las contraseñas no coinciden'); return; }
    try {
      setGuardando(true);
      await authService.aceptarInvitacion(token, clave);
      setClave(''); setRepetir('');
      setEstado('hecho');
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo crear la contraseña');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-theme"><ThemeToggle showLabel={true} /></div>
      <main className="login-card">
        <div className="login-brand">
          <img src={escudo} alt='Escudo de la U.E. La Paz "A"' />
          <div className="login-brand-name">U.E. La Paz &quot;A&quot;</div>
          <div className="login-brand-sub">Sistema Académico</div>
        </div>

        {estado === 'cargando' && <div className="login-heading"><p>Verificando el enlace…</p></div>}

        {estado === 'invalido' && (
          <>
            <div className="login-heading"><h1>Enlace no disponible</h1></div>
            <div className="login-alert login-alert--error" role="alert">{error}</div>
            <Link to="/login" className="login-back"><ArrowLeft size={14} /> Ir al inicio de sesión</Link>
          </>
        )}

        {estado === 'hecho' && (
          <>
            <div className="login-heading">
              <h1>¡Cuenta activada!</h1>
              <p>Ya puede iniciar sesión con su correo y su nueva contraseña. La primera vez se le pedirá activar la verificación en dos pasos.</p>
            </div>
            <Link to="/login" className="login-btn" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>Iniciar sesión</Link>
          </>
        )}

        {estado === 'listo' && cuenta && (
          <>
            <div className="login-heading">
              <h1>Crea tu contraseña</h1>
              <p>Hola, {cuenta.nombre}. Cuenta de {ROLES[cuenta.rol] || 'usuario'}.</p>
            </div>
            <form onSubmit={enviar} className="login-form">
              <div>
                <label className="login-label" htmlFor="activar-email">Correo de inicio de sesión</label>
                <div className="login-field">
                  <Mail size={17} className="login-field-icon" />
                  <input id="activar-email" className="login-input login-input--icon" value={cuenta.email} readOnly autoComplete="username" />
                </div>
              </div>
              <div>
                <label className="login-label" htmlFor="activar-clave">Nueva contraseña</label>
                <div className="login-field">
                  <Lock size={17} className="login-field-icon" />
                  <input id="activar-clave" type={ver ? 'text' : 'password'} value={clave} onChange={(e) => setClave(e.target.value)}
                    placeholder="Mínimo 10 caracteres" className="login-input login-input--icon login-input--action" autoComplete="new-password" autoFocus />
                  <button type="button" onClick={() => setVer((v) => !v)} className="login-eye" aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                    {ver ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <p className="login-hint">Debe tener al menos 10 caracteres, una letra y un número. Solo usted la conocerá.</p>
              </div>
              <div>
                <label className="login-label" htmlFor="activar-repetir">Confirmar contraseña</label>
                <div className="login-field">
                  <Lock size={17} className="login-field-icon" />
                  <input id="activar-repetir" type={ver ? 'text' : 'password'} value={repetir} onChange={(e) => setRepetir(e.target.value)}
                    placeholder="Repite la contraseña" className="login-input login-input--icon" autoComplete="new-password" />
                </div>
              </div>
              {error && <div className="login-alert login-alert--error" role="alert">{error}</div>}
              <button type="submit" disabled={guardando} className="login-btn">{guardando ? 'Guardando...' : 'Activar mi cuenta'}</button>
            </form>
          </>
        )}

        <div className="login-footer">
          Unidad Educativa La Paz &quot;A&quot; · Bolivia
          <div className="mt-1.5"><Link to="/privacidad" className="login-footer-link">Política de privacidad</Link></div>
        </div>
      </main>
    </div>
  );
}
