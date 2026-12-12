import { useState, useEffect } from 'react';
import Buscador from '../../components/ui/Buscador';
import Paginacion from '../../components/ui/Paginacion';
import { Cargando, EstadoVacio } from '../../components/ui/Estados';
import { nombreCurso } from '../../utils/texto';
import {
  Plus, Edit2, Search, Power, X, Users, GraduationCap, BookOpen, Briefcase, ShieldCheck, UserX,
  Loader2, AlertCircle, Mail, School, KeyRound, Send, Copy, CheckCircle, Clock,
} from 'lucide-react';
import {
  getUsuarios, createUsuario, updateUsuario, toggleEstadoUsuario, getOpcionesAcceso, reenviarInvitacion, generarContrasenaTemporal,
  getCargaDocente, guardarCargaDocente,
} from '../../services/usuarios.service';
import { getCursos, getMaterias } from '../../services/academico.service';
import CargaAutorizadaForm from '../../components/carga/CargaAutorizadaForm';
import { errorDesignaciones, normalizarDesignaciones } from '../../utils/cargaHoraria';

// Etiquetas visibles de cada rol (en la base de datos el docente es PROFESOR)
const ETIQUETA_ROL = {
  DIRECTOR: 'Director',
  PROFESOR: 'Docente',
  ADMINISTRATIVO: 'Administrativo',
  ESTUDIANTE: 'Estudiante',
};

// Color e ícono de cada rol (el rojo queda reservado para avisos y desactivar)
const ESTILO_ROL = {
  DIRECTOR:       { color: '#8B5CF6',          icon: ShieldCheck,   plural: 'Director' },
  PROFESOR:       { color: 'var(--ios-blue)',   icon: BookOpen,      plural: 'Docentes' },
  ADMINISTRATIVO: { color: 'var(--ios-orange)', icon: Briefcase,     plural: 'Administrativos' },
  ESTUDIANTE:     { color: 'var(--ios-green)',  icon: GraduationCap, plural: 'Estudiantes' },
};

// Roles que el Director puede crear (la cuenta de Director no se crea desde aquí)
const ROLES_CREABLES = ['ESTUDIANTE', 'PROFESOR', 'ADMINISTRATIVO'];

const FORM_VACIO = { nombre: '', email: '', genero: '', rol: 'ESTUDIANTE', cursoId: '', emailTutor: '', materiasIds: [], acceso: 'INVITACION' };
const GENEROS = [['', 'Sin especificar'], ['FEMENINO', 'Femenino'], ['MASCULINO', 'Masculino'], ['OTRO', 'Otro'], ['PREFIERO_NO_DECIR', 'Prefiere no decirlo']];

// Estado del acceso de cada cuenta (invitación o contraseña temporal pendientes)
const ESTADO_ACCESO = {
  INVITACION_PENDIENTE: { texto: 'Invitación enviada', color: 'var(--ios-blue)' },
  INVITACION_VENCIDA: { texto: 'Invitación vencida', color: 'var(--ios-orange)' },
  TEMPORAL_PENDIENTE: { texto: 'Contraseña temporal', color: 'var(--ios-blue)' },
  TEMPORAL_VENCIDA: { texto: 'Temporal vencida', color: 'var(--ios-orange)' },
};
const fechaHora = (v) => (v ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' }).format(new Date(v)) : '');

// Materias que dicta el docente (su especialidad, 010)
const materiasDelDocente = (user) => (user?.docente?.especialidades || []).map((e) => e.materia).sort((a, b) => a.nombre.localeCompare(b.nombre));
const nivelesDeMateria = (m) => (Array.isArray(m.niveles) && m.niveles.length ? m.niveles : [m.nivel]);

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const iniciales = (nombre) => (nombre || '').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

const InsigniaRol = ({ rol }) => {
  const estilo = ESTILO_ROL[rol];
  if (!estilo) return <span className="ios-badge ios-badge-neutral">{rol}</span>;
  const Icono = estilo.icon;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full"
      style={{ color: estilo.color, backgroundColor: tinte(estilo.color) }}>
      <Icono size={11} /> {ETIQUETA_ROL[rol]}
    </span>
  );
};

const InsigniaAcceso = ({ acceso }) => {
  const e = acceso && ESTADO_ACCESO[acceso.estado];
  if (!e) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ color: e.color, backgroundColor: tinte(e.color) }} title={acceso.expiraEn ? `Vence: ${fechaHora(acceso.expiraEn)}` : undefined}>
      <Clock size={10} /> {e.texto}
    </span>
  );
};

const InsigniaEstado = ({ activo }) => (
  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full"
    style={{ color: activo ? 'var(--ios-green)' : 'var(--ios-tertiary)', backgroundColor: activo ? tinte('var(--ios-green)') : 'var(--ios-surface-2)' }}>
    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'currentColor' }} />
    {activo ? 'Activo' : 'Inactivo'}
  </span>
);

const Avatar = ({ user }) => {
  const color = ESTILO_ROL[user.rol]?.color || 'var(--ios-secondary)';
  return (
    <span className="w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0"
      style={{ color, backgroundColor: tinte(color, 16), opacity: user.activo ? 1 : 0.55 }}>
      {iniciales(user.nombre)}
    </span>
  );
};

