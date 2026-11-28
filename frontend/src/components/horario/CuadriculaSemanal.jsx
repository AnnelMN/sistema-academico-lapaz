import { Fragment, useMemo } from 'react';
import { Plus, Coffee } from 'lucide-react';
import { DIAS_SEMANA } from '../../utils/horario';
import { diaHoyLaPaz } from '../../utils/fechaLaPaz';
import { PERIODOS, RECREO, JORNADA_POR_DEFECTO, finDe, seSolapan, ordinal, horasDe } from '../../utils/periodos';

// Tonos para distinguir materias (o cursos). El nombre siempre se muestra:
// el color solo ayuda a ubicar la clase de un vistazo.
const TONOS = ['#2563EB', '#16A34A', '#EA580C', '#8B5CF6', '#0D9488', '#DB2777', '#CA8A04', '#4F46E5', '#0891B2', '#65A30D'];
const tinte = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * Cuadrícula semanal por períodos (lunes a viernes × períodos 1.º a 8.º, con recreo).
 * items: [{ id, dia, periodoInicio, cantidad, titulo, detalle, clave, inactivo, aviso }]
 * jornada: { Lunes: 7|8, … } — los períodos después del último no se muestran como libres
 * onElegirEspacio(dia, periodo): los períodos libres se pueden tocar (asignar)
 * onElegirBloque(item): los bloques se pueden tocar (editar)
 * seleccion: { dia, periodoInicio, cantidad } resaltado (vista previa del formulario)
 */
