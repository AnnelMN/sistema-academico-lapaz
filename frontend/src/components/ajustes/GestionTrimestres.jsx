import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Loader2, AlertCircle, CheckCircle, Info, Lock, AlertTriangle, Save } from 'lucide-react';
import configuracionService from '../../services/configuracion.service';

// Gestión de trimestres (Ajustes del Director → Gestiones académicas). Las fechas
// definen el trimestre activo de todo el sistema: notas, asistencia, reportes,
// correos y predicción. Cada gestión académica tiene sus propios tres trimestres.
// Incrustado en Gestiones académicas: `gestionInicial` fija la gestión mostrada (el
// padre la cambia con `key`) y se oculta el selector propio.

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const NOMBRES = { 1: 'Primer trimestre', 2: 'Segundo trimestre', 3: 'Tercer trimestre' };
const COLORES = { 1: 'var(--ios-blue)', 2: '#8B5CF6', 3: 'var(--ios-green)' };
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';

const diasHabiles = (inicio, fin) => {
  if (!inicio || !fin || inicio > fin) return 0;
  let n = 0;
  for (let d = new Date(`${inicio}T12:00:00Z`); d.toISOString().slice(0, 10) <= fin; d.setUTCDate(d.getUTCDate() + 1)) {
    const dia = d.getUTCDay();
    if (dia >= 1 && dia <= 5) n += 1;
  }
  return n;
};
const fechaCorta = (iso) => (iso ? new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)) : '—');
const diaDelAnio = (iso, gestion) => (new Date(`${iso}T12:00:00Z`) - new Date(`${gestion}-01-01T12:00:00Z`)) / 86400000;

// Línea del año con los tres trimestres (vista rápida de huecos y superposiciones)
function LineaAnual({ gestion, trimestres, hoy }) {
  const total = diaDelAnio(`${gestion}-12-31`, gestion) + 1;
  const pct = (iso) => `${Math.max(0, Math.min(100, (diaDelAnio(iso, gestion) / total) * 100))}%`;
  return (
    <div className="relative h-7 rounded-lg overflow-hidden" style={{ backgroundColor: 'var(--ios-bg)' }} aria-hidden="true">
      {trimestres.filter((t) => t.fechaInicio && t.fechaFin && t.fechaInicio <= t.fechaFin).map((t) => (
        <div key={t.trimestre} className="absolute top-1 bottom-1 rounded-md flex items-center justify-center text-[10px] font-bold text-white"
          style={{ left: pct(t.fechaInicio), width: `calc(${pct(t.fechaFin)} - ${pct(t.fechaInicio)} + 2px)`, backgroundColor: COLORES[t.trimestre] }}>
          T{t.trimestre}
        </div>
      ))}
      {hoy.startsWith(`${gestion}-`) && (
        <div className="absolute top-0 bottom-0 w-[2px]" style={{ left: pct(hoy), backgroundColor: 'var(--ios-red)' }} title="Hoy" />
      )}
    </div>
  );
}

