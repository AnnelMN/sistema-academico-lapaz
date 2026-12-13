// Filtro de Prisma: estudiantes INSCRITOS en un curso en una gestión (tabla
// inscripciones, prisma/sql/018). Con la promoción anual, estudiantes.cursoId es
// solo el curso de la ÚLTIMA inscripción; las listas de una asignación (que es de
// una gestión) deben usar la inscripción de ESA gestión para no mezclar años.
// cursoId puede ser un id o un filtro ({ in: [...] }).
const inscritosEn = (cursoId, gestion) => ({ inscripciones: { some: { cursoId, gestion } } });

module.exports = { inscritosEn };
