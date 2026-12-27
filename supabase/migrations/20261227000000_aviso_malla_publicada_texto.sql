-- Nuevo texto del aviso al celular cuando se publica la malla del mes por primera vez
CREATE OR REPLACE FUNCTION public.tg_published_days_avisar()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_row public.published_schedule_days;
  v_meses TEXT[] := ARRAY['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
                          'septiembre','octubre','noviembre','diciembre'];
  v_mes TEXT;
  v_body TEXT;
BEGIN
  v_row := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  PERFORM public.mis_turnos_ping(v_row.worker_id);

  IF TG_OP = 'DELETE' THEN RETURN NULL; END IF;
  -- Solo cuando de verdad se le publicó algo nuevo (no al renombrar un turno)
  IF TG_OP = 'UPDATE' AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at
     AND NEW.changed_at IS NOT DISTINCT FROM OLD.changed_at THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE worker_id = NEW.worker_id) THEN
    RETURN NULL;
  END IF;
  IF NOT public.mis_turnos_mes_visible(NEW.worker_id, NEW.month_key) THEN
    RETURN NULL;
  END IF;

  v_mes := v_meses[split_part(NEW.month_key, '-', 2)::INT];
  IF TG_OP = 'UPDATE' AND cardinality(COALESCE(NEW.changed_days, '{}')) > 0
     AND NEW.changed_at IS DISTINCT FROM OLD.changed_at THEN
    v_body := CASE WHEN cardinality(NEW.changed_days) = 1 THEN 'Cambió tu turno del '
                   ELSE 'Cambiaron tus turnos del ' END
              || public.push_dias_texto(NEW.month_key, NEW.changed_days)
              || '. Toca para verlo.';
  ELSIF TG_OP = 'INSERT' THEN
    v_body := '¡Ya puedes ver tus turnos de ' || v_mes || '! Toca aquí para revisarlos.';
  ELSE
    v_body := 'Se actualizó tu malla de ' || v_mes || '. Toca para verla.';
  END IF;

  INSERT INTO public.push_queue (worker_id, title, body)
  VALUES (NEW.worker_id, 'Mis turnos DyL', v_body);
  PERFORM public.push_despachar();
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_published_days_avisar() FROM PUBLIC, anon, authenticated;
