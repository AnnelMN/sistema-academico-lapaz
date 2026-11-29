-- ════════════════════════════════════════════════════════════════════
-- REVERTIR 010 — Quita la lista de materias de cada docente
-- ════════════════════════════════════════════════════════════════════
-- Úsalo SOLO si 010_docente_materias.sql causara un problema. Borra las materias
-- marcadas para cada docente (haz antes una copia con `node scripts/respaldarBD.js`).
-- docentes.especialidad (texto) se conserva con los nombres de esas materias.
--
--   npx prisma db execute --file prisma/sql/010_revertir.sql --schema prisma/schema.prisma

BEGIN;
DROP TABLE IF EXISTS "docente_materias";
COMMIT;
