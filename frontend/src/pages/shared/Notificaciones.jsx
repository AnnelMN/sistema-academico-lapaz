import { useEffect, useMemo, useState } from 'react';
import {
  Mail, Send, Bell, CheckCircle, Clock, AlertCircle, Info, Loader2, AlertTriangle, CalendarX, Search,
  ChevronDown, ChevronRight, XCircle, Users, RefreshCw,
} from 'lucide-react';
import notificacionesService from '../../services/notificaciones.service';

// Notificaciones a los tutores (solo Director): historial de correos automáticos
// (riesgo alto, exceso de faltas) y envío manual. Los padres no tienen cuenta.

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const MAX_MENSAJE = 2000; // el mismo límite que valida el servidor

const TIPO_CONFIG = {
  RIESGO_ALTO: { label: 'Riesgo alto', color: 'var(--ios-red)', icon: AlertTriangle },
  EXCESO_FALTAS: { label: 'Exceso de faltas', color: 'var(--ios-orange)', icon: CalendarX },
};

const ESTADO_CONFIG = {
  ENVIADO: { label: 'Enviado', icon: CheckCircle, color: 'var(--ios-green)' },
  FALLIDO: { label: 'Fallido', icon: XCircle, color: 'var(--ios-red)' },
  PENDIENTE: { label: 'Pendiente', icon: Clock, color: 'var(--ios-orange)' },
};

const formatDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha inválida';
  return new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' }).format(date);
};

const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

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

