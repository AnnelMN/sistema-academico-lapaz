-- Revierte 019: la jornada vuelve a admitir solo 7 u 8 períodos.
-- Si alguna jornada quedó en 6, este script FALLA sin cambiar nada (transacción):
-- primero cámbiala a 7 u 8 desde Horarios. No borra datos.
--   npx prisma db execute --file prisma/sql/019_revertir.sql --schema prisma/schema.prisma
BEGIN;
ALTER TABLE "jornadas_curso" DROP CONSTRAINT IF EXISTS "jornadas_curso_ultimoPeriodo_check";
ALTER TABLE "jornadas_curso"
  ADD CONSTRAINT "jornadas_curso_ultimoPeriodo_check" CHECK ("ultimoPeriodo" IN (7, 8));
COMMIT;
