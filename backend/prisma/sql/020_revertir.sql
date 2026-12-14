-- Revierte 020: quita el disparador de protección y las columnas de consolidación.
-- No borra ni cambia ningún valor de cargas_curriculares.
--   npx prisma db execute --file prisma/sql/020_revertir.sql --schema prisma/schema.prisma
BEGIN;
DROP TRIGGER IF EXISTS cargas_curriculares_proteger ON "cargas_curriculares";
DROP FUNCTION IF EXISTS public.proteger_carga_curricular();
ALTER TABLE "parametros_carga"
  DROP COLUMN IF EXISTS "curricularEdicionHasta",
  DROP COLUMN IF EXISTS "curricularConsolidadaPorId",
  DROP COLUMN IF EXISTS "curricularConsolidadaEn",
  DROP COLUMN IF EXISTS "curricularConsolidada";
COMMIT;
