-- Revierte 013. ATENCIÓN: borra fotos, género, teléfonos y preferencias de los perfiles.
-- El valor CUENTA del ENUM "TipoNotificacion" no se puede quitar sin recrear el tipo: se deja.
BEGIN;
ALTER TABLE "usuarios" DROP CONSTRAINT IF EXISTS "usuarios_genero_check";
ALTER TABLE "usuarios" DROP CONSTRAINT IF EXISTS "usuarios_foto_tamano_check";
ALTER TABLE "usuarios" DROP COLUMN IF EXISTS "genero", DROP COLUMN IF EXISTS "telefono",
  DROP COLUMN IF EXISTS "fotoPerfil", DROP COLUMN IF EXISTS "fotoActualizadaEn", DROP COLUMN IF EXISTS "preferencias";
ALTER TABLE "codigos_verificacion" DROP COLUMN IF EXISTS "proposito", DROP COLUMN IF EXISTS "dato";
COMMIT;
