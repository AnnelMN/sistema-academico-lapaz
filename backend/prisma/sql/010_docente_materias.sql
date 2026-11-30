-- ════════════════════════════════════════════════════════════════════
-- 010 — Materias que dicta cada docente (especialidad como lista de materias)
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA; no borra ni modifica datos existentes):
--   Al crear o editar un Docente, el Director elige de la lista de materias
--   registradas las que dicta (una o varias). Se guardan en docente_materias.
--   docentes.especialidad (texto) se conserva: el backend la completa con los
--   nombres de las materias elegidas. Los docentes existentes conservan su texto
--   hasta que se editen (no se adivinan sus materias).
--   Las asignaciones, horarios, notas y asistencia no se tocan.
--
-- Reversible con 010_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/010_docente_materias.sql --schema prisma/schema.prisma

BEGIN;

CREATE TABLE IF NOT EXISTS "docente_materias" (
  "docenteId" TEXT NOT NULL REFERENCES "docentes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "materiaId" TEXT NOT NULL REFERENCES "materias"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "creadoEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "docente_materias_pkey" PRIMARY KEY ("docenteId", "materiaId")
);
CREATE INDEX IF NOT EXISTS "docente_materias_materiaId_idx" ON "docente_materias"("materiaId");

ALTER TABLE public."docente_materias" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."docente_materias" FROM anon, authenticated;

COMMIT;
