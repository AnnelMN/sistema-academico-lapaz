import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import SidebarLayout from '../../components/layout/SidebarLayout';
import { useAuth } from '../../context/AuthContext';
import {
  BookOpen, Users, TrendingUp, GraduationCap, CalendarCheck, Clock, AlertCircle, Loader2,
} from 'lucide-react';
import ResumenRiesgoProfesor from '../../components/ResumenRiesgoProfesor';
import BienvenidaPanel from '../../components/panel/BienvenidaPanel';
import Anillo from '../../components/panel/Anillo';
import { resumenBloques } from '../../utils/periodos';
import { getMisMaterias, getPeriodoActual, getPlanilla } from '../../services/notas.service';

// Panel del profesor con datos reales: usa los mismos endpoints que la planilla
// de notas (el servidor solo devuelve las materias y estudiantes del docente).

const menuGroups = [
  {
    title: 'Mi Panel',
    items: [
      { label: 'Dashboard',       path: '/profesor',             dotHex: '#007AFF', exact: true },
      { label: 'Registrar notas', path: '/profesor/notas' },
      { label: 'Asistencia',      path: '/profesor/asistencia' },
    ],
  },
  {
    title: 'Consultas',
    items: [
      { label: 'Predicción IA',   path: '/profesor/predicciones' },
      { label: 'Mi horario',      path: '/profesor/horario' },
      { label: 'Reportes',        path: '/profesor/reportes' },
    ],
  },
];

const LIMITE_ASISTENCIA_BAJA = 80; // % por debajo del cual se marca al estudiante

// a / b redondeado a entero (0,5 sube), igual que en el resto del sistema
const dividirRedondeando = (a, b) => Math.floor((2 * a + b) / (2 * b));

// % de asistencia: (PRESENTE + JUSTIFICADO + ATRASO) / clases registradas; null si no hubo clases
const porcentajeAsistencia = ({ presentes = 0, justificados = 0, atrasos = 0, total = 0 } = {}) => (
  total > 0 ? dividirRedondeando((presentes + justificados + atrasos) * 100, total) : null
);

const promedioEntero = (valores) => (
  valores.length ? dividirRedondeando(valores.reduce((s, v) => s + v, 0), valores.length) : null
);

const formatoFecha = (iso) => (iso
  ? new Date(iso).toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
  : '');

// Resumen de una planilla (una materia en un trimestre)
function resumirPlanilla(materia, planilla) {
  const umbral = planilla.umbralAprobacion ?? 51;
  const filas = planilla.estudiantes.map((e) => ({
    id: e.id,
    nombre: e.nombre,
    total: e.tieneNota ? e.total : null,
    aprobado: e.tieneNota ? e.aprobado : null,
    asistencia: porcentajeAsistencia(e.asistencia),
    faltas: e.asistencia?.ausentes ?? 0,
  }));
  const conNota = filas.filter((f) => f.total !== null);
  const conAsistencia = filas.filter((f) => f.asistencia !== null);
  return {
    id: materia.id,
    materia: materia.materia?.nombre ?? '—',
    curso: materia.curso ? `${materia.curso.nivel}° ${materia.curso.paralelo}` : '—',
    // Resumen de sus períodos: «Lun 1.º–2.º · Mié 5.º» (null si aún no tiene)
    horario: resumenBloques(materia.bloques) || null,
    umbral,
    filas,
    estudiantes: filas.length,
    conNota: conNota.length,
    // Notas iniciadas pero incompletas («Calificación pendiente»): no se promedian
    pendientes: planilla.estudiantes.filter((e) => e.tieneNota && e.total === null).length,
    promedio: promedioEntero(conNota.map((f) => f.total)),
    aprobados: conNota.filter((f) => f.aprobado).length,
    reprobados: conNota.filter((f) => !f.aprobado).length,
    asistencia: promedioEntero(conAsistencia.map((f) => f.asistencia)),
  };
}

const Kpi = ({ icon: Icono, etiqueta, valor, detalle, color, fondo, anillo }) => (
  <div className="ios-card p-5 flex items-center gap-3">
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2 mb-3">
        <span
          className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: fondo, color }}
        >
          <Icono size={17} />
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: 'var(--ios-secondary)' }}>
          {etiqueta}
        </span>
      </div>
      <div className="text-[28px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>
        {valor ?? '—'}
      </div>
      {detalle && (
        <div className="text-[11px] font-medium mt-2" style={{ color: 'var(--ios-tertiary)' }}>{detalle}</div>
      )}
    </div>
    {anillo !== undefined && anillo !== null && <Anillo valor={anillo} color={color} tamano={52} />}
  </div>
);