// Curso (y correo del tutor) del estudiante o especialidad del docente
const DetalleUsuario = ({ user }) => {
  if (user.estudiante?.curso) {
    return (
      <div className="text-[12px]" style={{ color: 'var(--ios-label)' }}>
        <span className="flex items-center gap-1.5 font-semibold"><School size={12} /> {user.estudiante.curso.nivel}° {user.estudiante.curso.paralelo}</span>
        {user.estudiante.emailTutor && (
          <span className="flex items-center gap-1.5 text-[11px] mt-0.5" style={{ color: 'var(--ios-secondary)' }} title="Correo del tutor">
            <Mail size={11} /> Tutor: {user.estudiante.emailTutor}
          </span>
        )}
      </div>
    );
  }
  const materias = materiasDelDocente(user);
  if (materias.length) {
    return (
      <div className="flex flex-wrap gap-1">
        {materias.map((m) => (
          <span key={m.id} className="text-[10.5px] font-bold px-2 py-0.5 rounded-md"
            style={{ color: ESTILO_ROL.PROFESOR.color, backgroundColor: tinte(ESTILO_ROL.PROFESOR.color, 12) }}>
            {m.nombre}
          </span>
        ))}
      </div>
    );
  }
  if (user.docente?.especialidad) {
    return <span className="text-[12px]" style={{ color: 'var(--ios-label)' }} title="Especialidad registrada como texto: edita al docente para marcar sus materias">{user.docente.especialidad}</span>;
  }
  return <span className="text-[12px]" style={{ color: 'var(--ios-tertiary)' }}>—</span>;
};

const etiquetaCampo = 'block text-[11px] font-semibold uppercase tracking-wider mb-1.5';

