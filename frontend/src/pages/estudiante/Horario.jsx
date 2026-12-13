import { useState, useEffect } from 'react';
import { CalendarClock, Library, CalendarDays, Loader2, Info } from 'lucide-react';
import estudianteService from '../../services/estudiante.service';
import { DIAS_SEMANA as DIAS } from '../../utils/horario';
import { itemsDeAsignaciones, seSolapan } from '../../utils/periodos';
import CuadriculaSemanal from '../../components/horario/CuadriculaSemanal';
import ProximaClase from '../../components/horario/ProximaClase';

const docenteInactivo = (p) => p.docente?.usuario?.activo === false;
const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// La clase de un docente inactivo se oculta si esos períodos ya tienen una clase
// con docente activo (el reemplazo); si no, se muestra "Docente por asignar".
function clasesVigentes(items) {
  const activos = items.filter((i) => !i.inactivo);
  return items.filter((i) => !i.inactivo || !activos.some((a) => a.dia === i.dia && seSolapan(a, i)));
}

// Materias sin día y hora: solo el nombre (el docente, al pasar el mouse)
function ListaSinHorario({ materias }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {materias.map((p) => (
        <li key={p.id} className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold"
          style={{ backgroundColor: 'var(--ios-surface)', color: 'var(--ios-label)' }}
          title={p.docente?.usuario?.nombre ? `Prof. ${p.docente.usuario.nombre}` : undefined}>
          {p.materia.nombre}
        </li>
      ))}
    </ul>
  );
}

const Horario = () => {
  const [programaciones, setProgramaciones] = useState([]);
  const [verSinPeriodos, setVerSinPeriodos] = useState(false);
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

  // Bloques por períodos de las materias del curso
  const items = clasesVigentes(itemsDeAsignaciones(programaciones, (p) => {
    const porAsignar = docenteInactivo(p);
    return {
      titulo: p.materia.nombre,
      clave: p.materia.nombre,
      detalle: porAsignar ? 'Docente por asignar' : `Prof. ${p.docente.usuario.nombre.split(' ').slice(0, 2).join(' ')}`,
      inactivo: porAsignar,
    };
  }));

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando tu horario...</p>
      </div>
    );
  }

  // Materias del curso que todavía no tienen horario por períodos (registradas con el
  // sistema anterior o recién asignadas): se informan en lugar de ocultarlas.
  const sinPeriodos = programaciones.filter((p) => !(p.bloques || []).length && !docenteInactivo(p));
  const materias = new Set(items.map((i) => i.titulo)).size;
  const indicadores = [
    { icon: CalendarClock, texto: 'Períodos por semana', valor: items.reduce((t, i) => t + i.cantidad, 0), color: 'var(--ios-blue)' },
    { icon: Library, texto: 'Materias', valor: materias, color: 'var(--ios-green)' },
    { icon: CalendarDays, texto: 'Días con clases', valor: DIAS.filter((d) => items.some((i) => i.dia === d)).length, color: 'var(--ios-orange)' },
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

      {sinPeriodos.length > 0 && (
        <div className="p-4 rounded-2xl flex gap-3 text-[12.5px] leading-relaxed" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-label)' }} role="note">
          <Info size={17} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-blue)' }} />
          <div className="min-w-0 space-y-2">
            <p>
              <strong>{sinPeriodos.length === 1 ? 'Una materia todavía no tiene horario' : `${sinPeriodos.length} materias todavía no tienen horario`}.</strong>
              {' '}{sinPeriodos.length === 1 ? 'Aparecerá' : 'Aparecerán'} en tu semana cuando la Unidad Educativa les asigne día y hora. Tus notas y tu asistencia no cambian.
            </p>
            {sinPeriodos.length <= 3 ? (
              <ListaSinHorario materias={sinPeriodos} />
            ) : (
              <>
                <button type="button" className="text-[12px] font-bold" style={{ color: 'var(--ios-blue)' }} aria-expanded={verSinPeriodos} onClick={() => setVerSinPeriodos((v) => !v)}>
                  {verSinPeriodos ? 'Ocultar materias' : 'Ver cuáles son'}
                </button>
                {verSinPeriodos && <ListaSinHorario materias={sinPeriodos} />}
              </>
            )}
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="ios-card p-8 text-center">
          <CalendarClock size={28} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
          <p className="text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
            {sinPeriodos.length ? 'Tu horario semanal todavía no tiene clases con día y hora.' : 'Tu curso aún no tiene materias programadas.'}
          </p>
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
