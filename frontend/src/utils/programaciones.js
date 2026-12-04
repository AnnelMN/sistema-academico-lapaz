// Asignaciones (materia + curso + docente) para los selectores del Director.
// Una asignación es «histórica» cuando su docente está desactivado: conserva la
// asistencia y las notas de antes (por lo general de estudiantes ya desactivados),
// mientras que los datos actuales están en la asignación vigente del mismo curso.

export const esHistorica = (m) => m?.docente?.usuario?.activo === false;

export const etiquetaProgramacion = (m) => {
  const base = `${m.curso?.nivel}° ${m.curso?.paralelo} — ${m.materia?.nombre ?? ''}`;
  const docente = m.docente?.usuario?.nombre;
  return docente ? `${base} · ${docente}${esHistorica(m) ? ' (docente desactivado)' : ''}` : base;
};

// Al abrir la página: la primera asignación vigente (si no hay, la primera)
export const programacionInicial = (lista = []) => (lista.find((m) => !esHistorica(m)) ?? lista[0])?.id ?? '';

// Vigentes primero; las históricas aparte, para no confundirlas
export const agruparProgramaciones = (lista = []) => ({
  vigentes: lista.filter((m) => !esHistorica(m)),
  historicas: lista.filter(esHistorica),
});
