import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock3, Loader2, AlertCircle, CheckCircle, AlertTriangle, Save, Copy, ShieldCheck, Plus, Ban, Info, BookOpenCheck, Lock, Pencil,
} from 'lucide-react';
import configuracionService from '../../services/configuracion.service';
import TablaCargaDocentes from '../carga/TablaCargaDocentes';
import Desplegable from '../ui/Desplegable';
import { tinte } from '../../utils/cargaHoraria';

// Ajustes del Director → Carga horaria docente (prisma/sql/017):
// 1) parámetros por gestión (72 / 160 h/mes, semanas por mes, norma) — configurables;
// 2) carga curricular: horas al mes (como la tabla oficial) que recibe CADA PARALELO por
//    materia y grado; se guardan como períodos por semana (h/mes ÷ semanas por mes).
//    Al guardar queda CONSOLIDADA (solo lectura, también en el servidor, 020); solo el
//    botón EDITAR la vuelve a abrir (30 min);
// 3) excepciones autorizadas (máximo de horas para un docente, con respaldo);
// 4) resumen de carga de los docentes activos.
// Los excesos nunca bloquean: el sistema solo avisa.

const NIVELES = [1, 2, 3, 4, 5, 6];
const MAX_SEMANA = 40; // 5 días × 8 períodos: lo máximo que cabe en la semana de un paralelo
const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
const horaLocal = (f) => new Date(f).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
const fechaLocal = (f) => new Date(f).toLocaleString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const EXC_VACIA = { docenteId: '', horasMaximas: '', motivo: '', documento: '', desde: '', hasta: '' };

function Aviso({ aviso }) {
  if (!aviso) return null;
  const ok = aviso.tipo === 'exito';
  return (
    <div role="status" className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold"
      style={{ color: ok ? 'var(--ios-green)' : 'var(--ios-red)', backgroundColor: ok ? 'var(--ios-green-light)' : 'var(--ios-red-light)' }}>
      {ok ? <CheckCircle size={15} className="flex-shrink-0 mt-0.5" /> : <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />} {aviso.texto}
    </div>
  );
}

function Encabezado({ icono: Icono, titulo, children, color = 'var(--ios-blue)' }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: tinte(color, 14), color }}>
        <Icono size={19} />
      </span>
      <div>
        <h3 className="text-[15px] font-extrabold" style={{ color: 'var(--ios-label)' }}>{titulo}</h3>
        <p className="text-[12px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>{children}</p>
      </div>
    </div>
  );
}

