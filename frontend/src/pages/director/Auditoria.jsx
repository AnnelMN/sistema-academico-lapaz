import { useCallback, useEffect, useMemo, useState } from 'react';
import { History, Loader2, AlertCircle, RefreshCw, ArrowRight } from 'lucide-react';
import { getAuditoria } from '../../services/auditoria.service';
import { getProgramaciones } from '../../services/academico.service';

// Auditoría de cambios (solo Director): quién cambió qué en notas, casillas,
// autoevaluaciones y asistencia, cuándo, y el valor anterior y el nuevo.
// Datos de GET /api/auditoria (solo lectura: no existe ruta para editarla ni borrarla).

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';

const ENTIDADES = {
  CALIFICACION_CASILLA: 'Calificación',
  AUTOEVALUACION: 'Autoevaluación',
  CASILLA: 'Casilla',
  ASISTENCIA: 'Asistencia',
  PERIODO_TRIMESTRAL: 'Trimestre',
  CUENTA_USUARIO: 'Cuenta de usuario',
  CARGA_HORARIA: 'Carga horaria',
};
// Cambios de acceso a una cuenta (nunca se registran contraseñas, códigos ni enlaces)
const EVENTOS = {
  CONTRASENA_TEMPORAL: 'generó una contraseña temporal',
  INVITACION_ENVIADA: 'envió una invitación',
  INVITACION_ACEPTADA: 'creó su contraseña con la invitación',
  CONTRASENA_INICIAL: 'creó su contraseña en el primer ingreso',
  CONTRASENA_CAMBIADA: 'cambió su contraseña',
  CORREO_CAMBIADO: 'cambió el correo de inicio de sesión',
  DISPOSITIVO_CONFIANZA: 'marcó un dispositivo de confianza (15 días sin código)',
  DISPOSITIVO_CONFIANZA_QUITADO: 'quitó dispositivos de confianza',
  INGRESO_DISPOSITIVO_CONFIANZA: 'ingresó desde un dispositivo de confianza (sin código)',
};
const ACCIONES = {
  CREAR: { texto: 'Creó', color: 'var(--ios-green)' },
  MODIFICAR: { texto: 'Modificó', color: 'var(--ios-blue)' },
  ELIMINAR: { texto: 'Eliminó', color: 'var(--ios-red)' },
};
const ROLES = { DIRECTOR: 'Director', PROFESOR: 'Docente', ADMINISTRATIVO: 'Administrativo', ESTUDIANTE: 'Estudiante' };
const ESTADOS = {
  PRESENTE: 'Presente', AUSENTE: 'Falta', ATRASO: 'Atraso', JUSTIFICADO: 'Licencia',
  // Carga horaria (017)
  PARAMETROS: 'parámetros de la gestión', CURRICULAR: 'carga curricular', COPIA_CURRICULAR: 'copia de carga curricular',
  EXCEPCION: 'excepción de carga', CARGA_AUTORIZADA: 'carga autorizada del docente',
};
const CAMPOS = {
  valor: 'valor', estado: 'estado', dimension: 'dimensión', trimestre: 'trimestre', nombre: 'nombre',
  fecha: 'fecha', motivo: 'motivo', esAsistencia: 'asistencia', calificaciones: 'calificaciones', origen: 'origen',
  gestion: 'gestión', fechaInicio: 'inicio', fechaFin: 'fin',
  evento: 'cambio', vence: 'vence', correoAnterior: 'antes', correoNuevo: 'ahora',
  tipo: 'tipo', materia: 'materia', nivel: 'grado', periodosSemana: 'períodos/semana', docente: 'docente',
  designaciones: 'designaciones', totalMes: 'total h/mes', horasMaximas: 'máximo h/mes', horasReglamentarias: 'reglamentarias h/mes',
  semanasPorMes: 'semanas/mes', normaReferencia: 'norma', vigenciaVerificada: 'vigencia verificada', documento: 'documento',
  desde: 'desde', hasta: 'hasta', anulada: 'anulada', filas: 'filas',
};

const fechaHora = (v) => new Intl.DateTimeFormat('es-BO', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/La_Paz',
}).format(new Date(v));

// Muestra un valor guardado (número, texto u objeto) de forma legible
function textoValor(v) {
  if (v === null || v === undefined) return '—';
  if (typeof v !== 'object') return ESTADOS[v] || String(v);
  return Object.entries(v)
    .filter(([k]) => k !== 'materiaProgramadaId')
    .map(([k, x]) => (k === 'evento'
      ? (EVENTOS[x] || x)
      : `${CAMPOS[k] || k}: ${typeof x === 'boolean' ? (x ? 'sí' : 'no') : (ESTADOS[x] || (k === 'vence' ? fechaHora(x) : x))}`))
    .join(' · ') || '—';
}

