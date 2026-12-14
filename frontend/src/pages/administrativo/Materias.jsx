import { useEffect, useMemo, useRef, useState } from 'react';
import Buscador from '../../components/ui/Buscador';
import { coincide } from '../../utils/texto';
import {
  Search, Library, Clock, X, Loader2, AlertCircle, CalendarClock, Lock, BookOpen, Eye,
} from 'lucide-react';
import { getMaterias } from '../../services/academico.service';

// Materias (rol ADMINISTRATIVO): CONSULTA de las materias y de su carga horaria oficial.
// La configuración académica (materias, niveles y horas por nivel) es del Director en
// Ajustes → Carga horaria; aquí se muestra en solo lectura (el servidor tampoco permite
// al Administrativo crear ni editar materias).
// GET /api/academico/materias?nivel=N devuelve solo las habilitadas para ese nivel, cada
// una con `cargaOficial.porNivel[n]` = { periodosSemana, horasMes, oficial }.

const NIVELES = [1, 2, 3, 4, 5, 6];
const NOMBRE_NIVEL = { 1: 'Primero', 2: 'Segundo', 3: 'Tercero', 4: 'Cuarto', 5: 'Quinto', 6: 'Sexto' };

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const etiqueta = 'block text-[11px] font-semibold uppercase tracking-wider mb-2';
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Niveles de una materia (las anteriores a la migración 009 solo tienen `nivel`)
const nivelesDe = (m) => (Array.isArray(m.niveles) && m.niveles.length ? [...m.niveles].sort((a, b) => a - b) : [m.nivel]);
const textoNiveles = (lista) => lista.map((n) => `${n}°`).join(', ');
// Carga oficial de la materia en un nivel (null si el servidor no la envió)
const cargaEn = (m, n) => m.cargaOficial?.porNivel?.[n] ?? null;

function ChipCarga({ c }) {
  if (!c) return null;
  return (
    <span className="flex items-center gap-1 px-2 py-0.5 rounded-md" style={{ color: 'var(--ios-label)', backgroundColor: 'var(--ios-bg)' }}
      title={c.oficial ? 'Carga oficial configurada por el Director' : 'Aún sin carga oficial para este nivel: valor base de la materia'}>
      <Clock size={11} /> {plural(c.periodosSemana, 'período', 'períodos')}/semana · {c.horasMes} h/mes{c.oficial ? '' : ' (sin configurar)'}
    </span>
  );
}