export default function CargaHorariaAjustes() {
  const [datos, setDatos] = useState(null);
  const [gestion, setGestion] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [param, setParam] = useState(null);
  const [curricular, setCurricular] = useState({}); // «materiaId:nivel» → texto en HORAS AL MES
  const [norma, setNorma] = useState('');
  const [exc, setExc] = useState(EXC_VACIA);
  const [anular, setAnular] = useState(null);
  const [guardando, setGuardando] = useState('');
  const [avisos, setAvisos] = useState({});

  const avisar = (seccion, tipo, texto) => setAvisos((a) => ({ ...a, [seccion]: texto ? { tipo, texto } : null }));

  const aplicar = (d) => {
    setDatos(d);
    setGestion(d.gestion);
    setParam({ ...d.parametros, normaReferencia: d.parametros.normaReferencia ?? '', observacion: d.parametros.observacion ?? '' });
    const sem = d.parametros.semanasPorMes || 4;
    const mapa = {};
    for (const m of d.materias) for (const n of m.niveles) mapa[`${m.id}:${n}`] = String(m.porNivel[n].periodosSemana * sem);
    setCurricular(mapa);
    setNorma('');
  };

  const cargar = useCallback((g) => {
    setCargando(true);
    return configuracionService.getCargaHoraria(g)
      .then((d) => { aplicar(d); setErrorCarga(''); })
      .catch((e) => setErrorCarga(e.response?.data?.error || 'No se pudo cargar la carga horaria'))
      .finally(() => setCargando(false));
  }, []);

  // Carga inicial (el estado inicial ya es «cargando»)
  useEffect(() => {
    configuracionService.getCargaHoraria()
      .then(aplicar)
      .catch((e) => setErrorCarga(e.response?.data?.error || 'No se pudo cargar la carga horaria'))
      .finally(() => setCargando(false));
  }, []);

  const gestiones = useMemo(() => {
    if (!datos) return [];
    return [...new Set([...datos.gestiones, datos.gestionActual, datos.gestionActual + 1])].sort((a, b) => b - a);
  }, [datos]);

  // Semanas por mes GUARDADAS (la conversión h/mes ↔ períodos usa el valor vigente, no el que se esté editando)
  const semGuardadas = datos?.parametros.semanasPorMes || 4;
  const estadoCurr = datos?.parametros.curricular ?? { consolidada: false, bloqueada: false, edicionHasta: null, consolidadaEn: null };
  const bloqueada = estadoCurr.bloqueada;
  // h/mes válidas: entero, múltiplo de las semanas por mes y como mucho 40 períodos por semana
  const horasValidas = (t) => /^\d+$/.test(String(t ?? '').trim()) && Number(t) % semGuardadas === 0 && Number(t) / semGuardadas <= MAX_SEMANA;

  const cambiosCurricular = useMemo(() => {
    if (!datos) return [];
    const lista = [];
    for (const m of datos.materias) {
      for (const n of m.niveles) {
        const actual = m.porNivel[n];
        const valor = curricular[`${m.id}:${n}`];
        // Se guarda si cambió o si aún usa el valor base de Materias (así queda fijado para la gestión)
        if (valor !== String(actual.periodosSemana * semGuardadas) || actual.base) {
          lista.push({ materiaId: m.id, nivel: n, horas: valor, periodosSemana: horasValidas(valor) ? Number(valor) / semGuardadas : null });
        }
      }
    }
    return lista;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos, curricular, semGuardadas]);
  // Total de períodos por semana de UN paralelo de cada grado (lo que se está editando)
  const totalesGrado = useMemo(() => {
    const t = Object.fromEntries(NIVELES.map((n) => [n, 0]));
    if (!datos) return t;
    for (const m of datos.materias) for (const n of m.niveles) t[n] += (Number(curricular[`${m.id}:${n}`]) || 0) / semGuardadas;
    return t;
  }, [datos, curricular, semGuardadas]);
  const gradosExcedidos = NIVELES.filter((n) => totalesGrado[n] > MAX_SEMANA);
  const curricularInvalida = cambiosCurricular.some((c) => c.periodosSemana === null);
  const usaValoresBase = datos?.materias.some((m) => m.niveles.some((n) => m.porNivel[n].base));

  const guardarParametros = async () => {
    setGuardando('param');
    avisar('param');
    try {
      await configuracionService.guardarParametrosCarga(gestion, {
        horasReglamentarias: Number(param.horasReglamentarias),
        horasMaximas: Number(param.horasMaximas),
        semanasPorMes: Number(param.semanasPorMes),
        normaReferencia: param.normaReferencia,
        vigenciaVerificada: Boolean(param.vigenciaVerificada),
        observacion: param.observacion,
      });
      await cargar(gestion);
      avisar('param', 'exito', 'Parámetros guardados. La carga de los docentes ya se calcula con estos valores.');
    } catch (e) {
      avisar('param', 'error', e.response?.data?.error || 'No se pudieron guardar los parámetros');
    } finally {
      setGuardando('');
    }
  };

  const guardarCurricular = async () => {
    setGuardando('curr');
    avisar('curr');
    try {
      const valores = cambiosCurricular.map(({ materiaId, nivel, periodosSemana }) => ({ materiaId, nivel, periodosSemana }));
      const r = await configuracionService.guardarCargaCurricular(gestion, valores, norma.trim() || null);
      await cargar(gestion);
      avisar('curr', 'exito', `Carga curricular guardada (${r.cambiados} valor(es) cambiado(s)). Quedó consolidada: solo se puede cambiar con EDITAR.`);
    } catch (e) {
      avisar('curr', 'error', e.response?.data?.error || 'No se pudo guardar la carga curricular');
    } finally {
      setGuardando('');
    }
  };

  const editarCurricular = async () => {
    setGuardando('editar');
    avisar('curr');
    try {
      await configuracionService.editarCargaCurricular(gestion);
      await cargar(gestion);
      avisar('curr', 'exito', 'Edición habilitada. Al guardar, la carga curricular vuelve a quedar bloqueada.');
    } catch (e) {
      avisar('curr', 'error', e.response?.data?.error || 'No se pudo habilitar la edición');
    } finally {
      setGuardando('');
    }
  };

  const copiarAnterior = async () => {
    setGuardando('copiar');
    avisar('curr');
    try {
      const r = await configuracionService.copiarCargaCurricular(gestion - 1, gestion);
      await cargar(gestion);
      avisar('curr', 'exito', `Se copiaron ${r.copiadas} valor(es) de ${gestion - 1}${r.omitidas ? ` (${r.omitidas} ya existían y no se cambiaron)` : ''}.`);
    } catch (e) {
      avisar('curr', 'error', e.response?.data?.error || 'No se pudo copiar la carga curricular');
    } finally {
      setGuardando('');
    }
  };

  const crearExcepcion = async (e) => {
    e.preventDefault();
    setGuardando('exc');
    avisar('exc');
    try {
      await configuracionService.crearExcepcionCarga({ ...exc, gestion, horasMaximas: Number(exc.horasMaximas) });
      setExc(EXC_VACIA);
      await cargar(gestion);
      avisar('exc', 'exito', 'Excepción registrada. Queda en la auditoría.');
    } catch (err) {
      avisar('exc', 'error', err.response?.data?.error || 'No se pudo registrar la excepción');
    } finally {
      setGuardando('');
    }
  };

  const confirmarAnular = async () => {
    setGuardando('anular');
    avisar('exc');
    try {
      await configuracionService.anularExcepcionCarga(anular.id);
      setAnular(null);
      await cargar(gestion);
      avisar('exc', 'exito', 'Excepción anulada. Se conserva en el historial.');
    } catch (err) {
      avisar('exc', 'error', err.response?.data?.error || 'No se pudo anular la excepción');
    } finally {
      setGuardando('');
    }
  };

  if (cargando && !datos) {
    return <div className="flex items-center justify-center h-40"><Loader2 size={26} className="animate-spin" style={{ color: 'var(--ios-blue)' }} /></div>;
  }
  if (!datos) return <Aviso aviso={{ tipo: 'error', texto: errorCarga }} />;

  const p = param;
  const semanas = Number(p.semanasPorMes) || 4;
  const vigentes = datos.excepciones.filter((x) => x.vigente);

  return (
    <div className="space-y-4">
      {/* Gestión */}
      <div className="ios-card p-5 flex flex-wrap items-start justify-between gap-3">
        <Encabezado icono={Clock3} titulo="Carga horaria docente">
          Parámetros, carga curricular por grado y excepciones. Un exceso de carga nunca bloquea la asignación: el sistema solo muestra una alerta.
        </Encabezado>
        <div>
          <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="gestion-carga">Gestión</label>
          <select id="gestion-carga" className="ios-input text-[12.5px]" value={gestion ?? ''} disabled={cargando}
            onChange={(e) => cargar(Number(e.target.value))}>
            {gestiones.map((g) => <option key={g} value={g}>{g}{g === datos.gestionActual ? ' (actual)' : ''}</option>)}
          </select>
        </div>
      </div>

      {/* 1. Parámetros */}
      <Desplegable icono={ShieldCheck} titulo={`Límites de carga · ${gestion}`}
        resumen={`${p.horasReglamentarias} h/mes reglamentarias · máximo ${p.horasMaximas} h/mes · mes de ${semanas} semanas${p.vigenciaVerificada ? '' : ' · sin verificar'}`}>
        <div className="space-y-4 pt-3">
        <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
          1 período (40 o 35 min) = 1 hora pedagógica · horas/mes = períodos por semana × {semanas} semanas (lunes a viernes).
        </p>

        {!p.vigenciaVerificada && (
          <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') }}>
            <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
            <span>
              Valores de referencia sin verificar{p.configurado ? '' : ' (aún no guardados para esta gestión)'}: el DS 23968 establece 72 h/mes reglamentarias y hasta 160 h/mes,
              pero falta confirmar su vigencia y aplicabilidad. Márquelos como verificados cuando la Dirección lo confirme.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            ['horasReglamentarias', 'Reglamentarias (h/mes)', 1, 400],
            ['horasMaximas', 'Máximas (h/mes)', 1, 400],
            ['semanasPorMes', 'Semanas por mes', 1, 5],
          ].map(([campo, texto, min, max]) => (
            <div key={campo}>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor={`p-${campo}`}>{texto}</label>
              <input id={`p-${campo}`} type="number" min={min} max={max} step={1} inputMode="numeric" className="ios-input text-[12.5px]"
                value={p[campo]} onChange={(e) => setParam({ ...p, [campo]: e.target.value })} />
              {campo !== 'semanasPorMes' && Number(p[campo]) > 0 && (
                <p className="text-[10.5px] mt-1" style={{ color: 'var(--ios-tertiary)' }}>≈ {Math.round((Number(p[campo]) / semanas) * 10) / 10} períodos por semana</p>
              )}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="p-norma">Norma de referencia</label>
            <input id="p-norma" className="ios-input text-[12.5px]" maxLength={200} value={p.normaReferencia} onChange={(e) => setParam({ ...p, normaReferencia: e.target.value })} />
          </div>
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="p-obs">Observación</label>
            <input id="p-obs" className="ios-input text-[12.5px]" maxLength={500} value={p.observacion} onChange={(e) => setParam({ ...p, observacion: e.target.value })} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] font-semibold cursor-pointer" style={{ color: 'var(--ios-label)' }}>
          <input type="checkbox" checked={Boolean(p.vigenciaVerificada)} onChange={(e) => setParam({ ...p, vigenciaVerificada: e.target.checked })} />
          Vigencia y aplicabilidad verificadas por la Dirección
        </label>
        <Aviso aviso={avisos.param} />
        <div className="flex justify-end">
          <button type="button" className="ios-btn-primary text-[12.5px] flex items-center gap-2" disabled={guardando === 'param'} onClick={guardarParametros}>
            {guardando === 'param' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Guardar límites
          </button>
        </div>
        </div>
      </Desplegable>

      {/* 2. Carga curricular */}
      <Desplegable icono={BookOpenCheck} titulo={`Carga curricular · ${gestion}`}
        resumen={`Horas al mes que recibe cada paralelo, por materia y grado${estadoCurr.consolidada ? (bloqueada ? ' · guardada (solo lectura)' : ' · en edición') : ' · sin guardar'}`}
        extra={gradosExcedidos.length > 0 ? (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ color: 'var(--ios-red)', backgroundColor: tinte('var(--ios-red)') }}>
            Revisar valores
          </span>
        ) : bloqueada && (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1" style={{ color: 'var(--ios-green)', backgroundColor: tinte('var(--ios-green)') }}>
            <Lock size={11} /> Guardada
          </span>
        )}>
        <div className="space-y-4 pt-3">
        <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
          HORAS AL MES que recibe CADA PARALELO de un grado en la materia, igual que la tabla oficial de carga horaria
          (el sistema las guarda como períodos por semana: {semGuardadas * 4} h/mes = 4 períodos por semana). No es la carga de un docente ni la suma de 1.º a 6.º.
          Esta es la única fuente de la carga oficial: Materias, Horarios y la carga de los docentes la leen de aquí.
        </p>

        {bloqueada ? (
          <div className="p-3 rounded-xl flex flex-wrap items-center gap-3 text-[12px] font-semibold" style={{ color: 'var(--ios-green)', backgroundColor: 'var(--ios-green-light)' }}>
            <Lock size={15} className="flex-shrink-0" />
            <span className="flex-1 min-w-[200px]">
              Carga curricular oficial de {gestion} guardada{estadoCurr.consolidadaEn ? ` el ${fechaLocal(estadoCurr.consolidadaEn)}` : ''}. Es de solo lectura.
            </span>
            <button type="button" className="ios-btn-ghost text-[12px] flex items-center gap-1.5" disabled={Boolean(guardando)} onClick={editarCurricular}>
              {guardando === 'editar' ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />} EDITAR
            </button>
          </div>
        ) : estadoCurr.edicionHasta && (
          <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') }}>
            <Pencil size={15} className="flex-shrink-0 mt-0.5" />
            <span>Edición habilitada hasta las {horaLocal(estadoCurr.edicionHasta)}. Al guardar (o al vencer ese plazo) vuelve a quedar bloqueada.</span>
          </div>
        )}

        {gradosExcedidos.length > 0 && (
          <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
            <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
            <span>
              {gradosExcedidos.map((n) => `${n}.º`).join(', ')} suma(n) más de {MAX_SEMANA * semGuardadas} h/mes ({MAX_SEMANA} períodos por semana, lo que cabe en una semana).
              Revise los valores: el servidor no guardará una carga así.
            </span>
          </div>
        )}

        {usaValoresBase && (
          <div className="p-3 rounded-xl flex items-start gap-2 text-[11.5px] font-semibold" style={{ color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-bg)' }}>
            <Info size={14} className="flex-shrink-0 mt-0.5" />
            <span>Los valores en <em>cursiva</em> vienen de la carga base de Materias porque aún no se fijaron para {gestion}. Al guardar con una norma de referencia quedan fijados.</span>
          </div>
        )}

        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-[12px]">
            <caption className="sr-only">Horas al mes por materia y grado</caption>
            <thead>
              <tr className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>
                <th className="px-2 py-1.5 text-left font-bold">Materia · h/mes</th>
                {NIVELES.map((n) => <th key={n} className="px-1 py-1.5 font-bold text-center">{n}.º</th>)}
              </tr>
            </thead>
            <tbody>
              {datos.materias.map((m) => (
                <tr key={m.id} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                  <th scope="row" className="px-2 py-1.5 text-left font-bold" style={{ color: 'var(--ios-label)' }}>{m.nombre}</th>
                  {NIVELES.map((n) => {
                    if (!m.niveles.includes(n)) return <td key={n} className="px-1 py-1.5 text-center" style={{ color: 'var(--ios-tertiary)' }} title="No habilitada para este grado">—</td>;
                    const clave = `${m.id}:${n}`;
                    const base = m.porNivel[n].base && curricular[clave] === String(m.porNivel[n].periodosSemana * semGuardadas);
                    const valor = curricular[clave] ?? '';
                    const invalido = !bloqueada && valor !== '' && !horasValidas(valor);
                    if (bloqueada) {
                      return (
                        <td key={n} className="px-1 py-1.5 text-center tabular-nums font-bold" style={{ color: 'var(--ios-label)' }}
                          title={`${Number(valor) / semGuardadas} períodos por semana`}>
                          {valor}
                        </td>
                      );
                    }
                    return (
                      <td key={n} className="px-1 py-1">
                        <input type="number" min={0} max={MAX_SEMANA * semGuardadas} step={semGuardadas} inputMode="numeric"
                          aria-label={`${m.nombre} ${n}.º: horas al mes`} aria-invalid={invalido}
                          title={horasValidas(valor) ? `${Number(valor) / semGuardadas} períodos por semana` : `Múltiplo de ${semGuardadas}`}
                          className={`ios-input text-[12px] text-center w-14 mx-auto px-1 ${base ? 'italic' : 'font-bold'}`}
                          style={invalido ? { color: 'var(--ios-red)', borderColor: 'var(--ios-red)' } : base ? { color: 'var(--ios-secondary)' } : undefined}
                          value={valor} onChange={(e) => setCurricular((c) => ({ ...c, [clave]: e.target.value }))} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--ios-separator)' }}>
                <th scope="row" className="px-2 py-2 text-left text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>
                  Total h/mes por paralelo
                </th>
                {NIVELES.map((n) => (
                  <td key={n} className="px-1 py-2 text-center text-[12px] font-extrabold tabular-nums"
                    style={{ color: totalesGrado[n] > MAX_SEMANA ? 'var(--ios-red)' : 'var(--ios-label)' }}
                    title={`${totalesGrado[n]} períodos por semana (máximo ${MAX_SEMANA})`}>
                    {totalesGrado[n] ? Math.round(totalesGrado[n] * semGuardadas) : '—'}
                    {totalesGrado[n] > 0 && <span className="block text-[9.5px] font-semibold" style={{ color: 'var(--ios-tertiary)' }}>{Math.round(totalesGrado[n] * 10) / 10} per./sem</span>}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>

        {!bloqueada && (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
          <div>
            <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="c-norma">Norma de referencia de estos valores (opcional)</label>
            <input id="c-norma" className="ios-input text-[12.5px]" maxLength={200} placeholder="Ej.: Carga horaria RM 001 (2025), vigente en 2026"
              value={norma} onChange={(e) => setNorma(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2 justify-end">
            {usaValoresBase && datos.gestiones.includes(gestion - 1) && (
              <button type="button" className="ios-btn-ghost text-[12px] flex items-center gap-1.5" disabled={Boolean(guardando)} onClick={copiarAnterior}>
                {guardando === 'copiar' ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />} Copiar de {gestion - 1}
              </button>
            )}
            <button type="button" className="ios-btn-primary text-[12.5px] flex items-center gap-2"
              disabled={Boolean(guardando) || curricularInvalida || gradosExcedidos.length > 0} onClick={guardarCurricular}>
              {guardando === 'curr' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Guardar carga curricular
            </button>
          </div>
        </div>
        )}
        {curricularInvalida && (
          <p className="text-[11.5px] font-semibold" style={{ color: 'var(--ios-red)' }}>
            Cada valor debe ser un número entero de horas al mes, múltiplo de {semGuardadas} (p. ej., 4, 8, 16, 24) y de 0 a {MAX_SEMANA * semGuardadas}.
          </p>
        )}
        <Aviso aviso={avisos.curr} />
        </div>
      </Desplegable>

      {/* 3. Excepciones */}
      <Desplegable icono={ShieldCheck} titulo={`Excepciones autorizadas · ${gestion}`}
        resumen={`${vigentes.length} vigente(s) de ${datos.excepciones.length} registrada(s) · máximo de horas autorizado a un docente concreto`}>
        <div className="space-y-4 pt-3">
        <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
          Permite a UN docente superar el límite de la gestión (por ejemplo, por cubrir una licencia), con motivo, respaldo y fechas.
          Mientras esté vigente, su exceso se muestra como autorizado. No se borran: se anulan y quedan en el historial.
        </p>

        {datos.excepciones.length > 0 ? (
          <ul className="space-y-2">
            {datos.excepciones.map((x) => (
              <li key={x.id} className="p-3 rounded-2xl flex flex-wrap items-start justify-between gap-2" style={{ backgroundColor: 'var(--ios-bg)', opacity: x.anulada ? 0.6 : 1 }}>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold" style={{ color: 'var(--ios-label)' }}>
                    {x.docente} · hasta {x.horasMaximas} h/mes
                    <span className="ml-2 text-[10.5px] font-bold px-2 py-0.5 rounded-full"
                      style={x.anulada ? { color: 'var(--ios-secondary)', backgroundColor: 'var(--ios-surface)' }
                        : x.vigente ? { color: 'var(--ios-green)', backgroundColor: tinte('var(--ios-green)') }
                          : { color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') }}>
                      {x.anulada ? 'Anulada' : x.vigente ? 'Vigente' : 'Fuera de fechas'}
                    </span>
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>
                    {x.desde} a {x.hasta} · {x.motivo}{x.documento ? ` · ${x.documento}` : ''}
                  </div>
                </div>
                {!x.anulada && (
                  anular?.id === x.id ? (
                    <span className="flex gap-1.5">
                      <button type="button" className="ios-btn-ghost text-[11.5px]" onClick={() => setAnular(null)} disabled={guardando === 'anular'}>No</button>
                      <button type="button" className="text-[11.5px] font-bold px-3 py-1.5 rounded-xl text-white" style={{ backgroundColor: 'var(--ios-red)' }}
                        onClick={confirmarAnular} disabled={guardando === 'anular'}>Sí, anular</button>
                    </span>
                  ) : (
                    <button type="button" className="text-[11.5px] font-bold px-3 py-1.5 rounded-xl flex items-center gap-1" onClick={() => setAnular(x)}
                      style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                      <Ban size={12} /> Anular
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>No hay excepciones registradas en {gestion}.</p>
        )}

        <form onSubmit={crearExcepcion} className="p-4 rounded-2xl space-y-3" style={{ backgroundColor: tinte('#8B5CF6', 7) }}>
          <div className="text-[12px] font-bold" style={{ color: 'var(--ios-label)' }}>Nueva excepción</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="e-doc">Docente</label>
              <select id="e-doc" className="ios-input text-[12.5px]" required value={exc.docenteId} onChange={(e) => setExc({ ...exc, docenteId: e.target.value })}>
                <option value="">Elegir docente…</option>
                {datos.docentes.map((d) => <option key={d.docenteId} value={d.docenteId}>{d.nombre} · {d.programadaMes}/{d.autorizadaMes ?? '—'} h/mes</option>)}
              </select>
            </div>
            <div>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="e-horas">Máximo autorizado (h/mes)</label>
              <input id="e-horas" type="number" min={1} max={400} step={1} required className="ios-input text-[12.5px]"
                value={exc.horasMaximas} onChange={(e) => setExc({ ...exc, horasMaximas: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="e-motivo">Motivo</label>
              <input id="e-motivo" className="ios-input text-[12.5px]" required minLength={5} maxLength={300} placeholder="Ej.: reemplazo por licencia de otro docente"
                value={exc.motivo} onChange={(e) => setExc({ ...exc, motivo: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="e-docu">Documento de respaldo (opcional)</label>
              <input id="e-docu" className="ios-input text-[12.5px]" maxLength={120} placeholder="N.º de memorándum o resolución"
                value={exc.documento} onChange={(e) => setExc({ ...exc, documento: e.target.value })} />
            </div>
            <div>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="e-desde">Desde</label>
              <input id="e-desde" type="date" required className="ios-input text-[12.5px]" min={`${gestion}-01-01`} max={`${gestion}-12-31`}
                value={exc.desde} onChange={(e) => setExc({ ...exc, desde: e.target.value })} />
            </div>
            <div>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }} htmlFor="e-hasta">Hasta</label>
              <input id="e-hasta" type="date" required className="ios-input text-[12.5px]" min={exc.desde || `${gestion}-01-01`} max={`${gestion}-12-31`}
                value={exc.hasta} onChange={(e) => setExc({ ...exc, hasta: e.target.value })} />
            </div>
          </div>
          <Aviso aviso={avisos.exc} />
          <div className="flex justify-end">
            <button type="submit" className="ios-btn-primary text-[12.5px] flex items-center gap-2" disabled={guardando === 'exc'}>
              {guardando === 'exc' ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Registrar excepción
            </button>
          </div>
        </form>
        {vigentes.length > 0 && (
          <p className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>{vigentes.length} excepción(es) vigente(s) hoy.</p>
        )}
        </div>
      </Desplegable>

      {/* 4. Resumen de docentes */}
      <TablaCargaDocentes docentes={datos.docentes} parametros={datos.parametros} titulo={`Carga de los docentes · ${gestion}`} abiertoInicial detallada />
    </div>
  );
}
