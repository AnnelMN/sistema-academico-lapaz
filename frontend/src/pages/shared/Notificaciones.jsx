import { useEffect, useMemo, useState } from 'react';
import {
  Mail, Send, Bell, CheckCircle, Clock, AlertCircle, Info, Loader2, AlertTriangle, CalendarX,
  ChevronDown, ChevronRight, XCircle, RefreshCw, Gauge, CalendarClock, Ban, RotateCcw, PlugZap,
  FileX, TrendingDown, ClipboardList, Undo2, FlaskConical, Hourglass, ShieldCheck,
} from 'lucide-react';
import notificacionesService from '../../services/notificaciones.service';
import Buscador from '../../components/ui/Buscador';
import Paginacion from '../../components/ui/Paginacion';
import SelectorBuscable from '../../components/ui/SelectorBuscable';
import usePaginacion from '../../hooks/usePaginacion';
import { coincide } from '../../utils/texto';

// Notificaciones a los tutores (solo Director). Todos los correos pasan por la cola
// persistente del servidor: límite diario (450), reintentos, reprogramación y sin
// duplicados. «Enviado» = Gmail aceptó el correo (no garantiza que se haya leído).

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const MAX_MENSAJE = 2000; // el mismo límite que valida el servidor

const TIPO_CONFIG = {
  INASISTENCIA: { label: 'Inasistencia', color: 'var(--ios-orange)', icon: CalendarX },
  CORRECCION_ASISTENCIA: { label: 'Corrección de asistencia', color: 'var(--ios-green)', icon: Undo2 },
  TAREA_NO_PRESENTADA: { label: 'Actividad no presentada', color: '#B45309', icon: FileX },
  BAJO_RENDIMIENTO: { label: 'Bajo rendimiento', color: 'var(--ios-red)', icon: TrendingDown },
  RIESGO_ALTO: { label: 'Riesgo alto (IA)', color: '#8B5CF6', icon: AlertTriangle },
  EXCESO_FALTAS: { label: 'Exceso de faltas', color: 'var(--ios-orange)', icon: CalendarX },
  SEGUIMIENTO_MITAD: { label: 'Seguimiento (mitad)', color: 'var(--ios-blue)', icon: ClipboardList },
  SEGUIMIENTO_FIN: { label: 'Seguimiento (fin)', color: 'var(--ios-blue)', icon: ClipboardList },
  PRUEBA: { label: 'Correo de prueba', color: 'var(--ios-secondary)', icon: FlaskConical },
  CUENTA: { label: 'Cuenta de usuario', color: 'var(--ios-blue)', icon: ShieldCheck },
};

const ESTADO_CONFIG = {
  PENDIENTE: { label: 'Pendiente', icon: Clock, color: 'var(--ios-orange)' },
  PROCESANDO: { label: 'Procesando', icon: Loader2, color: 'var(--ios-blue)' },
  ENVIADO: { label: 'Enviado', icon: CheckCircle, color: 'var(--ios-green)' },
  REPROGRAMADO: { label: 'Reprogramado', icon: CalendarClock, color: '#8B5CF6' },
  FALLIDO: { label: 'Fallido', icon: XCircle, color: 'var(--ios-red)' },
  CANCELADO: { label: 'Cancelado', icon: Ban, color: 'var(--ios-secondary)' },
};

const MODOS = {
  desactivado: { label: 'Desactivado', color: 'var(--ios-secondary)', texto: 'No se envía ningún aviso automático ni manual (solo el correo de prueba).' },
  prueba: { label: 'Modo prueba', color: 'var(--ios-orange)', texto: 'Los avisos se generan, pero TODOS van solo al destinatario de prueba; ningún tutor recibe correos.' },
  redirigido: { label: 'Destinatario fijo', color: 'var(--ios-blue)', texto: 'Los avisos se envían completos (sin la marca [PRUEBA]), pero TODOS van solo a la cuenta configurada; ningún tutor recibe correos.' },
  real: { label: 'Envío real', color: 'var(--ios-green)', texto: 'Los avisos se envían a los tutores registrados.' },
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' }).format(date);
};


function KpiCard({ label, value, icon: Icon, color, detalle }) {
  return (
    <div className="ios-card p-4 flex items-center gap-3">
      <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
        <Icon size={19} />
      </span>
      <div className="min-w-0">
        <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{value}</div>
        <div className="text-[10px] font-semibold uppercase tracking-wide mt-1 truncate" style={{ color: 'var(--ios-tertiary)' }}>{label}</div>
        {detalle && <div className="text-[10.5px] truncate" style={{ color: 'var(--ios-secondary)' }}>{detalle}</div>}
      </div>
    </div>
  );
}

