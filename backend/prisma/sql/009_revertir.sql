-- ════════════════════════════════════════════════════════════════════
-- REVERTIR 009 — Vuelve a un solo nivel por materia
-- ════════════════════════════════════════════════════════════════════
-- Úsalo SOLO si 009_materia_niveles.sql causara un problema. Quita la lista de
-- niveles; cada materia conserva su nivel principal (materias.nivel).
-- Las asignaciones, notas y asistencia no se tocan.
--
--   npx prisma db execute --file prisma/sql/009_revertir.sql --schema prisma/schema.prisma

BEGIN;
ALTER TABLE "materias" DROP CONSTRAINT IF EXISTS "materias_niveles_validos";
ALTER TABLE "materias" DROP COLUMN IF EXISTS "niveles";
COMMIT;
