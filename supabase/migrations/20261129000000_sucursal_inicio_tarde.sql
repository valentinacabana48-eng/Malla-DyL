-- Desde qué hora (0–23) un turno cuenta como de tarde en la sucursal.
-- Sin valor, la app usa el horario de siempre.
ALTER TABLE public.sucursales ADD COLUMN IF NOT EXISTS inicio_tarde SMALLINT
  CHECK (inicio_tarde IS NULL OR (inicio_tarde >= 0 AND inicio_tarde <= 23));