export default function Notificaciones() {
  const [data, setData] = useState({ kpis: null, historial: [], estudiantes: [] });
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

  useEffect(() => {
    const cargar = async () => {
      try {
        setLoading(true);
        setError('');
        const result = await notificacionesService.getNotificaciones();
        setData(result);
        setForm((current) => ({
          ...current,
          estudianteId: current.estudianteId || result.estudiantes[0]?.id || '',
        }));
      } catch (err) {
        console.error('Error cargando notificaciones:', err);
        setError(err.response?.data?.error || 'No se pudieron cargar las notificaciones');
      } finally {
        setLoading(false);
      }
    };

    cargar();
  }, []);

  const estudianteSeleccionado = data.estudiantes.find((est) => est.id === form.estudianteId);

  const refrescar = async () => {
    const result = await notificacionesService.getNotificaciones();
    setData(result);
    setForm((current) => ({
      ...current,
      estudianteId: result.estudiantes.some((est) => est.id === current.estudianteId)
        ? current.estudianteId
        : result.estudiantes[0]?.id || '',
    }));
  };

  const handleEnviar = async (e) => {
    e.preventDefault();
    setMessage(null);

    if (!form.estudianteId) {
      setMessage({ type: 'error', text: 'No hay estudiantes con correo de tutor registrado.' });
      return;
    }

    if (!form.mensaje.trim()) {
      setMessage({ type: 'error', text: 'El mensaje no puede estar vacío.' });
      return;
    }

    try {
      setSending(true);
      setMessage({ type: 'info', text: 'Enviando notificación...' });
      await notificacionesService.enviarNotificacionManual({
        estudianteId: form.estudianteId,
        tipo: form.tipo,
        mensaje: form.mensaje.trim(),
      });
      setMessage({ type: 'success', text: `Notificación enviada a ${estudianteSeleccionado?.emailTutor}` });
      setForm((current) => ({ ...current, mensaje: '' }));
      await refrescar();
    } catch (err) {
      console.error('Error enviando notificación:', err);
      setMessage({
        type: 'error',
        text: err.response?.data?.error || 'No se pudo enviar la notificación',
      });
      await refrescar().catch(() => {});
    } finally {
      setSending(false);
    }
  };

  const historialFiltrado = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return data.historial.filter((n) => (!filtroTipo || n.tipo === filtroTipo)
      && (!filtroEstado || n.estado === filtroEstado)
      && (!q || normalizar(n.estudiante).includes(q) || normalizar(n.destinatario).includes(q)));
  }, [data.historial, filtroTipo, filtroEstado, busqueda]);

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

  const kpis = data.kpis || { enviadasHoy: 0, esteMes: 0, pendientes: 0, fallidas: 0, padresRegistrados: 0 };
  const largo = form.mensaje.length;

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
              Correos automáticos por riesgo alto o exceso de faltas, y avisos manuales. Los padres no tienen cuenta: solo reciben correos.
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
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Enviadas hoy" value={kpis.enviadasHoy} icon={Send} color="var(--ios-green)" />
        <KpiCard label="Enviadas este mes" value={kpis.esteMes} icon={Mail} color="var(--ios-blue)" />
        <KpiCard label="Fallidas" value={kpis.fallidas ?? 0} icon={XCircle} color="var(--ios-red)" detalle={kpis.fallidas ? 'No llegaron al tutor' : null} />
        <KpiCard label="Pendientes" value={kpis.pendientes} icon={Clock} color="var(--ios-orange)" />
        <KpiCard label="Tutores con correo" value={kpis.padresRegistrados} icon={Users} color="#8B5CF6" detalle="Estudiantes activos" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        {/* Historial */}
        <div className="xl:col-span-3 ios-card overflow-hidden">
          <div className="px-5 pt-4 pb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Historial</div>
            <span className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
              {historialFiltrado.length} de {data.historial.length} registros (los 100 más recientes)
            </span>
          </div>
          <div className="px-5 pb-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative sm:col-span-1">
              <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Estudiante o correo…" className="ios-input pl-9 text-[12px]" aria-label="Buscar en el historial" />
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--ios-tertiary)' }} />
            </div>
            <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="ios-input text-[12px]" aria-label="Filtrar por tipo">
              <option value="">Todos los tipos</option>
              {Object.entries(TIPO_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className="ios-input text-[12px]" aria-label="Filtrar por estado">
              <option value="">Todos los estados</option>
              {Object.entries(ESTADO_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>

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
              {historialFiltrado.map((n) => {
                const tipo = TIPO_CONFIG[n.tipo] || { label: n.tipo, color: 'var(--ios-secondary)', icon: Bell };
                const estado = ESTADO_CONFIG[n.estado] || ESTADO_CONFIG.PENDIENTE;
                const TipoIcon = tipo.icon;
                const abiertaAqui = abierta === n.id;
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
                          <Pildora color={tipo.color}>{tipo.label}</Pildora>
                          <Pildora color={estado.color} icon={estado.icon}>{estado.label}</Pildora>
                        </span>
                        <span className="flex flex-wrap items-center gap-x-3 text-[11px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                          <span className="flex items-center gap-1 truncate"><Mail size={11} /> {n.destinatario}</span>
                          <span>{formatDate(n.fecha)}</span>
                        </span>
                      </span>
                      <span className="pt-1" style={{ color: 'var(--ios-tertiary)' }}>{abiertaAqui ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                    </button>
                    {abiertaAqui && (
                      <div className="px-5 pb-4 pl-[68px]">
                        <div className="p-3 rounded-xl text-[12px] leading-relaxed whitespace-pre-wrap break-words" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}>
                          {n.mensaje || 'Sin mensaje registrado.'}
                        </div>
                        {n.estado === 'FALLIDO' && (
                          <p className="text-[11px] mt-2" style={{ color: 'var(--ios-red)' }}>
                            Este correo no llegó al tutor (falló el envío). Puedes enviarle un aviso manual desde el formulario.
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Envío manual y avisos automáticos */}
        <div className="xl:col-span-2 space-y-4">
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
              <select
                id="noti-estudiante"
                value={form.estudianteId}
                onChange={(e) => setForm((current) => ({ ...current, estudianteId: e.target.value }))}
                className="ios-input text-[12.5px]"
                disabled={data.estudiantes.length === 0}
              >
                {data.estudiantes.length === 0 ? (
                  <option value="">Sin estudiantes con correo de tutor</option>
                ) : (
                  data.estudiantes.map((est) => <option key={est.id} value={est.id}>{est.nombre}</option>)
                )}
              </select>
              {estudianteSeleccionado && (
                <div className="text-[11px] flex items-center gap-1.5 mt-1.5" style={{ color: 'var(--ios-secondary)' }}>
                  <Mail size={11} /> Se enviará a <strong style={{ color: 'var(--ios-label)' }}>{estudianteSeleccionado.emailTutor}</strong>
                </div>
              )}
            </div>

            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>Motivo</span>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Motivo">
                {Object.entries(TIPO_CONFIG).map(([k, v]) => {
                  const elegido = form.tipo === k;
                  const Icono = v.icon;
                  return (
                    <button key={k} type="button" role="radio" aria-checked={elegido}
                      onClick={() => setForm((current) => ({ ...current, tipo: k }))}
                      className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-[12px] font-bold transition-all"
                      style={elegido ? { color: v.color, backgroundColor: tinte(v.color, 14), boxShadow: `inset 0 0 0 1.5px ${v.color}` } : { color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                      <Icono size={14} /> {v.label}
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

            {message && (
              <div
                role="status"
                className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold"
                style={{
                  backgroundColor: message.type === 'success' ? 'var(--ios-green-light)' : message.type === 'error' ? 'var(--ios-red-light)' : 'var(--ios-blue-light)',
                  color: message.type === 'success' ? 'var(--ios-green)' : message.type === 'error' ? 'var(--ios-red)' : 'var(--ios-blue)',
                }}
              >
                {message.type === 'success' ? <CheckCircle size={15} className="flex-shrink-0 mt-0.5" /> : message.type === 'error' ? <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> : <Info size={15} className="flex-shrink-0 mt-0.5" />}
                {message.text}
              </div>
            )}

            <button type="submit" disabled={sending || data.estudiantes.length === 0 || largo > MAX_MENSAJE} className="ios-btn-primary w-full flex items-center justify-center gap-2">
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
              <li className="flex gap-2"><AlertTriangle size={13} className="flex-shrink-0 mt-0.5" style={{ color: TIPO_CONFIG.RIESGO_ALTO.color }} /> Cuando la predicción del estudiante es <strong>Riesgo alto</strong> (orientativa).</li>
              <li className="flex gap-2"><CalendarX size={13} className="flex-shrink-0 mt-0.5" style={{ color: TIPO_CONFIG.EXCESO_FALTAS.color }} /> Cuando supera el <strong>límite de faltas</strong> configurado.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
