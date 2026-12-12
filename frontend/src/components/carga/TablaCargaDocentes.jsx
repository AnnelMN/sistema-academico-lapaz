import { useState } from 'react';
import { ChevronDown, Users } from 'lucide-react';
import BarraCarga from './BarraCarga';
import AlertasCarga from './AlertasCarga';
import { ESTADOS_CARGA, tinte } from '../../utils/cargaHoraria';
import Buscador from '../ui/Buscador';
import Paginacion from '../ui/Paginacion';
import usePaginacion from '../../hooks/usePaginacion';
import { coincide } from '../../utils/texto';

// Cifra con su etiqueta (vista detallada del Director)
const Cifra = ({ etiqueta, valor, color = 'var(--ios-label)', titulo }) => (
  <span className="flex flex-col min-w-[86px]" title={titulo}>
    <span className="text-[9.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--ios-tertiary)' }}>{etiqueta}</span>
    <span className="text-[13px] font-extrabold tabular-nums" style={{ color }}>{valor}</span>
  </span>
);

// Barra simple: asignada sobre autorizada (si no hay autorizada, sobre el límite)
function BarraSimple({ d }) {
  const base = d.autorizadaMes || d.maximoMes || 1;
  const pct = Math.round((d.programadaMes * 100) / base);
  const color = pct > 100 ? 'var(--ios-red)' : pct === 100 ? 'var(--ios-blue)' : 'var(--ios-green)';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }} />
      </div>
      <span className="text-[11px] font-bold tabular-nums w-[118px] text-right" style={{ color }}>
        {pct}% {d.autorizadaMes ? 'de lo autorizado' : 'del límite'}
      </span>
    </div>
  );
}

// Fila de la vista detallada: separa claramente asignada, autorizada y límite (o excepción)
function FilaDetallada({ d }) {
  const exceso = d.autorizadaMes !== null && d.programadaMes > d.autorizadaMes ? d.programadaMes - d.autorizadaMes : 0;
  return (
    <>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <Cifra etiqueta="Asignada (horario)" valor={`${d.programadaMes} h/mes`} titulo={`${d.programadaSemana} períodos por semana en su horario × ${d.semanasPorMes || 4} semanas`} />
        <Cifra etiqueta="Autorizada" valor={d.autorizadaMes === null ? 'Sin registrar' : `${d.autorizadaMes} h/mes`}
          color={d.autorizadaMes === null ? 'var(--ios-secondary)' : 'var(--ios-label)'} titulo="Suma de sus designaciones vigentes (ítem, interino, contrato…)" />
        {d.excepcion
          ? <Cifra etiqueta="Excepción autorizada" valor={`hasta ${d.maximoMes} h/mes`} color="#8B5CF6" titulo="Máximo autorizado por el Director para este docente" />
          : <Cifra etiqueta="Límite de la gestión" valor={`${d.maximoMes} h/mes`} color="var(--ios-secondary)" titulo="Máximo de horas al mes configurado en «Límites de carga»" />}
        {exceso > 0 && <Cifra etiqueta="Excede lo autorizado" valor={`+${exceso} h/mes`} color="var(--ios-red)" />}
      </div>
      <BarraSimple d={d} />
    </>
  );
}

