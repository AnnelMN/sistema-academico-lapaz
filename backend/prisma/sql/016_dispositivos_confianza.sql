-- ════════════════════════════════════════════════════════════════════
-- 016 — Dispositivos de confianza («recordar este dispositivo 15 días»)
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA una tabla; las cuentas y datos existentes no cambian):
--   dispositivos_confianza: navegadores en los que un DIRECTOR, ADMINISTRATIVO o
--   PROFESOR eligió no volver a escribir el código de 6 dígitos durante 15 días.
--   Solo se guarda la HUELLA (sha256) del token del navegador, nunca el token.
--   tokenVersion: la del usuario al confiar; si después cambia (cambio de
--   contraseña o de rol, desactivación, «cerrar todas las sesiones»), el
--   dispositivo deja de valer.
-- RLS activo y sin permisos para la API pública (igual que el resto de tablas).
-- Reversible con 016_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/016_dispositivos_confianza.sql --schema prisma/schema.prisma
BEGIN;

CREATE TABLE IF NOT EXISTS "dispositivos_confianza" (
  "id"           TEXT NOT NULL,
  "usuarioId"    TEXT NOT NULL REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tokenHash"    TEXT NOT NULL,
  "nombre"       TEXT,
  "tokenVersion" INTEGER NOT NULL,
  "creadoEn"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ultimoUsoEn"  TIMESTAMP(3),
  "expiraEn"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "dispositivos_confianza_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "dispositivos_confianza_tokenHash_key" ON "dispositivos_confianza"("tokenHash");
CREATE INDEX IF NOT EXISTS "dispositivos_confianza_usuarioId_idx" ON "dispositivos_confianza"("usuarioId");

ALTER TABLE public."dispositivos_confianza" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."dispositivos_confianza" FROM anon, authenticated;

COMMIT;