export default function CuadriculaSemanal({ items, jornada = {}, onElegirEspacio, onElegirBloque, seleccion, textoVacio = 'Libre' }) {
  const hoy = diaHoyLaPaz();
  const ultimo = (dia) => jornada[dia] ?? JORNADA_POR_DEFECTO;

  const colorDe = useMemo(() => {
    const claves = [...new Set(items.map((i) => i.clave ?? i.titulo))].sort((a, b) => String(a).localeCompare(String(b)));
    const mapa = new Map(claves.map((c, n) => [c, TONOS[n % TONOS.length]]));
    return (item) => mapa.get(item.clave ?? item.titulo) || TONOS[0];
  }, [items]);

  // Ubica los bloques sin superponerlos (los activos primero); los que no caben se listan aparte
  const { porDia, superpuestos } = useMemo(() => {
    const resultado = Object.fromEntries(DIAS_SEMANA.map((d) => [d, []]));
    const fuera = [];
    const ordenados = [...items].sort((a, b) => Number(Boolean(a.inactivo)) - Number(Boolean(b.inactivo)) || a.periodoInicio - b.periodoInicio);
    for (const item of ordenados) {
      if (!resultado[item.dia]) continue;
      if (resultado[item.dia].some((o) => seSolapan(o, item))) fuera.push(item);
      else resultado[item.dia].push(item);
    }
    return { porDia: resultado, superpuestos: fuera };
  }, [items]);

  const enSeleccion = (dia, periodo) => seleccion && seleccion.dia === dia
    && periodo >= seleccion.periodoInicio && periodo <= finDe(seleccion.periodoInicio, seleccion.cantidad || 1);

  const tarjeta = (item, alto = false) => {
    const color = colorDe(item);
    const contenido = (
      <>
        <div className="text-[11.5px] font-bold leading-tight" style={{ color: item.inactivo ? 'var(--ios-secondary)' : 'var(--ios-label)' }}>
          {item.titulo}
        </div>
        {item.detalle && (
          <div className="text-[10.5px] font-medium mt-0.5 leading-tight truncate" style={{ color: 'var(--ios-secondary)' }}>{item.detalle}</div>
        )}
        <div className="text-[10px] font-semibold mt-1 tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>
          {item.cantidad > 1 ? `${ordinal(item.periodoInicio)}–${ordinal(finDe(item.periodoInicio, item.cantidad))}` : ordinal(item.periodoInicio)} · {horasDe(item.periodoInicio, item.cantidad)}
        </div>
      </>
    );
    const estilo = item.inactivo
      ? { backgroundColor: 'var(--ios-bg)', border: '1px dashed var(--ios-separator)', opacity: 0.7 }
      : { backgroundColor: tinte(color, 13), borderLeft: `3px solid ${color}` };
    const clase = `rounded-xl px-2.5 py-2 text-left w-full ${alto ? 'h-full' : ''}`;
    return onElegirBloque ? (
      <button key={item.id} type="button" onClick={() => onElegirBloque(item)} className={`${clase} transition-all hover:brightness-95 active:scale-[0.99]`} style={estilo}
        title={item.aviso || 'Editar este bloque'} aria-label={`${item.titulo}, ${item.dia}, ${ordinal(item.periodoInicio)} período. Editar`}>
        {contenido}
      </button>
    ) : (
      <div key={item.id} className={clase} style={estilo} title={item.aviso}>{contenido}</div>
    );
  };

  const libre = (dia, periodo) => {
    const elegido = enSeleccion(dia, periodo);
    if (!onElegirEspacio) {
      return (
        <div className="rounded-xl h-full min-h-[44px] flex items-center justify-center text-[10px] font-semibold"
          style={elegido ? { border: '1.5px solid var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' } : { border: '1px dashed var(--ios-separator-2)', color: 'var(--ios-tertiary)' }}>
          {elegido ? 'Elegido' : textoVacio}
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onElegirEspacio(dia, periodo)}
        className="w-full rounded-xl h-full min-h-[44px] flex items-center justify-center gap-1 text-[10px] font-bold transition-all"
        style={elegido
          ? { border: '1.5px solid var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }
          : { border: '1px dashed var(--ios-separator)', color: 'var(--ios-tertiary)' }}
        aria-label={`Asignar ${dia}, ${ordinal(periodo)} período`}
      >
        <Plus size={12} /> {elegido ? 'Elegido' : 'Asignar'}
      </button>
    );
  };

  const fueraDeJornada = (
    <div className="rounded-xl h-full min-h-[44px] flex items-center justify-center text-[10px] font-semibold"
      style={{ backgroundImage: 'repeating-linear-gradient(45deg, var(--ios-separator-2) 0 1px, transparent 1px 7px)', color: 'var(--ios-tertiary)' }}
      title="Fuera de la jornada de este día">
      Sin clase
    </div>
  );

  // Celda de la tabla para un día y período: bloque que empieza aquí, cubierto por un bloque, fuera de jornada o libre
  const celda = (dia, periodo) => {
    const bloque = porDia[dia].find((i) => i.periodoInicio === periodo);
    if (bloque) {
      return (
        <td key={dia} rowSpan={bloque.cantidad} className="align-top p-0 h-px">
          {tarjeta(bloque, true)}
        </td>
      );
    }
    if (porDia[dia].some((i) => periodo > i.periodoInicio && periodo <= finDe(i.periodoInicio, i.cantidad))) return null;
    return (
      <td key={dia} className="align-top p-0 h-px">
        {periodo > ultimo(dia) ? fueraDeJornada : libre(dia, periodo)}
      </td>
    );
  };

  return (
    <>
      {/* Computadora: cuadrícula */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-separate" style={{ borderSpacing: 6, tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th className="w-20" />
              {DIAS_SEMANA.map((d) => (
                <th key={d} className="pb-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider py-1.5 rounded-lg"
                    style={d === hoy ? { backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' } : { color: 'var(--ios-secondary)' }}>
                    {d}{d === hoy && ' · hoy'}
                  </div>
                  {ultimo(d) !== JORNADA_POR_DEFECTO && (
                    <div className="text-[9.5px] font-semibold mt-0.5" style={{ color: 'var(--ios-tertiary)' }}>hasta {ordinal(ultimo(d))} · {PERIODOS[ultimo(d) - 1].fin}</div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERIODOS.map((p) => (
              <Fragment key={p.numero}>
                <tr>
                  <td className="align-top pt-1.5 pr-1 text-right">
                    <div className="text-[12px] font-extrabold" style={{ color: 'var(--ios-label)' }}>{ordinal(p.numero)}</div>
                    <div className="text-[9.5px] font-semibold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{p.inicio}–{p.fin}</div>
                  </td>
                  {DIAS_SEMANA.map((d) => celda(d, p.numero))}
                </tr>
                {p.numero === RECREO.despuesDe && (
                  <tr>
                    <td className="text-right pr-1 text-[9.5px] font-semibold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{RECREO.inicio}–{RECREO.fin}</td>
                    <td colSpan={DIAS_SEMANA.length}>
                      <div className="flex items-center justify-center gap-2 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest"
                        style={{ backgroundColor: tinte('var(--ios-orange)', 12), color: 'var(--ios-orange)' }}>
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
      <div className="md:hidden space-y-4">
        {DIAS_SEMANA.map((d) => {
          const delDia = porDia[d];
          const libres = onElegirEspacio
            ? PERIODOS.filter((p) => p.numero <= ultimo(d) && !delDia.some((i) => p.numero >= i.periodoInicio && p.numero <= finDe(i.periodoInicio, i.cantidad)))
            : [];
          const filas = [
            ...delDia.map((i) => ({ periodo: i.periodoInicio, item: i })),
            ...libres.map((p) => ({ periodo: p.numero, item: null })),
          ].sort((a, b) => a.periodo - b.periodo);
          return (
            <section key={d} aria-label={d}>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-[12px] font-bold uppercase tracking-wider" style={{ color: d === hoy ? 'var(--ios-blue)' : 'var(--ios-label)' }}>{d}</span>
                {d === hoy && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md text-white" style={{ backgroundColor: 'var(--ios-blue)' }}>Hoy</span>}
                <span className="text-[10px] font-semibold" style={{ color: 'var(--ios-tertiary)' }}>hasta {ordinal(ultimo(d))} ({PERIODOS[ultimo(d) - 1].fin})</span>
              </div>
              {filas.length === 0 ? (
                <div className="text-[11px] py-2" style={{ color: 'var(--ios-tertiary)' }}>Sin clases</div>
              ) : (
                <div className="space-y-1.5">
                  {filas.map(({ periodo, item }) => (
                    <div key={`${periodo}-${item?.id ?? 'libre'}`} className="flex gap-2 items-stretch">
                      <span className="w-10 pt-2 text-[11px] font-extrabold" style={{ color: 'var(--ios-tertiary)' }}>{ordinal(periodo)}</span>
                      <div className="flex-1">{item ? tarjeta(item) : libre(d, periodo)}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {superpuestos.length > 0 && (
        <p className="text-[11px] mt-3" style={{ color: 'var(--ios-tertiary)' }}>
          No se muestran en la cuadrícula porque se superponen con otra clase: {superpuestos.map((i) => `${i.titulo} (${i.dia} ${ordinal(i.periodoInicio)})`).join(', ')}.
        </p>
      )}
    </>
  );
}