const Iniciales = ({ nombre }) => (
  <span
    className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0"
    style={{ backgroundColor: 'var(--ios-surface-2)', color: 'var(--ios-secondary)' }}
  >
    {(nombre || '').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
  </span>
);

// Tarjeta de una materia (curso + materia) del docente
const TarjetaMateria = ({ r }) => (
  <div className="ios-card p-5 flex flex-col">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[15px] font-bold leading-snug" style={{ color: 'var(--ios-label)' }}>{r.materia}</div>
        <div className="flex items-center gap-1.5 text-[11px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
          <Clock size={12} className="flex-shrink-0" />
          <span className="truncate">{r.horario || 'Sin períodos asignados'}</span>
        </div>
      </div>
      <span
        className="text-[12px] font-bold px-2.5 py-1 rounded-lg flex-shrink-0"
        style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}
      >
        {r.curso}
      </span>
    </div>

    <div className="grid grid-cols-3 gap-2 my-4 text-center">
      <div className="rounded-xl py-2" style={{ backgroundColor: 'var(--ios-bg)' }}>
        <div className="text-[18px] font-extrabold" style={{ color: 'var(--ios-label)' }}>{r.estudiantes}</div>
        <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ios-tertiary)' }}>Estudiantes</div>
      </div>
      <div className="rounded-xl py-2" style={{ backgroundColor: 'var(--ios-bg)' }}>
        <div className="text-[18px] font-extrabold" style={{ color: 'var(--ios-label)' }}>
          {r.promedio ?? <span className="text-[12px] font-semibold" style={{ color: 'var(--ios-tertiary)' }}>{r.pendientes ? 'Pendiente' : 'Sin notas'}</span>}
        </div>
        <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ios-tertiary)' }}>Promedio</div>
      </div>
      <div className="rounded-xl py-2" style={{ backgroundColor: 'var(--ios-bg)' }}>
        <div className="text-[18px] font-extrabold">
          {r.conNota ? (
            <>
              <span style={{ color: 'var(--ios-green)' }}>{r.aprobados}</span>
              <span className="text-[13px]" style={{ color: 'var(--ios-tertiary)' }}> / </span>
              <span style={{ color: 'var(--ios-red)' }}>{r.reprobados}</span>
            </>
          ) : <span style={{ color: 'var(--ios-tertiary)' }}>—</span>}
        </div>
        <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ios-tertiary)' }}>Aprob. / Repr.</div>
      </div>
    </div>

    {r.pendientes > 0 && (
      <div className="text-[11px] font-medium -mt-2 mb-3" style={{ color: 'var(--ios-tertiary)' }}>
        {r.pendientes} calificación{r.pendientes === 1 ? '' : 'es'} pendiente{r.pendientes === 1 ? '' : 's'}
      </div>
    )}

    <div className="mb-4">
      <div className="flex justify-between text-[11px] font-semibold mb-1.5" style={{ color: 'var(--ios-secondary)' }}>
        <span>Asistencia</span>
        <span style={{ color: 'var(--ios-label)' }}>{r.asistencia === null ? 'Sin clases' : `${r.asistencia}%`}</span>
      </div>
      <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
        {r.asistencia !== null && (
          <div
            className="h-full rounded-full"
            style={{
              width: `${r.asistencia}%`,
              backgroundColor: r.asistencia < LIMITE_ASISTENCIA_BAJA ? 'var(--ios-red)' : 'var(--ios-green)',
            }}
          />
        )}
      </div>
    </div>

    <div className="mt-auto grid grid-cols-2 gap-2">
      <Link
        to="/profesor/notas"
        className="flex items-center justify-center gap-1.5 text-[12px] font-bold py-2 rounded-xl transition-all active:scale-95"
        style={{ backgroundColor: 'var(--ios-blue)', color: '#FFFFFF' }}
      >
        <BookOpen size={14} /> Notas
      </Link>
      <Link
        to="/profesor/asistencia"
        className="flex items-center justify-center gap-1.5 text-[12px] font-bold py-2 rounded-xl transition-all active:scale-95"
        style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}
      >
        <CalendarCheck size={14} /> Asistencia
      </Link>
    </div>
  </div>
);

