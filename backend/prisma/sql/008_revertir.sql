-- ════════════════════════════════════════════════════════════════════
-- REVERTIR 008 — Quita los bloques de horario y las jornadas por curso
-- ════════════════════════════════════════════════════════════════════
-- Úsalo SOLO si 008_bloques_horario.sql causara un problema.
-- ATENCIÓN: borra los bloques y jornadas registrados desde la pantalla nueva
-- (haz antes una copia con `node scripts/respaldarBD.js`). Notas, casillas y
-- asistencia NO se tocan: están enlazadas a materias_programadas, que se conserva.
-- Las asignaciones creadas sin texto de horario reciben 'Sin horario' para poder
-- volver a hacer obligatoria la columna.
--
--   npx prisma db execute --file prisma/sql/008_revertir.sql --schema prisma/schema.prisma

BEGIN;
DROP TABLE IF EXISTS "bloques_horario";
DROP TABLE IF EXISTS "jornadas_curso";
UPDATE "materias_programadas" SET "horario" = 'Sin horario' WHERE "horario" IS NULL;
ALTER TABLE "materias_programadas" ALTER COLUMN "horario" SET NOT NULL;
COMMIT;
