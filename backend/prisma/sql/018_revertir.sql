-- Revierte 018: quita las claves foráneas a la gestión, las columnas «gestion» de
-- predicciones y notificaciones, y las tablas de inscripciones y gestiones.
-- No toca notas, casillas, asistencias, cuentas ni asignaciones.
-- ATENCIÓN: si ya se creó otra gestión (p. ej. 2027) y se promovió a estudiantes,
-- revertir pierde su historial de inscripciones: hacer antes un respaldo
-- (node scripts/respaldarBD.js). La regla de auditoría se deja admitiendo
-- GESTION_ACADEMICA para no borrar historial (la auditoría nunca se borra).
--   npx prisma db execute --file prisma/sql/018_revertir.sql --schema prisma/schema.prisma
BEGIN;
ALTER TABLE "periodos_trimestrales" DROP CONSTRAINT IF EXISTS "periodos_trimestrales_gestion_fkey";
ALTER TABLE "materias_programadas" DROP CONSTRAINT IF EXISTS "materias_programadas_gestion_fkey";
ALTER TABLE "jornadas_curso" DROP CONSTRAINT IF EXISTS "jornadas_curso_gestion_fkey";
DROP INDEX IF EXISTS "predicciones_riesgo_gestion_estudianteId_idx";
ALTER TABLE "predicciones_riesgo" DROP COLUMN IF EXISTS "gestion";
DROP INDEX IF EXISTS "notificaciones_gestion_idx";
ALTER TABLE "notificaciones" DROP COLUMN IF EXISTS "gestion";
DROP TRIGGER IF EXISTS "estudiantes_sincronizar_inscripcion" ON "estudiantes";
DROP FUNCTION IF EXISTS "sincronizar_inscripcion_estudiante"();
DROP TABLE IF EXISTS "inscripciones";
DROP TABLE IF EXISTS "gestiones_academicas";
COMMIT;
