-- Revierte 017: borra las tablas de carga horaria (parámetros, carga curricular,
-- designaciones y excepciones). No toca materias, docentes, horarios, notas ni
-- asistencia. La regla de la auditoría se deja admitiendo CARGA_HORARIA para no
-- borrar el historial ya registrado (la auditoría nunca se borra).
--   npx prisma db execute --file prisma/sql/017_revertir.sql --schema prisma/schema.prisma
BEGIN;
DROP TABLE IF EXISTS "excepciones_carga";
DROP TABLE IF EXISTS "cargas_docentes";
DROP TABLE IF EXISTS "cargas_curriculares";
DROP TABLE IF EXISTS "parametros_carga";
COMMIT;
