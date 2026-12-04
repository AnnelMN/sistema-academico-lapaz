import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import authService from '../services/auth.service';
import { Eye, EyeOff, ArrowLeft, Mail, Lock } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import escudo from '../assets/escudo.png';
import './Login.css';
import { saludoSegunHora } from '../utils/saludo';

const dashboardRoutes = {
  DIRECTOR: '/director',
  PROFESOR: '/profesor',
  ADMINISTRATIVO: '/administrativo',
  ESTUDIANTE: '/estudiante',
};

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState('');
  const [step, setStep] = useState(1);
  const [tempToken, setTempToken] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState('login');
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [setupQr, setSetupQr] = useState('');
  const [manualKey, setManualKey] = useState('');
  const [resetTempToken, setResetTempToken] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [formMessage, setFormMessage] = useState('');
  // «Confiar en este dispositivo 15 días»: solo si el servidor lo permite para el rol
  const [puedeConfiar, setPuedeConfiar] = useState(false);
  const [confiar, setConfiar] = useState(false);

  const { login, authenticate2FA, activate2FA, error, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user && dashboardRoutes[user.rol]) navigate(dashboardRoutes[user.rol]);
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');

    if (!email.trim() || !password) {
      setLocalError('Ingrese su correo y contraseña');
      return;
    }

    try {
      setLoading(true);
      const data = await login(email, password);
      siguientePaso(data);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Después de la contraseña: crear la personal (si era temporal) y luego 2FA
  const siguientePaso = (data) => {
    if (data.requiresPasswordChange) {
      setTempToken(data.tempToken);
      setNewPassword('');
      setConfirmPassword('');
      setStep(3);
      return;
    }
    if (data.requires2FA) {
      setTempToken(data.tempToken);
      setPuedeConfiar(data.puedeConfiar === true);
      setConfiar(false);
      setRequiresSetup(false);
      setCode('');
      setStep(2);
      return;
    }
    if (data.requiresSetup2FA) {
      setTempToken(data.tempToken);
      setPuedeConfiar(data.puedeConfiar === true);
      setConfiar(false);
      setRequiresSetup(true);
      setSetupQr(data.qrDataUrl || '');
      setManualKey(data.manualKey || '');
      setCode('');
      setStep(2);
      return;
    }
    if (data.user && dashboardRoutes[data.user.rol]) navigate(dashboardRoutes[data.user.rol]);
  };

  // Primer ingreso con contraseña temporal: la persona crea su contraseña personal
  const handleNuevaClave = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setLocalError('La contraseña debe tener al menos 10 caracteres, una letra y un número');
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError('Las contraseñas no coinciden');
      return;
    }
    try {
      setLoading(true);
      const data = await authService.primerIngreso(tempToken, newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
      setFormMessage('Contraseña personal creada.');
      siguientePaso(data);
    } catch (err) {
      setLocalError(err.response?.data?.error || 'No se pudo guardar la contraseña');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2FA = async (e) => {
    e.preventDefault();
    setLocalError('');

    if (!/^\d{6}$/.test(code)) {
      setLocalError('Ingrese el código de 6 dígitos de su app Authenticator');
      return;
    }

    try {
      setLoading(true);
      const opciones = { confiar: puedeConfiar && confiar, email };
      const data = requiresSetup
        ? await activate2FA(tempToken, code, opciones)
        : await authenticate2FA(tempToken, code, opciones);
      if (dashboardRoutes[data.user.rol]) navigate(dashboardRoutes[data.user.rol]);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotEmail = async (e) => {
    e.preventDefault();
    setLocalError('');
    setFormMessage('');

    if (!email.trim()) {
      setLocalError('Ingrese su correo');
      return;
    }

    try {
      setLoading(true);
      const data = await authService.forgotPassword(email.trim());
      setResetTempToken(data.tempToken);
      setResetCode('');
      setFormMessage(data.message);
      setMode('forgot-reset');
    } catch (err) {
      setLocalError(err.response?.data?.error || 'No se pudo iniciar la recuperación');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setLocalError('');
    setFormMessage('');

    if (!/^\d{6}$/.test(resetCode)) {
      setLocalError('Ingrese el código de 6 dígitos de su app Authenticator');
      return;
    }
    if (newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setLocalError('La contraseña debe tener al menos 10 caracteres, una letra y un número');
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError('Las contraseñas no coinciden');
      return;
    }

    try {
      setLoading(true);
      await authService.resetPassword(resetTempToken, resetCode, newPassword);
      setMode('login');
      setStep(1);
      setPassword('');
      setFormMessage('Contraseña actualizada. Inicie sesión con su nueva contraseña.');
    } catch (err) {
      setLocalError(err.response?.data?.error || 'No se pudo restablecer la contraseña');
    } finally {
      setLoading(false);
    }
  };

  const resetForgot = () => {
    setMode('login');
    setStep(1);
    setResetTempToken('');
    setResetCode('');
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setLocalError('');
    setFormMessage('');
  };

  const resetLogin = () => {
    setStep(1);
    setTempToken('');
    setCode('');
    setRequiresSetup(false);
    setSetupQr('');
    setManualKey('');
    setLocalError('');
    setPuedeConfiar(false);
    setConfiar(false);
  };

  const titulo = mode === 'login' && step === 3
    ? 'Crea tu contraseña'
    : mode === 'forgot-email'
    ? 'Recuperar contraseña'
    : mode === 'forgot-reset'
      ? 'Verificar recuperación'
      : requiresSetup ? 'Configurar 2FA' : 'Verificación en dos pasos';

  const subtitulo = mode === 'login' && step === 3
    ? 'Su contraseña temporal solo sirve para este primer ingreso. Cree una personal que solo usted conozca.'
    : mode === 'forgot-email'
    ? 'No se envía ningún correo; se usará el código de Authenticator.'
    : mode === 'forgot-reset'
      ? 'Ingrese el código de 6 dígitos de su app y una nueva contraseña.'
      : requiresSetup
        ? 'Escanea el QR y confirma el código para activar 2FA.'
        : 'Abre tu app Authenticator y escribe el código actual.';

  const alertaError = (mensaje) => mensaje && (
    <div className="login-alert login-alert--error" role="alert">{mensaje}</div>
  );

  return (
    <div className="login-page">
      {/* Silueta del Illimani (el mismo paisaje del escudo) */}
      <svg className="login-andes" viewBox="0 0 1440 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path className="login-andes-cordillera" d="M0 320V228L90 206L170 222L260 184L340 204L430 176L520 198L600 172L1120 160L1200 186L1290 170L1370 194L1440 182V320Z" />
        <path className="login-andes-illimani" d="M0 320V262L160 250L300 232L420 206L520 170L600 128L660 96L700 78L760 98L820 60L880 84L960 40L1040 90L1120 140L1220 180L1320 208L1440 222V320Z" />
        <path className="login-andes-nieve" d="M610 122L660 96L700 78L760 98L820 60L880 84L960 40L1040 90L1090 120L1060 126L1030 112L1000 134L970 110L940 130L905 108L870 128L840 104L805 126L775 110L740 130L705 104L670 128L640 114Z" />
        <path className="login-andes-colinas" d="M0 320V286L200 270L380 282L560 256L760 276L960 250L1160 272L1440 254V320Z" />
      </svg>

      <div className="login-theme">
        <ThemeToggle showLabel={true} />
      </div>

      <main className="login-card">
        <div className="login-brand">
          <img src={escudo} alt='Escudo de la U.E. La Paz "A"' />
          <div className="login-brand-name">U.E. La Paz &quot;A&quot;</div>
          <div className="login-brand-sub">Sistema Académico</div>
        </div>

        {mode === 'login' && step === 1 ? (
          <div className="login-heading">
            <h1>{saludoSegunHora()}</h1>
          </div>
        ) : (
          <div className="login-heading">
            <h1>{titulo}</h1>
            <p>{subtitulo}</p>
          </div>
        )}

        {formMessage && <div className="login-alert login-alert--ok">{formMessage}</div>}

        {mode === 'forgot-email' ? (
          <form onSubmit={handleForgotEmail} className="login-form">
            <div>
              <label className="login-label" htmlFor="forgot-email">Email de la cuenta</label>
              <div className="login-field">
                <Mail size={17} className="login-field-icon" />
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ejemplo@gmail.com"
                  className="login-input login-input--icon"
                  autoComplete="email"
                  autoFocus
                />
              </div>
              <p className="login-hint">
                Si la cuenta existe y tiene 2FA activo, se solicitará el código de Authenticator. No se envía ningún correo.
              </p>
            </div>

            {alertaError(localError)}

            <div>
              <button type="submit" disabled={loading} className="login-btn">
                {loading ? 'Verificando...' : 'Continuar'}
              </button>
              <button type="button" onClick={resetForgot} className="login-back">
                <ArrowLeft size={14} />
                Volver al inicio
              </button>
            </div>
          </form>
        ) : mode === 'forgot-reset' ? (
          <form onSubmit={handleResetPassword} className="login-form">
            <div>
              <label className="login-label" htmlFor="reset-code">Código de 6 dígitos</label>
              <input
                id="reset-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="login-input login-input--code"
                autoComplete="one-time-code"
                autoFocus
              />
            </div>

            <div>
              <label className="login-label" htmlFor="reset-password">Nueva contraseña</label>
              <div className="login-field">
                <Lock size={17} className="login-field-icon" />
                <input
                  id="reset-password"
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 10 caracteres"
                  className="login-input login-input--icon login-input--action"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((value) => !value)}
                  className="login-eye"
                  aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="login-hint">Debe tener al menos 10 caracteres, una letra y un número.</p>
            </div>

            <div>
              <label className="login-label" htmlFor="reset-confirm">Confirmar nueva contraseña</label>
              <div className="login-field">
                <Lock size={17} className="login-field-icon" />
                <input
                  id="reset-confirm"
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repite la contraseña"
                  className="login-input login-input--icon"
                  autoComplete="new-password"
                />
              </div>
            </div>

            {alertaError(localError)}

            <div>
              <button type="submit" disabled={loading} className="login-btn">
                {loading ? 'Actualizando...' : 'Restablecer contraseña'}
              </button>
              <button type="button" onClick={resetForgot} className="login-back">
                <ArrowLeft size={14} />
                Cancelar
              </button>
            </div>
          </form>
        ) : step === 3 ? (
          <form onSubmit={handleNuevaClave} className="login-form">
            <div>
              <label className="login-label" htmlFor="primer-nueva">Nueva contraseña</label>
              <div className="login-field">
                <Lock size={17} className="login-field-icon" />
                <input
                  id="primer-nueva"
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 10 caracteres"
                  className="login-input login-input--icon login-input--action"
                  autoComplete="new-password"
                  autoFocus
                />
                <button type="button" onClick={() => setShowNewPassword((value) => !value)} className="login-eye"
                  aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                  {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="login-hint">Debe tener al menos 10 caracteres, una letra y un número.</p>
            </div>
            <div>
              <label className="login-label" htmlFor="primer-repetir">Confirmar contraseña</label>
              <div className="login-field">
                <Lock size={17} className="login-field-icon" />
                <input
                  id="primer-repetir"
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repite la contraseña"
                  className="login-input login-input--icon"
                  autoComplete="new-password"
                />
              </div>
            </div>
            {alertaError(localError)}
            <div>
              <button type="submit" disabled={loading} className="login-btn">
                {loading ? 'Guardando...' : 'Guardar y continuar'}
              </button>
              <button type="button" onClick={resetLogin} className="login-back">
                <ArrowLeft size={14} />
                Volver
              </button>
            </div>
          </form>
        ) : step === 2 ? (
          <form onSubmit={handleVerify2FA} className="login-form">
            {requiresSetup && setupQr && (
              <div className="login-qr">
                <p>Escanea este QR con Authenticator</p>
                <img src={setupQr} alt="QR para activar 2FA" />
                {manualKey && <code>{manualKey}</code>}
              </div>
            )}
            <div>
              <label className="login-label" htmlFor="login-2fa">
                {requiresSetup ? 'Código de 6 dígitos de la app' : 'Código de 6 dígitos'}
              </label>
              <input
                id="login-2fa"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="login-input login-input--code"
                autoComplete="one-time-code"
                autoFocus
              />
              <p className="login-hint">
                {requiresSetup
                  ? 'Después de escanear, escribe el código actual de UE La Paz A para activarlo.'
                  : 'El código expira cada 30 segundos. Si falla, espera el siguiente intento.'}
              </p>
            </div>

            {puedeConfiar && (
              <label className="login-confiar">
                <input type="checkbox" checked={confiar} onChange={(e) => setConfiar(e.target.checked)} />
                <span>
                  <b>Confiar en este dispositivo durante 15 días</b>
                  <small>En este navegador no se pedirá el código. No lo marques en computadoras compartidas.</small>
                </span>
              </label>
            )}

            {alertaError(localError || error)}

            <div>
              <button type="submit" disabled={loading || code.length !== 6} className="login-btn">
                {loading
                  ? requiresSetup ? 'Activando...' : 'Verificando...'
                  : requiresSetup ? 'Confirmar y activar 2FA' : 'Verificar y entrar'}
              </button>
              <button type="button" onClick={resetLogin} className="login-back">
                <ArrowLeft size={14} />
                Volver
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="login-form">
            <div>
              <label className="login-label" htmlFor="login-email">Correo electrónico</label>
              <div className="login-field">
                <Mail size={17} className="login-field-icon" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ejemplo@gmail.com"
                  className="login-input login-input--icon"
                  autoComplete="email"
                />
              </div>
            </div>

            <div>
              <label className="login-label" htmlFor="login-password">Contraseña</label>
              <div className="login-field">
                <Lock size={17} className="login-field-icon" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tu contraseña"
                  className="login-input login-input--icon login-input--action"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="login-eye"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <div style={{ textAlign: 'right', marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot-email');
                    setLocalError('');
                    setFormMessage('');
                  }}
                  className="login-link"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            </div>

            {alertaError(localError || error)}

            <button id="login-submit" type="submit" disabled={loading} className="login-btn">
              {loading ? 'Validando...' : 'Ingresar al sistema'}
            </button>
          </form>
        )}

        <div className="login-footer">
          Unidad Educativa La Paz &quot;A&quot; · Bolivia
          <div className="mt-1.5">
            <Link to="/privacidad" className="login-footer-link">Política de privacidad</Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Login;
