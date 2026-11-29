import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera, Trash2, Loader2, Mail, Phone, User, KeyRound, Bell, ShieldCheck, CheckCircle, AlertCircle, Info,
  BookOpen, QrCode, Clock, ListChecks, Ban, Eye, EyeOff, ChevronRight,
} from 'lucide-react';
import perfilService from '../../services/perfil.service';
import { useAuth } from '../../context/AuthContext';
import AvatarUsuario from '../../components/perfil/AvatarUsuario';

// Perfil propio (los 4 roles): foto, género, teléfono, correo (verificado),
// contraseña, preferencias y la información de su rol (solo lectura).
// Todo se valida en el servidor; aquí solo se ayuda al usuario.

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
const ROLES = { DIRECTOR: 'Director/a', PROFESOR: 'Docente', ADMINISTRATIVO: 'Administrativo/a', ESTUDIANTE: 'Estudiante' };
const GENEROS = [['', 'Sin especificar'], ['FEMENINO', 'Femenino'], ['MASCULINO', 'Masculino'], ['OTRO', 'Otro'], ['PREFIERO_NO_DECIR', 'Prefiero no decirlo']];
const NOMBRE_TRIMESTRE = { 1: 'Primer trimestre', 2: 'Segundo trimestre', 3: 'Tercer trimestre' };
const RUTA_SEGURIDAD = '/2fa-setup';
const fechaCorta = (iso) => (iso ? new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${String(iso).slice(0, 10)}T12:00:00Z`)) : '—');
const errorDe = (e, porDefecto) => e.response?.data?.error || porDefecto;

// Reduce la foto a 256×256 (recorte centrado) y la convierte a JPEG: también elimina
// los metadatos de la cámara (ubicación, fecha…) antes de subirla
async function prepararFoto(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    canvas.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 256, 256);
    return await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Tarjeta({ icon: Icono, titulo, descripcion, color = 'var(--ios-blue)', children }) {
  return (
    <section className="ios-card p-5 space-y-3.5">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}><Icono size={17} /></span>
        <div>
          <h3 className="text-[14.5px] font-bold" style={{ color: 'var(--ios-label)' }}>{titulo}</h3>
          {descripcion && <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>{descripcion}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Aviso({ aviso }) {
  if (!aviso) return null;
  const color = aviso.tipo === 'exito' ? 'var(--ios-green)' : aviso.tipo === 'error' ? 'var(--ios-red)' : 'var(--ios-blue)';
  const Icono = aviso.tipo === 'exito' ? CheckCircle : aviso.tipo === 'error' ? AlertCircle : Info;
  return (
    <div role="status" className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color, backgroundColor: tinte(color, 14) }}>
      <Icono size={15} className="flex-shrink-0 mt-0.5" /> <span>{aviso.texto}</span>
    </div>
  );
}

function CampoClave({ id, valor, onChange, placeholder, autoComplete }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={ver ? 'text' : 'password'} className="ios-input pr-10 text-[12.5px]" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} />
      <button type="button" onClick={() => setVer((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
        {ver ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

const Fila = ({ etiqueta: e, children }) => (
  <div className="flex items-start justify-between gap-3 py-2 text-[12.5px]" style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
    <span style={{ color: 'var(--ios-secondary)' }}>{e}</span>
    <span className="font-semibold text-right" style={{ color: 'var(--ios-label)' }}>{children}</span>
  </div>
);

// ── Información del rol (solo lectura) ───────────────────────────────
function InfoRol({ perfil }) {
  const { info, rol } = perfil;
  const trimestre = info.trimestreActivo
    ? `${NOMBRE_TRIMESTRE[info.trimestreActivo.trimestre]} ${info.trimestreActivo.gestion} (${fechaCorta(info.trimestreActivo.fechaInicio)} – ${fechaCorta(info.trimestreActivo.fechaFin)})`
    : 'Ninguno hoy (descanso o vacaciones)';

  if (rol === 'PROFESOR') {
    return (
      <Tarjeta icon={BookOpen} titulo="Mis cursos y materias" descripcion="Asignados por la institución (solo lectura).">
        <Fila etiqueta="Trimestre activo">{trimestre}</Fila>
        <Fila etiqueta="Especialidad">{info.especialidades?.length ? info.especialidades.join(', ') : '—'}</Fila>
        {info.asignaciones?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead>
                <tr>{['Materia', 'Curso', 'Estudiantes', 'Períodos/sem.'].map((t) => <th key={t} className="py-2 pr-3 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-tertiary)' }}>{t}</th>)}</tr>
              </thead>
              <tbody>
                {info.asignaciones.map((a, i) => (
                  <tr key={i} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                    <td className="py-2 pr-3 font-semibold" style={{ color: 'var(--ios-label)' }}>{a.materia}</td>
                    <td className="py-2 pr-3" style={{ color: 'var(--ios-label)' }}>{a.curso}</td>
                    <td className="py-2 pr-3" style={{ color: 'var(--ios-secondary)' }}>{a.estudiantes}</td>
                    <td className="py-2" style={{ color: 'var(--ios-secondary)' }}>{a.periodosSemana || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>No tiene materias asignadas en esta gestión.</p>}
      </Tarjeta>
    );
  }
  if (rol === 'ESTUDIANTE') {
    return (
      <Tarjeta icon={BookOpen} titulo="Mi información académica" descripcion="Registrada por la institución (solo lectura).">
        <Fila etiqueta="Curso">{info.curso} · gestión {info.gestion}</Fila>
        <Fila etiqueta="Trimestre activo">{trimestre}</Fila>
        <div className="pt-1">
          <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Mis materias</span>
          {info.materias?.length ? (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {info.materias.map((m, i) => (
                <li key={i} className="px-3 py-2 rounded-xl text-[12px]" style={{ backgroundColor: 'var(--ios-bg)' }}>
                  <span className="font-semibold" style={{ color: 'var(--ios-label)' }}>{m.materia}</span>
                  <span className="block text-[11px]" style={{ color: 'var(--ios-secondary)' }}>{m.docente}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>Aún no hay materias asignadas a tu curso.</p>}
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Link to="/estudiante/horario" className="ios-btn-ghost text-[12px] flex items-center justify-center gap-1.5"><Clock size={14} /> Mi horario</Link>
          <Link to="/estudiante/qr" className="ios-btn-ghost text-[12px] flex items-center justify-center gap-1.5"><QrCode size={14} /> Mi código QR</Link>
        </div>
      </Tarjeta>
    );
  }
  return (
    <Tarjeta icon={ListChecks} titulo="Mis funciones y permisos" descripcion="Definidos por el sistema para su rol (solo lectura).">
      <Fila etiqueta="Trimestre activo">{trimestre}</Fila>
      <ul className="space-y-1.5 text-[12.5px]">
        {info.funciones?.map((f, i) => <li key={i} className="flex gap-2" style={{ color: 'var(--ios-label)' }}><CheckCircle size={14} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-green)' }} /> {f}</li>)}
        {info.sinPermiso?.map((f, i) => <li key={`n${i}`} className="flex gap-2" style={{ color: 'var(--ios-secondary)' }}><Ban size={14} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-red)' }} /> No puede: {f.charAt(0).toLowerCase() + f.slice(1)}</li>)}
      </ul>
    </Tarjeta>
  );
}

export default function MiPerfil() {
  const { refreshUser, actualizarSesion } = useAuth();
  const [perfil, setPerfil] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [datos, setDatos] = useState({ genero: '', telefono: '' });
  const [avisos, setAvisos] = useState({});
  const [ocupado, setOcupado] = useState(null);
  const [claves, setClaves] = useState({ actual: '', nueva: '', repetir: '' });
  const [correo, setCorreo] = useState({ nuevo: '', password: '', codigo: '' });
  const archivo = useRef(null);

  const avisar = (clave, aviso) => setAvisos((a) => ({ ...a, [clave]: aviso }));
  const aplicar = (p) => {
    setPerfil(p);
    setDatos({ genero: p.genero || '', telefono: p.telefono || '' });
  };

  useEffect(() => {
    perfilService.obtener().then(aplicar).catch((e) => setErrorCarga(errorDe(e, 'No se pudo cargar el perfil'))).finally(() => setCargando(false));
  }, []);

  const accion = async (clave, fn) => {
    setOcupado(clave);
    avisar(clave, null);
    try {
      await fn();
    } catch (e) {
      avisar(clave, { tipo: 'error', texto: errorDe(e, 'No se pudo completar la operación') });
    } finally {
      setOcupado(null);
    }
  };

  const elegirFoto = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) { avisar('foto', { tipo: 'error', texto: 'Elija una imagen (JPG o PNG).' }); return; }
    if (f.size > 15 * 1024 * 1024) { avisar('foto', { tipo: 'error', texto: 'La imagen es demasiado grande (máximo 15 MB).' }); return; }
    accion('foto', async () => {
      const blob = await prepararFoto(f);
      await perfilService.subirFoto(blob);
      await refreshUser();
      aplicar(await perfilService.obtener());
      avisar('foto', { tipo: 'exito', texto: 'Foto actualizada.' });
    });
  };

  const quitarFoto = () => accion('foto', async () => {
    await perfilService.quitarFoto();
    await refreshUser();
    aplicar(await perfilService.obtener());
    avisar('foto', { tipo: 'exito', texto: 'Foto eliminada.' });
  });

  const guardarDatos = (e) => {
    e.preventDefault();
    accion('datos', async () => {
      const r = await perfilService.actualizar({ genero: datos.genero || null, telefono: datos.telefono });
      aplicar(r.perfil);
      avisar('datos', { tipo: 'exito', texto: 'Datos guardados.' });
    });
  };

  const cambiarPreferencia = (valor) => accion('preferencias', async () => {
    const r = await perfilService.actualizar({ preferencias: { avisosSeguridad: valor } });
    aplicar(r.perfil);
    avisar('preferencias', { tipo: 'exito', texto: 'Preferencia guardada.' });
  });

  const cambiarClave = (e) => {
    e.preventDefault();
    if (claves.nueva !== claves.repetir) { avisar('clave', { tipo: 'error', texto: 'La nueva contraseña y su confirmación no coinciden.' }); return; }
    accion('clave', async () => {
      const r = await perfilService.cambiarContrasena(claves.actual, claves.nueva);
      await actualizarSesion(r.token);
      setClaves({ actual: '', nueva: '', repetir: '' });
      avisar('clave', { tipo: 'exito', texto: r.mensaje });
    });
  };

  const solicitarCorreo = (e) => {
    e.preventDefault();
    accion('correo', async () => {
      const r = await perfilService.solicitarCambioCorreo(correo.nuevo, correo.password);
      aplicar(r.perfil);
      setCorreo({ nuevo: '', password: '', codigo: '' });
      avisar('correo', { tipo: 'info', texto: r.mensaje });
    });
  };

  const confirmarCorreo = (e) => {
    e.preventDefault();
    accion('correo', async () => {
      const r = await perfilService.confirmarCambioCorreo(correo.codigo);
      await actualizarSesion(r.token);
      aplicar(await perfilService.obtener());
      setCorreo({ nuevo: '', password: '', codigo: '' });
      avisar('correo', { tipo: 'exito', texto: r.mensaje });
    });
  };

  const cancelarCorreo = () => accion('correo', async () => {
    await perfilService.cancelarCambioCorreo();
    aplicar(await perfilService.obtener());
  });

  if (cargando) return <div className="flex items-center justify-center h-48"><Loader2 size={26} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>;
  if (!perfil) return <Aviso aviso={{ tipo: 'error', texto: errorCarga }} />;

  const pendiente = perfil.cambioCorreoPendiente;
  const largoNueva = claves.nueva.length;

  return (
    <div className="space-y-5">
      {/* Encabezado con foto */}
      <div className="ios-card p-5 flex flex-wrap items-center gap-4">
        <div className="relative">
          <AvatarUsuario nombre={perfil.nombre} tieneFoto={perfil.tieneFoto} version={perfil.fotoActualizadaEn} tamano={84} />
          <button type="button" onClick={() => archivo.current?.click()} disabled={ocupado === 'foto'}
            className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full flex items-center justify-center shadow-md"
            style={{ backgroundColor: 'var(--ios-blue)', color: '#fff' }} aria-label="Cambiar foto de perfil">
            {ocupado === 'foto' ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
          </button>
          <input ref={archivo} type="file" accept="image/*" className="hidden" onChange={elegirFoto} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>{perfil.nombre}</h2>
          <p className="text-[12.5px] mt-0.5 flex flex-wrap items-center gap-x-2" style={{ color: 'var(--ios-secondary)' }}>
            <span className="font-bold" style={{ color: 'var(--ios-blue)' }}>{ROLES[perfil.rol]}</span>
            <span className="flex items-center gap-1"><Mail size={12} /> {perfil.email}</span>
          </p>
          <p className="text-[11px] mt-1" style={{ color: 'var(--ios-tertiary)' }}>El nombre y el rol los administra la Dirección.</p>
        </div>
        {perfil.tieneFoto && (
          <button type="button" onClick={quitarFoto} disabled={ocupado === 'foto'} className="ios-btn-ghost text-[12px] flex items-center gap-1.5" style={{ color: 'var(--ios-red)' }}>
            <Trash2 size={14} /> Quitar foto
          </button>
        )}
        <div className="w-full"><Aviso aviso={avisos.foto} /></div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        <div className="space-y-5">
          {/* Datos personales */}
          <Tarjeta icon={User} titulo="Datos personales" descripcion="Opcionales. Solo los ve usted y la Dirección.">
            <form onSubmit={guardarDatos} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="perfil-genero">Género</label>
                  <select id="perfil-genero" className="ios-input text-[12.5px]" value={datos.genero} onChange={(e) => setDatos((d) => ({ ...d, genero: e.target.value }))}>
                    {GENEROS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="perfil-telefono">Teléfono</label>
                  <div className="relative">
                    <input id="perfil-telefono" type="tel" inputMode="tel" className="ios-input pl-9 text-[12.5px]" placeholder="Ej.: 71234567" value={datos.telefono}
                      onChange={(e) => setDatos((d) => ({ ...d, telefono: e.target.value }))} maxLength={25} autoComplete="tel" />
                    <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
                  </div>
                </div>
              </div>
              <Aviso aviso={avisos.datos} />
              <div className="flex justify-end">
                <button type="submit" disabled={ocupado === 'datos'} className="ios-btn-primary text-[12.5px] flex items-center gap-2">
                  {ocupado === 'datos' && <Loader2 size={14} className="animate-spin" />} Guardar datos
                </button>
              </div>
            </form>
          </Tarjeta>

          {/* Correo de inicio de sesión */}
          <Tarjeta icon={Mail} titulo="Correo de inicio de sesión" descripcion="Para cambiarlo se envía un código al correo nuevo.">
            <Fila etiqueta="Correo actual">{perfil.email}</Fila>
            {perfil.envioCorreos === 'desactivado' && !pendiente ? (
              <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>El envío de correos está desactivado en el servidor: por ahora el cambio de correo lo hace la Dirección.</p>
            ) : pendiente ? (
              <form onSubmit={confirmarCorreo} className="space-y-3">
                <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                  Enviamos un código de 6 dígitos a <strong style={{ color: 'var(--ios-label)' }}>{pendiente.email}</strong>. Revise también la carpeta de spam.
                  {perfil.envioCorreos === 'prueba' && ' (El sistema está en modo prueba: el código llega al correo de prueba configurado.)'}
                </p>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="perfil-codigo">Código</label>
                  <input id="perfil-codigo" className="ios-input text-[16px] tracking-[6px] font-bold text-center" inputMode="numeric" maxLength={6} placeholder="000000"
                    value={correo.codigo} onChange={(e) => setCorreo((c) => ({ ...c, codigo: e.target.value.replace(/\D/g, '').slice(0, 6) }))} autoComplete="one-time-code" />
                </div>
                <Aviso aviso={avisos.correo} />
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={cancelarCorreo} disabled={ocupado === 'correo'} className="ios-btn-ghost text-[12px]">Cancelar cambio</button>
                  <button type="submit" disabled={ocupado === 'correo' || correo.codigo.length !== 6} className="ios-btn-primary text-[12.5px] flex items-center gap-2">
                    {ocupado === 'correo' && <Loader2 size={14} className="animate-spin" />} Verificar y cambiar
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={solicitarCorreo} className="space-y-3">
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="perfil-correo">Correo nuevo</label>
                  <input id="perfil-correo" type="email" className="ios-input text-[12.5px]" value={correo.nuevo} onChange={(e) => setCorreo((c) => ({ ...c, nuevo: e.target.value }))} autoComplete="email" />
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="perfil-correo-clave">Contraseña actual</label>
                  <CampoClave id="perfil-correo-clave" valor={correo.password} onChange={(v) => setCorreo((c) => ({ ...c, password: v }))} autoComplete="current-password" />
                </div>
                <Aviso aviso={avisos.correo} />
                <div className="flex justify-end">
                  <button type="submit" disabled={ocupado === 'correo' || !correo.nuevo || !correo.password} className="ios-btn-primary text-[12.5px] flex items-center gap-2">
                    {ocupado === 'correo' && <Loader2 size={14} className="animate-spin" />} Enviar código
                  </button>
                </div>
              </form>
            )}
          </Tarjeta>

          {/* Contraseña */}
          <Tarjeta icon={KeyRound} titulo="Cambiar contraseña" descripcion="Al cambiarla se cierran sus sesiones en otros dispositivos.">
            <form onSubmit={cambiarClave} className="space-y-3">
              <div>
                <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="clave-actual">Contraseña actual</label>
                <CampoClave id="clave-actual" valor={claves.actual} onChange={(v) => setClaves((c) => ({ ...c, actual: v }))} autoComplete="current-password" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="clave-nueva">Nueva contraseña</label>
                  <CampoClave id="clave-nueva" valor={claves.nueva} onChange={(v) => setClaves((c) => ({ ...c, nueva: v }))} autoComplete="new-password" />
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="clave-repetir">Repetir nueva</label>
                  <CampoClave id="clave-repetir" valor={claves.repetir} onChange={(v) => setClaves((c) => ({ ...c, repetir: v }))} autoComplete="new-password" />
                </div>
              </div>
              <p className="text-[11px]" style={{ color: largoNueva && (largoNueva < 10 || !/[A-Za-z]/.test(claves.nueva) || !/\d/.test(claves.nueva)) ? 'var(--ios-orange)' : 'var(--ios-tertiary)' }}>
                Al menos 10 caracteres, con letras y números.
              </p>
              <Aviso aviso={avisos.clave} />
              <div className="flex justify-end">
                <button type="submit" disabled={ocupado === 'clave' || !claves.actual || !claves.nueva} className="ios-btn-primary text-[12.5px] flex items-center gap-2">
                  {ocupado === 'clave' && <Loader2 size={14} className="animate-spin" />} Cambiar contraseña
                </button>
              </div>
            </form>
          </Tarjeta>
        </div>

        <div className="space-y-5">
          <InfoRol perfil={perfil} />

          {/* Preferencias */}
          <Tarjeta icon={Bell} titulo="Preferencias de notificaciones" color="var(--ios-orange)">
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" className="mt-1 w-4 h-4 accent-blue-600" checked={perfil.preferencias.avisosSeguridad}
                disabled={ocupado === 'preferencias'} onChange={(e) => cambiarPreferencia(e.target.checked)} />
              <span className="text-[12.5px]" style={{ color: 'var(--ios-label)' }}>
                Avisarme por correo cuando se cambie mi contraseña
                <span className="block text-[11px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                  Si cambia su correo de inicio de sesión, siempre se avisa al correo anterior (es una medida de seguridad).
                </span>
              </span>
            </label>
            <Aviso aviso={avisos.preferencias} />
          </Tarjeta>

          {/* Seguridad */}
          <Tarjeta icon={ShieldCheck} titulo="Seguridad de la cuenta" color="var(--ios-green)">
            <Fila etiqueta="Verificación en dos pasos">{perfil.twoFactorEnabled ? 'Activada' : 'Desactivada'}</Fila>
            <Link to={RUTA_SEGURIDAD} className="flex items-center justify-between px-3 py-2.5 rounded-xl text-[12.5px] font-semibold" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}>
              <span className="flex items-center gap-2"><ShieldCheck size={14} style={{ color: 'var(--ios-blue)' }} /> Verificación en dos pasos y cerrar sesiones</span>
              <ChevronRight size={15} style={{ color: 'var(--ios-tertiary)' }} />
            </Link>
          </Tarjeta>
        </div>
      </div>
    </div>
  );
}