const Pildora = ({ color, icon: Icono, children }) => (
  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap" style={{ color, backgroundColor: tinte(color) }}>
    {Icono && <Icono size={11} />} {children}
  </span>
);

const Dato = ({ etiqueta, children }) => (
  <div className="text-[11.5px]">
    <span className="font-semibold" style={{ color: 'var(--ios-tertiary)' }}>{etiqueta}: </span>
    <span style={{ color: 'var(--ios-label)' }}>{children}</span>
  </div>
);

const Aviso = ({ aviso }) => {
  if (!aviso) return null;
  const color = aviso.type === 'success' ? 'var(--ios-green)' : aviso.type === 'error' ? 'var(--ios-red)' : 'var(--ios-blue)';
  const Icono = aviso.type === 'success' ? CheckCircle : aviso.type === 'error' ? AlertCircle : Info;
  return (
    <div role="status" className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color, backgroundColor: tinte(color, 14) }}>
      <Icono size={15} className="flex-shrink-0 mt-0.5" /> <span>{aviso.text}</span>
    </div>
  );
};

export default function Notificaciones() {
  const [data, setData] = useState({ kpis: null, historial: [], estudiantes: [], configuracion: null, cola: null, motivosManuales: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ estudianteId: '', tipo: 'RIESGO_ALTO', mensaje: '' });
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState(null);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [abierta, setAbierta] = useState(null);
  const [recargando, setRecargando] = useState(false);
  const [accion, setAccion] = useState(null); // 'verificar' | 'prueba' | id de una fila
  const [avisoCorreo, setAvisoCorreo] = useState(null);
  const [avisoFila, setAvisoFila] = useState(null);

  const aplicar = (result) => {
    setData(result);
    setForm((current) => ({
      ...current,
      tipo: result.motivosManuales?.[current.tipo] ? current.tipo : Object.keys(result.motivosManuales || {})[0] || current.tipo,
      // Nunca se elige un estudiante por defecto: el Director lo busca y elige
      estudianteId: result.estudiantes.some((est) => est.id === current.estudianteId) ? current.estudianteId : '',
    }));
  };

  useEffect(() => {
    const cargar = async () => {
      try {
        setLoading(true);
        setError('');
        aplicar(await notificacionesService.getNotificaciones());
      } catch (err) {
        setError(err.response?.data?.error || 'No se pudieron cargar las notificaciones');
      } finally {
        setLoading(false);
      }
    };
    cargar();
  }, []);

  const refrescar = async () => aplicar(await notificacionesService.getNotificaciones());
  const estudianteSeleccionado = data.estudiantes.find((est) => est.id === form.estudianteId);
  const modo = data.configuracion?.modo || 'desactivado';

  const handleEnviar = async (e) => {
    e.preventDefault();
    setMessage(null);
    if (!form.estudianteId) {
      setMessage({ type: 'error', text: data.estudiantes.length ? 'Elija el estudiante.' : 'No hay estudiantes con correo de tutor registrado.' });
      return;
    }
    if (!form.mensaje.trim()) {
      setMessage({ type: 'error', text: 'El mensaje no puede estar vacío.' });
      return;
    }
    try {
      setSending(true);
      setMessage({ type: 'info', text: 'Enviando notificación...' });
      const r = await notificacionesService.enviarNotificacionManual({
        estudianteId: form.estudianteId, tipo: form.tipo, mensaje: form.mensaje.trim(),
      });
      setMessage({ type: r.notificacion?.estado === 'ENVIADO' ? 'success' : 'info', text: r.mensaje });
      setForm((current) => ({ ...current, mensaje: '' }));
      await refrescar();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.mensaje || err.response?.data?.error || 'No se pudo enviar la notificación' });
      await refrescar().catch(() => {});
    } finally {
      setSending(false);
    }
  };

  const ejecutar = async (clave, fn, setAviso) => {
    setAccion(clave);
    setAviso(null);
    try {
      const r = await fn();
      setAviso({ type: r.notificacion && r.notificacion.estado !== 'ENVIADO' ? 'info' : 'success', text: r.mensaje || 'Listo.' });
      await refrescar();
    } catch (err) {
      setAviso({ type: 'error', text: err.response?.data?.mensaje || err.response?.data?.error || 'No se pudo completar la acción' });
      await refrescar().catch(() => {});
    } finally {
      setAccion(null);
    }
  };

  const historialFiltrado = useMemo(() => {
    return data.historial.filter((n) => (!filtroTipo || n.tipo === filtroTipo)
      && (!filtroEstado || n.estado === filtroEstado)
      && coincide(busqueda, n.estudiante, n.destinatario, n.asunto));
  }, [data.historial, filtroTipo, filtroEstado, busqueda]);

  const paginacion = usePaginacion(historialFiltrado, 20, `${filtroTipo}|${filtroEstado}|${busqueda}`);
  const opcionesEstudiantes = useMemo(
    () => data.estudiantes.map((est) => ({ valor: est.id, etiqueta: est.nombre, detalle: est.curso })),
    [data.estudiantes],
  );

  const recargar = async () => {
    setRecargando(true);
    try {
      await refrescar();
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudieron cargar las notificaciones');
    } finally {
      setRecargando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando notificaciones...</p>
      </div>
    );
  }

  const kpis = data.kpis || { enviadasHoy: 0, limiteDiario: 450, disponibles: 0, pendientes: 0, reprogramadas: 0, fallidas: 0, padresRegistrados: 0 };
  const conf = data.configuracion;
  const largo = form.mensaje.length;
  const modoInfo = MODOS[modo] || MODOS.desactivado;

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
            <Bell size={20} />
          </span>
          <div>
            <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Notificaciones a tutores</h2>
            <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
              Correos automáticos y avisos manuales. Los padres no tienen cuenta: solo reciben correos.
            </p>
          </div>
        </div>
        <button type="button" onClick={recargar} disabled={recargando} className="ios-btn-ghost text-[12px] flex items-center gap-2">
          <RefreshCw size={14} className={recargando ? 'animate-spin' : ''} /> Actualizar
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={15} /> <span className="flex-1">{error}</span>
          <button type="button" onClick={recargar} className="underline">Reintentar</button>
        </div>
      )}

      {/* Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard label="Enviadas hoy" value={kpis.enviadasHoy} icon={Send} color="var(--ios-green)" detalle={`${kpis.enviadas24h ?? 0} en las últimas 24 h`} />
        <KpiCard label="Límite diario" value={kpis.limiteDiario} icon={Gauge} color="var(--ios-blue)" detalle="Ventana móvil de 24 h" />
        <KpiCard label="Disponibles" value={kpis.disponibles} icon={Mail} color="var(--ios-blue)" detalle={data.cola?.cuotaLiberaEn ? `Libera: ${formatDate(data.cola.cuotaLiberaEn)}` : 'Envíos restantes'} />
        <KpiCard label="Pendientes" value={kpis.pendientes} icon={Clock} color="var(--ios-orange)" />
        <KpiCard label="Reprogramadas" value={kpis.reprogramadas} icon={CalendarClock} color="#8B5CF6" />
        <KpiCard label="Fallidas" value={kpis.fallidas} icon={XCircle} color="var(--ios-red)" detalle={kpis.fallidas ? 'No llegaron a Gmail' : null} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        {/* Historial */}
        <div className="xl:col-span-3 ios-card overflow-hidden">
          <div className="px-5 pt-4 pb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Historial</div>
            <span className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
              {historialFiltrado.length} de {data.historial.length} registros (los más recientes)
            </span>
          </div>
          <div className="px-5 pb-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Estudiante, correo o asunto…" etiqueta="Buscar en el historial" />
            <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="ios-input text-[12px] py-2.5" aria-label="Filtrar por tipo">
              <option value="">Todos los tipos</option>
              {Object.entries(TIPO_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className="ios-input text-[12px] py-2.5" aria-label="Filtrar por estado">
              <option value="">Todos los estados</option>
              {Object.entries(ESTADO_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          {avisoFila && <div className="px-5 pb-3"><Aviso aviso={avisoFila} /></div>}

          {data.historial.length === 0 ? (
            <div className="px-5 pb-8 pt-2 text-center">
              <Bell size={26} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Aún no hay notificaciones registradas.</p>
            </div>
          ) : historialFiltrado.length === 0 ? (
            <div className="px-5 pb-6 text-center text-[12.5px]" style={{ color: 'var(--ios-secondary)' }}>
              Ninguna notificación coincide con los filtros.{' '}
              <button type="button" className="font-bold" style={{ color: 'var(--ios-blue)' }} onClick={() => { setFiltroTipo(''); setFiltroEstado(''); setBusqueda(''); }}>Quitar filtros</button>
            </div>
          ) : (
            <ul>
              {paginacion.visibles.map((n) => {
                const tipo = TIPO_CONFIG[n.tipo] || { label: n.tipo, color: 'var(--ios-secondary)', icon: Bell };
                const estado = ESTADO_CONFIG[n.estado] || ESTADO_CONFIG.PENDIENTE;
                const TipoIcon = tipo.icon;
                const abiertaAqui = abierta === n.id;
                const cancelable = ['PENDIENTE', 'REPROGRAMADO', 'FALLIDO'].includes(n.estado);
                const reintentable = n.estado === 'FALLIDO' && Boolean(n.asunto);
                return (
                  <li key={n.id} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                    <button
                      type="button"
                      onClick={() => setAbierta(abiertaAqui ? null : n.id)}
                      className="w-full px-5 py-3 flex items-start gap-3 text-left transition-colors"
                      style={abiertaAqui ? { backgroundColor: 'var(--ios-bg)' } : undefined}
                      aria-expanded={abiertaAqui}
                    >
                      <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color: tipo.color, backgroundColor: tinte(tipo.color) }}>
                        <TipoIcon size={16} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-semibold" style={{ color: 'var(--ios-label)' }}>{n.estudiante}</span>
                          <Pildora color={tipo.color}>{n.manual ? `Manual · ${tipo.label}` : tipo.label}</Pildora>
                          <Pildora color={estado.color} icon={estado.icon}>{estado.label}</Pildora>
                        </span>
                        {n.asunto && <span className="block text-[11.5px] truncate mt-0.5" style={{ color: 'var(--ios-label)' }}>{n.asunto}</span>}
                        <span className="flex flex-wrap items-center gap-x-3 text-[11px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                          <span className="flex items-center gap-1 truncate"><Mail size={11} /> {n.destinatario}</span>
                          <span>{formatDate(n.enviadoEn || n.creadoEn)}</span>
                        </span>
                      </span>
                      <span className="pt-1" style={{ color: 'var(--ios-tertiary)' }}>{abiertaAqui ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                    </button>
                    {abiertaAqui && (
                      <div className="px-5 pb-4 pl-[68px] space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                          <Dato etiqueta="Generada">{formatDate(n.creadoEn)}</Dato>
                          <Dato etiqueta="Enviada">{n.enviadoEn ? formatDate(n.enviadoEn) : '—'}</Dato>
                          <Dato etiqueta="Programada para">{['PENDIENTE', 'REPROGRAMADO'].includes(n.estado) ? formatDate(n.programadoPara) : '—'}</Dato>
                          <Dato etiqueta="Reprogramada">{n.reprogramadoEn ? formatDate(n.reprogramadoEn) : '—'}</Dato>
                          <Dato etiqueta="Intentos">{n.intentos ?? 0}</Dato>
                          {n.destinoReal && <Dato etiqueta="Enviada en prueba a">{n.destinoReal}</Dato>}
                        </div>
                        {n.ultimoError && (
                          <p className="text-[11.5px] flex items-start gap-1.5" style={{ color: n.estado === 'FALLIDO' ? 'var(--ios-red)' : 'var(--ios-secondary)' }}>
                            <Info size={12} className="flex-shrink-0 mt-0.5" /> {n.ultimoError}
                          </p>
                        )}
                        <div className="p-3 rounded-xl text-[12px] leading-relaxed whitespace-pre-wrap break-words" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}>
                          {n.mensaje || 'Sin resumen registrado.'}
                        </div>
                        {n.estado === 'ENVIADO' && (
                          <p className="text-[10.5px]" style={{ color: 'var(--ios-tertiary)' }}>«Enviado» significa que Gmail aceptó el correo; no confirma que el tutor lo haya recibido o leído.</p>
                        )}
                        {(cancelable || reintentable) && (
                          <div className="flex flex-wrap gap-2">
                            {reintentable && (
                              <button type="button" disabled={accion === n.id || modo === 'desactivado'} className="ios-btn-ghost text-[11.5px] flex items-center gap-1.5"
                                onClick={() => ejecutar(n.id, async () => { await notificacionesService.reintentar(n.id); return { mensaje: 'Volvió a la cola: se enviará respetando el límite diario.' }; }, setAvisoFila)}>
                                <RotateCcw size={13} /> Reintentar
                              </button>
                            )}
                            {cancelable && (
                              <button type="button" disabled={accion === n.id} className="ios-btn-ghost text-[11.5px] flex items-center gap-1.5" style={{ color: 'var(--ios-red)' }}
                                onClick={() => ejecutar(n.id, async () => { await notificacionesService.cancelar(n.id); return { mensaje: 'Notificación cancelada: no se enviará.' }; }, setAvisoFila)}>
                                <Ban size={13} /> Cancelar envío
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {paginacion.total > paginacion.porPagina && (
            <div className="px-5 py-3" style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
              <Paginacion pagina={paginacion.pagina} porPagina={paginacion.porPagina} total={paginacion.total} onCambiar={paginacion.setPagina} />
            </div>
          )}
        </div>

        <div className="xl:col-span-2 space-y-4">
          {/* Estado del correo */}
          <div className="ios-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Correo del sistema</span>
              <Pildora color={modoInfo.color}>{modoInfo.label}</Pildora>
            </div>
            <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>{modoInfo.texto}</p>
            {conf && (
              <div className="space-y-1">
                <Dato etiqueta="Remitente">{conf.remitente}</Dato>
                <Dato etiqueta="Conexión">{conf.transporte === 'gmail_api' ? 'API de Gmail (HTTPS)' : 'Gmail SMTP seguro'}</Dato>
                <Dato etiqueta="Credenciales">{conf.credencialesCompletas ? 'Configuradas en el servidor' : 'Faltan en el servidor'}</Dato>
                {conf.destinatarioPrueba && <Dato etiqueta="Destinatario de prueba">{conf.destinatarioPrueba}</Dato>}
                <Dato etiqueta="Resumen diario">desde las {conf.horaResumen} (hora de La Paz)</Dato>
              </div>
            )}
            {conf?.problemas?.length > 0 && (
              <Aviso aviso={{ type: 'error', text: conf.problemas.join(' · ') }} />
            )}
            {data.cola?.suspendidoHasta && (
              <Aviso aviso={{ type: 'error', text: `Envíos en pausa hasta ${formatDate(data.cola.suspendidoHasta)}: ${data.cola.motivoSuspension}. Se reanudan solos.` }} />
            )}
            <Aviso aviso={avisoCorreo} />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={Boolean(accion)} className="ios-btn-ghost text-[12px] flex items-center justify-center gap-1.5"
                onClick={() => ejecutar('verificar', notificacionesService.verificarConexion, setAvisoCorreo)}>
                {accion === 'verificar' ? <Loader2 size={14} className="animate-spin" /> : <PlugZap size={14} />} Probar conexión
              </button>
              <button type="button" disabled={Boolean(accion) || !conf?.destinatarioPrueba} className="ios-btn-ghost text-[12px] flex items-center justify-center gap-1.5"
                title={conf?.destinatarioPrueba ? `Se envía solo a ${conf.destinatarioPrueba}` : 'Configure EMAIL_DESTINATARIO_PRUEBA en el servidor'}
                onClick={() => ejecutar('prueba', notificacionesService.enviarPrueba, setAvisoCorreo)}>
                {accion === 'prueba' ? <Loader2 size={14} className="animate-spin" /> : <FlaskConical size={14} />} Correo de prueba
              </button>
            </div>
          </div>

          {/* Envío manual */}
          <form onSubmit={handleEnviar} className="ios-card p-5 space-y-3.5">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}>
                <Send size={16} />
              </span>
              <div>
                <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Enviar aviso manual</div>
                <div className="text-[11.5px]" style={{ color: 'var(--ios-secondary)' }}>Llega por correo al tutor del estudiante elegido.</div>
              </div>
            </div>

            <div>
              <label htmlFor="noti-estudiante" className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>Estudiante</label>
              <SelectorBuscable
                id="noti-estudiante"
                etiqueta="Estudiante"
                opciones={opcionesEstudiantes}
                valor={form.estudianteId}
                onCambiar={(id) => setForm((current) => ({ ...current, estudianteId: id }))}
                placeholder={data.estudiantes.length ? 'Buscar por nombre o curso…' : 'Sin estudiantes con correo de tutor'}
                disabled={data.estudiantes.length === 0}
              />
              {estudianteSeleccionado && (
                <div className="text-[11px] flex items-center gap-1.5 mt-1.5" style={{ color: 'var(--ios-secondary)' }}>
                  <Mail size={11} /> {['prueba', 'redirigido'].includes(modo) ? 'Tutor' : 'Se enviará a'} <strong style={{ color: 'var(--ios-label)' }}>{estudianteSeleccionado.emailTutor}</strong>
                  {modo === 'prueba' && <span>(en modo prueba va al destinatario de prueba)</span>}
                  {modo === 'redirigido' && <span>(va a la cuenta fija configurada, no al tutor)</span>}
                </div>
              )}
            </div>

            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>Motivo</span>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Motivo">
                {Object.entries(data.motivosManuales || {}).map(([k, etiqueta]) => {
                  const elegido = form.tipo === k;
                  const color = TIPO_CONFIG[k]?.color || 'var(--ios-blue)';
                  const Icono = k === 'EXCESO_FALTAS' ? CalendarX : ClipboardList;
                  return (
                    <button key={k} type="button" role="radio" aria-checked={elegido}
                      onClick={() => setForm((current) => ({ ...current, tipo: k }))}
                      className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-[12px] font-bold transition-all"
                      style={elegido ? { color, backgroundColor: tinte(color, 14), boxShadow: `inset 0 0 0 1.5px ${color}` } : { color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                      <Icono size={14} /> {etiqueta}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label htmlFor="noti-mensaje" className="block text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>Mensaje</label>
                <span className="text-[10.5px] tabular-nums" style={{ color: largo > MAX_MENSAJE ? 'var(--ios-red)' : 'var(--ios-tertiary)' }}>{largo} / {MAX_MENSAJE}</span>
              </div>
              <textarea
                id="noti-mensaje"
                rows={5}
                value={form.mensaje}
                onChange={(e) => setForm((current) => ({ ...current, mensaje: e.target.value }))}
                placeholder="Estimado/a tutor/a, le informamos que..."
                className="ios-input resize-none text-[12.5px]"
              />
            </div>

            <Aviso aviso={message} />
            {modo === 'desactivado' && (
              <p className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>El envío de correos está desactivado en el servidor.</p>
            )}

            <button type="submit" disabled={sending || modo === 'desactivado' || data.estudiantes.length === 0 || largo > MAX_MENSAJE} className="ios-btn-primary w-full flex items-center justify-center gap-2">
              {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {sending ? 'Enviando...' : 'Enviar notificación'}
            </button>
          </form>

          <div className="ios-card p-5">
            <div className="flex items-center gap-2 mb-2">
              <Info size={15} style={{ color: 'var(--ios-blue)' }} />
              <span className="text-[13px] font-bold" style={{ color: 'var(--ios-label)' }}>Avisos automáticos</span>
            </div>
            <ul className="space-y-2 text-[11.5px] leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>
              <li className="flex gap-2"><CalendarX size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-orange)' }} /> <span><strong>Faltas</strong> (no licencias ni atrasos): un resumen diario por estudiante desde las {conf?.horaResumen || '14:00'}; si la falta se corrige antes, no se envía, y si ya se envió, se manda una corrección.</span></li>
              <li className="flex gap-2"><FileX size={13} className="flex-shrink-0 mt-0.5" style={{ color: '#B45309' }} /> <span>Actividades marcadas <strong>NP</strong> (no presentó) por el docente.</span></li>
              <li className="flex gap-2"><TrendingDown size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-red)' }} /> <span><strong>Bajo rendimiento</strong>: nota completa del trimestre menor a 51 (una vez por materia y trimestre).</span></li>
              <li className="flex gap-2"><AlertTriangle size={13} className="flex-shrink-0 mt-0.5" style={{ color: '#8B5CF6' }} /> <span><strong>Riesgo alto</strong> estimado por la IA (orientativo; una vez por trimestre).</span></li>
              <li className="flex gap-2"><CalendarX size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-orange)' }} /> <span>Superar el <strong>límite de faltas</strong> de una materia.</span></li>
              <li className="flex gap-2"><ClipboardList size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-blue)' }} /> <span><strong>Seguimiento</strong> a mitad y al cierre de cada trimestre.</span></li>
              <li className="flex gap-2"><Hourglass size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-blue)' }} /> <span>Máximo {kpis.limiteDiario} correos en 24 h: el resto espera en cola y sale solo cuando hay cuota.</span></li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