export default function Auditoria() {
  const [registros, setRegistros] = useState([]);
  const [programaciones, setProgramaciones] = useState([]);
  const [filtros, setFiltros] = useState({ entidad: '', materiaProgramadaId: '', limite: '50' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getProgramaciones().then((p) => setProgramaciones(p || [])).catch(() => setProgramaciones([]));
  }, []);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { limite: filtros.limite };
      if (filtros.entidad) params.entidad = filtros.entidad;
      if (filtros.materiaProgramadaId) params.materiaProgramadaId = filtros.materiaProgramadaId;
      setRegistros(await getAuditoria(params));
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo cargar la auditoría');
      setRegistros([]);
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => {
    // Recarga al cambiar los filtros (muestra «Cargando…» mientras tanto)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
  }, [cargar]);

  const nombreAsignacion = useMemo(() => {
    const mapa = new Map(programaciones.map((p) => [p.id, `${p.materia?.nombre ?? '—'} · ${p.curso ? `${p.curso.nivel}° ${p.curso.paralelo}` : '—'}`]));
    return (id) => (id ? mapa.get(id) || 'Asignación eliminada' : '—');
  }, [programaciones]);

  const asignacionesOrdenadas = [...programaciones].sort((a, b) =>
    (a.curso?.nivel ?? 0) - (b.curso?.nivel ?? 0) || String(a.materia?.nombre).localeCompare(String(b.materia?.nombre)));

  return (
    <div className="space-y-5">
      {/* Encabezado y filtros */}
      <div className="ios-card overflow-hidden">
        <div className="p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <History size={20} />
            </span>
            <div>
              <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Auditoría de cambios</h2>
              <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                Quién cambió notas, casillas, autoevaluaciones y asistencia, cuándo, y qué valor tenían antes
              </p>
            </div>
          </div>
          <button type="button" onClick={cargar} disabled={loading} className="ios-btn-ghost text-[12px] flex items-center gap-2">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualizar
          </button>
        </div>
        <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t" style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Tipo de cambio</label>
            <select value={filtros.entidad} onChange={(e) => setFiltros((f) => ({ ...f, entidad: e.target.value }))} className="ios-input w-full text-[12px]">
              <option value="">Todos</option>
              {Object.entries(ENTIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Materia y curso</label>
            <select value={filtros.materiaProgramadaId} onChange={(e) => setFiltros((f) => ({ ...f, materiaProgramadaId: e.target.value }))} className="ios-input w-full text-[12px]">
              <option value="">Todas</option>
              {asignacionesOrdenadas.map((p) => <option key={p.id} value={p.id}>{nombreAsignacion(p.id)}</option>)}
            </select>
          </div>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Cantidad</label>
            <select value={filtros.limite} onChange={(e) => setFiltros((f) => ({ ...f, limite: e.target.value }))} className="ios-input w-full text-[12px]">
              {['50', '100', '200'].map((n) => <option key={n} value={n}>Últimos {n}</option>)}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3">
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
          <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando auditoría...</p>
        </div>
      ) : !error && (
        registros.length === 0 ? (
          <div className="ios-card p-8 text-center">
            <History size={26} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
            <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>No hay cambios registrados con estos filtros.</p>
          </div>
        ) : (
          <div className="ios-card overflow-x-auto p-0">
            <table className="w-full text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
                  {['Fecha y hora', 'Realizado por', 'Cambio', 'Materia y curso', 'Estudiante / cuenta', 'Antes → después'].map((t) => (
                    <th key={t} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap" style={{ color: 'var(--ios-secondary)' }}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {registros.map((r) => {
                  const accion = ACCIONES[r.accion] || { texto: r.accion, color: 'var(--ios-secondary)' };
                  return (
                    <tr key={r.id} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                      <td className="px-4 py-2.5 text-[12px] whitespace-nowrap tabular-nums" style={{ color: 'var(--ios-secondary)' }}>{fechaHora(r.fecha)}</td>
                      <td className="px-4 py-2.5 text-[12px]" style={{ color: 'var(--ios-label)' }}>
                        <div className="font-semibold">{r.realizadoPor}</div>
                        {r.rol && <div className="text-[10.5px]" style={{ color: 'var(--ios-tertiary)' }}>{ROLES[r.rol] || r.rol}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap" style={{ color: accion.color, backgroundColor: tinte(accion.color) }}>
                          {accion.texto} {ENTIDADES[r.entidad]?.toLowerCase() || r.entidad}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[12px] whitespace-nowrap" style={{ color: 'var(--ios-label)' }}>{nombreAsignacion(r.materiaProgramadaId)}</td>
                      <td className="px-4 py-2.5 text-[12px]" style={{ color: 'var(--ios-label)' }}>{r.estudiante || r.cuentaAfectada || '—'}</td>
                      <td className="px-4 py-2.5 text-[11.5px]" style={{ color: 'var(--ios-label)' }}>
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span style={{ color: 'var(--ios-tertiary)' }}>{textoValor(r.valorAnterior)}</span>
                          <ArrowRight size={12} style={{ color: 'var(--ios-tertiary)' }} />
                          <span className="font-semibold">{textoValor(r.valorNuevo)}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}
      <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
        El historial no se puede editar ni borrar. Los cambios hechos con scripts de mantenimiento aparecen como «Script de mantenimiento».
      </p>
    </div>
  );
}
