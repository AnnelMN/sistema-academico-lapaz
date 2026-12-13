-- ════════════════════════════════════════════════════════════════════
-- 019 — Jornada de 6, 7 u 8 períodos por curso y día
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (NO borra ni modifica datos; no cambia tablas ni columnas):
--   Amplía la restricción CHECK de jornadas_curso."ultimoPeriodo" de (7, 8) a
--   (6, 7, 8): según lo confirmado por el profesor, la jornada mínima es de 6
--   períodos (termina a las 12:05). Las jornadas ya registradas (7 u 8) siguen
--   siendo válidas.
--
-- Reversible con 019_revertir.sql (solo si ninguna jornada quedó en 6).
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/019_jornada_seis_periodos.sql --schema prisma/schema.prisma

BEGIN;

-- La restricción de 008 se creó sin nombre: se busca y se quita la que limita ultimoPeriodo
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.jornadas_curso'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%ultimoPeriodo%'
  LOOP
    EXECUTE format('ALTER TABLE public.jornadas_curso DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE "jornadas_curso"
  ADD CONSTRAINT "jornadas_curso_ultimoPeriodo_check" CHECK ("ultimoPeriodo" IN (6, 7, 8));

COMMIT;