const BarraAsistencia = ({ valor }) => {
  if (valor === null) return <span style={{ color: 'var(--ios-tertiary)' }}>Sin clases</span>;
  return (
    <div className="flex flex-col w-24">
      <div className="text-[12px] font-semibold mb-1" style={{ color: 'var(--ios-label)' }}>{valor}%</div>
      <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-separator)' }}>
        <div
          className="h-full rounded-full"
          style={{
            width: `${valor}%`,
            backgroundColor: valor < LIMITE_ASISTENCIA_BAJA ? 'var(--ios-red)' : 'var(--ios-green)',
          }}
        />
      </div>
    </div>
  );
};

const ProfesorDashboard = () => {
  const { user } = useAuth();
  const [periodo, setPeriodo] = useState(null);
  const [trimestre, setTrimestre] = useState(null);
  const [materias, setMaterias] = useState(null);
  // Resúmenes guardados junto con su trimestre: al cambiarlo, los anteriores dejan de mostrarse
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  // Materias del docente y trimestre activo
  useEffect(() => {
    let vigente = true;
    Promise.all([getMisMaterias(), getPeriodoActual()])
      .then(([lista, actual]) => {
        if (!vigente) return;
        setPeriodo(actual);
        setTrimestre(actual?.trimestre || 1);
        // Solo la gestión en curso (si no hay trimestre activo, todas)
        setMaterias((lista || []).filter((m) => !actual?.gestion || m.gestion === actual.gestion));
      })
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudieron cargar tus materias'));
    return () => { vigente = false; };
  }, []);

  // Planilla de cada materia en el trimestre elegido
  useEffect(() => {
    if (!materias || !trimestre) return undefined;
    let vigente = true;
    Promise.all(materias.map((m) => getPlanilla(m.id, trimestre).then((p) => resumirPlanilla(m, p))))
      .then((lista) => vigente && setDatos({ trimestre, lista }))
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudieron cargar las notas y la asistencia'));
    return () => { vigente = false; };
  }, [materias, trimestre]);

  const resumenes = datos && datos.trimestre === trimestre ? datos.lista : null;

  const totales = useMemo(() => {
    if (!resumenes) return null;
    const filas = resumenes.flatMap((r) => r.filas);
    const conNota = filas.filter((f) => f.total !== null);
    const conAsistencia = filas.filter((f) => f.asistencia !== null);
    return {
      estudiantes: new Set(filas.map((f) => f.id)).size,
      promedio: promedioEntero(conNota.map((f) => f.total)),
      aprobados: conNota.filter((f) => f.aprobado).length,
      reprobados: conNota.filter((f) => !f.aprobado).length,
      asistencia: promedioEntero(conAsistencia.map((f) => f.asistencia)),
    };
  }, [resumenes]);

  // Estudiantes que necesitan atención: reprobados o con asistencia baja
  const atencion = useMemo(() => (resumenes || [])
    .flatMap((r) => r.filas
      .filter((f) => f.aprobado === false || (f.asistencia !== null && f.asistencia < LIMITE_ASISTENCIA_BAJA))
      .map((f) => ({ ...f, clave: `${r.id}|${f.id}`, materia: r.materia, curso: r.curso })))
    .sort((a, b) => (a.total ?? 101) - (b.total ?? 101) || (a.asistencia ?? 101) - (b.asistencia ?? 101)),
  [resumenes]);

  const primerNombre = (user?.nombre || '').trim().split(/\s+/)[0];

  const etiquetas = periodo?.trimestre
    ? [`Gestión ${periodo.gestion}`, `Trimestre ${periodo.trimestre} en curso · ${formatoFecha(periodo.fechaInicio)} al ${formatoFecha(periodo.fechaFin)}`]
    : ['Hoy no hay un trimestre activo'];

  const selectorTrimestre = (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold" style={{ color: 'rgba(255,255,255,0.75)' }}>Ver trimestre</span>
      <select
        className="text-[13px] font-semibold pl-4 pr-8 py-2 rounded-xl outline-none cursor-pointer"
        style={{ backgroundColor: 'rgba(255,255,255,0.16)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.3)' }}
        value={trimestre ?? ''}
        onChange={(e) => setTrimestre(Number(e.target.value))}
        disabled={!trimestre}
        aria-label="Trimestre"
      >
        {[1, 2, 3].map((t) => (
          <option key={t} value={t} style={{ color: '#0F172A' }}>
            Trimestre {t}{periodo?.trimestre === t ? ' (activo)' : ''}
          </option>
        ))}
      </select>
    </label>
  );

  const cargando = !error && (!materias || (materias.length > 0 && !resumenes));

  return (
    <SidebarLayout
      menuGroups={menuGroups}
      headerTitle="Panel del Profesor"
      headerSubtitle='Unidad Educativa La Paz "A"'
    >
      <div className="space-y-5">
        <BienvenidaPanel nombre={primerNombre ? `Prof. ${primerNombre}` : 'Profesor'} etiquetas={etiquetas}>
          {materias?.length > 0 && selectorTrimestre}
        </BienvenidaPanel>

        {error && (
          <div
            className="ios-card p-4 text-[13px] font-semibold"
            style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}
          >
            {error}
          </div>
        )}

        {cargando && (
          <div className="flex flex-col items-center justify-center h-40 gap-3">
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
            <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando tus materias…</p>
          </div>
        )}

        {!cargando && materias?.length === 0 && (
          <div className="ios-card p-8 text-center">
            <BookOpen size={28} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
            <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
              Todavía no tienes materias asignadas en esta gestión. El personal administrativo las asigna desde Horarios.
            </p>
          </div>
        )}

        {resumenes && resumenes.length > 0 && totales && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Kpi
                icon={Users} etiqueta="Estudiantes" valor={totales.estudiantes}
                detalle={`En ${resumenes.length} materia${resumenes.length === 1 ? '' : 's'}`}
                color="var(--ios-blue)" fondo="var(--ios-blue-light)"
              />
              <Kpi
                icon={TrendingUp} etiqueta="Promedio" valor={totales.promedio}
                detalle="Sobre 100 puntos"
                color="var(--ios-blue)" fondo="var(--ios-blue-light)" anillo={totales.promedio}
              />
              <Kpi
                icon={GraduationCap} etiqueta="Aprobados"
                valor={`${totales.aprobados} / ${totales.aprobados + totales.reprobados}`}
                detalle={totales.reprobados ? `${totales.reprobados} reprobado${totales.reprobados === 1 ? '' : 's'}` : 'Ningún reprobado'}
                color="var(--ios-green)" fondo="var(--ios-green-light)"
                anillo={totales.aprobados + totales.reprobados
                  ? (totales.aprobados * 100) / (totales.aprobados + totales.reprobados)
                  : null}
              />
              <Kpi
                icon={CalendarCheck} etiqueta="Asistencia"
                valor={totales.asistencia === null ? null : `${totales.asistencia}%`}
                detalle={`Trimestre ${trimestre}`}
                color="var(--ios-orange)" fondo="var(--ios-orange-light)" anillo={totales.asistencia}
              />
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h3 className="text-[15px] font-bold" style={{ color: 'var(--ios-label)' }}>Mis materias</h3>
                <span className="text-[12px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Trimestre {trimestre}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                {resumenes.map((r) => <TarjetaMateria key={r.id} r={r} />)}
              </div>
            </div>

            <div className="ios-card overflow-x-auto">
              <div className="px-5 pt-5 pb-3 flex items-start gap-2">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}
                >
                  <AlertCircle size={15} />
                </span>
                <div>
                  <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>
                    Estudiantes que necesitan atención
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
                    Reprobados (menos de {resumenes[0].umbral} puntos) o con asistencia menor a {LIMITE_ASISTENCIA_BAJA}% en el trimestre
                  </div>
                </div>
              </div>
              {atencion.length === 0 ? (
                <div className="px-5 pb-5 text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
                  Ningún estudiante en esta situación.
                </div>
              ) : (
                <table className="ios-table">
                  <thead>
                    <tr>
                      <th>Estudiante</th>
                      <th>Curso · Materia</th>
                      <th className="text-center">Nota</th>
                      <th>Asistencia</th>
                      <th className="text-center">Faltas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {atencion.map((f) => (
                      <tr key={f.clave}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Iniciales nombre={f.nombre} />
                            <span className="font-medium">{f.nombre}</span>
                          </div>
                        </td>
                        <td style={{ color: 'var(--ios-secondary)' }}>{f.curso} · {f.materia}</td>
                        <td className="text-center">
                          {f.total === null
                            ? <span style={{ color: 'var(--ios-tertiary)' }}>—</span>
                            : <span className={f.aprobado ? 'ios-badge ios-badge-success' : 'ios-badge ios-badge-danger'}>{f.total}</span>}
                        </td>
                        <td><BarraAsistencia valor={f.asistencia} /></td>
                        <td className="text-center font-medium">{f.faltas}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {/* Riesgo de mis estudiantes (o el aviso si la IA está pausada) */}
        <ResumenRiesgoProfesor />
      </div>
    </SidebarLayout>
  );
};

export default ProfesorDashboard;
