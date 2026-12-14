-- ════════════════════════════════════════════════════════════════════
-- 020 — Carga curricular consolidada (bloqueo después de guardar)
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (NO borra ni modifica datos existentes; solo AGREGA):
--   parametros_carga:
--     "curricularConsolidada"      true cuando el Director guardó la carga curricular
--                                  oficial de la gestión: queda de solo lectura.
--     "curricularConsolidadaEn"    cuándo se guardó por última vez.
--     "curricularConsolidadaPorId" quién la guardó.
--     "curricularEdicionHasta"     el botón EDITAR abre la edición hasta esta hora
--                                  (30 min); al guardar se vuelve a cerrar.
--   Disparador en cargas_curriculares: con la gestión consolidada y la edición
--   cerrada, la BD rechaza INSERT, UPDATE y DELETE (también desde scripts).
--   Ninguna gestión queda consolidada con este script: se consolida al guardar
--   desde Ajustes → Carga horaria (pedido de la usuaria del 2026-12-13).
--
-- Reversible con 020_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/020_carga_curricular_consolidada.sql --schema prisma/schema.prisma

BEGIN;

ALTER TABLE "parametros_carga"
  ADD COLUMN IF NOT EXISTS "curricularConsolidada"      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "curricularConsolidadaEn"    TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "curricularConsolidadaPorId" TEXT,
  ADD COLUMN IF NOT EXISTS "curricularEdicionHasta"     TIMESTAMP(3);

CREATE OR REPLACE FUNCTION public.proteger_carga_curricular() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  g INTEGER := CASE WHEN TG_OP = 'DELETE' THEN OLD.gestion ELSE NEW.gestion END;
  p RECORD;
BEGIN
  SELECT "curricularConsolidada", "curricularEdicionHasta" INTO p FROM parametros_carga WHERE gestion = g;
  IF FOUND AND p."curricularConsolidada"
     AND (p."curricularEdicionHasta" IS NULL OR p."curricularEdicionHasta" < CURRENT_TIMESTAMP) THEN
    RAISE EXCEPTION 'La carga curricular de la gestión % está consolidada: use EDITAR en Ajustes → Carga horaria.', g
      USING ERRCODE = 'P0001';
  END IF;
  -- En un UPDATE que cambia de gestión, también se protege la de origen
  IF TG_OP = 'UPDATE' AND OLD.gestion <> NEW.gestion THEN
    SELECT "curricularConsolidada", "curricularEdicionHasta" INTO p FROM parametros_carga WHERE gestion = OLD.gestion;
    IF FOUND AND p."curricularConsolidada"
       AND (p."curricularEdicionHasta" IS NULL OR p."curricularEdicionHasta" < CURRENT_TIMESTAMP) THEN
      RAISE EXCEPTION 'La carga curricular de la gestión % está consolidada.', OLD.gestion USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

REVOKE ALL ON FUNCTION public.proteger_carga_curricular() FROM PUBLIC;

DROP TRIGGER IF EXISTS cargas_curriculares_proteger ON "cargas_curriculares";
CREATE TRIGGER cargas_curriculares_proteger
  BEFORE INSERT OR UPDATE OR DELETE ON "cargas_curriculares"
  FOR EACH ROW EXECUTE FUNCTION public.proteger_carga_curricular();

COMMIT;
