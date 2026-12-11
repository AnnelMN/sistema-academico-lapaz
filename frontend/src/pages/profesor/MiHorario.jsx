import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, School, CalendarDays, AlertTriangle, Loader2 } from 'lucide-react';
import SidebarLayout from '../../components/layout/SidebarLayout';
import { MENU_PROFESOR } from '../../constants/menuProfesor';
import { getMisMaterias, getPeriodoActual } from '../../services/notas.service';
import { DIAS_SEMANA } from '../../utils/horario';
import { itemsDeAsignaciones, seSolapan, ordinal } from '../../utils/periodos';
import CuadriculaSemanal from '../../components/horario/CuadriculaSemanal';
import ProximaClase from '../../components/horario/ProximaClase';
import ResumenCargaDocente from '../../components/carga/ResumenCargaDocente';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Horario semanal del docente: sus clases (materia, curso y hora) de lunes a viernes.
// El servidor solo devuelve las materias programadas de este docente.

export default function MiHorario() {
  const [clases, setClases] = useState(null);
  const [gestion, setGestion] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    Promise.all([getMisMaterias(), getPeriodoActual()])
      .then(([lista, actual]) => {
        if (!vigente) return;
        const anio = actual?.gestion ?? null;
        setGestion(anio);
        // Solo la gestión en curso (si hoy no hay trimestre activo, todas)
        setClases((lista || []).filter((m) => !anio || m.gestion === anio));
      })
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudo cargar tu horario'));
    return () => { vigente = false; };
  }, []);

  const cursos = useMemo(() => new Set((clases || []).map((c) => c.cursoId)).size, [clases]);

  // Bloques por períodos: el color distingue el curso
  const items = useMemo(() => itemsDeAsignaciones(clases || [], (c) => {
    const curso = c.curso ? `${c.curso.nivel}° ${c.curso.paralelo}` : '—';
    return { titulo: c.materia?.nombre ?? '—', detalle: curso, clave: curso };
  }), [clases]);
  const porDia = useMemo(() => Object.fromEntries(DIAS_SEMANA.map((d) => [d, items.filter((i) => i.dia === d)])), [items]);
  // Asignaciones aún sin períodos (registradas con el horario anterior)
  const sinHorario = useMemo(() => (clases || []).filter((c) => !(c.bloques || []).length), [clases]);
  // Dos clases del docente que se superponen el mismo día
  const choques = useMemo(() => DIAS_SEMANA.flatMap((dia) => {
    const lista = porDia[dia];
    return lista.filter((c, i) => lista.some((o, j) => j !== i && seSolapan(o, c))).map((c) => `${dia} ${ordinal(c.periodoInicio)} período`);
  }), [porDia]);

  const indicadores = clases ? [
    { icon: CalendarClock, texto: 'Períodos por semana', valor: items.reduce((t, i) => t + i.cantidad, 0), color: 'var(--ios-blue)' },
    { icon: School, texto: 'Cursos', valor: cursos, color: 'var(--ios-green)' },
    { icon: CalendarDays, texto: 'Días con clases', valor: DIAS_SEMANA.filter((d) => porDia[d].length).length, color: 'var(--ios-orange)' },
  ] : [];

  return (
    <SidebarLayout
      menuGroups={MENU_PROFESOR}
      headerTitle="Mi horario"
      headerSubtitle={gestion ? `Clases de la gestión ${gestion}` : 'Clases asignadas'}
    >
      <div className="space-y-5">
        {error && (
          <div className="ios-card p-4 text-[13px] font-semibold" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>{error}</div>
        )}

        {!clases && !error && (
          <div className="flex flex-col items-center justify-center h-48 gap-3">
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
            <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando horario...</p>
          </div>
        )}

        {clases && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="sm:col-span-2 xl:col-span-1"><ProximaClase items={items} /></div>
              {indicadores.map(({ icon: Icono, texto, valor, color }) => (
                <div key={texto} className="ios-card p-4 flex items-center gap-3">
                  <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
                    <Icono size={19} />
                  </span>
                  <div>
                    <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
                  </div>
                </div>
              ))}
            </div>

            {choques.length > 0 && (
              <div className="p-4 rounded-2xl flex gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-red)', backgroundColor: 'var(--ios-red-light)' }}>
                <AlertTriangle size={16} className="flex-shrink-0" />
                <span>
                  Tienes más de una clase a la misma hora ({[...new Set(choques)].join(', ')}).
                  Avisa al Administrativo para que corrija el horario.
                </span>
              </div>
            )}

            {clases.length === 0 ? (
              <div className="ios-card p-8 text-center">
                <CalendarClock size={28} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
                <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Aún no tienes materias asignadas en esta gestión.</p>
              </div>
            ) : (
              <div className="ios-card p-4 sm:p-5">
                <div className="text-[14px] font-bold mb-0.5" style={{ color: 'var(--ios-label)' }}>Semana de clases</div>
                <div className="text-[11px] mb-3" style={{ color: 'var(--ios-secondary)' }}>Cada color es un curso</div>
                <CuadriculaSemanal items={items} />
              </div>
            )}

            <ResumenCargaDocente />

            {sinHorario.length > 0 && (
              <div className="ios-card p-4 text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
                Materias aún sin períodos asignados (el Administrativo debe asignarlos):{' '}
                {sinHorario.map((c) => `${c.materia?.nombre ?? '—'} de ${c.curso ? `${c.curso.nivel}° ${c.curso.paralelo}` : '—'}${c.horario ? ` (antes ${c.horario})` : ''}`).join(', ')}.
              </div>
            )}
          </>
        )}
      </div>
    </SidebarLayout>
  );
}