export default function GestionTrimestres({ gestionInicial = null, incrustado = false, onGuardado }) {
  const [datos, setDatos] = useState(null);
  const [gestion, setGestion] = useState(null);
  const [borrador, setBorrador] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [impacto, setImpacto] = useState(null);

  const elegir = (d, g) => {
    const item = d.gestiones.find((x) => x.gestion === g) || d.gestiones[0];
    setGestion(item.gestion);
    setBorrador([1, 2, 3].map((t) => item.trimestres.find((x) => x.trimestre === t) || { trimestre: t, fechaInicio: '', fechaFin: '' }));
    setImpacto(null);
  };

  useEffect(() => {
    configuracionService.getPeriodos()
      .then((d) => { setDatos(d); elegir(d, gestionInicial ?? d.gestionActual); })
      .catch((e) => setAviso({ tipo: 'error', texto: e.response?.data?.error || 'No se pudieron cargar los trimestres' }))
      .finally(() => setCargando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la gestión inicial solo se lee al montar (el padre usa `key`)
  }, []);

  const actual = useMemo(() => datos?.gestiones.find((g) => g.gestion === gestion), [datos, gestion]);
  const editable = Boolean(actual?.editable);
  const hayCambios = actual && borrador.some((b) => {
    const o = actual.trimestres.find((x) => x.trimestre === b.trimestre);
    return !o || o.fechaInicio !== b.fechaInicio || o.fechaFin !== b.fechaFin;
  });

  const cambiar = (trimestre, campo, valor) => {
    setBorrador((lista) => lista.map((t) => (t.trimestre === trimestre ? { ...t, [campo]: valor } : t)));
    setImpacto(null);
    setAviso(null);
  };

  const guardar = async (confirmar = false) => {
    setGuardando(true);
    setAviso(null);
    try {
      if (!confirmar) {
        const r = await configuracionService.revisarPeriodos(gestion, borrador);
        if (r.impacto.hayCambios) { setImpacto(r.impacto); return; }
      }
      const r = await configuracionService.guardarPeriodos(gestion, borrador, confirmar);
      setDatos(r);
      elegir(r, gestion);
      setAviso({ tipo: 'exito', texto: r.mensaje });
      onGuardado?.();
    } catch (e) {
      if (e.response?.status === 409 && e.response.data?.impacto) setImpacto(e.response.data.impacto);
      else setAviso({ tipo: 'error', texto: e.response?.data?.error || 'No se pudieron guardar las fechas' });
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) {
    return <div className="flex items-center justify-center h-40"><Loader2 size={26} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>;
  }
  if (!datos) return aviso && <div className="p-3 rounded-xl text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>{aviso.texto}</div>;

  return (
    <div className="space-y-4">
      <div className="ios-card p-5 space-y-4">
        {incrustado ? (
          <div className="flex items-center gap-2">
            <CalendarRange size={16} style={{ color: 'var(--ios-blue)' }} />
            <h3 className="text-[14px] font-extrabold" style={{ color: 'var(--ios-label)' }}>Trimestres de la gestión {gestion}</h3>
          </div>
        ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <CalendarRange size={19} />
            </span>
            <div>
              <h3 className="text-[16px] font-extrabold" style={{ color: 'var(--ios-label)' }}>Gestión de trimestres</h3>
              <p className="text-[12px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                Estas fechas definen el trimestre activo de todo el sistema: notas, asistencia, reportes, correos y predicción.
              </p>
            </div>
          </div>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="gestion-trim">Gestión</label>
            <select id="gestion-trim" className="ios-input text-[12.5px]" value={gestion ?? ''} onChange={(e) => elegir(datos, Number(e.target.value))}>
              {datos.gestiones.map((g) => <option key={g.gestion} value={g.gestion}>{g.gestion}{g.gestion === datos.gestionActual ? ' (actual)' : ''}</option>)}
            </select>
          </div>
        </div>
        )}

        <LineaAnual gestion={gestion} trimestres={borrador} hoy={datos.hoy} />

        {!editable && (
          <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
            <Lock size={14} /> La gestión {gestion} está finalizada: sus trimestres se conservan como historial y no se pueden modificar.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {borrador.map((t) => {
            const color = COLORES[t.trimestre];
            const activo = actual?.activo === t.trimestre;
            return (
              <div key={t.trimestre} className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: tinte(color, 7), border: `1px solid ${tinte(color, 30)}` }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-extrabold" style={{ color }}>{NOMBRES[t.trimestre]}</span>
                  {activo && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ color: 'var(--ios-green)', backgroundColor: tinte('var(--ios-green)') }}>Activo hoy</span>}
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`ini-${t.trimestre}`}>Inicio</label>
                  <input id={`ini-${t.trimestre}`} type="date" className="ios-input text-[12.5px]" value={t.fechaInicio} disabled={!editable}
                    min={`${gestion}-01-01`} max={`${gestion}-12-31`} onChange={(e) => cambiar(t.trimestre, 'fechaInicio', e.target.value)} />
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`fin-${t.trimestre}`}>Finalización</label>
                  <input id={`fin-${t.trimestre}`} type="date" className="ios-input text-[12.5px]" value={t.fechaFin} disabled={!editable}
                    min={`${gestion}-01-01`} max={`${gestion}-12-31`} onChange={(e) => cambiar(t.trimestre, 'fechaFin', e.target.value)} />
                </div>
                <p className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                  {t.fechaInicio && t.fechaFin && t.fechaInicio <= t.fechaFin
                    ? `${fechaCorta(t.fechaInicio)} – ${fechaCorta(t.fechaFin)} · ${diasHabiles(t.fechaInicio, t.fechaFin)} días hábiles`
                    : 'Complete ambas fechas'}
                </p>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] flex items-start gap-1.5" style={{ color: 'var(--ios-tertiary)' }}>
          <Info size={12} className="flex-shrink-0 mt-0.5" />
          Los días entre trimestres (descansos) no son lectivos. Nunca se borran notas ni asistencias: si una fecha queda fuera de todo trimestre, se conserva como historial y deja de contar en los cálculos.
        </p>

        {impacto && (
          <div className="p-4 rounded-xl space-y-2" style={{ backgroundColor: tinte('var(--ios-orange)', 12) }}>
            <div className="flex items-center gap-2 text-[13px] font-bold" style={{ color: 'var(--ios-orange)' }}>
              <AlertTriangle size={15} /> Este cambio afecta asistencias ya registradas
            </div>
            <ul className="text-[12px] space-y-1" style={{ color: 'var(--ios-label)' }}>
              {impacto.quedanFuera > 0 && <li>· <strong>{impacto.quedanFuera}</strong> registro(s) quedarían fuera de todo trimestre y dejarían de contar{impacto.diasFuera?.length ? ` (por ejemplo: ${impacto.diasFuera.join(', ')})` : ''}.</li>}
              {impacto.cambianDeTrimestre > 0 && <li>· <strong>{impacto.cambianDeTrimestre}</strong> registro(s) pasarían a contar en otro trimestre.</li>}
            </ul>
            <p className="text-[11.5px]" style={{ color: 'var(--ios-secondary)' }}>Los registros no se borran. Las notas se recalcularán con las fechas nuevas.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" disabled={guardando} className="ios-btn-primary text-[12px] flex items-center gap-1.5" onClick={() => guardar(true)}>
                {guardando ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />} Confirmar y guardar
              </button>
              <button type="button" disabled={guardando} className="ios-btn-ghost text-[12px]" onClick={() => setImpacto(null)}>Revisar fechas</button>
            </div>
          </div>
        )}

        {aviso && (
          <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold"
            style={{ color: aviso.tipo === 'exito' ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: aviso.tipo === 'exito' ? 'var(--ios-green-light)' : 'var(--ios-red-light)' }}>
            {aviso.tipo === 'exito' ? <CheckCircle size={15} className="flex-shrink-0 mt-0.5" /> : <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />} {aviso.texto}
          </div>
        )}

        {editable && !impacto && (
          <div className="flex justify-end">
            <button type="button" disabled={guardando || !hayCambios} className="ios-btn-primary text-[12.5px] flex items-center gap-2" onClick={() => guardar(false)}>
              {guardando ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Guardar fechas
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
