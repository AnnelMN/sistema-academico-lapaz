import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Loader2, School, Library, Users, CalendarDays, AlertCircle, CheckCircle2, ArrowRight, Clock,
} from 'lucide-react';
import { getCursos, getMaterias, getDocentes, getProgramaciones, getGestionesAcademicas } from '../../services/academico.service';
import { useAuth } from '../../context/AuthContext';
import BienvenidaPanel from '../../components/panel/BienvenidaPanel';

// Solo usa datos que el rol ADMINISTRATIVO puede consultar (/api/academico):
// cursos, materias, docentes y programaciones (horarios).

const NIVELES = [1, 2, 3, 4, 5, 6];

const Kpi = ({ icon: Icono, etiqueta, valor, detalle, color, fondo }) => (
  <div className="ios-card p-5">
    <div className="flex items-center gap-2 mb-3">
      <span className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: fondo, color }}>
        <Icono size={17} />
      </span>
      <span className="text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: 'var(--ios-secondary)' }}>
        {etiqueta}
      </span>
    </div>
    <div className="text-[30px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
    {detalle && <div className="text-[11px] font-medium mt-2" style={{ color: 'var(--ios-tertiary)' }}>{detalle}</div>}
  </div>
);

const accesos = [
  { to: '/administrativo/cursos', icon: School, titulo: 'Cursos', texto: 'Registrar nivel y paralelo' },
  { to: '/administrativo/materias', icon: Library, titulo: 'Materias', texto: 'Nombre, carga horaria y nivel' },
  { to: '/administrativo/horarios', icon: Clock, titulo: 'Horarios', texto: 'Asignar docentes sin conflictos' },
];

