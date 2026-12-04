-- Revierte 016: borra la tabla de dispositivos de confianza (todos vuelven a
-- pedir el código de 6 dígitos en cada inicio de sesión). No toca otras tablas.
--   npx prisma db execute --file prisma/sql/016_revertir.sql --schema prisma/schema.prisma
BEGIN;
DROP TABLE IF EXISTS "dispositivos_confianza";
COMMIT;
