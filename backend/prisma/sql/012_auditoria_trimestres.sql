-- ════════════════════════════════════════════════════════════════════
-- 012 — La auditoría también registra los cambios de fechas de los trimestres
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (no borra ni modifica registros): amplía la regla de valores
-- permitidos de auditoria_cambios.entidad para aceptar PERIODO_TRIMESTRAL
-- (Ajustes del Director → Trimestres).
-- Reversible con 012_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/012_auditoria_trimestres.sql --schema prisma/schema.prisma

BEGIN;
ALTER TABLE "auditoria_cambios" DROP CONSTRAINT IF EXISTS "auditoria_cambios_entidad_check";
ALTER TABLE "auditoria_cambios" ADD CONSTRAINT "auditoria_cambios_entidad_check"
  CHECK ("entidad" IN ('CALIFICACION_CASILLA', 'AUTOEVALUACION', 'CASILLA', 'ASISTENCIA', 'PERIODO_TRIMESTRAL'));
COMMIT;
