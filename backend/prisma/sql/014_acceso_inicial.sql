-- ════════════════════════════════════════════════════════════════════
-- 014 — Invitaciones y contraseñas temporales (primer inicio de sesión)
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA; las cuentas existentes no cambian):
--   usuarios.debeCambiarPassword: la cuenta tiene una contraseña temporal y debe
--     crear una personal en su primer inicio de sesión.
--   usuarios.passwordTemporalExpira: vencimiento de esa contraseña temporal.
--   Las invitaciones usan codigos_verificacion (proposito = 'INVITACION', solo el
--   hash del enlace; vencen y son de un solo uso).
-- Reversible con 014_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/014_acceso_inicial.sql --schema prisma/schema.prisma
BEGIN;
ALTER TABLE "usuarios"
  ADD COLUMN IF NOT EXISTS "debeCambiarPassword"   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "passwordTemporalExpira" TIMESTAMP(3);
COMMIT;
