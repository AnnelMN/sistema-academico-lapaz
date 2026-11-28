import { Fragment, useMemo } from 'react';
import { Plus, Coffee } from 'lucide-react';
import { DIAS_SEMANA, HORAS_BASE } from '../../utils/horario';
import { diaHoyLaPaz } from '../../utils/fechaLaPaz';

const RECREO_DESPUES_DE = '09:30';

// Tonos para distinguir materias. El nombre de la materia siempre se muestra:
// el color solo ayuda a ubicarla de un vistazo.
const TONOS = ['#2563EB', '#16A34A', '#EA580C', '#8B5CF6', '#0D9488', '#DB2777', '#CA8A04', '#4F46E5', '#0891B2', '#65A30D'];
const tinte = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * Cuadrícula semanal (lunes a viernes × horas).
 * items: [{ id, dia, hora, titulo, detalle, clave, inactivo, aviso }]
 *   - clave: identifica la materia para su color (por defecto, el título)
 * onElegirEspacio(dia, hora): si se pasa, los espacios libres se pueden tocar
 * seleccion: { dia, hora } resaltado (por ejemplo, el elegido en el formulario)
 */
export default function CuadriculaSemanal({ items, onElegirEspacio, seleccion, textoVacio = 'Libre' }) {
  const hoy = diaHoyLaPaz();

  const horas = useMemo(() => {
    const todas = new Set(HORAS_BASE);
    items.forEach((i) => i.hora && todas.add(i.hora));
    return [...todas].sort();
  }, [items]);

  const colorDe = useMemo(() => {
    const claves = [...new Set(items.map((i) => i.clave ?? i.titulo))].sort((a, b) => String(a).localeCompare(String(b)));
    const mapa = new Map(claves.map((c, n) => [c, TONOS[n % TONOS.length]]));
    return (item) => mapa.get(item.clave ?? item.titulo) || TONOS[0];
  }, [items]);

  const celda = (dia, hora) => items.filter((i) => i.dia === dia && i.hora === hora);

  const tarjeta = (item) => {
    const color = colorDe(item);
    return (
      <div
        key={item.id}
        className="rounded-xl px-2.5 py-2 text-left h-full"
        style={item.inactivo
          ? { backgroundColor: 'var(--ios-bg)', border: '1px dashed var(--ios-separator)', opacity: 0.65 }
          : { backgroundColor: tinte(color, 13), borderLeft: `3px solid ${color}` }}
        title={item.aviso}
      >
        <div className="text-[11.5px] font-bold leading-tight" style={{ color: item.inactivo ? 'var(--ios-secondary)' : 'var(--ios-label)' }}>
          {item.titulo}
        </div>
        {item.detalle && (
          <div className="text-[10.5px] font-medium mt-1 leading-tight truncate" style={{ color: 'var(--ios-secondary)' }}>
            {item.detalle}
          </div>
        )}
      </div>
    );
  };

  const vacia = (dia, hora) => {
    const elegida = seleccion?.dia === dia && seleccion?.hora === hora;
    if (!onElegirEspacio) {
      return (
        <div className="rounded-xl h-full min-h-[52px] flex items-center justify-center text-[10px] font-semibold"
          style={{ border: '1px dashed var(--ios-separator-2)', color: 'var(--ios-tertiary)' }}>
          {textoVacio}
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onElegirEspacio(dia, hora)}
        className="w-full rounded-xl h-full min-h-[52px] flex items-center justify-center gap-1 text-[10px] font-bold transition-all"
        style={elegida
          ? { border: '1.5px solid var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }
          : { border: '1px dashed var(--ios-separator)', color: 'var(--ios-tertiary)' }}
        aria-label={`Elegir ${dia} ${hora}`}
      >
        <Plus size={12} /> {elegida ? 'Elegido' : 'Asignar'}
      </button>
    );
  };

  return (
    <>
      {/* Computadora: cuadrícula */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-separate" style={{ borderSpacing: 6 }}>
          <thead>
            <tr>
              <th className="w-14" />
              {DIAS_SEMANA.map((d) => (
                <th key={d} className="pb-1">
                  <div
                    className="text-[11px] font-bold uppercase tracking-wider py-1.5 rounded-lg"
                    style={d === hoy
                      ? { backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' }
                      : { color: 'var(--ios-secondary)' }}
                  >
                    {d}{d === hoy && ' · hoy'}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {horas.map((h) => (
              <Fragment key={h}>
                <tr>
                  <td className="align-top pt-2 text-[11px] font-bold tabular-nums text-right pr-1" style={{ color: 'var(--ios-tertiary)' }}>{h}</td>
                  {DIAS_SEMANA.map((d) => {
                    const lista = celda(d, h);
                    return (
                      <td
                        key={d}
                        className="align-top p-0 rounded-xl"
                        style={d === hoy ? { backgroundColor: 'color-mix(in srgb, var(--ios-blue) 5%, transparent)' } : undefined}
                      >
                        {lista.length === 0 ? vacia(d, h) : (
                          <div className="flex flex-col gap-1 h-full">
                            {lista.map(tarjeta)}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
                {h === RECREO_DESPUES_DE && horas.some((x) => x > RECREO_DESPUES_DE) && (
                  <tr>
                    <td />
                    <td colSpan={DIAS_SEMANA.length}>
                      <div className="flex items-center justify-center gap-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-widest"
                        style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-tertiary)' }}>
                        <Coffee size={12} /> Recreo
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Celular: lista por día */}
      <div className="md:hidden space-y-3">
        {DIAS_SEMANA.map((d) => {
          const delDia = items.filter((i) => i.dia === d).sort((a, b) => a.hora.localeCompare(b.hora));
          const libres = onElegirEspacio ? HORAS_BASE.filter((h) => !delDia.some((i) => i.hora === h)) : [];
          return (
            <section key={d} aria-label={d}>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-[12px] font-bold uppercase tracking-wider" style={{ color: d === hoy ? 'var(--ios-blue)' : 'var(--ios-label)' }}>{d}</span>
                {d === hoy && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md text-white" style={{ backgroundColor: 'var(--ios-blue)' }}>Hoy</span>}
              </div>
              {delDia.length === 0 && libres.length === 0 ? (
                <div className="text-[11px] py-2" style={{ color: 'var(--ios-tertiary)' }}>Sin clases</div>
              ) : (
                <div className="space-y-1.5">
                  {delDia.map((item) => (
                    <div key={item.id} className="flex gap-2 items-stretch">
                      <span className="w-11 pt-2 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{item.hora}</span>
                      <div className="flex-1">{tarjeta(item)}</div>
                    </div>
                  ))}
                  {libres.map((h) => (
                    <div key={h} className="flex gap-2 items-stretch">
                      <span className="w-11 pt-2 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{h}</span>
                      <div className="flex-1">{vacia(d, h)}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
