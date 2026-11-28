import { useState, useEffect } from 'react';
import { Loader2, Save, CheckCircle, AlertCircle, Library, School, Users, CalendarClock, MousePointerClick } from 'lucide-react';
import { getMaterias, getCursos, getDocentes, getProgramaciones, createProgramacion } from '../../services/academico.service';
import { leerHorario, DIAS_SEMANA, HORAS_BASE } from '../../utils/horario';
import CuadriculaSemanal from '../../components/horario/CuadriculaSemanal';

const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider mb-1';
const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const Kpi = ({ icon: Icono, etiqueta: texto, valor, detalle, color }) => (
  <div className="ios-card p-4 flex items-center gap-3">
    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
      <Icono size={19} />
    </span>
    <div className="min-w-0">
      <div className="text-[22px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
      <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{texto}</div>
      {detalle && <div className="text-[10.5px] mt-0.5 truncate" style={{ color: 'var(--ios-secondary)' }}>{detalle}</div>}
    </div>
  </div>
);

const Horarios = () => {
  const [materias, setMaterias] = useState([]);
  const [cursos, setCursos] = useState([]);
  const [docentes, setDocentes] = useState([]);
  const [programaciones, setProgramaciones] = useState([]);

  const [formData, setFormData] = useState({
    cursoId: '',
    materiaId: '',
    docenteId: '',
    dia: 'Lunes',
    hora: '07:30'
  });

  const [loading, setLoading] = useState(true);
  const [cursoHorario, setCursoHorario] = useState('');
  const [mensaje, setMensaje] = useState(null); // { tipo: 'error' | 'ok', texto }
  const [guardando, setGuardando] = useState(false);

  const horas = HORAS_BASE;
  const dias = DIAS_SEMANA;

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [mats, curs, docs, progs] = await Promise.all([
          getMaterias(),
          getCursos(),
          getDocentes(),
          getProgramaciones()
        ]);

        setMaterias(mats);
        setCursos(curs);
        setDocentes(docs);
        setProgramaciones(progs);

        if (curs.length > 0) {
          setFormData(prev => ({ ...prev, cursoId: curs[0].id }));
          setCursoHorario(curs[0].id);
          if (mats.length > 0) setFormData(prev => ({ ...prev, materiaId: mats[0].id }));
          if (docs.length > 0) setFormData(prev => ({ ...prev, docenteId: docs[0].id }));
        }
      } catch (err) {
        console.error('Error fetching data:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (name === 'cursoId') setCursoHorario(value);
  };

  // Tocar un espacio libre de la cuadrícula elige el curso, el día y la hora del formulario
  const elegirEspacio = (dia, hora) => {
    setFormData(prev => ({ ...prev, cursoId: cursoHorario, dia, hora }));
    setMensaje(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const horarioStr = `${formData.dia}-${formData.hora}`;
    setMensaje(null);
    setGuardando(true);
    try {
      await createProgramacion({
        cursoId: formData.cursoId,
        materiaId: formData.materiaId,
        docenteId: formData.docenteId,
        horario: horarioStr
      });
      const progs = await getProgramaciones();
      setProgramaciones(progs);
      setMensaje({ tipo: 'ok', texto: `Horario guardado: ${formData.dia} ${formData.hora}` });
    } catch (err) {
      console.error('Error al guardar asignación:', err);
      // Muestra el conflicto (docente o curso ocupado) o el error de validación
      setMensaje({ tipo: 'error', texto: err.response?.data?.error || 'No se pudo guardar el horario' });
    } finally {
      setGuardando(false);
    }
  };

  const programacionesCurso = programaciones.filter(p => p.cursoId === cursoHorario);
  const grid = {};
  horas.forEach(h => {
    grid[h] = {};
    dias.forEach(d => {
      grid[h][d] = null;
    });
  });

  programacionesCurso.forEach(p => {
    const { dia: diaStr, hora: horaStr } = leerHorario(p.horario);
    if (grid[horaStr] && grid[horaStr][diaStr] !== undefined) {
      // Si el espacio tiene una clase de un docente inactivo y otra activa, se muestra la activa
      const actual = grid[horaStr][diaStr];
      if (!actual || (actual.docente?.usuario?.activo === false && p.docente?.usuario?.activo !== false)) {
        grid[horaStr][diaStr] = p;
      }
    }
  });

  // Clases del curso para la cuadrícula
  const items = horas.flatMap(h => dias.map(d => grid[h][d]).filter(Boolean).map(p => {
    const { dia, hora } = leerHorario(p.horario);
    const inactivo = p.docente?.usuario?.activo === false;
    return {
      id: p.id,
      dia,
      hora,
      titulo: p.materia.nombre,
      clave: p.materia.nombre,
      detalle: `${p.docente?.usuario?.nombre?.split(' ').slice(0, 2).join(' ') ?? 'Sin docente'}${inactivo ? ' (inactivo)' : ''}`,
      inactivo,
      aviso: inactivo ? 'Docente inactivo: este espacio se puede asignar a otro docente' : undefined,
    };
  }));
  const ocupados = items.filter(i => !i.inactivo).length;
  const espacios = horas.length * dias.length;

  const cursoSeleccionadoData = cursos.find(c => c.id === cursoHorario);
  const nombreCurso = cursoSeleccionadoData ? `${cursoSeleccionadoData.nivel}° ${cursoSeleccionadoData.paralelo}` : '';

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando horarios...</p>
      </div>
    );
  }

  const colorMensaje = mensaje?.tipo === 'error' ? 'var(--ios-red)' : 'var(--ios-green)';

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="ios-card p-5 flex items-start gap-3">
        <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
          <CalendarClock size={20} />
        </span>
        <div>
          <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Gestión de horarios</h2>
          <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
            Asigna materia y docente a cada curso. El sistema avisa si el docente o el curso ya están ocupados a esa hora.
          </p>
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi icon={Library} etiqueta="Materias" valor={materias.length} color="var(--ios-green)" />
        <Kpi icon={School} etiqueta="Cursos" valor={cursos.length} color="var(--ios-blue)" />
        <Kpi icon={Users} etiqueta="Docentes" valor={docentes.length} detalle="Activos para asignar" color="var(--ios-orange)" />
        <Kpi
          icon={CalendarClock} etiqueta={`Espacios libres · ${nombreCurso || 'curso'}`}
          valor={`${espacios - ocupados} / ${espacios}`} detalle={`${ocupados} clase${ocupados === 1 ? '' : 's'} asignada${ocupados === 1 ? '' : 's'}`}
          color="#8B5CF6"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Formulario de asignación */}
        <div className="ios-card p-5 xl:col-span-1 h-fit">
          <div className="text-[14px] font-bold mb-1" style={{ color: 'var(--ios-label)' }}>Asignar horario</div>
          <p className="text-[11.5px] mb-4 flex items-start gap-1.5" style={{ color: 'var(--ios-secondary)' }}>
            <MousePointerClick size={13} className="flex-shrink-0 mt-0.5" />
            Puedes tocar un espacio libre de la cuadrícula para elegir el día y la hora.
          </p>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Curso</label>
              <select name="cursoId" value={formData.cursoId} onChange={handleInputChange} className="ios-input w-full text-[12px]">
                {cursos.map(c => <option key={c.id} value={c.id}>{c.nivel}° {c.paralelo}</option>)}
              </select>
            </div>
            <div>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Materia</label>
              <select name="materiaId" value={formData.materiaId} onChange={handleInputChange} className="ios-input w-full text-[12px]">
                {materias.map(m => <option key={m.id} value={m.id}>{m.nombre} ({m.nivel}°)</option>)}
              </select>
            </div>
            <div>
              <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Docente</label>
              <select name="docenteId" value={formData.docenteId} onChange={handleInputChange} className="ios-input w-full text-[12px]">
                {docentes.map(d => <option key={d.id} value={d.id}>{d.usuario?.nombre}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Día</label>
                <select name="dia" value={formData.dia} onChange={handleInputChange} className="ios-input w-full text-[12px]">
                  {dias.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className={etiqueta} style={{ color: 'var(--ios-secondary)' }}>Hora</label>
                <select name="hora" value={formData.hora} onChange={handleInputChange} className="ios-input w-full text-[12px]">
                  {horas.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            </div>
            <button type="submit" disabled={guardando} className="ios-btn-primary w-full text-[12px] flex items-center justify-center gap-2 mt-1">
              {guardando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {guardando ? 'Guardando…' : 'Guardar horario'}
            </button>
            {mensaje && (
              <div
                role="status"
                className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-semibold"
                style={{ color: colorMensaje, backgroundColor: tinte(colorMensaje) }}
              >
                {mensaje.tipo === 'error' ? <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> : <CheckCircle size={15} className="flex-shrink-0 mt-0.5" />}
                {mensaje.texto}
              </div>
            )}
          </form>
        </div>

        {/* Cuadrícula semanal del curso */}
        <div className="ios-card p-4 sm:p-5 xl:col-span-2">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
            <div>
              <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Horario semanal · {nombreCurso}</div>
              <div className="text-[11px]" style={{ color: 'var(--ios-secondary)' }}>Cada color es una materia</div>
            </div>
            <select
              value={cursoHorario}
              onChange={(e) => setCursoHorario(e.target.value)}
              className="ios-input text-[12px]"
              aria-label="Curso"
            >
              {cursos.map(c => <option key={c.id} value={c.id}>{c.nivel}° {c.paralelo}</option>)}
            </select>
          </div>
          <CuadriculaSemanal
            items={items}
            onElegirEspacio={elegirEspacio}
            seleccion={formData.cursoId === cursoHorario ? { dia: formData.dia, hora: formData.hora } : null}
          />
        </div>
      </div>
    </div>
  );
};

export default Horarios;
