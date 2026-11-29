-- Revierte 011 (cola de correos). Los valores nuevos del ENUM "TipoNotificacion"
-- no se pueden quitar en PostgreSQL sin recrear el tipo: se dejan (no molestan).
-- ATENCIÓN: borra las notificaciones nuevas sin estudiante (correos de prueba) y
-- pierde los datos de la cola (asunto, intentos, errores) y las marcas NP (quedan como 0).
BEGIN;
DROP TABLE IF EXISTS "correo_envios";
DROP TABLE IF EXISTS "correo_estado";
ALTER TABLE "calificaciones_casilla" DROP COLUMN IF EXISTS "noPresentado";
DROP INDEX IF EXISTS "notificaciones_clave_key";
DROP INDEX IF EXISTS "notificaciones_cola_idx";
DROP INDEX IF EXISTS "notificaciones_estudiante_tipo_idx";
DELETE FROM "notificaciones" WHERE "estudianteId" IS NULL;
UPDATE "notificaciones" SET "enviadoEn" = "creadoEn" WHERE "enviadoEn" IS NULL;
ALTER TABLE "notificaciones"
  DROP COLUMN IF EXISTS "asunto", DROP COLUMN IF EXISTS "clave", DROP COLUMN IF EXISTS "datos",
  DROP COLUMN IF EXISTS "creadoEn", DROP COLUMN IF EXISTS "programadoPara", DROP COLUMN IF EXISTS "reprogramadoEn",
  DROP COLUMN IF EXISTS "procesandoDesde", DROP COLUMN IF EXISTS "intentos", DROP COLUMN IF EXISTS "ultimoError",
  DROP COLUMN IF EXISTS "canceladoEn", DROP COLUMN IF EXISTS "destinoReal";
ALTER TABLE "notificaciones" ALTER COLUMN "enviadoEn" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "notificaciones" ALTER COLUMN "enviadoEn" SET NOT NULL;
ALTER TABLE "notificaciones" ALTER COLUMN "estudianteId" SET NOT NULL;
COMMIT;
