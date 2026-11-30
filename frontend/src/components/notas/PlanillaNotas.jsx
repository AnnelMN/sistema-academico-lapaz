import { useMemo } from 'react';
import {
  DIMENSIONES, PESOS, MAX_CASILLA, MAX_AUTOEVALUACION, calcularFila, leerEntero, leerCasilla, valorNumerico, claveCelda, claveAuto, textoPendientes,
} from '../../utils/calculoNotas';
import { COLOR_DIMENSION } from '../../constants/coloresNotas';

// Planilla de notas por casillas, compartida por el profesor (editable) y el
// Director (solo lectura).
// cambios: { 'estudianteId|casillaId': texto, 'auto|estudianteId': texto } — lo que el
// docente escribió y aún no guardó. onCambio(clave, texto) actualiza ese borrador.

// Fondo suave del color de una dimensión
const tinte = (color, pct = 10) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
// Fondo de fila alternado (sólido, para que la columna fija del nombre no se transparente)
const fondoFila = (i) => (i % 2 === 0 ? 'var(--ios-surface)' : 'color-mix(in srgb, var(--ios-bg) 70%, var(--ios-surface))');

const celdaBase = 'px-1.5 py-2 text-center text-[12px] whitespace-nowrap';

// Casillas: números o «NP» (no presentó). Autoevaluación: solo números.
const limpiarTexto = (texto, permiteNP) => {
  const t = texto.toUpperCase().replace(/\s/g, '');
  if (permiteNP && t.startsWith('N')) return t.slice(0, 2).replace(/[^NP]/g, '');
  return t.replace(/[^\d]/g, '').slice(0, 3);
};

function Entrada({ valor, max, onChange, invalido, pendiente, etiqueta, permiteNP = false }) {
  return (
    <input
      type="text"
      inputMode={permiteNP ? 'text' : 'numeric'}
      aria-label={etiqueta}
      title={pendiente && !invalido ? `${etiqueta} — sin guardar` : etiqueta}
      value={valor}
      onChange={(e) => onChange(limpiarTexto(e.target.value, permiteNP))}
      className="w-12 rounded-lg px-1 py-1.5 text-center text-[12.5px] font-semibold outline-none transition-shadow focus:ring-2 focus:ring-blue-400/40"
      style={{
        border: `1px solid ${invalido ? 'var(--ios-red)' : pendiente ? 'var(--ios-orange)' : 'var(--ios-separator)'}`,
        backgroundColor: invalido ? 'var(--ios-red-light)' : pendiente ? 'var(--ios-orange-light)' : 'var(--ios-surface)',
        color: 'var(--ios-label)',
      }}
      placeholder="—"
      maxLength={max === MAX_AUTOEVALUACION ? 1 : 3}
    />
  );
}