// Carga horaria de los docentes activos: programada, autorizada y disponible.
// Se usa en Horarios (Administrativo) y en Ajustes → Carga horaria (Director, con `detallada`).
export default function TablaCargaDocentes({ docentes = [], parametros, titulo = 'Carga horaria de los docentes', abiertoInicial = false, detallada = false }) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const [expandido, setExpandido] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState('');
  const conAlerta = docentes.filter((d) => d.alertas.some((a) => a.nivel === 'peligro')).length;
  // Con 70 docentes: buscador, filtro por estado y 15 por página
  const filtrados = docentes.filter((d) => (!estado || d.estado === estado) && coincide(busqueda, d.nombre));
  const paginacion = usePaginacion(filtrados, 15, `${busqueda}|${estado}`);
  const estados = [...new Set(docentes.map((d) => d.estado))].filter((k) => ESTADOS_CARGA[k]);

  return (
    <div className="ios-card overflow-hidden">
      <button type="button" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}
        className="w-full p-5 flex flex-wrap items-center justify-between gap-3 text-left">
        <span className="flex items-start gap-2">
          <Users size={16} className="mt-0.5" style={{ color: 'var(--ios-blue)' }} />
          <span>
            <span className="block text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>{titulo}</span>
            <span className="block text-[11.5px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
              {docentes.length} docente(s) activo(s)
              {parametros ? ` · reglamentarias ${parametros.horasReglamentarias} h/mes · máximo ${parametros.horasMaximas} h/mes · 1 período = 1 h · mes de ${parametros.semanasPorMes} semanas` : ''}
            </span>
          </span>
        </span>
        <span className="flex items-center gap-2">
          {conAlerta > 0 && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ color: 'var(--ios-red)', backgroundColor: tinte('var(--ios-red)') }}>
              {conAlerta} {detallada ? 'exceden lo autorizado' : 'con exceso'}
            </span>
          )}
          <ChevronDown size={16} className={`transition-transform ${abierto ? 'rotate-180' : ''}`} style={{ color: 'var(--ios-secondary)' }} />
        </span>
      </button>

      {abierto && (
        <div className="px-5 pb-5 space-y-2">
          {detallada && (
            <div className="p-3 rounded-xl text-[11px] leading-relaxed grid grid-cols-1 sm:grid-cols-3 gap-2" style={{ backgroundColor: 'var(--ios-surface-2)', color: 'var(--ios-secondary)' }}>
              <span><strong style={{ color: 'var(--ios-label)' }}>Asignada:</strong> períodos de sus clases en el horario × {parametros?.semanasPorMes ?? 4} semanas.</span>
              <span><strong style={{ color: 'var(--ios-label)' }}>Autorizada:</strong> horas de sus designaciones (ítem, interino, contrato).</span>
              <span><strong style={{ color: 'var(--ios-label)' }}>Límite / excepción:</strong> máximo de la gestión ({parametros?.horasMaximas ?? '—'} h) o el autorizado por excepción.</span>
            </div>
          )}
          {!docentes.length && <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>No hay docentes activos.</p>}
          {docentes.length > 8 && (
            <div className="flex flex-col sm:flex-row gap-2 pb-1">
              <Buscador className="flex-1" valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar docente…" etiqueta="Buscar docente" />
              <select value={estado} onChange={(e) => setEstado(e.target.value)} className="ios-input sm:w-48 text-[12px] py-2.5" aria-label="Filtrar por estado de carga">
                <option value="">Todos los estados</option>
                {estados.map((k) => <option key={k} value={k}>{ESTADOS_CARGA[k].texto}</option>)}
              </select>
            </div>
          )}
          {docentes.length > 0 && !filtrados.length && (
            <p className="text-[12px] py-2" style={{ color: 'var(--ios-secondary)' }}>Ningún docente coincide con la búsqueda.</p>
          )}
          {paginacion.visibles.map((d) => {
            const e = ESTADOS_CARGA[d.estado] || ESTADOS_CARGA.DENTRO;
            const ver = expandido === d.docenteId;
            return (
              <div key={d.docenteId} className="p-3 rounded-2xl space-y-2" style={{ backgroundColor: 'var(--ios-bg)' }}>
                <button type="button" className="w-full flex flex-wrap items-center justify-between gap-2 text-left"
                  onClick={() => setExpandido(ver ? null : d.docenteId)} aria-expanded={ver}>
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>{d.nombre}</span>
                    <span className="block text-[10.5px] truncate" style={{ color: 'var(--ios-secondary)' }}>
                      {d.designaciones.length ? d.designaciones.map((x) => `${x.tipoTexto} ${x.horasMes} h`).join(' + ') : 'Sin carga autorizada registrada'}
                    </span>
                  </span>
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full" style={{ color: e.color, backgroundColor: tinte(e.color) }}>{e.texto}</span>
                </button>
                {detallada ? <FilaDetallada d={{ ...d, semanasPorMes: parametros?.semanasPorMes }} /> : <BarraCarga r={d} compacta />}
                {detallada && !ver && d.alertas.length > 0 && (
                  <button type="button" className="text-[11px] font-semibold" style={{ color: 'var(--ios-blue)' }} onClick={() => setExpandido(d.docenteId)}>
                    Ver {d.alertas.length} observación(es)
                  </button>
                )}
                {ver && <AlertasCarga alertas={d.alertas} />}
              </div>
            );
          })}
          <Paginacion className="pt-2" pagina={paginacion.pagina} porPagina={paginacion.porPagina} total={paginacion.total} onCambiar={paginacion.setPagina} />
        </div>
      )}
    </div>
  );
}
