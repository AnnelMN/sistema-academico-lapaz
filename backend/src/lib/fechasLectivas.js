// Fechas lectivas: de lunes a viernes y dentro de algún trimestre (PeriodoTrimestral).
// La asistencia solo se registra en esas fechas, pero hay registros antiguos en fin de
// semana o en días de descanso (anteriores a las validaciones actuales). Se CONSERVAN
// como historial y no cuentan en los porcentajes, la casilla de asistencia, el límite de
// faltas, los reportes ni la IA. Las fechas se guardan a medianoche UTC (columna DATE).

const esDiaHabil = (fecha) => {
  const dia = new Date(fecha).getUTCDay();
  return dia >= 1 && dia <= 5;
};

// Compara por DÍA (AAAA-MM-DD en UTC), no por hora: la asistencia se guarda a mediodía UTC
// y los trimestres a medianoche, así que el último día del trimestre debe contar.
const dia = (f) => new Date(f).toISOString().slice(0, 10);

// Sin trimestres configurados no se descarta nada por período (solo fines de semana)
const dentroDeAlgunPeriodo = (fecha, periodos) => {
  if (!periodos || !periodos.length) return true;
  const d = dia(fecha);
  return periodos.some((p) => d >= dia(p.fechaInicio) && d <= dia(p.fechaFin));
};

const esFechaLectiva = (fecha, periodos) => esDiaHabil(fecha) && dentroDeAlgunPeriodo(fecha, periodos);

// Filtra registros con `fecha` (asistencias) dejando solo los de fechas lectivas
const soloLectivas = (registros, periodos) => registros.filter((r) => esFechaLectiva(r.fecha, periodos));

// Trimestres configurados (todas las gestiones o una)
const periodosLectivos = (cliente, gestion) => cliente.periodoTrimestral.findMany({
  where: gestion ? { gestion } : {},
  select: { fechaInicio: true, fechaFin: true },
});

module.exports = { esDiaHabil, dentroDeAlgunPeriodo, esFechaLectiva, soloLectivas, periodosLectivos };
