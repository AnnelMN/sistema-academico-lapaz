import { useState } from 'react';
import { Plus, Trash2, History, ChevronDown, Lock } from 'lucide-react';
import BarraCarga from './BarraCarga';
import { TIPOS_DESIGNACION, DESIGNACION_VACIA, tinte } from '../../utils/cargaHoraria';

// Carga autorizada del docente (Director → Usuarios). Una o varias designaciones
// (ítem, interino, contrato u otro) con sus horas al mes. El n.º de ítem es opcional
// y solo lo ve el Director. Al guardar, el servidor cierra las designaciones que
// cambian (quedan en el historial) en lugar de borrarlas.

const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
const fecha = (v) => (v ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: 'America/La_Paz' }).format(new Date(v)) : '');

export default function CargaAutorizadaForm({ designaciones, onChange, resumen, historial = [], semanasPorMes = 4, gestion, cargando }) {
  const [verHistorial, setVerHistorial] = useState(false);
  const total = designaciones.reduce((s, d) => s + (Number(d.horasMes) || 0), 0);
  const cambiar = (i, campo, valor) => onChange(designaciones.map((d, j) => (j === i ? { ...d, [campo]: valor } : d)));
  const color = 'var(--ios-blue)';

  return (
    <div className="p-4 rounded-2xl space-y-3" style={{ backgroundColor: tinte(color, 7) }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={`${etiqueta} mb-0`} style={{ color: 'var(--ios-secondary)' }}>Carga autorizada{gestion ? ` · gestión ${gestion}` : ''}</span>
        <span className="text-[11px] font-bold" style={{ color }}>
          {total} h/mes{total ? ` ≈ ${Math.round((total / semanasPorMes) * 10) / 10} per./sem` : ''}
        </span>
      </div>

      {cargando ? (
        <p className="text-[11.5px]" style={{ color: 'var(--ios-secondary)' }}>Cargando la carga autorizada…</p>
      ) : (
        <>
          {resumen && <BarraCarga r={resumen} />}

          {designaciones.length === 0 && (
            <p className="text-[11.5px]" style={{ color: 'var(--ios-secondary)' }}>
              Sin carga autorizada registrada. Agrega la designación del docente según su ítem o nombramiento.
            </p>
          )}

          {designaciones.map((d, i) => (
            <div key={i} className="p-3 rounded-xl space-y-2" style={{ backgroundColor: 'var(--ios-surface)' }}>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_auto] gap-2 items-end">
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`tipo-${i}`}>Tipo de designación</label>
                  <select id={`tipo-${i}`} className="ios-input text-[12px]" value={d.tipo} onChange={(e) => cambiar(i, 'tipo', e.target.value)}>
                    {Object.entries(TIPOS_DESIGNACION).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`horas-${i}`}>Horas/mes</label>
                  <input id={`horas-${i}`} type="number" min={1} max={400} step={1} inputMode="numeric" className="ios-input text-[12px]"
                    value={d.horasMes} onChange={(e) => cambiar(i, 'horasMes', e.target.value)} placeholder="72" />
                </div>
                <button type="button" onClick={() => onChange(designaciones.filter((_, j) => j !== i))}
                  className="h-[38px] px-3 rounded-xl flex items-center justify-center" aria-label={`Quitar designación ${i + 1}`}
                  style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className={`${etiqueta} flex items-center gap-1`} style={{ color: 'var(--ios-secondary)' }} htmlFor={`item-${i}`}>
                    N.º de ítem (opcional) <Lock size={10} aria-label="Solo lo ve el Director" />
                  </label>
                  <input id={`item-${i}`} className="ios-input text-[12px]" maxLength={30} value={d.numeroItem ?? ''}
                    onChange={(e) => cambiar(i, 'numeroItem', e.target.value)} autoComplete="off" />
                </div>
                <div>
                  <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`obs-${i}`}>Observación (opcional)</label>
                  <input id={`obs-${i}`} className="ios-input text-[12px]" maxLength={200} value={d.observacion ?? ''}
                    onChange={(e) => cambiar(i, 'observacion', e.target.value)} placeholder="Memorándum, resolución…" />
                </div>
              </div>
            </div>
          ))}

          {designaciones.length < 5 && (
            <button type="button" onClick={() => onChange([...designaciones, { ...DESIGNACION_VACIA, tipo: designaciones.length ? 'INTERINO' : 'ITEM' }])}
              className="ios-btn-ghost text-[12px] flex items-center gap-1.5">
              <Plus size={13} /> Agregar designación
            </button>
          )}

          <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>
            1 período (40 o 35 min) = 1 hora pedagógica · {semanasPorMes} semanas por mes (lunes a viernes). Si la carga programada supera la autorizada, el sistema solo avisa.
            El n.º de ítem solo lo ve el Director.
          </p>

          {historial.length > 0 && (
            <div>
              <button type="button" onClick={() => setVerHistorial((v) => !v)} aria-expanded={verHistorial}
                className="text-[11.5px] font-bold flex items-center gap-1.5" style={{ color: 'var(--ios-secondary)' }}>
                <History size={13} /> Historial ({historial.length})
                <ChevronDown size={13} className={`transition-transform ${verHistorial ? 'rotate-180' : ''}`} />
              </button>
              {verHistorial && (
                <ul className="mt-2 space-y-1 text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                  {historial.map((h) => (
                    <li key={h.id}>
                      {h.gestion} · {h.tipoTexto} {h.horasMes} h/mes{h.numeroItem ? ` (ítem ${h.numeroItem})` : ''} · {fecha(h.vigenteDesde)}
                      {h.vigenteHasta ? ` – ${fecha(h.vigenteHasta)}` : ' – vigente'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