export default function PlanillaNotas({ planilla, editable, cambios = {}, onCambio }) {
  const columnas = useMemo(() => {
    const porDimension = {};
    for (const d of DIMENSIONES) {
      porDimension[d] = planilla.casillas.filter((c) => c.dimension === d).sort((a, b) => a.orden - b.orden);
    }
    return porDimension;
  }, [planilla]);

  // Nota máxima de cada casilla según su dimensión (SER 10, SABER 45, HACER 40)
  const maximoDe = useMemo(
    () => new Map(planilla.casillas.map((c) => [c.id, MAX_CASILLA[c.dimension]])),
    [planilla]
  );

  // Valor efectivo de una celda: lo escrito (si hay) o lo guardado
  const valorDe = (estudiante, casillaId) => {
    const clave = claveCelda(estudiante.id, casillaId);
    if (clave in cambios) {
      const v = leerCasilla(cambios[clave], maximoDe.get(casillaId));
      return Number.isNaN(v) ? null : valorNumerico(v);
    }
    return valorNumerico(estudiante.valores[casillaId] ?? null);
  };

  const autoDe = (estudiante) => {
    const clave = claveAuto(estudiante.id);
    if (clave in cambios) {
      const v = leerEntero(cambios[clave], MAX_AUTOEVALUACION);
      return Number.isNaN(v) ? null : v;
    }
    return estudiante.autoevaluacion;
  };

  // Una casilla cuenta si al menos un estudiante tiene nota en ella
  const calificadas = new Set();
  for (const c of planilla.casillas) {
    if (c.esAsistencia) continue;
    if (planilla.estudiantes.some((e) => valorDe(e, c.id) !== null)) calificadas.add(c.id);
  }

  const textoCelda = (estudiante, casillaId) => {
    const clave = claveCelda(estudiante.id, casillaId);
    if (clave in cambios) return cambios[clave];
    const v = estudiante.valores[casillaId];
    return v === undefined || v === null ? '' : String(v);
  };

  // Texto guardado de una celda (para saber si lo escrito es un cambio pendiente)
  const guardadoCelda = (estudiante, casillaId) => {
    const v = estudiante.valores[casillaId];
    return v === undefined || v === null ? '' : String(v);
  };
  const guardadoAuto = (estudiante) => (estudiante.autoevaluacion === null || estudiante.autoevaluacion === undefined ? '' : String(estudiante.autoevaluacion));

  const textoAuto = (estudiante) => {
    const clave = claveAuto(estudiante.id);
    if (clave in cambios) return cambios[clave];
    return estudiante.autoevaluacion === null || estudiante.autoevaluacion === undefined ? '' : String(estudiante.autoevaluacion);
  };

  if (!planilla.estudiantes.length) {
    return (
      <div className="ios-card p-8 text-center text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
        No hay estudiantes inscritos en este curso.
      </div>
    );
  }

  const encabezadoGrupo = (dimension) => {
    const n = Math.max(columnas[dimension].length, 1);
    return (
      <th
        key={dimension}
        colSpan={n + 1}
        className="px-2 py-2.5 text-center text-[11px] font-extrabold uppercase tracking-wider"
        style={{
          color: COLOR_DIMENSION[dimension],
          backgroundColor: tinte(COLOR_DIMENSION[dimension]),
          borderTop: `3px solid ${COLOR_DIMENSION[dimension]}`,
          borderLeft: '2px solid var(--ios-separator)',
        }}
      >
        {dimension} · {PESOS[dimension]}
      </th>
    );
  };

  return (
    <div className="ios-card overflow-x-auto p-0">
      <table className="min-w-full text-left" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead>
          <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
            <th
              rowSpan={2}
              className="sticky left-0 z-10 px-4 py-2 text-[11px] font-bold uppercase tracking-wider"
              style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)', minWidth: 200 }}
            >
              N° · Estudiante
            </th>
            {DIMENSIONES.map(encabezadoGrupo)}
            <th rowSpan={2} className="px-2 py-2 text-center text-[11px] font-extrabold uppercase tracking-wider" style={{ color: COLOR_DIMENSION.AUTOEVALUACION, backgroundColor: tinte(COLOR_DIMENSION.AUTOEVALUACION), borderTop: `3px solid ${COLOR_DIMENSION.AUTOEVALUACION}`, borderLeft: '2px solid var(--ios-separator)' }}>
              Autoev.<br />(5)
            </th>
            <th rowSpan={2} className="px-3 py-2 text-center text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--ios-label)', borderTop: '3px solid var(--ios-label)', borderLeft: '2px solid var(--ios-separator)' }}>
              Total<br />(100)
            </th>
            <th rowSpan={2} className="px-3 py-2 text-center text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>
              Estado
            </th>
          </tr>
          <tr style={{ backgroundColor: 'var(--ios-bg)' }}>
            {DIMENSIONES.map((dimension) => {
              const lista = columnas[dimension];
              return [
                ...(lista.length ? lista.map((c, i) => (
                  <th
                    key={c.id}
                    title={`${c.esAsistencia ? 'Asistencia (automática)' : c.nombre || `Casilla ${i + 1}`} — sobre ${MAX_CASILLA[dimension]}`}
                    className="px-1.5 py-1.5 text-center text-[10px] font-semibold max-w-[70px] truncate"
                    style={{
                      color: c.esAsistencia ? 'var(--ios-tertiary)' : 'var(--ios-secondary)',
                      borderLeft: i === 0 ? '2px solid var(--ios-separator)' : undefined,
                      opacity: !c.esAsistencia && !calificadas.has(c.id) ? 0.6 : 1,
                    }}
                  >
                    {c.esAsistencia ? 'Asist.' : (c.nombre || `C${i + 1}`)}
                  </th>
                )) : [
                  <th key={`${dimension}-vacia`} className="px-2 py-1.5 text-center text-[10px] italic" style={{ color: 'var(--ios-tertiary)', borderLeft: '2px solid var(--ios-separator)' }}>
                    sin casillas
                  </th>,
                ]),
                <th key={`${dimension}-sub`} className="px-2 py-1.5 text-center text-[10px] font-extrabold" style={{ color: COLOR_DIMENSION[dimension], backgroundColor: tinte(COLOR_DIMENSION[dimension], 16) }}>
                  /{PESOS[dimension]}
                </th>,
              ];
            })}
          </tr>
        </thead>
        <tbody>
          {planilla.estudiantes.map((est, indice) => {
            // Estudiante desactivado (solo lo ve el Director): su nota guardada, sin recalcular
            const inactivo = est.activo === false;
            const fila = inactivo ? {
              SER: est.ser, SABER: est.saber, HACER: est.hacer, total: est.total, aprobado: est.aprobado,
              pendientes: est.total === null ? ['SER', 'SABER', 'HACER', 'AUTOEVALUACION'].filter((d) => (d === 'AUTOEVALUACION' ? est.autoevaluacion : est[d.toLowerCase()]) === null) : [],
            } : calcularFila({
              casillas: planilla.casillas,
              valorDe: (casillaId) => valorDe(est, casillaId),
              asistencia: est.asistencia?.valor ?? null,
              autoevaluacion: autoDe(est),
              umbral: planilla.umbralAprobacion,
            });
            return (
              <tr key={est.id} style={{ borderTop: '1px solid var(--ios-separator)', backgroundColor: fondoFila(indice), opacity: inactivo ? 0.75 : 1 }}>
                <td
                  className="sticky left-0 z-10 px-4 py-2 text-[12.5px] font-semibold"
                  style={{ backgroundColor: fondoFila(indice), color: 'var(--ios-label)', borderTop: '1px solid var(--ios-separator)' }}
                >
                  <span className="inline-block w-6 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{indice + 1}</span>
                  {est.nombre}
                  {inactivo && (
                    <span className="ios-badge ios-badge-neutral ml-2" title="Estudiante desactivado: se muestra su historial, sin cambios">
                      Inactivo
                    </span>
                  )}
                </td>
                {DIMENSIONES.map((dimension) => {
                  const lista = columnas[dimension];
                  return [
                    ...(lista.length ? lista.map((c, i) => {
                      const borde = { borderTop: '1px solid var(--ios-separator)', borderLeft: i === 0 ? '2px solid var(--ios-separator)' : undefined };
                      if (c.esAsistencia) {
                        const a = est.asistencia || {};
                        return (
                          <td key={c.id} className={celdaBase} style={{ ...borde, color: 'var(--ios-tertiary)' }}
                            title={a.total ? `Presentes ${a.presentes} · Atrasos ${a.atrasos ?? 0} (valen 2/3) · Licencias ${a.justificados} · Faltas ${a.ausentes} · Clases ${a.total}` : 'Aún no hay listas en este trimestre'}>
                            {a.valor ?? '—'}
                          </td>
                        );
                      }
                      const texto = textoCelda(est, c.id);
                      const maximo = MAX_CASILLA[dimension];
                      const invalido = Number.isNaN(leerCasilla(texto, maximo));
                      return (
                        <td key={c.id} className={celdaBase} style={borde}>
                          {editable ? (
                            <Entrada
                              valor={texto}
                              max={maximo}
                              invalido={invalido}
                              pendiente={texto !== guardadoCelda(est, c.id)}
                              etiqueta={`${est.nombre} — ${dimension} — ${c.nombre || `Casilla ${i + 1}`} (0 a ${maximo}, o NP si no presentó)`}
                              onChange={(t) => onCambio(claveCelda(est.id, c.id), t)}
                              permiteNP
                            />
                          ) : (
                            <span style={texto === 'NP' ? { color: 'var(--ios-orange)', fontWeight: 700 } : { color: 'var(--ios-label)' }}
                              title={texto === 'NP' ? 'No presentó (vale 0)' : undefined}>{texto || '—'}</span>
                          )}
                        </td>
                      );
                    }) : [
                      <td key={`${dimension}-vacia`} className={celdaBase} style={{ borderTop: '1px solid var(--ios-separator)', borderLeft: '2px solid var(--ios-separator)', color: 'var(--ios-tertiary)' }}>—</td>,
                    ]),
                    <td
                      key={`${dimension}-sub`}
                      className={`${celdaBase} ${fila[dimension] === null ? 'text-[10px] italic' : 'font-bold'}`}
                      style={{ borderTop: '1px solid var(--ios-separator)', color: fila[dimension] === null ? 'var(--ios-tertiary)' : COLOR_DIMENSION[dimension] }}
                      title={fila[dimension] === null ? `${dimension} pendiente: falta calificar alguna casilla${lista.filter((c) => !c.esAsistencia).length ? '' : ' (no hay casillas)'}` : undefined}
                    >
                      {fila[dimension] === null ? 'Pend.' : fila[dimension]}
                    </td>,
                  ];
                })}
                <td className={celdaBase} style={{ borderTop: '1px solid var(--ios-separator)', borderLeft: '2px solid var(--ios-separator)' }}>
                  {editable ? (
                    <Entrada
                      valor={textoAuto(est)}
                      max={MAX_AUTOEVALUACION}
                      invalido={Number.isNaN(leerEntero(textoAuto(est), MAX_AUTOEVALUACION))}
                      pendiente={textoAuto(est) !== guardadoAuto(est)}
                      etiqueta={`${est.nombre} — Autoevaluación (0 a 5)`}
                      onChange={(t) => onCambio(claveAuto(est.id), t)}
                    />
                  ) : (
                    <span style={{ color: 'var(--ios-label)' }}>{textoAuto(est) || '—'}</span>
                  )}
                </td>
                <td
                  className={celdaBase}
                  style={{ borderTop: '1px solid var(--ios-separator)', borderLeft: '2px solid var(--ios-separator)' }}
                  title={fila.total === null ? textoPendientes(fila.pendientes) : undefined}
                >
                  {fila.total === null ? (
                    <span style={{ color: 'var(--ios-tertiary)' }}>—</span>
                  ) : (
                    <span
                      className="inline-block min-w-[40px] px-2 py-1 rounded-lg text-[14px] font-extrabold tabular-nums"
                      style={{
                        color: fila.aprobado ? 'var(--ios-green)' : 'var(--ios-red)',
                        backgroundColor: tinte(fila.aprobado ? 'var(--ios-green)' : 'var(--ios-red)', 14),
                      }}
                    >
                      {fila.total}
                    </span>
                  )}
                </td>
                <td className={celdaBase} style={{ borderTop: '1px solid var(--ios-separator)' }}>
                  {fila.total === null ? (
                    <span className="ios-badge ios-badge-neutral" title={textoPendientes(fila.pendientes)}>
                      Calificación pendiente
                    </span>
                  ) : (
                    <span className={fila.aprobado ? 'ios-badge ios-badge-success' : 'ios-badge ios-badge-danger'}>
                      {fila.aprobado ? 'Aprobado' : 'Reprobado'}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
