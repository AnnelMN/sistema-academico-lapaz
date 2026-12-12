import { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronsLeftRight, ChevronsRightLeft } from 'lucide-react';
import {
  DIMENSIONES, PESOS, MAX_CASILLA, MAX_AUTOEVALUACION, calcularFila, leerEntero, leerCasilla, valorNumerico, claveCelda, claveAuto, textoPendientes,
} from '../../utils/calculoNotas';
import { COLOR_DIMENSION } from '../../constants/coloresNotas';
import { coincide } from '../../utils/texto';

// Planilla de notas por casillas, compartida por el profesor (editable) y el
// Director (solo lectura).
// cambios: { 'estudianteId|casillaId': texto, 'auto|estudianteId': texto } — lo que el
// docente escribió y aún no guardó. onCambio(clave, texto) actualiza ese borrador.
//
// Diseño compacto: columna de nombres fija a la izquierda, total fijo a la derecha,
// encabezados fijos arriba y cada dimensión se puede contraer a su subtotal
// (el borrador no se pierde al contraer: vive en `cambios`).

const tinte = (color, pct = 10) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
// Fondos SÓLIDOS (las columnas fijas no deben transparentar lo que pasa por debajo)
const FONDO_CABECERA = 'var(--ios-surface-2)';
const fondoFila = (i) => (i % 2 === 0 ? 'var(--ios-surface)' : 'color-mix(in srgb, var(--ios-surface-2) 45%, var(--ios-surface))');
const ALTO_FILA_1 = 34; // alto de la 1.ª fila del encabezado (la 2.ª se fija debajo)
const SEPARADOR = '1px solid var(--ios-separator)';
const SEPARADOR_GRUPO = '2px solid var(--ios-separator)';
const CLAVE_CONTRAIDAS = 'notas.dimensionesContraidas';

const leerContraidas = () => {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_CONTRAIDAS) || '[]');
    return new Set(Array.isArray(v) ? v.filter((d) => DIMENSIONES.includes(d)) : []);
  } catch { return new Set(); }
};
const guardarContraidas = (set) => {
  try { localStorage.setItem(CLAVE_CONTRAIDAS, JSON.stringify([...set])); } catch { /* sin almacenamiento: no pasa nada */ }
};

// Casillas: números o «NP» (no presentó). Autoevaluación: solo números.
const limpiarTexto = (texto, permiteNP) => {
  const t = texto.toUpperCase().replace(/\s/g, '');
  if (permiteNP && t.startsWith('N')) return t.slice(0, 2).replace(/[^NP]/g, '');
  return t.replace(/[^\d]/g, '').slice(0, 3);
};

function Entrada({ valor, max, onChange, invalido, pendiente, etiqueta, permiteNP = false, fila, columna, onTecla }) {
  const estilo = invalido
    ? { borderColor: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }
    : pendiente
      ? { borderColor: 'var(--ios-orange)', backgroundColor: 'var(--ios-orange-light)' }
      : { borderColor: 'transparent', backgroundColor: 'var(--ios-surface-2)' };
  return (
    <input
      type="text"
      inputMode={permiteNP ? 'text' : 'numeric'}
      aria-label={etiqueta}
      title={invalido ? `${etiqueta} — valor no válido` : pendiente ? `${etiqueta} — sin guardar` : etiqueta}
      value={valor}
      data-fila={fila}
      data-columna={columna}
      onChange={(e) => onChange(limpiarTexto(e.target.value, permiteNP))}
      onKeyDown={onTecla}
      onFocus={(e) => e.target.select()}
      className={`w-10 h-7 rounded-md px-0.5 text-center text-[12px] font-semibold tabular-nums outline-none border transition-colors focus:!border-[color:var(--ios-blue)] focus:ring-2 focus:ring-blue-400/30 ${invalido || pendiente ? '' : 'hover:!border-[color:var(--ios-separator)]'}`}
      style={{ ...estilo, color: valor === 'NP' ? 'var(--ios-orange)' : 'var(--ios-label)' }}
      placeholder="·"
      maxLength={max === MAX_AUTOEVALUACION ? 1 : 3}
    />
  );
}

