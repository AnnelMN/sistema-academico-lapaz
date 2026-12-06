import { agruparProgramaciones, etiquetaProgramacion } from '../utils/programaciones';

// <option>s del selector «Materia y curso» del Director: las asignaciones vigentes
// primero y, aparte, las históricas (docente desactivado) con su historial.
export default function OpcionesProgramacion({ programaciones }) {
  const { vigentes, historicas } = agruparProgramaciones(programaciones);
  const opciones = (lista) => lista.map((m) => <option key={m.id} value={m.id}>{etiquetaProgramacion(m)}</option>);
  if (!historicas.length) return opciones(vigentes);
  return (
    <>
      <optgroup label="Asignaciones vigentes">{opciones(vigentes)}</optgroup>
      <optgroup label="Históricas (docente desactivado)">{opciones(historicas)}</optgroup>
    </>
  );
}
