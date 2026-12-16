-- ─── Propuestas de malla ────────────────────────────────────────────────────────
-- Cómo usarlo:
--   1. Entra a supabase.com y abre el proyecto «Dyl Mallas».
--   2. Toca «SQL Editor» y luego «New query».
--   3. Pega TODO este archivo y toca «Run».
--   4. Debe decir «Success. No rows returned».
--
-- Qué hace:
--   • En Malla → Asignar → «Propuestas» se puede guardar la malla del mes como una
--     propuesta con nombre (Propuesta 1, Propuesta 2…) para comparar y elegir una.
--   • Una propuesta guardada se puede volver a abrir en la malla para verla, imprimirla
--     o seguir cambiándola. La que aprueben se abre y queda como la malla del mes.
--   • Las trabajadoras no ven nada de esto: en Mis turnos solo aparece lo que se publica.
--   • Solo ve y usa las propuestas quien puede editar la malla de esa sucursal.
-- Se puede volver a ejecutar sin error.

CREATE TABLE IF NOT EXISTS public.malla_propuestas (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  month_key   text        NOT NULL,
  sucursal    text        NOT NULL,
  nombre      text        NOT NULL,
  -- { "<worker_id>": { "days": [31 turnos], "special": { "0": "DESCANSO", … } } }
  datos       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  creado_por  uuid        DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS malla_propuestas_mes_idx
  ON public.malla_propuestas (month_key, sucursal);

ALTER TABLE public.malla_propuestas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS malla_propuestas_read ON public.malla_propuestas;
CREATE POLICY malla_propuestas_read ON public.malla_propuestas FOR SELECT TO authenticated
  USING (public.has_perm('malla_editar') AND public.in_my_sucursales(sucursal));

DROP POLICY IF EXISTS malla_propuestas_insert ON public.malla_propuestas;
CREATE POLICY malla_propuestas_insert ON public.malla_propuestas FOR INSERT TO authenticated
  WITH CHECK (public.has_perm('malla_editar') AND public.in_my_sucursales(sucursal));

DROP POLICY IF EXISTS malla_propuestas_update ON public.malla_propuestas;
CREATE POLICY malla_propuestas_update ON public.malla_propuestas FOR UPDATE TO authenticated
  USING (public.has_perm('malla_editar') AND public.in_my_sucursales(sucursal))
  WITH CHECK (public.has_perm('malla_editar') AND public.in_my_sucursales(sucursal));

DROP POLICY IF EXISTS malla_propuestas_delete ON public.malla_propuestas;
CREATE POLICY malla_propuestas_delete ON public.malla_propuestas FOR DELETE TO authenticated
  USING (public.has_perm('malla_editar') AND public.in_my_sucursales(sucursal));

-- Abre una propuesta en la malla: deja los turnos y días especiales de esas personas
-- en ese mes tal como están en la propuesta. Corre con los permisos de quien la usa,
-- así que solo cambia a quienes esa cuenta puede editar. Devuelve cuántas personas cambió.
CREATE OR REPLACE FUNCTION public.abrir_propuesta_malla(p_id uuid)
RETURNS INT
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
  v_prop public.malla_propuestas%ROWTYPE;
  v_wid  TEXT;
  v_val  JSONB;
  v_days JSONB;
  v_n    INT := 0;
BEGIN
  SELECT * INTO v_prop FROM public.malla_propuestas WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la propuesta';
  END IF;

  FOR v_wid, v_val IN SELECT key, value FROM jsonb_each(v_prop.datos) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.workers w WHERE w.id = v_wid) THEN CONTINUE; END IF;
    IF NOT public.can_edit_worker(v_wid) THEN CONTINUE; END IF;

    v_days := v_val->'days';
    IF v_days IS NULL OR jsonb_typeof(v_days) <> 'array' THEN v_days := '[]'::jsonb; END IF;
    WHILE jsonb_array_length(v_days) < 31 LOOP v_days := v_days || 'null'::jsonb; END LOOP;

    INSERT INTO public.schedule_data (month_key, worker_id, days, updated_at)
    VALUES (v_prop.month_key, v_wid, v_days, now())
    ON CONFLICT (month_key, worker_id)
      DO UPDATE SET days = EXCLUDED.days, updated_at = now();

    INSERT INTO public.special_days_v2 (month_key, worker_id, days, updated_at)
    VALUES (v_prop.month_key, v_wid,
            CASE WHEN jsonb_typeof(v_val->'special') = 'object' THEN v_val->'special'
                 ELSE '{}'::jsonb END,
            now())
    ON CONFLICT (month_key, worker_id)
      DO UPDATE SET days = EXCLUDED.days, updated_at = now();

    v_n := v_n + 1;
  END LOOP;

  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.abrir_propuesta_malla(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abrir_propuesta_malla(uuid) TO authenticated;
