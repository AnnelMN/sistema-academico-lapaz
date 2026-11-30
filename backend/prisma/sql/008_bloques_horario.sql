-- ════════════════════════════════════════════════════════════════════
-- 008 — Horario por períodos: bloques de clase y jornada por curso
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA; no borra ni modifica datos existentes):
--   1. materias_programadas.horario deja de ser obligatorio. La fila sigue siendo
--      la ASIGNACIÓN ACADÉMICA (materia + docente + curso + gestión) a la que se
--      enlazan notas, casillas y asistencia; sus horas de clase pasan a la tabla
--      bloques_horario. El texto antiguo ("Lunes-07:30") se conserva como historial.
--   2. bloques_horario: un bloque = día + período inicial (1–8) + cantidad (1–4)
--      de períodos consecutivos de una asignación. No cruza el recreo
--      (períodos 1–4 | 5–8). Biología lunes 1.º–2.º es UN bloque, no dos clases.
--   3. jornadas_curso: por curso, gestión y día, si la jornada termina en el
--      7.º (12:40) o en el 8.º período (13:15).
--   4. Cierra las tablas nuevas a la API pública de Supabase (como 001).
--
-- Períodos: 1 08:00–08:40 · 2 08:40–09:20 · 3 09:20–10:00 · 4 10:00–10:40 ·
--           recreo 10:40–10:55 · 5 10:55–11:30 · 6 11:30–12:05 · 7 12:05–12:40 ·
--           8 12:40–13:15 (src/lib/periodos.js).
--
-- Reversible con 008_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/008_bloques_horario.sql --schema prisma/schema.prisma

BEGIN;

ALTER TABLE "materias_programadas" ALTER COLUMN "horario" DROP NOT NULL;

CREATE TABLE IF NOT EXISTS "bloques_horario" (
  "id"                  TEXT PRIMARY KEY,
  "materiaProgramadaId" TEXT NOT NULL REFERENCES "materias_programadas"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "dia"                 TEXT NOT NULL CHECK ("dia" IN ('Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes')),
  "periodoInicio"       INTEGER NOT NULL CHECK ("periodoInicio" BETWEEN 1 AND 8),
  "cantidad"            INTEGER NOT NULL CHECK ("cantidad" BETWEEN 1 AND 4),
  "creadoEn"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actualizadoEn"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Termina como máximo en el 8.º período y no cruza el recreo
  CONSTRAINT "bloques_horario_rango" CHECK ("periodoInicio" + "cantidad" - 1 <= 8),
  CONSTRAINT "bloques_horario_recreo" CHECK ("periodoInicio" >= 5 OR "periodoInicio" + "cantidad" - 1 <= 4)
);
CREATE INDEX IF NOT EXISTS "bloques_horario_materiaProgramadaId_idx" ON "bloques_horario"("materiaProgramadaId");
CREATE INDEX IF NOT EXISTS "bloques_horario_dia_idx" ON "bloques_horario"("dia");

CREATE TABLE IF NOT EXISTS "jornadas_curso" (
  "id"            TEXT PRIMARY KEY,
  "cursoId"       TEXT NOT NULL REFERENCES "cursos"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "gestion"       INTEGER NOT NULL,
  "dia"           TEXT NOT NULL CHECK ("dia" IN ('Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes')),
  "ultimoPeriodo" INTEGER NOT NULL CHECK ("ultimoPeriodo" IN (7, 8)),
  "actualizadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "jornadas_curso_cursoId_gestion_dia_key" UNIQUE ("cursoId", "gestion", "dia")
);

ALTER TABLE public."bloques_horario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."jornadas_curso"  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."bloques_horario" FROM anon, authenticated;
REVOKE ALL ON public."jornadas_curso"  FROM anon, authenticated;

COMMIT;
