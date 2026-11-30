-- Revierte 015. Falla si ya hay registros de auditoría de cuentas (no se borran).
BEGIN;
ALTER TABLE "auditoria_cambios" DROP CONSTRAINT IF EXISTS "auditoria_cambios_entidad_check";
ALTER TABLE "auditoria_cambios" ADD CONSTRAINT "auditoria_cambios_entidad_check"
  CHECK ("entidad" IN ('CALIFICACION_CASILLA', 'AUTOEVALUACION', 'CASILLA', 'ASISTENCIA', 'PERIODO_TRIMESTRAL'));
COMMIT;