export default function Materias() {
  const [materias, setMaterias] = useState([]); // todas (indicadores, conteos y «Ver materia»)
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [busqueda, setBusqueda] = useState('');
  // undefined = aún sin elegir (no se lista nada) · null = todas · 1–6 = un nivel
  const [filtroNivel, setFiltroNivel] = useState(undefined);
  // Resultado del servidor para el filtro elegido: { nivel, lista }
  const [listado, setListado] = useState(null);
  const [cargandoListado, setCargandoListado] = useState(false);
  const [verMateria, setVerMateria] = useState(null); // { id } o null
  const ultimoPedido = useRef(0); // solo vale la respuesta del último filtro elegido

  const cargarTodas = () => getMaterias()
    .then((data) => { setMaterias(data || []); setErrorCarga(''); return data || []; })
    .catch((err) => { setErrorCarga(err.response?.data?.error || 'No se pudieron cargar las materias'); return null; })
    .finally(() => setLoading(false));

  useEffect(() => {
    let vigente = true;
    getMaterias()
      .then((data) => { if (vigente) { setMaterias(data || []); setErrorCarga(''); } })
      .catch((err) => vigente && setErrorCarga(err.response?.data?.error || 'No se pudieron cargar las materias'))
      .finally(() => vigente && setLoading(false));
    return () => { vigente = false; };
  }, []);

  // Cada filtro consulta al servidor (la BD filtra por los niveles habilitados)
  const elegirNivel = (n) => {
    const pedido = ++ultimoPedido.current;
    setFiltroNivel(n);
    setCargandoListado(true);
    getMaterias(n ?? undefined)
      .then((data) => { if (pedido === ultimoPedido.current) setListado({ nivel: n, lista: data || [] }); })
      .catch((err) => { if (pedido === ultimoPedido.current) setErrorCarga(err.response?.data?.error || 'No se pudieron cargar las materias'); })
      .finally(() => { if (pedido === ultimoPedido.current) setCargandoListado(false); });
  };

  // Base del listado: la respuesta del servidor para el filtro; sin filtro (solo búsqueda), todas
  const filtradas = useMemo(() => {
    const base = filtroNivel === undefined ? materias : (listado?.nivel === filtroNivel ? listado.lista : []);
    return base.filter((m) => coincide(busqueda, m.nombre));
  }, [materias, listado, filtroNivel, busqueda]);

  const grupos = useMemo(() => {
    // Con un nivel elegido se muestra SOLO ese nivel; con «Todas» (o búsqueda) los seis
    const niveles = typeof filtroNivel === 'number' ? [filtroNivel] : NIVELES;
    const lista = niveles.map((n) => ({
      nivel: n,
      titulo: `${n}° de secundaria · ${NOMBRE_NIVEL[n]}`,
      // Una materia habilitada para varios niveles aparece en cada uno (es el mismo registro)
      materias: filtradas.filter((m) => nivelesDe(m).includes(n)).sort((a, b) => a.nombre.localeCompare(b.nombre)),
    }));
    if (typeof filtroNivel !== 'number') {
      const otras = filtradas.filter((m) => !nivelesDe(m).some((n) => NIVELES.includes(n)));
      if (otras.length) lista.push({ nivel: 'otros', titulo: 'Otros registros (nivel no válido)', materias: otras });
    }
    return lista.filter((g) => g.materias.length);
  }, [filtradas, filtroNivel]);

  const programadas = materias.filter((m) => (m.programaciones ?? 0) > 0).length;
  // Sin nivel elegido ni búsqueda no se muestra ningún listado
  const sinElegir = filtroNivel === undefined && !busqueda.trim();
  const consolidada = materias.some((m) => m.cargaOficial?.consolidada);
  const elegida = verMateria ? materias.find((m) => m.id === verMateria.id) ?? null : null;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando materias...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--ios-green-light)', color: 'var(--ios-green)' }}>
            <Library size={20} />
          </span>
          <div>
            <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Materias</h2>
            <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
              Materias de cada nivel con su carga horaria oficial, configurada por el Director
            </p>
          </div>
        </div>
        <button type="button" onClick={() => setVerMateria({ id: '' })} className="ios-btn-primary text-[13px] flex items-center gap-2"
          disabled={Boolean(errorCarga) || materias.length === 0}>
          <Eye size={15} /> Ver materia
        </button>
      </div>

      {errorCarga && (
        <div className="p-4 rounded-2xl flex flex-wrap items-center gap-3 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
          <AlertCircle size={16} /> {errorCarga}
          <button type="button" onClick={() => { setLoading(true); cargarTodas().then((d) => d && filtroNivel !== undefined && elegirNivel(filtroNivel)); }} className="ml-auto underline">Reintentar</button>
        </div>
      )}

      {!errorCarga && (
        <>
          {/* Indicadores */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: Library, texto: 'Materias registradas', valor: materias.length, color: 'var(--ios-green)' },
              { icon: CalendarClock, texto: 'Con horario asignado', valor: programadas, color: 'var(--ios-blue)' },
            ].map(({ icon: Icono, texto, valor, color }) => (
              <div key={texto} className="ios-card p-4 flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
                  <Icono size={19} />
                </span>
                <div>
                  <div className="text-[24px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Buscador y filtro */}
          <div className="ios-card p-4 space-y-3">
            <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar materia: matemáticas, física…" etiqueta="Buscar materia" />
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar por nivel">
              {[null, ...NIVELES].map((n) => {
                const activo = filtroNivel === n;
                const cantidad = n === null ? materias.length : materias.filter((m) => nivelesDe(m).includes(n)).length;
                return (
                  <button
                    key={n ?? 'todos'}
                    type="button"
                    role="tab"
                    aria-selected={activo}
                    onClick={() => elegirNivel(n)}
                    className="px-3 py-1.5 rounded-xl text-[12px] font-bold flex items-center gap-1.5 transition-all"
                    style={activo
                      ? { backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' }
                      : { backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)' }}
                  >
                    {n === null ? 'Todas' : `${n}°`}
                    <span className="text-[10px] px-1.5 rounded-md" style={{ backgroundColor: activo ? 'rgba(255,255,255,0.25)' : 'var(--ios-surface-2)' }}>{cantidad}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] flex items-center gap-1.5" style={{ color: 'var(--ios-tertiary)' }}>
              <Lock size={11} /> Solo lectura: las materias, sus niveles y sus horas los define el Director en Ajustes → Carga horaria
              {consolidada ? ' (configuración guardada).' : '.'}
            </p>
          </div>

          {/* Materias por nivel */}
          {materias.length === 0 ? (
            <div className="ios-card p-10 text-center">
              <Library size={30} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Aún no hay materias registradas</p>
              <p className="text-[12px] mt-1" style={{ color: 'var(--ios-secondary)' }}>Las materias y su carga horaria las configura el Director.</p>
            </div>
          ) : sinElegir ? (
            <div className="ios-card p-6 text-center">
              <Library size={24} className="mx-auto mb-2" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[12.5px]" style={{ color: 'var(--ios-secondary)' }}>Elige «Todas» o un nivel para ver las materias y sus horas.</p>
            </div>
          ) : cargandoListado ? (
            <div className="flex items-center justify-center h-32"><Loader2 size={24} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>
          ) : grupos.length === 0 ? (
            <div className="ios-card p-8 text-center">
              <Search size={26} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
              <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Ninguna materia coincide con la búsqueda o el filtro.</p>
              <button type="button" onClick={() => { setBusqueda(''); elegirNivel(null); }} className="text-[12px] font-bold mt-2" style={{ color: 'var(--ios-blue)' }}>
                Quitar filtros
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {grupos.map((g) => {
                const periodos = g.materias.reduce((s, m) => s + (cargaEn(m, g.nivel)?.periodosSemana || 0), 0);
                const horas = g.materias.reduce((s, m) => s + (cargaEn(m, g.nivel)?.horasMes || 0), 0);
                return (
                  <section key={g.nivel} aria-label={g.titulo}>
                    <div className="flex items-baseline justify-between gap-2 mb-2.5">
                      <h3 className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>{g.titulo}</h3>
                      {typeof g.nivel === 'number' && (
                        <span className="text-[11px] font-medium" style={{ color: 'var(--ios-tertiary)' }}>
                          {plural(g.materias.length, 'materia', 'materias')} · {plural(periodos, 'período', 'períodos')} por semana · {horas} h/mes
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {g.materias.map((m) => (
                        <div key={m.id} className="ios-card p-4 flex flex-col">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                                style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                                <BookOpen size={16} />
                              </span>
                              <div className="min-w-0">
                                <div className="text-[14px] font-bold leading-snug break-words" style={{ color: 'var(--ios-label)' }}>{m.nombre}</div>
                                <div className="text-[11px] font-semibold" style={{ color: 'var(--ios-secondary)' }}>
                                  {nivelesDe(m).length === 1 ? `${nivelesDe(m)[0]}° de secundaria` : `Niveles ${textoNiveles(nivelesDe(m))}`}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setVerMateria({ id: m.id })}
                              className="p-1.5 rounded-lg flex-shrink-0 transition-all active:scale-95"
                              style={{ color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }}
                              aria-label={`Ver ${m.nombre}`}
                              title="Ver carga por nivel"
                            >
                              <Eye size={13} />
                            </button>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold">
                            {typeof g.nivel === 'number' && <ChipCarga c={cargaEn(m, g.nivel)} />}
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md"
                              style={m.programaciones
                                ? { color: 'var(--ios-blue)', backgroundColor: 'var(--ios-blue-light)' }
                                : { color: 'var(--ios-tertiary)', backgroundColor: 'var(--ios-surface-2)' }}>
                              <CalendarClock size={11} /> {m.programaciones ? plural(m.programaciones, 'horario', 'horarios') : 'Sin horario'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Ver materia (solo lectura) */}
      {verMateria && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
          role="dialog" aria-modal="true" aria-labelledby="titulo-modal-materia"
          onClick={() => setVerMateria(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--ios-surface)', boxShadow: 'var(--ios-shadow-md)' }}
          >
            <div className="px-6 py-4 flex items-center justify-between gap-3" style={{ borderBottom: '1px solid var(--ios-separator-2)' }}>
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
                  <Eye size={16} />
                </span>
                <h3 id="titulo-modal-materia" className="text-[16px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>Ver materia</h3>
              </div>
              <button type="button" onClick={() => setVerMateria(null)} aria-label="Cerrar" className="p-2 rounded-xl" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <label htmlFor="materia-ver" className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Nombre de la materia</label>
                <select id="materia-ver" className="ios-input" value={verMateria.id} onChange={(e) => setVerMateria({ id: e.target.value })} autoFocus>
                  <option value="">Elegir materia…</option>
                  {[...materias].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                </select>
              </div>

              {elegida && (
                <>
                  <div>
                    <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Niveles habilitados</span>
                    <div className="grid grid-cols-6 gap-1.5" role="list" aria-label="Niveles">
                      {NIVELES.map((n) => {
                        const habilitado = nivelesDe(elegida).includes(n);
                        return (
                          <span key={n} role="listitem" className="py-2.5 rounded-xl text-[14px] font-extrabold text-center"
                            style={habilitado ? { color: '#FFFFFF', backgroundColor: 'var(--ios-blue)' } : { color: 'var(--ios-tertiary)', backgroundColor: 'var(--ios-bg)' }}
                            title={habilitado ? `Habilitada en ${NOMBRE_NIVEL[n].toLowerCase()} de secundaria` : 'No habilitada'}>
                            {n}°
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>
                      Carga horaria oficial{elegida.cargaOficial ? ` · gestión ${elegida.cargaOficial.gestion}` : ''}
                    </span>
                    <table className="w-full text-[12.5px]">
                      <thead>
                        <tr className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>
                          <th className="py-1 text-left font-bold">Nivel</th>
                          <th className="py-1 text-center font-bold">Períodos / semana</th>
                          <th className="py-1 text-center font-bold">Horas / mes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {nivelesDe(elegida).map((n) => {
                          const c = cargaEn(elegida, n);
                          return (
                            <tr key={n} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                              <td className="py-1.5 font-bold" style={{ color: 'var(--ios-label)' }}>{n}° · {NOMBRE_NIVEL[n]}</td>
                              <td className="py-1.5 text-center tabular-nums font-bold" style={{ color: 'var(--ios-label)' }}>{c?.periodosSemana ?? '—'}</td>
                              <td className="py-1.5 text-center tabular-nums" style={{ color: 'var(--ios-label)' }}>
                                {c?.horasMes ?? '—'}{c && !c.oficial ? ' *' : ''}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {nivelesDe(elegida).some((n) => cargaEn(elegida, n) && !cargaEn(elegida, n).oficial) && (
                      <p className="text-[11px] mt-1.5" style={{ color: 'var(--ios-orange)' }}>* Nivel aún sin carga oficial: se muestra el valor base de la materia.</p>
                    )}
                  </div>

                  <p className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                    {elegida.programaciones ? `En ${plural(elegida.programaciones, 'asignación', 'asignaciones')} de horario.` : 'Sin horario asignado.'}
                  </p>
                </>
              )}

              <div className="p-3 rounded-xl flex items-start gap-2 text-[11.5px] font-semibold" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
                <Lock size={13} className="flex-shrink-0 mt-0.5" />
                Solo lectura. Los niveles y las horas son la configuración oficial del Director (Ajustes → Carga horaria) y no se modifican desde Materias.
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={() => setVerMateria(null)} className="ios-btn-ghost text-[13px]">Cerrar</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
