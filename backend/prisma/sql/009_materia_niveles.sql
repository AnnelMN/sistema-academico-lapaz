-- ════════════════════════════════════════════════════════════════════
-- 009 — Una materia puede habilitarse para varios niveles
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA; no borra ni duplica materias):
--   Antes cada materia tenía UN nivel (materias.nivel), así que «Lenguaje» de 1°
--   no se podía asignar en 3° sin crear otro registro. Ahora:
--   - materias.niveles: lista de niveles (1–6) para los que está habilitada.
--   - Cada materia empieza con su nivel actual: niveles = [nivel].
--   - materias.nivel se conserva como nivel principal (el menor de la lista) para
--     las pantallas y reportes que ya lo usan; el backend lo mantiene al día.
--   Las asignaciones (materias_programadas), notas, casillas y asistencia no se tocan.
--
-- Reversible con 009_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/009_materia_niveles.sql --schema prisma/schema.prisma

BEGIN;

ALTER TABLE "materias" ADD COLUMN IF NOT EXISTS "niveles" INTEGER[] NOT NULL DEFAULT '{}';

UPDATE "materias" SET "niveles" = ARRAY["nivel"] WHERE cardinality("niveles") = 0;

ALTER TABLE "materias" DROP CONSTRAINT IF EXISTS "materias_niveles_validos";
ALTER TABLE "materias" ADD CONSTRAINT "materias_niveles_validos"
  CHECK (cardinality("niveles") >= 1 AND "niveles" <@ ARRAY[1, 2, 3, 4, 5, 6]);

COMMIT;