const Usuarios = () => {
  // Página actual del listado (paginado en el servidor) y totales por rol
  const [listado, setListado]         = useState({ usuarios: [], total: 0, conteos: {} });
  const [pagina, setPagina]           = useState(1);
  const [filtroCurso, setFiltroCurso] = useState('');
  const [recarga, setRecarga]         = useState(0);
  const [cursos, setCursos]           = useState([]);
  const [materias, setMaterias]       = useState([]);
  const [buscarMateria, setBuscarMateria] = useState('');
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState('');
  const [filtroRol, setFiltroRol]     = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData]       = useState(FORM_VACIO);
  const [localError, setLocalError]   = useState('');
  const [guardando, setGuardando]     = useState(false);
  const [confirmarEstado, setConfirmarEstado] = useState(null); // usuario a activar/desactivar
  const [errorPagina, setErrorPagina] = useState('');
  const [opcionesAcceso, setOpcionesAcceso] = useState({ invitacionDisponible: false, envioCorreos: 'desactivado' });
  const [resultadoAcceso, setResultadoAcceso] = useState(null); // { usuario, acceso } tras crear o restablecer
  const [confirmarAcceso, setConfirmarAcceso] = useState(null); // { usuario, metodo }
  const [copiada, setCopiada] = useState(false);
  // Carga autorizada del docente (designaciones). `inicial` sirve para enviar solo si cambió.
  const [carga, setCarga] = useState({ designaciones: [], inicial: '[]', resumen: null, historial: [], gestion: null, cargando: false });

  // Vuelve a pedir la página actual (después de crear, editar o activar/desactivar)
  const fetchUsuarios = () => setRecarga((n) => n + 1);

  // Al cambiar un filtro se vuelve a la página 1
  const cambiarFiltro = (setter) => (valor) => { setter(valor); setPagina(1); };

  // Catálogos del formulario (una sola vez)
  useEffect(() => {
    Promise.all([getCursos(), getMaterias(), getOpcionesAcceso().catch(() => null)])
      .then(([listaCursos, listaMaterias, opciones]) => {
        if (opciones) setOpcionesAcceso(opciones);
        setCursos((listaCursos || []).sort((a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo)));
        setMaterias((listaMaterias || []).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      })
      .catch((err) => setErrorPagina(err.response?.data?.error || 'No se pudieron cargar los cursos y materias'));
  }, []);

  // Listado: solo la página pedida, filtrada en el servidor
  useEffect(() => {
    let vigente = true;
    setLoading(true); // eslint-disable-line react-hooks/set-state-in-effect
    getUsuarios({
      pagina, porPagina: 25, q: search || undefined, rol: filtroRol || undefined,
      estado: filtroEstado || undefined, cursoId: filtroCurso || undefined,
    })
      .then((datos) => { if (vigente) { setListado(datos); setErrorPagina(''); } })
      .catch((err) => vigente && setErrorPagina(err.response?.data?.error || 'No se pudieron cargar los usuarios'))
      .finally(() => vigente && setLoading(false));
    return () => { vigente = false; };
  }, [pagina, search, filtroRol, filtroEstado, filtroCurso, recarga]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setLocalError('');
  };

  const handleOpenModal = (user = null) => {
    if (user) {
      setEditingUser(user);
      setFormData({
        nombre: user.nombre,
        email: user.email,
        genero: user.genero || '',
        rol: user.rol,
        cursoId: user.estudiante?.curso?.id || '',
        emailTutor: user.estudiante?.emailTutor || '',
        materiasIds: materiasDelDocente(user).map((m) => m.id),
      });
    } else {
      setEditingUser(null);
      setFormData({ ...FORM_VACIO, acceso: opcionesAcceso.invitacionDisponible ? 'INVITACION' : 'TEMPORAL' });
    }
    setLocalError('');
    setBuscarMateria('');
    setIsModalOpen(true);
    setCarga({ designaciones: [], inicial: '[]', resumen: null, historial: [], gestion: null, cargando: user?.rol === 'PROFESOR' });
    if (user?.rol === 'PROFESOR') {
      getCargaDocente(user.id)
        .then((r) => {
          const designaciones = r.vigentes.map((d) => ({ tipo: d.tipo, horasMes: String(d.horasMes), numeroItem: d.numeroItem || '', observacion: d.observacion || '' }));
          setCarga({
            designaciones,
            inicial: JSON.stringify(normalizarDesignaciones(designaciones)),
            resumen: r.resumen,
            historial: r.historial,
            gestion: r.gestion,
            semanasPorMes: r.resumen?.parametros?.semanasPorMes,
            cargando: false,
          });
        })
        .catch(() => setCarga((c) => ({ ...c, cargando: false, error: 'No se pudo cargar la carga autorizada' })));
    }
  };

  const alternarMateria = (id) => {
    setFormData((prev) => ({
      ...prev,
      materiasIds: prev.materiasIds.includes(id) ? prev.materiasIds.filter((x) => x !== id) : [...prev.materiasIds, id],
    }));
    setLocalError('');
  };

  // Docente antiguo con especialidad solo en texto: puede guardarse sin marcar materias
  const especialidadSoloTexto = editingUser?.rol === 'PROFESOR' && !materiasDelDocente(editingUser).length
    ? editingUser.docente?.especialidad || ''
    : '';

  // Solo un Administrativo puede pasar a Docente; los demás roles no cambian
  const rolEditable = !editingUser || editingUser.rol === 'ADMINISTRATIVO';
  const opcionesRol = !editingUser
    ? ROLES_CREABLES
    : editingUser.rol === 'ADMINISTRATIVO' ? ['ADMINISTRATIVO', 'PROFESOR'] : [editingUser.rol];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');

    const { rol } = formData;
    if (rol === 'ESTUDIANTE' && !formData.cursoId) {
      setLocalError('Seleccione el curso del estudiante');
      return;
    }
    if (rol === 'ESTUDIANTE' && !formData.emailTutor.trim()) {
      setLocalError('Ingrese el correo del tutor: recibe los avisos de riesgo y de faltas');
      return;
    }
    if (rol === 'PROFESOR' && !formData.materiasIds.length && !especialidadSoloTexto) {
      setLocalError('Elige al menos una materia que dicte el docente');
      return;
    }
    const errorCarga = rol === 'PROFESOR' ? errorDesignaciones(carga.designaciones) : '';
    if (errorCarga) {
      setLocalError(errorCarga);
      return;
    }
    const designaciones = normalizarDesignaciones(carga.designaciones);
    const cargaCambio = rol === 'PROFESOR' && !carga.cargando && JSON.stringify(designaciones) !== carga.inicial;

    // Solo se envían los campos que corresponden al rol
    const datos = { nombre: formData.nombre, email: formData.email, rol, genero: formData.genero || null };
    if (!editingUser) datos.acceso = formData.acceso;
    if (rol === 'ESTUDIANTE') {
      datos.cursoId = formData.cursoId;
      datos.emailTutor = formData.emailTutor;
    }
    // Materias del docente (si es un docente antiguo y no se marcó ninguna, se conserva su texto)
    if (rol === 'PROFESOR' && formData.materiasIds.length) datos.materiasIds = formData.materiasIds;

    try {
      setGuardando(true);
      let usuarioId = editingUser?.id;
      if (editingUser) {
        await updateUsuario(editingUser.id, datos);
      } else {
        const nuevo = await createUsuario(datos);
        usuarioId = nuevo.id;
        setCopiada(false);
        setResultadoAcceso({ usuario: nuevo, acceso: nuevo.acceso, creado: true });
      }
      // Carga autorizada (después de guardar el usuario: el docente ya existe)
      if (cargaCambio && usuarioId) {
        try {
          await guardarCargaDocente(usuarioId, designaciones, carga.gestion || undefined);
        } catch (err) {
          setErrorPagina(`El usuario se guardó, pero no su carga autorizada: ${err.response?.data?.error || 'inténtalo de nuevo desde Editar'}`);
        }
      }
      setIsModalOpen(false);
      fetchUsuarios();
    } catch (err) {
      console.error(err);
      setLocalError(err.response?.data?.error || 'Error al guardar usuario');
    } finally {
      setGuardando(false);
    }
  };

  const handleToggle = async () => {
    const user = confirmarEstado;
    setConfirmarEstado(null);
    setErrorPagina('');
    try {
      await toggleEstadoUsuario(user.id);
      fetchUsuarios();
    } catch (err) {
      console.error(err);
      setErrorPagina(err.response?.data?.error || 'No se pudo cambiar el estado del usuario');
    }
  };

  // Reenviar invitación o generar contraseña temporal (tras confirmar)
  const handleAcceso = async () => {
    const { usuario, metodo } = confirmarAcceso;
    setConfirmarAcceso(null);
    setErrorPagina('');
    try {
      const r = metodo === 'TEMPORAL' ? await generarContrasenaTemporal(usuario.id) : await reenviarInvitacion(usuario.id);
      setCopiada(false);
      setResultadoAcceso({ usuario, acceso: r });
      fetchUsuarios();
    } catch (err) {
      setErrorPagina(err.response?.data?.mensaje || err.response?.data?.error || 'No se pudo restablecer el acceso');
    }
  };

  const copiarTemporal = async (texto) => {
    try { await navigator.clipboard.writeText(texto); setCopiada(true); } catch { setCopiada(false); }
  };

  const filtered = listado.usuarios;
  const conteos = listado.conteos || {};
  const conteo = (rol) => conteos[rol] ?? 0;
  const inactivos = conteos.inactivos ?? 0;
  const hayFiltros = Boolean(search || filtroRol || filtroEstado || filtroCurso);
  const limpiarFiltros = () => { setSearch(''); setFiltroRol(''); setFiltroEstado(''); setFiltroCurso(''); setPagina(1); };
  const pestanas = [
    { valor: '', texto: 'Todos', n: conteos.total ?? 0 },
    ...['ESTUDIANTE', 'PROFESOR', 'ADMINISTRATIVO', 'DIRECTOR'].map((rol) => ({ valor: rol, texto: ESTILO_ROL[rol].plural, n: conteo(rol) })),
  ];

  const acciones = (user) => (
    <div className="flex justify-end gap-1">
      <button
        type="button"
        onClick={() => handleOpenModal(user)}
        title="Editar"
        aria-label={`Editar a ${user.nombre}`}
        className="p-2 rounded-xl transition-all active:scale-95"
        style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
      >
        <Edit2 size={14} />
      </button>
      {user.rol !== 'DIRECTOR' && user.activo && opcionesAcceso.invitacionDisponible && (
        <button
          type="button"
          onClick={() => setConfirmarAcceso({ usuario: user, metodo: 'INVITACION' })}
          title="Enviar invitación por correo"
          aria-label={`Enviar invitación a ${user.nombre}`}
          className="p-2 rounded-xl transition-all active:scale-95"
          style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
        >
          <Send size={14} />
        </button>
      )}
      {user.rol !== 'DIRECTOR' && user.activo && (
        <button
          type="button"
          onClick={() => setConfirmarAcceso({ usuario: user, metodo: 'TEMPORAL' })}
          title="Generar contraseña temporal"
          aria-label={`Generar contraseña temporal para ${user.nombre}`}
          className="p-2 rounded-xl transition-all active:scale-95"
          style={{ color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') }}
        >
          <KeyRound size={14} />
        </button>
      )}
      {user.rol !== 'DIRECTOR' && (
        <button
          type="button"
          onClick={() => setConfirmarEstado(user)}
          title={user.activo ? 'Desactivar' : 'Activar'}
          aria-label={`${user.activo ? 'Desactivar' : 'Activar'} a ${user.nombre}`}
          className="p-2 rounded-xl transition-all active:scale-95"
          style={user.activo
            ? { color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }
            : { color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}
        >
          <Power size={14} />
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-5">

      {/* Encabezado */}
      <div className="ios-card p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
            <Users size={20} />
          </span>
          <div>
            <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Gestión de usuarios</h2>
            <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
              Crea docentes, administrativos y estudiantes, y activa o desactiva su acceso
            </p>
          </div>
        </div>
        <button id="btn-nuevo-usuario" onClick={() => handleOpenModal()} className="ios-btn-primary text-[13px] flex items-center gap-2">
          <Plus size={15} /> Nuevo usuario
        </button>
      </div>

      {errorPagina && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={15} /> {errorPagina}
        </div>
      )}

      {/* Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: GraduationCap, texto: 'Estudiantes', valor: conteo('ESTUDIANTE'), color: ESTILO_ROL.ESTUDIANTE.color },
          { icon: BookOpen, texto: 'Docentes', valor: conteo('PROFESOR'), color: ESTILO_ROL.PROFESOR.color },
          { icon: Briefcase, texto: 'Administrativos', valor: conteo('ADMINISTRATIVO'), color: ESTILO_ROL.ADMINISTRATIVO.color },
          { icon: UserX, texto: 'Inactivos', valor: inactivos, color: 'var(--ios-secondary)' },
        ].map(({ icon: Icono, texto: t, valor, color }) => (
          <div key={t} className="ios-card p-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
              <Icono size={19} />
            </span>
            <div>
              <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{loading ? '—' : valor}</div>
              <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{t}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Filtros */}
      <div className="ios-card p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar por rol">
          {pestanas.map(({ valor, texto: t, n }) => {
            const activa = filtroRol === valor;
            return (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={activa}
                onClick={() => { cambiarFiltro(setFiltroRol)(valor); if (valor && valor !== 'ESTUDIANTE') setFiltroCurso(''); }}
                className="px-3 py-1.5 rounded-xl text-[12px] font-bold flex items-center gap-1.5 transition-all"
                style={activa
                  ? { backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' }
                  : { backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)' }}
              >
                {t}
                <span className="text-[10px] px-1.5 rounded-md" style={{ backgroundColor: activa ? 'rgba(255,255,255,0.25)' : 'var(--ios-surface-2)' }}>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <Buscador
            className="flex-1"
            valor={search}
            onCambiar={cambiarFiltro(setSearch)}
            retardo={350}
            placeholder="Buscar por nombre o correo…"
            etiqueta="Buscar usuario"
          />
          {(filtroRol === '' || filtroRol === 'ESTUDIANTE') && (
            <select value={filtroCurso} onChange={(e) => cambiarFiltro(setFiltroCurso)(e.target.value)} className="ios-select" aria-label="Filtrar estudiantes por curso">
              <option value="">Todos los cursos</option>
              {[...new Set(cursos.map((c) => c.nivel))].map((n) => (
                <optgroup key={n} label={`${n}.º de secundaria`}>
                  {cursos.filter((c) => c.nivel === n).map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
                </optgroup>
              ))}
            </select>
          )}
          <select value={filtroEstado} onChange={(e) => cambiarFiltro(setFiltroEstado)(e.target.value)} className="ios-select" aria-label="Filtrar por estado">
            <option value="">Todos los estados</option>
            <option value="ACTIVO">Activos</option>
            <option value="INACTIVO">Inactivos</option>
          </select>
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium" style={{ color: 'var(--ios-tertiary)' }}>
          <span>{loading ? 'Buscando…' : `${listado.total.toLocaleString('es-BO')} resultado${listado.total === 1 ? '' : 's'}`}</span>
          {hayFiltros && (
            <button type="button" onClick={limpiarFiltros} className="font-bold" style={{ color: 'var(--ios-blue)' }}>Limpiar filtros</button>
          )}
        </div>
      </div>

      {/* Lista */}
      {loading && filtered.length === 0 ? (
        <Cargando texto="Cargando usuarios…" alto="h-48" />
      ) : filtered.length === 0 ? (
        <EstadoVacio
          titulo="No se encontraron usuarios"
          texto={hayFiltros ? 'Pruebe con otra búsqueda o quite algún filtro.' : undefined}
          accion={hayFiltros ? <button type="button" onClick={limpiarFiltros} className="ios-btn-ghost text-[12px]">Limpiar filtros</button> : undefined}
        />
      ) : (
        <>
          {/* Computadora: tabla */}
          <div className="ios-card overflow-x-auto p-0 hidden md:block">
            <table className="w-full text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                  {['Usuario', 'Curso / especialidad', 'Rol', 'Estado', ''].map((t, i) => (
                    <th key={i} className={`px-5 py-3 text-[10px] font-bold uppercase tracking-wider ${i === 4 ? 'text-right' : ''}`} style={{ color: 'var(--ios-secondary)' }}>
                      {t || 'Acciones'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => (
                  <tr key={user.id} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar user={user} />
                        <div className="min-w-0">
                          <div className="font-semibold text-[13px] truncate" style={{ color: user.activo ? 'var(--ios-label)' : 'var(--ios-secondary)' }}>{user.nombre}</div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--ios-secondary)' }}>{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3"><DetalleUsuario user={user} /></td>
                    <td className="px-5 py-3"><InsigniaRol rol={user.rol} /></td>
                    <td className="px-5 py-3"><div className="flex flex-wrap gap-1.5"><InsigniaEstado activo={user.activo} /><InsigniaAcceso acceso={user.acceso} /></div></td>
                    <td className="px-5 py-3">{acciones(user)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Celular: tarjetas */}
          <div className="md:hidden space-y-3">
            {filtered.map((user) => (
              <div key={user.id} className="ios-card p-4">
                <div className="flex items-start gap-3">
                  <Avatar user={user} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[13px] truncate" style={{ color: 'var(--ios-label)' }}>{user.nombre}</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--ios-secondary)' }}>{user.email}</div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <InsigniaRol rol={user.rol} />
                      <InsigniaEstado activo={user.activo} />
                      <InsigniaAcceso acceso={user.acceso} />
                    </div>
                  </div>
                  {acciones(user)}
                </div>
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                  <DetalleUsuario user={user} />
                </div>
              </div>
            ))}
          </div>

          <div className="ios-card px-4 py-3" style={{ opacity: loading ? 0.6 : 1 }}>
            <Paginacion pagina={pagina} porPagina={listado.porPagina || 25} total={listado.total} onCambiar={setPagina} />
            {listado.total <= (listado.porPagina || 25) && (
              <span className="text-[11.5px] font-medium" style={{ color: 'var(--ios-secondary)' }}>{listado.total} usuario{listado.total === 1 ? '' : 's'}</span>
            )}
          </div>
        </>
      )}

      {/* Confirmación de activar / desactivar */}
      {confirmarEstado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
          role="dialog" aria-modal="true">
          <div className="w-full max-w-md p-6 space-y-4 rounded-3xl"
            style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}>
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={confirmarEstado.activo
                  ? { color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }
                  : { color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                <Power size={20} />
              </span>
              <div>
                <h3 className="text-[16px] font-bold" style={{ color: 'var(--ios-label)' }}>
                  {confirmarEstado.activo ? 'Desactivar' : 'Activar'} a {confirmarEstado.nombre}
                </h3>
                <p className="text-[13px] mt-1.5 leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>
                  {confirmarEstado.activo
                    ? (confirmarEstado.rol === 'ESTUDIANTE'
                      ? 'No podrá ingresar al sistema y dejará de aparecer en las listas de notas y asistencia del docente. Su historial académico se conserva.'
                      : 'No podrá ingresar al sistema y se cerrarán sus sesiones abiertas. Sus datos se conservan.')
                    : (confirmarEstado.rol === 'ESTUDIANTE'
                      ? 'Podrá volver a ingresar y aparecerá otra vez en las listas del docente, con todo su historial.'
                      : 'Podrá volver a ingresar al sistema.')}
                </p>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setConfirmarEstado(null)} className="ios-btn-ghost text-[13px]">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleToggle}
                className="text-[13px] font-bold px-5 py-2.5 rounded-xl text-white transition-all active:scale-95"
                style={{ backgroundColor: confirmarEstado.activo ? 'var(--ios-red)' : 'var(--ios-green)' }}
              >
                {confirmarEstado.activo ? 'Desactivar' : 'Activar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación: reenviar invitación o generar contraseña temporal */}
      {confirmarAcceso && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }} role="dialog" aria-modal="true">
          <div className="w-full max-w-md p-6 space-y-4 rounded-3xl" style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}>
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{ color: confirmarAcceso.metodo === 'TEMPORAL' ? 'var(--ios-orange)' : 'var(--ios-blue)', backgroundColor: confirmarAcceso.metodo === 'TEMPORAL' ? tinte('var(--ios-orange)') : 'var(--ios-blue-light)' }}>
                {confirmarAcceso.metodo === 'TEMPORAL' ? <KeyRound size={20} /> : <Send size={20} />}
              </span>
              <div>
                <h3 className="text-[16px] font-bold" style={{ color: 'var(--ios-label)' }}>
                  {confirmarAcceso.metodo === 'TEMPORAL' ? 'Generar contraseña temporal' : 'Enviar invitación'} · {confirmarAcceso.usuario.nombre}
                </h3>
                <p className="text-[13px] mt-1.5 leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>
                  {confirmarAcceso.metodo === 'TEMPORAL'
                    ? 'Su contraseña actual dejará de funcionar y se cerrarán sus sesiones. La temporal se mostrará una sola vez y deberá cambiarla al ingresar.'
                    : `Se enviará a ${confirmarAcceso.usuario.email} un enlace para crear una nueva contraseña (vence en 72 horas). Las invitaciones anteriores dejan de valer.`}
                </p>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setConfirmarAcceso(null)} className="ios-btn-ghost text-[13px]">Cancelar</button>
              <button type="button" onClick={handleAcceso} className="ios-btn-primary text-[13px]">
                {confirmarAcceso.metodo === 'TEMPORAL' ? 'Generar' : 'Enviar invitación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resultado: invitación enviada o contraseña temporal (se muestra UNA sola vez) */}
      {resultadoAcceso && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }} role="dialog" aria-modal="true">
          <div className="w-full max-w-md p-6 space-y-4 rounded-3xl" style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}>
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                <CheckCircle size={20} />
              </span>
              <div className="min-w-0">
                <h3 className="text-[16px] font-bold" style={{ color: 'var(--ios-label)' }}>
                  {resultadoAcceso.creado ? 'Usuario creado' : 'Acceso restablecido'}
                </h3>
                <p className="text-[12px] truncate" style={{ color: 'var(--ios-secondary)' }}>{resultadoAcceso.usuario.nombre} · {resultadoAcceso.usuario.email}</p>
              </div>
            </div>
            {resultadoAcceso.acceso?.metodo === 'TEMPORAL' ? (
              <div className="space-y-2">
                <p className="text-[12.5px]" style={{ color: 'var(--ios-secondary)' }}>Contraseña temporal (entréguela en persona; <strong>no se volverá a mostrar</strong>):</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2.5 rounded-xl text-[17px] font-bold tracking-wider text-center select-all" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}>
                    {resultadoAcceso.acceso.contrasenaTemporal}
                  </code>
                  <button type="button" onClick={() => copiarTemporal(resultadoAcceso.acceso.contrasenaTemporal)} className="ios-btn-ghost text-[12px] flex items-center gap-1.5">
                    {copiada ? <CheckCircle size={14} /> : <Copy size={14} />} {copiada ? 'Copiada' : 'Copiar'}
                  </button>
                </div>
                <p className="text-[11.5px]" style={{ color: 'var(--ios-tertiary)' }}>
                  Vence: {fechaHora(resultadoAcceso.acceso.expiraEn)}. En su primer ingreso deberá crear su contraseña personal y activar la verificación en dos pasos.
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-xl flex items-start gap-2 text-[12.5px] font-semibold"
                style={resultadoAcceso.acceso?.enviada ? { color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' } : { color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') }}>
                <Mail size={15} className="flex-shrink-0 mt-0.5" /> {resultadoAcceso.acceso?.mensaje}
              </div>
            )}
            <div className="flex justify-end">
              <button type="button" onClick={() => setResultadoAcceso(null)} className="ios-btn-primary text-[13px]">Listo</button>
            </div>
          </div>
        </div>
      )}

      {/* Formulario crear / editar */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
          role="dialog" aria-modal="true">
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl"
            style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}
          >
            <div className="px-6 py-4 flex justify-between items-center gap-3"
              style={{ borderBottom: '1px solid var(--ios-separator-2)' }}>
              <div className="flex items-center gap-3 min-w-0">
                {editingUser ? <Avatar user={editingUser} /> : (
                  <span className="w-9 h-9 rounded-full flex items-center justify-center"
                    style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}>
                    <Plus size={18} />
                  </span>
                )}
                <div className="min-w-0">
                  <h3 className="text-[16px] font-bold" style={{ color: 'var(--ios-label)' }}>
                    {editingUser ? 'Editar usuario' : 'Nuevo usuario'}
                  </h3>
                  {editingUser && <p className="text-[11px] truncate" style={{ color: 'var(--ios-secondary)' }}>{editingUser.email}</p>}
                </div>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} aria-label="Cerrar"
                className="p-2 rounded-xl" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className={etiquetaCampo} style={{ color: 'var(--ios-secondary)' }}>Rol</label>
                {rolEditable ? (
                  <div className={`grid gap-2 ${opcionesRol.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} role="radiogroup" aria-label="Rol">
                    {opcionesRol.map((rol) => {
                      const estilo = ESTILO_ROL[rol];
                      const Icono = estilo.icon;
                      const elegido = formData.rol === rol;
                      return (
                        <button
                          key={rol}
                          type="button"
                          role="radio"
                          aria-checked={elegido}
                          onClick={() => handleInputChange({ target: { name: 'rol', value: rol } })}
                          className="flex flex-col items-center gap-1.5 py-3 rounded-2xl text-[12px] font-bold transition-all"
                          style={elegido
                            ? { color: estilo.color, backgroundColor: tinte(estilo.color, 14), boxShadow: `inset 0 0 0 1.5px ${estilo.color}` }
                            : { color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}
                        >
                          <Icono size={18} />
                          {ETIQUETA_ROL[rol]}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <InsigniaRol rol={formData.rol} />
                    <div className="text-[11px] mt-1.5" style={{ color: 'var(--ios-tertiary)' }}>
                      El rol de este usuario no se puede cambiar.
                    </div>
                  </>
                )}
              </div>

              {[
                { label: 'Nombre completo', name: 'nombre', type: 'text', required: true },
                { label: 'Correo electrónico', name: 'email', type: 'email', required: true },
              ].map(field => (
                <div key={field.name}>
                  <label className={etiquetaCampo} style={{ color: 'var(--ios-secondary)' }}>{field.label}</label>
                  <input type={field.type} name={field.name} value={formData[field.name]}
                    onChange={handleInputChange} required={field.required} className="ios-input" />
                </div>
              ))}

              <div>
                <label className={etiquetaCampo} style={{ color: 'var(--ios-secondary)' }} htmlFor="usuario-genero">
                  {formData.rol === 'ESTUDIANTE' ? 'Sexo (registro oficial)' : 'Género (opcional)'}
                </label>
                <select id="usuario-genero" name="genero" value={formData.genero} onChange={handleInputChange} className="ios-select w-full">
                  {GENEROS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
                {formData.rol === 'ESTUDIANTE' && (
                  <div className="text-[11px] mt-1" style={{ color: 'var(--ios-tertiary)' }}>Se usa en la columna SEXO (F/M) de la filiación del registro oficial en Excel.</div>
                )}
              </div>

              {editingUser ? (
                <div className="p-3 rounded-xl text-[11.5px] flex items-start gap-2" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)' }}>
                  <KeyRound size={14} className="flex-shrink-0 mt-0.5" />
                  La contraseña es personal: nadie puede verla ni escribirla por el usuario. Si perdió el acceso, use en la lista «Enviar invitación» o «Contraseña temporal».
                </div>
              ) : (
                <div>
                  <span className={etiquetaCampo} style={{ color: 'var(--ios-secondary)' }}>Acceso a la cuenta</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Acceso a la cuenta">
                    {[
                      { valor: 'INVITACION', icono: Send, titulo: 'Invitación por correo', detalle: opcionesAcceso.invitacionDisponible ? 'La persona crea su contraseña con un enlace (vence en 72 h).' : 'No disponible: el envío de correos está desactivado.', disponible: opcionesAcceso.invitacionDisponible },
                      { valor: 'TEMPORAL', icono: KeyRound, titulo: 'Contraseña temporal', detalle: 'Se muestra una sola vez; la persona la cambia en su primer ingreso (vence en 72 h).', disponible: true },
                    ].map(({ valor, icono: Icono, titulo, detalle, disponible }) => {
                      const elegido = formData.acceso === valor;
                      return (
                        <button key={valor} type="button" role="radio" aria-checked={elegido} disabled={!disponible}
                          onClick={() => setFormData((prev) => ({ ...prev, acceso: valor }))}
                          className="text-left p-3 rounded-2xl transition-all disabled:opacity-50"
                          style={elegido ? { backgroundColor: 'var(--ios-blue-light)', boxShadow: 'inset 0 0 0 1.5px var(--ios-blue)' } : { backgroundColor: 'var(--ios-bg)' }}>
                          <span className="flex items-center gap-1.5 text-[12.5px] font-bold" style={{ color: elegido ? 'var(--ios-blue)' : 'var(--ios-label)' }}><Icono size={14} /> {titulo}</span>
                          <span className="block text-[11px] mt-1" style={{ color: 'var(--ios-secondary)' }}>{detalle}</span>
                        </button>
                      );
                    })}
                  </div>
                  {['prueba', 'redirigido'].includes(opcionesAcceso.envioCorreos) && formData.acceso === 'INVITACION' && (
                    <p className="text-[11px] mt-1.5" style={{ color: 'var(--ios-orange)' }}>Modo {opcionesAcceso.envioCorreos}: la invitación llegará al correo de prueba configurado, no a la persona.</p>
                  )}
                </div>
              )}

              {formData.rol === 'ESTUDIANTE' && (
                <div className="p-4 rounded-2xl space-y-4" style={{ backgroundColor: tinte(ESTILO_ROL.ESTUDIANTE.color, 7) }}>
                  <div>
                    <label className={etiquetaCampo} style={{ color: 'var(--ios-secondary)' }}>Curso</label>
                    <select name="cursoId" value={formData.cursoId || ''} onChange={handleInputChange}
                      required className="ios-select w-full">
                      <option value="">Seleccionar curso</option>
                      {cursos.map(c => (
                        <option key={c.id} value={c.id}>{c.nivel}° {c.paralelo}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={etiquetaCampo} style={{ color: 'var(--ios-secondary)' }}>Correo del tutor</label>
                    <input type="email" name="emailTutor" value={formData.emailTutor}
                      onChange={handleInputChange} required className="ios-input" />
                    <div className="text-[11px] mt-1" style={{ color: 'var(--ios-tertiary)' }}>
                      Recibe los avisos de riesgo académico y de exceso de faltas.
                    </div>
                  </div>
                </div>
              )}

              {formData.rol === 'PROFESOR' && (
                <div className="p-4 rounded-2xl space-y-2.5" style={{ backgroundColor: tinte(ESTILO_ROL.PROFESOR.color, 7) }}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`${etiquetaCampo} mb-0`} style={{ color: 'var(--ios-secondary)' }}>Especialidad · materias que dicta</span>
                    <span className="text-[11px] font-bold" style={{ color: ESTILO_ROL.PROFESOR.color }}>
                      {formData.materiasIds.length} elegida{formData.materiasIds.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {especialidadSoloTexto && (
                    <div className="text-[11px] p-2 rounded-lg" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-surface)' }}>
                      Especialidad anterior: «{especialidadSoloTexto}». Marca las materias que dicta para actualizarla.
                    </div>
                  )}

                  {materias.length === 0 ? (
                    <div className="text-[12px] p-3 rounded-xl" style={{ color: 'var(--ios-orange)', backgroundColor: 'var(--ios-orange-light)' }}>
                      Aún no hay materias registradas. El Administrativo debe registrarlas en Materias para poder elegirlas aquí.
                    </div>
                  ) : (
                    <>
                      {materias.length > 6 && (
                        <div className="relative">
                          <input type="search" value={buscarMateria} onChange={(e) => setBuscarMateria(e.target.value)}
                            placeholder="Buscar materia…" className="ios-input pl-9 text-[12px]" aria-label="Buscar materia" />
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto" role="group" aria-label="Materias que dicta">
                        {materias
                          .filter((m) => m.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                            .includes(buscarMateria.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
                          .map((m) => {
                            const elegida = formData.materiasIds.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                aria-pressed={elegida}
                                onClick={() => alternarMateria(m.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-bold transition-all active:scale-95"
                                style={elegida
                                  ? { color: '#FFFFFF', backgroundColor: ESTILO_ROL.PROFESOR.color }
                                  : { color: 'var(--ios-label)', backgroundColor: 'var(--ios-surface)', boxShadow: 'inset 0 0 0 1px var(--ios-separator)' }}
                                title={`Niveles: ${nivelesDeMateria(m).map((n) => `${n}°`).join(', ')}`}
                              >
                                {elegida ? <X size={12} /> : <Plus size={12} />}
                                {m.nombre}
                              </button>
                            );
                          })}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
                        Toca las materias que dicta el docente (puedes elegir varias). Si falta alguna, el Administrativo puede registrarla en Materias.
                      </div>
                    </>
                  )}
                </div>
              )}

              {formData.rol === 'PROFESOR' && (
                <CargaAutorizadaForm
                  designaciones={carga.designaciones}
                  onChange={(designaciones) => { setCarga((c) => ({ ...c, designaciones })); setLocalError(''); }}
                  resumen={carga.resumen}
                  historial={carga.historial}
                  gestion={carga.gestion}
                  semanasPorMes={carga.semanasPorMes ?? 4}
                  cargando={carga.cargando}
                />
              )}
              {carga.error && <p className="text-[11.5px] font-semibold" style={{ color: 'var(--ios-red)' }}>{carga.error}</p>}

              {localError && (
                <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                  <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> {localError}
                </div>
              )}

              <div className="pt-2 flex gap-2 justify-end">
                <button type="button" onClick={() => setIsModalOpen(false)} className="ios-btn-ghost text-[13px]">
                  Cancelar
                </button>
                <button type="submit" disabled={guardando} className="ios-btn-primary text-[13px] flex items-center gap-2">
                  {guardando && <Loader2 size={14} className="animate-spin" />}
                  {guardando ? 'Guardando...' : editingUser ? 'Guardar cambios' : 'Crear usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Usuarios;
