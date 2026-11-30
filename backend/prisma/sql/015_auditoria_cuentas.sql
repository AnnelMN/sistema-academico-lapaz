-- ════════════════════════════════════════════════════════════════════
-- 015 — La auditoría registra los cambios de acceso a las cuentas (C-03)
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (no borra ni modifica registros): amplía la regla de valores
-- permitidos de auditoria_cambios.entidad con CUENTA_USUARIO: contraseña
-- temporal generada, invitación enviada o aceptada, contraseña cambiada y
-- correo cambiado. Nunca se guarda una contraseña, un código ni un enlace.
-- Reversible con 015_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/015_auditoria_cuentas.sql --schema prisma/schema.prisma
BEGIN;
ALTER TABLE "auditoria_cambios" DROP CONSTRAINT IF EXISTS "auditoria_cambios_entidad_check";
ALTER TABLE "auditoria_cambios" ADD CONSTRAINT "auditoria_cambios_entidad_check"
  CHECK ("entidad" IN ('CALIFICACION_CASILLA', 'AUTOEVALUACION', 'CASILLA', 'ASISTENCIA', 'PERIODO_TRIMESTRAL', 'CUENTA_USUARIO'));
COMMIT;