// filtro: texto del buscador de estudiantes (solo oculta filas; el número de lista se conserva)
export default function PlanillaNotas({ planilla, editable, cambios = {}, onCambio, filtro = '' }) {
  const tabla = useRef(null);
  const filas = useMemo(
    () => planilla.estudiantes.map((est, n) => ({ est, n })).filter(({ est }) => coincide(filtro, est.nombre)),
    [planilla, filtro],
  );
  const [contraidas, setContraidas] = useState(leerContraidas);

  const columnas = useMemo(() => {
    const porDimension = {};
    for (const d of DIMENSIONES) {
      porDimension[d] = planilla.casillas.filter((c) => c.dimension === d).sort((a, b) => a.orden - b.orden);
    }
    return porDimension;
  }, [planilla]);

  const casillaPorId = useMemo(() => new Map(planilla.casillas.map((c) => [c.id, c])), [planilla]);
  const porEstudiante = useMemo(() => new Map(planilla.estudiantes.map((e) => [e.id, e])), [planilla]);

  // Cambios sin guardar y valores no válidos por dimensión (para avisar en una dimensión contraída)
  const borradorPorDimension = useMemo(() => {
    const r = Object.fromEntries(DIMENSIONES.map((d) => [d, { pendientes: 0, invalidos: 0 }]));
    for (const [clave, texto] of Object.entries(cambios)) {
      if (clave.startsWith('auto|')) continue;
      const [estudianteId, casillaId] = clave.split('|');
      const casilla = casillaPorId.get(casillaId);
      if (!casilla) continue;
      const guardado = porEstudiante.get(estudianteId)?.valores[casillaId];
      const textoGuardado = guardado === undefined || guardado === null ? '' : String(guardado);
      if (Number.isNaN(leerCasilla(texto, MAX_CASILLA[casilla.dimension]))) r[casilla.dimension].invalidos += 1;
      else if (texto !== textoGuardado) r[casilla.dimension].pendientes += 1;
    }
    return r;
  }, [cambios, casillaPorId, porEstudiante]);

  const alternar = (dimension) => setContraidas((prev) => {
    const n = new Set(prev);
    if (n.has(dimension)) n.delete(dimension); else n.add(dimension);
    guardarContraidas(n);
    return n;
  });
  const todas = (contraer) => {
    const n = new Set(contraer ? DIMENSIONES : []);
    guardarContraidas(n);
    setContraidas(n);
  };

  // Columnas editables visibles, en orden (para moverse con el teclado)
  const columnasEditables = useMemo(() => {
    const lista = [];
    for (const d of DIMENSIONES) {
      if (contraidas.has(d)) continue;
      for (const c of columnas[d]) if (!c.esAsistencia) lista.push(c.id);
    }
    lista.push('auto');
    return lista;
  }, [columnas, contraidas]);
  const indiceColumna = useMemo(() => new Map(columnasEditables.map((id, i) => [id, i])), [columnasEditables]);

  // Enter / ↓ baja, ↑ sube; ← → cambian de casilla cuando el cursor está en el borde del texto
  const moverCon = (e) => {
    const fila = Number(e.currentTarget.dataset.fila);
    const columna = Number(e.currentTarget.dataset.columna);
    const { selectionStart, selectionEnd, value } = e.currentTarget;
    let destino = null;
    if (e.key === 'Enter' || e.key === 'ArrowDown') destino = [fila + (e.shiftKey && e.key === 'Enter' ? -1 : 1), columna];
    else if (e.key === 'ArrowUp') destino = [fila - 1, columna];
    else if (e.key === 'ArrowRight' && selectionEnd === value.length && selectionStart === selectionEnd) destino = [fila, columna + 1];
    else if (e.key === 'ArrowLeft' && selectionStart === 0 && selectionStart === selectionEnd) destino = [fila, columna - 1];
    if (!destino) return;
    const siguiente = tabla.current?.querySelector(`input[data-fila="${destino[0]}"][data-columna="${destino[1]}"]`);
    if (siguiente) { e.preventDefault(); siguiente.focus(); }
  };

  // Valor efectivo de una celda: lo escrito (si hay) o lo guardado
  const valorDe = (estudiante, casillaId) => {
    const clave = claveCelda(estudiante.id, casillaId);
    if (clave in cambios) {
      const v = leerCasilla(cambios[clave], MAX_CASILLA[casillaPorId.get(casillaId)?.dimension] ?? 0);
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

  const textoGuardado = (v) => (v === undefined || v === null ? '' : String(v));
  const textoCelda = (estudiante, casillaId) => {
    const clave = claveCelda(estudiante.id, casillaId);
    return clave in cambios ? cambios[clave] : textoGuardado(estudiante.valores[casillaId]);
  };
  const textoAuto = (estudiante) => {
    const clave = claveAuto(estudiante.id);
    return clave in cambios ? cambios[clave] : textoGuardado(estudiante.autoevaluacion);
  };

  // Una casilla «cuenta» si al menos un estudiante tiene nota en ella (las vacías se atenúan)
  const calificadas = new Set();
  for (const c of planilla.casillas) {
    if (!c.esAsistencia && planilla.estudiantes.some((e) => valorDe(e, c.id) !== null)) calificadas.add(c.id);
  }

  if (!planilla.estudiantes.length) {
    return (
      <div className="ios-card p-8 text-center text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
        No hay estudiantes inscritos en este curso.
      </div>
    );
  }

  const fija = (extra = {}) => ({ position: 'sticky', ...extra });
  const thBase = 'px-1 text-center text-[10.5px] font-bold uppercase tracking-wide whitespace-nowrap';
  const tdBase = 'px-1 py-1 text-center text-[12px] whitespace-nowrap';

  // ── Encabezado de una dimensión (1.ª fila) ──
  const encabezadoDimension = (dimension) => {
    const lista = columnas[dimension];
    const contraida = contraidas.has(dimension);
    const color = COLOR_DIMENSION[dimension];
    const borrador = borradorPorDimension[dimension];
    const Icono = contraida ? ChevronRight : ChevronDown;
    const n = lista.length;
    return (
      <th
        key={dimension}
        colSpan={contraida ? 1 : Math.max(n, 1) + 1}
        rowSpan={contraida ? 2 : 1}
        className={thBase}
        style={fija({ top: 0, zIndex: 20, height: contraida ? undefined : ALTO_FILA_1, backgroundColor: FONDO_CABECERA, borderLeft: SEPARADOR_GRUPO, borderBottom: contraida ? SEPARADOR : 'none' })}
      >
        <button
          type="button"
          onClick={() => alternar(dimension)}
          aria-expanded={!contraida}
          title={contraida ? `Mostrar las ${n} casillas de ${dimension}` : `Contraer ${dimension} a su promedio`}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:opacity-80"
          style={{ color }}
        >
          <Icono size={13} strokeWidth={2.6} />
          {dimension}
          <span className="font-semibold normal-case" style={{ color: 'var(--ios-tertiary)' }}>{contraida ? `/${PESOS[dimension]}` : `· ${n} cas.`}</span>
          {(borrador.invalidos > 0 || borrador.pendientes > 0) && (
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: borrador.invalidos ? 'var(--ios-red)' : 'var(--ios-orange)' }}
              title={borrador.invalidos ? `${borrador.invalidos} valor(es) no válido(s)` : `${borrador.pendientes} cambio(s) sin guardar`}
            />
          )}
        </button>
      </th>
    );
  };

  // ── Casillas de una dimensión (2.ª fila) ──
  const encabezadoCasillas = (dimension) => {
    if (contraidas.has(dimension)) return [];
    const lista = columnas[dimension];
    const color = COLOR_DIMENSION[dimension];
    const top = fija({ top: ALTO_FILA_1, zIndex: 20, backgroundColor: FONDO_CABECERA, borderBottom: SEPARADOR });
    let manual = 0;
    const celdas = lista.length ? lista.map((c, i) => {
      if (!c.esAsistencia) manual += 1;
      const nombre = c.esAsistencia ? 'Asistencia (automática)' : (c.nombre || `Casilla ${manual}`);
      return (
        <th
          key={c.id}
          title={`${nombre} — sobre ${MAX_CASILLA[dimension]}`}
          className="px-0.5 py-1 text-center align-bottom"
          style={{ ...top, borderLeft: i === 0 ? SEPARADOR_GRUPO : undefined, opacity: !c.esAsistencia && !calificadas.has(c.id) ? 0.55 : 1 }}
        >
          <div className="text-[10px] font-bold leading-none" style={{ color: c.esAsistencia ? 'var(--ios-tertiary)' : color }}>
            {c.esAsistencia ? 'AS' : `C${manual}`}
          </div>
          <div className="mx-auto mt-0.5 w-11 truncate text-[9.5px] font-medium leading-tight normal-case" style={{ color: 'var(--ios-secondary)' }}>
            {c.esAsistencia ? 'asist.' : (c.nombre || '—')}
          </div>
        </th>
      );
    }) : [
      <th key={`${dimension}-vacia`} className="px-2 py-1 text-[10px] italic font-medium" style={{ ...top, color: 'var(--ios-tertiary)', borderLeft: SEPARADOR_GRUPO }}>sin casillas</th>,
    ];
    return [
      ...celdas,
      <th key={`${dimension}-sub`} className={`${thBase} py-1`} title={`Promedio de ${dimension} (sobre ${PESOS[dimension]})`}
        style={{ ...top, color, backgroundColor: `color-mix(in srgb, ${color} 14%, ${FONDO_CABECERA})` }}>
        /{PESOS[dimension]}
      </th>,
    ];
  };

  // ── Subtotal de una dimensión ──
  const celdaSubtotal = (dimension, valor, lista, fondo, contraida) => {
    const color = COLOR_DIMENSION[dimension];
    return (
      <td
        key={`${dimension}-sub`}
        className={`${tdBase} ${valor === null ? 'text-[10px] italic' : 'font-bold tabular-nums'}`}
        style={{
          borderTop: SEPARADOR,
          borderLeft: contraida ? SEPARADOR_GRUPO : undefined,
          color: valor === null ? 'var(--ios-tertiary)' : color,
          backgroundColor: `color-mix(in srgb, ${color} 7%, ${fondo})`,
          minWidth: 40,
        }}
        title={valor === null ? `${dimension} pendiente: falta calificar alguna casilla${lista.some((c) => !c.esAsistencia) ? '' : ' (no hay casillas)'}` : `${dimension}: ${valor} de ${PESOS[dimension]}`}
      >
        {valor === null ? 'pend.' : valor}
      </td>
    );
  };

  const hayContraidas = contraidas.size > 0;

  return (
    <div className="ios-card p-0 overflow-hidden">
      {/* Barra de la planilla */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2" style={{ borderBottom: SEPARADOR }}>
        <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--ios-secondary)' }}>Dimensiones</span>
        {DIMENSIONES.map((d) => {
          const abierta = !contraidas.has(d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => alternar(d)}
              aria-pressed={abierta}
              className="px-2 py-0.5 rounded-full text-[11px] font-bold transition-colors"
              style={{
                color: abierta ? COLOR_DIMENSION[d] : 'var(--ios-tertiary)',
                backgroundColor: abierta ? tinte(COLOR_DIMENSION[d], 14) : 'transparent',
                border: `1px solid ${abierta ? 'transparent' : 'var(--ios-separator)'}`,
              }}
            >
              {d} {columnas[d].length}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => todas(!hayContraidas)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md hover:opacity-80"
          style={{ color: 'var(--ios-blue)' }}
        >
          {hayContraidas ? <ChevronsLeftRight size={13} /> : <ChevronsRightLeft size={13} />}
          {hayContraidas ? 'Expandir todo' : 'Solo promedios'}
        </button>
        {editable && (
          <span className="hidden md:inline ml-auto text-[10.5px]" style={{ color: 'var(--ios-tertiary)' }}>
            Enter o ↓ baja · ↑ sube · ← → cambian de casilla · <b style={{ color: 'var(--ios-orange)' }}>NP</b> = no presentó
          </span>
        )}
      </div>

      <div ref={tabla} className="overflow-auto max-h-[72vh] overscroll-x-contain">
        <table className="min-w-full text-left" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <th
                rowSpan={2}
                className="px-3 text-left text-[10.5px] font-bold uppercase tracking-wide"
                style={fija({ top: 0, left: 0, zIndex: 30, backgroundColor: FONDO_CABECERA, borderBottom: SEPARADOR, borderRight: SEPARADOR })}
              >
                Estudiante
              </th>
              {DIMENSIONES.map(encabezadoDimension)}
              <th rowSpan={2} className={thBase} title="Autoevaluación (0 a 5)"
                style={fija({ top: 0, zIndex: 20, color: COLOR_DIMENSION.AUTOEVALUACION, backgroundColor: FONDO_CABECERA, borderLeft: SEPARADOR_GRUPO, borderBottom: SEPARADOR })}>
                Autoev.<div className="text-[9.5px] font-semibold" style={{ color: 'var(--ios-tertiary)' }}>/5</div>
              </th>
              <th rowSpan={2} className={`${thBase} px-2`} title="Nota del trimestre (sobre 100)"
                style={fija({ top: 0, right: 0, zIndex: 30, color: 'var(--ios-label)', backgroundColor: FONDO_CABECERA, borderLeft: SEPARADOR, borderBottom: SEPARADOR })}>
                Total<div className="text-[9.5px] font-semibold" style={{ color: 'var(--ios-tertiary)' }}>/100</div>
              </th>
            </tr>
            <tr>{DIMENSIONES.flatMap(encabezadoCasillas)}</tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr><td colSpan={999} className="px-4 py-6 text-center text-[12.5px]" style={{ color: 'var(--ios-secondary)' }}>Ningún estudiante coincide con «{filtro}».</td></tr>
            )}
            {filas.map(({ est, n: numero }, indice) => {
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
              const fondo = fondoFila(indice);
              const puedeEditar = editable && !inactivo;
              return (
                <tr key={est.id} style={{ backgroundColor: fondo, opacity: inactivo ? 0.7 : 1 }}>
                  <td
                    className="px-3 py-1 text-[12px] font-semibold"
                    style={fija({ left: 0, zIndex: 10, backgroundColor: fondo, color: 'var(--ios-label)', borderTop: SEPARADOR, borderRight: SEPARADOR })}
                  >
                    <div className="flex items-center gap-2 w-[118px] sm:w-[200px] lg:w-[230px]">
                      <span className="w-5 shrink-0 text-right text-[10.5px] font-bold tabular-nums" style={{ color: 'var(--ios-tertiary)' }}>{numero + 1}</span>
                      <span className="truncate" title={est.nombre}>{est.nombre}</span>
                      {inactivo && (
                        <span className="ios-badge ios-badge-neutral shrink-0" title="Estudiante desactivado: se muestra su historial, sin cambios">Inactivo</span>
                      )}
                    </div>
                  </td>

                  {DIMENSIONES.map((dimension) => {
                    const lista = columnas[dimension];
                    if (contraidas.has(dimension)) return [celdaSubtotal(dimension, fila[dimension], lista, fondo, true)];
                    let manual = 0;
                    return [
                      ...(lista.length ? lista.map((c, i) => {
                        const borde = { borderTop: SEPARADOR, borderLeft: i === 0 ? SEPARADOR_GRUPO : undefined };
                        if (c.esAsistencia) {
                          const a = est.asistencia || {};
                          return (
                            <td key={c.id} className={`${tdBase} tabular-nums`} style={{ ...borde, color: 'var(--ios-tertiary)' }}
                              title={a.total ? `Asistencia: presentes ${a.presentes} · atrasos ${a.atrasos ?? 0} (valen 2/3) · licencias ${a.justificados} · faltas ${a.ausentes} · clases ${a.total}` : 'Aún no hay listas en este trimestre'}>
                              {a.valor ?? '—'}
                            </td>
                          );
                        }
                        manual += 1;
                        const texto = textoCelda(est, c.id);
                        const maximo = MAX_CASILLA[dimension];
                        return (
                          <td key={c.id} className={tdBase} style={borde}>
                            {puedeEditar ? (
                              <Entrada
                                valor={texto}
                                max={maximo}
                                invalido={Number.isNaN(leerCasilla(texto, maximo))}
                                pendiente={texto !== textoGuardado(est.valores[c.id])}
                                etiqueta={`${est.nombre} — ${dimension} — ${c.nombre || `Casilla ${manual}`} (0 a ${maximo}, o NP si no presentó)`}
                                onChange={(t) => onCambio(claveCelda(est.id, c.id), t)}
                                permiteNP
                                fila={indice}
                                columna={indiceColumna.get(c.id)}
                                onTecla={moverCon}
                              />
                            ) : (
                              <span className="tabular-nums" style={texto === 'NP' ? { color: 'var(--ios-orange)', fontWeight: 700 } : { color: texto ? 'var(--ios-label)' : 'var(--ios-tertiary)' }}
                                title={texto === 'NP' ? 'No presentó (vale 0)' : undefined}>{texto || '·'}</span>
                            )}
                          </td>
                        );
                      }) : [
                        <td key={`${dimension}-vacia`} className={tdBase} style={{ borderTop: SEPARADOR, borderLeft: SEPARADOR_GRUPO, color: 'var(--ios-tertiary)' }}>—</td>,
                      ]),
                      celdaSubtotal(dimension, fila[dimension], lista, fondo, false),
                    ];
                  })}

                  <td className={tdBase} style={{ borderTop: SEPARADOR, borderLeft: SEPARADOR_GRUPO }}>
                    {puedeEditar ? (
                      <Entrada
                        valor={textoAuto(est)}
                        max={MAX_AUTOEVALUACION}
                        invalido={Number.isNaN(leerEntero(textoAuto(est), MAX_AUTOEVALUACION))}
                        pendiente={textoAuto(est) !== textoGuardado(est.autoevaluacion)}
                        etiqueta={`${est.nombre} — Autoevaluación (0 a 5)`}
                        onChange={(t) => onCambio(claveAuto(est.id), t)}
                        fila={indice}
                        columna={indiceColumna.get('auto')}
                        onTecla={moverCon}
                      />
                    ) : (
                      <span className="tabular-nums" style={{ color: textoAuto(est) ? 'var(--ios-label)' : 'var(--ios-tertiary)' }}>{textoAuto(est) || '·'}</span>
                    )}
                  </td>

                  <td
                    className="px-2 py-1 text-center"
                    style={fija({ right: 0, zIndex: 10, backgroundColor: fondo, borderTop: SEPARADOR, borderLeft: SEPARADOR })}
                    title={fila.total === null ? `Calificación pendiente. ${textoPendientes(fila.pendientes)}` : `${fila.total} de 100 · ${fila.aprobado ? 'Aprobado' : 'Reprobado'}`}
                  >
                    {fila.total === null ? (
                      <span className="inline-flex flex-col items-center leading-none">
                        <span className="text-[12px] font-bold" style={{ color: 'var(--ios-tertiary)' }}>—</span>
                        <span className="text-[9px] font-semibold mt-0.5" style={{ color: 'var(--ios-tertiary)' }}>Pendiente</span>
                      </span>
                    ) : (
                      <span className="inline-flex flex-col items-center leading-none">
                        <span
                          className="min-w-[34px] px-1.5 py-0.5 rounded-md text-[13px] font-extrabold tabular-nums"
                          style={{ color: fila.aprobado ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: tinte(fila.aprobado ? 'var(--ios-green)' : 'var(--ios-red)', 14) }}
                        >
                          {fila.total}
                        </span>
                        <span className="text-[9px] font-semibold mt-0.5" style={{ color: fila.aprobado ? 'var(--ios-green)' : 'var(--ios-red)' }}>
                          {fila.aprobado ? 'Aprobado' : 'Reprobado'}
                        </span>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
