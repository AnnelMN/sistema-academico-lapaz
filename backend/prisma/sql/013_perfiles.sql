-- ════════════════════════════════════════════════════════════════════
-- 013 — Perfiles de usuario (los 4 roles)
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA; no borra ni modifica datos existentes):
--   usuarios: foto de perfil (JPEG reducido, sin metadatos), género opcional,
--   teléfono opcional y preferencias de notificaciones (avisos de seguridad).
--   codigos_verificacion: propósito del código (LOGIN, CAMBIO_CORREO…) y un dato
--   CIFRADO asociado (el correo nuevo mientras se verifica).
--   Tipo de notificación CUENTA: correos al propio usuario (código para verificar
--   el correo nuevo y avisos de seguridad).
-- Reversible con 013_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/013_perfiles.sql --schema prisma/schema.prisma

ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'CUENTA';

BEGIN;
ALTER TABLE "usuarios"
  ADD COLUMN IF NOT EXISTS "genero"            TEXT,
  ADD COLUMN IF NOT EXISTS "telefono"          TEXT,
  ADD COLUMN IF NOT EXISTS "fotoPerfil"        BYTEA,
  ADD COLUMN IF NOT EXISTS "fotoActualizadaEn" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "preferencias"      JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "usuarios" DROP CONSTRAINT IF EXISTS "usuarios_genero_check";
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_genero_check"
  CHECK ("genero" IS NULL OR "genero" IN ('FEMENINO', 'MASCULINO', 'OTRO', 'PREFIERO_NO_DECIR'));
ALTER TABLE "usuarios" DROP CONSTRAINT IF EXISTS "usuarios_foto_tamano_check";
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_foto_tamano_check"
  CHECK ("fotoPerfil" IS NULL OR octet_length("fotoPerfil") <= 262144);

ALTER TABLE "codigos_verificacion"
  ADD COLUMN IF NOT EXISTS "proposito" TEXT NOT NULL DEFAULT 'LOGIN',
  ADD COLUMN IF NOT EXISTS "dato"      TEXT;
COMMIT;
