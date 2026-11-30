-- ════════════════════════════════════════════════════════════════════
-- REVERTIR 007 — Quita el estado de asistencia ATRASO
-- ════════════════════════════════════════════════════════════════════
-- Úsalo SOLO si 007_asistencia_atraso.sql causara un problema y después de
-- volver el código a la versión anterior.
--
-- Si ya hay asistencias con ATRASO, este script SE DETIENE sin cambiar nada:
-- no decide por su cuenta si un atraso pasa a presente o a falta.
--
--   npx prisma db execute --file prisma/sql/007_revertir.sql --schema prisma/schema.prisma

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "asistencias" WHERE "estado"::text = 'ATRASO') THEN
    RAISE EXCEPTION 'Hay asistencias con ATRASO: corrígelas antes de revertir 007';
  END IF;
END $$;

-- PostgreSQL no permite quitar un valor de un enum: se recrea el tipo
ALTER TYPE "EstadoAsistencia" RENAME TO "EstadoAsistencia_007";
CREATE TYPE "EstadoAsistencia" AS ENUM ('PRESENTE', 'AUSENTE', 'JUSTIFICADO');
ALTER TABLE "asistencias"
  ALTER COLUMN "estado" TYPE "EstadoAsistencia" USING "estado"::text::"EstadoAsistencia";
DROP TYPE "EstadoAsistencia_007";
