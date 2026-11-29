-- Revierte 014 (las cuentas con contraseña temporal pendiente dejarían de exigir el cambio)
BEGIN;
ALTER TABLE "usuarios" DROP COLUMN IF EXISTS "debeCambiarPassword", DROP COLUMN IF EXISTS "passwordTemporalExpira";
COMMIT;