const AdminDashboard = () => {
  const { user } = useAuth();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    // Solo las asignaciones de la gestión actual (o de la más reciente con horarios)
    const asignaciones = getGestionesAcademicas().then((g) => {
      const gestion = g.gestiones?.includes(g.actual) ? g.actual : (g.gestiones?.[0] ?? g.actual);
      return getProgramaciones(null, gestion);
    });
    Promise.all([getCursos(), getMaterias(), getDocentes(), asignaciones])
      .then(([cursos, materias, docentes, programaciones]) => {
        if (!vigente) return;
        setDatos({
          cursos: cursos || [],
          materias: materias || [],
          docentes: docentes || [],
          programaciones: programaciones || [],
        });
      })
      .catch((err) => {
        if (vigente) setError(err.response?.data?.error || 'No se pudo cargar el panel administrativo');
      });
    return () => { vigente = false; };
  }, []);

  const resumen = useMemo(() => {
    if (!datos) return null;
    const { cursos, materias, programaciones } = datos;
    // Gestión más reciente con horarios registrados
    const gestion = programaciones.reduce((max, p) => Math.max(max, Number(p.gestion) || 0), 0) || null;
    const delaGestion = gestion ? programaciones.filter((p) => Number(p.gestion) === gestion) : [];

    // Solo cuentan como «con horario» las asignaciones de docentes activos que ya
    // tienen períodos (bloques); las del sistema anterior sin períodos no.
    const conPeriodos = delaGestion.filter((p) => (p.bloques || []).length > 0 && p.docente?.usuario?.activo !== false);
    const asignacionesPorCurso = new Map();
    conPeriodos.forEach((p) => asignacionesPorCurso.set(p.cursoId, (asignacionesPorCurso.get(p.cursoId) || 0) + 1));
    const periodosSemana = conPeriodos.reduce((t, p) => t + p.bloques.reduce((s, b) => s + b.cantidad, 0), 0);

    const porNivel = NIVELES.map((nivel) => ({
      nivel,
      cursos: cursos
        .filter((c) => Number(c.nivel) === nivel)
        .sort((a, b) => String(a.paralelo).localeCompare(String(b.paralelo)))
        .map((c) => ({ ...c, asignaciones: asignacionesPorCurso.get(c.id) || 0 })),
      // Materias habilitadas para el nivel (una materia puede tener varios niveles)
      materias: materias.filter((m) => (Array.isArray(m.niveles) && m.niveles.length ? m.niveles : [Number(m.nivel)]).includes(nivel)).length,
    }));

    const cursosSinHorario = cursos.filter((c) => !asignacionesPorCurso.get(c.id));
    return { gestion, asignaciones: conPeriodos.length, periodosSemana, porNivel, cursosSinHorario };
  }, [datos]);

  if (error) {
    return (
      <div className="ios-card p-5 text-[13px] font-semibold" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>
        {error}
      </div>
    );
  }

  if (!datos || !resumen) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando panel administrativo...</p>
      </div>
    );
  }

  const primerNombre = (user?.nombre || '').trim().split(/\s+/)[0];
  const etiquetas = [
    resumen.gestion ? `Gestión ${resumen.gestion}` : 'Sin horarios registrados',
    'Estructura académica',
  ];

  return (
    <div className="space-y-5">
      <BienvenidaPanel nombre={primerNombre || 'Administrativo'} etiquetas={etiquetas} />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi icon={School} etiqueta="Cursos" valor={datos.cursos.length} detalle="De 1° a 6° de secundaria"
          color="var(--ios-blue)" fondo="var(--ios-blue-light)" />
        <Kpi icon={Library} etiqueta="Materias" valor={datos.materias.length} detalle="Registradas por nivel"
          color="var(--ios-green)" fondo="var(--ios-green-light)" />
        <Kpi icon={Users} etiqueta="Docentes" valor={datos.docentes.length} detalle="Activos para asignar"
          color="var(--ios-orange)" fondo="var(--ios-orange-light)" />
        <Kpi icon={CalendarDays} etiqueta="Materias con horario" valor={resumen.asignaciones}
          detalle={resumen.asignaciones ? `${resumen.periodosSemana} períodos por semana${resumen.gestion ? ` (${resumen.gestion})` : ''}` : 'Aún sin períodos asignados'}
          color="var(--ios-blue)" fondo="var(--ios-blue-light)" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Cursos por nivel: una fila compacta por nivel */}
        <div className="ios-card p-5 lg:col-span-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Cursos y materias por nivel</div>
            <div className="flex items-center gap-3 text-[10.5px] font-medium" style={{ color: 'var(--ios-secondary)' }}>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--ios-separator)' }} /> Paralelo · materias con horario
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--ios-orange)' }} /> Sin horario
              </span>
            </div>
          </div>
          <ul className="rounded-2xl overflow-hidden" style={{ border: '1px solid var(--ios-separator-2)' }}>
            {resumen.porNivel.map((n, i) => (
              <li
                key={n.nivel}
                className="flex items-center gap-3 px-3 py-2"
                style={i ? { borderTop: '1px solid var(--ios-separator-2)' } : undefined}
              >
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[12px] font-extrabold flex-shrink-0"
                  style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}
                >
                  {n.nivel}°
                </span>
                <div className="flex-1 min-w-0 flex flex-wrap gap-1">
                  {n.cursos.length === 0 ? (
                    <span className="text-[11px]" style={{ color: 'var(--ios-tertiary)' }}>Sin cursos</span>
                  ) : n.cursos.map((c) => (
                    <span
                      key={c.id}
                      className="text-[10.5px] font-bold px-1.5 py-0.5 rounded-md tabular-nums"
                      style={{
                        backgroundColor: c.asignaciones ? 'var(--ios-surface-2)' : 'var(--ios-orange-light)',
                        color: c.asignaciones ? 'var(--ios-label)' : 'var(--ios-orange)',
                      }}
                      title={`${c.nivel}° ${c.paralelo}: ${c.asignaciones} materia(s) con períodos asignados`}
                    >
                      {c.paralelo} · {c.asignaciones}
                    </span>
                  ))}
                </div>
                <span
                  className="text-[11px] font-semibold tabular-nums whitespace-nowrap flex-shrink-0"
                  style={{ color: 'var(--ios-secondary)' }}
                  title={`${n.materias} materia(s) habilitada(s) para ${n.nivel}°`}
                >
                  <strong style={{ color: 'var(--ios-green)' }}>{n.materias}</strong> materia{n.materias === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2 space-y-4">
          {/* Cursos sin horario */}
          <div className="ios-card p-5">
            <div className="flex items-center gap-2 mb-3">
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center"
                style={resumen.cursosSinHorario.length
                  ? { backgroundColor: 'var(--ios-orange-light)', color: 'var(--ios-orange)' }
                  : { backgroundColor: 'var(--ios-green-light)', color: 'var(--ios-green)' }}
              >
                {resumen.cursosSinHorario.length ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
              </span>
              <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Cursos sin horario</div>
            </div>
            {resumen.cursosSinHorario.length === 0 ? (
              <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                Todos los cursos tienen al menos una materia con períodos asignados{resumen.gestion ? ` en ${resumen.gestion}` : ''}.
              </p>
            ) : (
              <>
                <p className="text-[12px] mb-3" style={{ color: 'var(--ios-secondary)' }}>
                  Estos cursos todavía no tienen materias con día y períodos asignados en Horarios.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {resumen.cursosSinHorario.map((c) => (
                    <span key={c.id} className="ios-badge ios-badge-warning">{c.nivel}° {c.paralelo}</span>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Accesos rápidos */}
          <div className="ios-card p-5">
            <div className="text-[14px] font-bold mb-3" style={{ color: 'var(--ios-label)' }}>Accesos rápidos</div>
            <div className="space-y-2">
              {accesos.map(({ to, icon: Icono, titulo, texto }) => (
                <Link
                  key={to}
                  to={to}
                  className="flex items-center gap-3 p-3 rounded-2xl transition-all hover:translate-x-0.5"
                  style={{ backgroundColor: 'var(--ios-bg)' }}
                >
                  <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
                    <Icono size={17} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-bold" style={{ color: 'var(--ios-label)' }}>{titulo}</span>
                    <span className="block text-[11px]" style={{ color: 'var(--ios-secondary)' }}>{texto}</span>
                  </span>
                  <ArrowRight size={16} style={{ color: 'var(--ios-tertiary)' }} />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
