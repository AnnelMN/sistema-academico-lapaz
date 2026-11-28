import { useState, useEffect } from 'react';
import { CalendarClock, Library, CalendarDays, Loader2 } from 'lucide-react';
import estudianteService from '../../services/estudiante.service';
import { DIAS_SEMANA as DIAS, agruparPorDia, leerHorario } from '../../utils/horario';
import CuadriculaSemanal from '../../components/horario/CuadriculaSemanal';
import ProximaClase from '../../components/horario/ProximaClase';

const docenteInactivo = (p) => p.docente?.usuario?.activo === false;
const claveHorario = (p) => {
  const { dia, hora } = leerHorario(p.horario);
  return `${dia}|${hora}`;
};
const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// La clase de un docente inactivo se oculta si ese mismo día y hora ya tiene
// una clase con docente activo (el reemplazo); si no, se muestra "por asignar".
function clasesVigentes(programaciones) {
  const ocupados = new Set(programaciones.filter((p) => !docenteInactivo(p)).map(claveHorario));
  return programaciones.filter((p) => !docenteInactivo(p) || !ocupados.has(claveHorario(p)));
}

const Horario = () => {
  const [programaciones, setProgramaciones] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cargarHorario = async () => {
      try {
        setProgramaciones(await estudianteService.getMiHorario());
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    cargarHorario();
  }, []);

  // Acepta "Lunes-07:30" (formato oficial) y el antiguo "Lunes 07:30"
  const vigentes = clasesVigentes(programaciones);
  const horarioPorDia = agruparPorDia(vigentes);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando tu horario...</p>
      </div>
    );
  }

  const items = DIAS.flatMap((dia) => horarioPorDia[dia].map((p) => {
    const porAsignar = docenteInactivo(p);
    return {
      id: p.id,
      dia,
      hora: p.hora,
      titulo: p.materia.nombre,
      clave: p.materia.nombre,
      detalle: porAsignar
        ? 'Docente por asignar'
        : `Prof. ${p.docente.usuario.nombre.split(' ').slice(0, 2).join(' ')}`,
      inactivo: porAsignar,
    };
  }));

  const materias = new Set(vigentes.map((p) => p.materia?.nombre)).size;
  const indicadores = [
    { icon: CalendarClock, texto: 'Clases por semana', valor: items.length, color: 'var(--ios-blue)' },
    { icon: Library, texto: 'Materias', valor: materias, color: 'var(--ios-green)' },
    { icon: CalendarDays, texto: 'Días con clases', valor: DIAS.filter((d) => horarioPorDia[d].length).length, color: 'var(--ios-orange)' },
  ];

  return (
    <div className="space-y-5">
      <div className="ios-card p-5 flex items-start gap-3">
        <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
          <CalendarClock size={20} />
        </span>
        <div>
          <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Mi horario semanal</h2>
          <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>Materias programadas para tu curso</p>
        </div>
      </div>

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

      {items.length === 0 ? (
        <div className="ios-card p-8 text-center">
          <CalendarClock size={28} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
          <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>Tu curso aún no tiene materias programadas.</p>
        </div>
      ) : (
        <div className="ios-card p-4 sm:p-5">
          <div className="text-[14px] font-bold mb-0.5" style={{ color: 'var(--ios-label)' }}>Semana de clases</div>
          <div className="text-[11px] mb-3" style={{ color: 'var(--ios-secondary)' }}>Cada color es una materia</div>
          <CuadriculaSemanal items={items} />
        </div>
      )}
    </div>
  );
};

export default Horario;
