'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Send,
  X,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  EyeOff,
  Plus,
  Trash2,
  Users,
  Briefcase,
  Search,
  CalendarClock,
  BadgeCheck,
} from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { useAppContext, getDaysInMonth, monthLabelToKey } from '@/context/AppContext';
import {
  changedDays,
  dayText,
  effectiveMonthDays,
  misTurnosUrl,
  whatsappLink,
  type PublishedMonth,
} from '@/lib/misTurnos';
import { checkMalla } from '@/lib/mallaCheck';
import MultiSelect from '@/components/ui/MultiSelect';
import { useCargoOptions } from '@/hooks/useCargoOptions';
import { seVeEnMes, useMesSinPublicar } from '@/hooks/useMesSinPublicar';

/** Hoy en Chile, "YYYY-MM-DD" */
function hoyChile(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
}

/** "2026-11-25" → "25 de noviembre" */
function fechaLarga(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long' }).format(
    new Date(y, m - 1, d)
  );
}

// Sin tildes ni mayúsculas, para buscar por nombre
const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Tramo de días ocultos de una trabajadora: [desde, hasta], días desde 1, ambos incluidos,
 * y opcionalmente desde qué día ve su malla ("YYYY-MM-DD"; si no, la fecha de la malla).
 * Si cubre el mes completo, a esa trabajadora no se le publica el mes.
 */
export type Oculto = [number, number, string?];

/** Deja vacíos los días ocultos (lo mismo que hace publish_schedule) */
function ocultar(days: PublishedMonth, o: Oculto | undefined): PublishedMonth {
  if (!o) return days;
  return days.map((d, i) => (i + 1 >= o[0] && i + 1 <= o[1] ? null : d));
}

export interface PendingChange {
  workerId: string;
  name: string;
  kind: 'nueva' | 'cambio' | 'sale';
  days: number[];
}

/**
 * Estado de la publicación de una sucursal y mes: cuándo se publicó, la copia publicada y
 * los cambios hechos después. Se lee al abrir la Malla y al publicar (sin conexión en vivo).
 */
export function usePublishState(
  monthLabel: string,
  sucursal: string | null,
  /** Áreas y cargos elegidos en la malla: solo se publica a esas ([] = todas / todos) */
  areas: string[] = [],
  cargos: string[] = []
) {
  const { workers, scheduleData, specialDays, shifts } = useAppContext();
  const monthKey = monthLabelToKey(monthLabel);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  // Desde qué día lo ven las trabajadoras ("YYYY-MM-DD"); null = regla de siempre
  const [visibleDesde, setVisibleDesde] = useState<string | null>(null);
  // Definitiva: desde ahí, los cambios que se publiquen llevan el aviso «Cambió»
  const [definitiva, setDefinitiva] = useState(false);
  const [snapshots, setSnapshots] = useState<Record<string, PublishedMonth>>({});
  const [ocultos, setOcultos] = useState<Record<string, Oculto>>({});
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    if (!sucursal) {
      setPublishedAt(null);
      setVisibleDesde(null);
      setDefinitiva(false);
      setSnapshots({});
      setOcultos({});
      setLoaded(false);
      return;
    }
    const supabase = getSupabase();
    try {
      const [{ data: pub, error }, rows] = await Promise.all([
        supabase
          .from('published_schedules')
          .select('*')
          .eq('month_key', monthKey)
          .eq('sucursal', sucursal)
          .maybeSingle(),
        fetchAll((from, to) =>
          supabase
            .from('published_schedule_days')
            .select('worker_id, days')
            .eq('month_key', monthKey)
            .eq('sucursal', sucursal)
            .order('worker_id')
            .range(from, to)
        ),
      ]);
      if (error) throw error;
      // Si la tabla todavía no existe, se publica sin días ocultos
      const { data: oc, error: ocError } = await supabase
        .from('publish_ocultos')
        .select('*')
        .eq('month_key', monthKey);
      if (ocError) console.warn('No se pudieron leer los días ocultos:', ocError.message);
      const ocMap: Record<string, Oculto> = {};
      (oc || []).forEach((r) => {
        const desde = r.visible_desde as string | null | undefined;
        ocMap[r.worker_id as string] = desde
          ? [r.desde_dia as number, r.hasta_dia as number, desde]
          : [r.desde_dia as number, r.hasta_dia as number];
      });
      setOcultos(ocMap);
      setPublishedAt((pub?.published_at as string | undefined) ?? null);
      setVisibleDesde((pub?.visible_desde as string | null | undefined) ?? null);
      setDefinitiva(pub?.definitiva === true);
      const snap: Record<string, PublishedMonth> = {};
      rows.forEach((r) => {
        snap[r.worker_id as string] = (r.days as PublishedMonth) || [];
      });
      setSnapshots(snap);
      setLoaded(true);
    } catch (err) {
      console.error('Error al leer la malla publicada:', err);
      setLoaded(false);
    }
  }, [monthKey, sucursal]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Solo las que esta cuenta ve en ese mes: las de cargos sin «Borrador» no se publican
  // desde aquí (la base de datos tampoco las toca), así que no se cuentan
  const sinPublicar = useMesSinPublicar(monthKey);
  const todasSucursal = useMemo(
    () => workers.filter((w) => w.sucursal === sucursal && w.estado === 'Activo'),
    [workers, sucursal]
  );
  const filtrado = areas.length > 0 || cargos.length > 0;
  const enFiltro = useCallback(
    (w: { area: string; cargo: string }) =>
      (areas.length === 0 || areas.includes(w.area)) &&
      (cargos.length === 0 || cargos.includes(w.cargo)),
    [areas, cargos]
  );
  const sucursalWorkers = useMemo(
    () => todasSucursal.filter((w) => seVeEnMes(sinPublicar, w) && enFiltro(w)),
    [todasSucursal, sinPublicar, enFiltro]
  );

  const current = useMemo(() => {
    const n = getDaysInMonth(monthLabel);
    const out: Record<string, PublishedMonth> = {};
    sucursalWorkers.forEach((w) => {
      out[w.id] = effectiveMonthDays(
        scheduleData[monthKey]?.[w.id],
        specialDays[monthKey]?.[w.id],
        shifts,
        n
      );
    });
    return out;
  }, [sucursalWorkers, scheduleData, specialDays, shifts, monthKey, monthLabel]);

  const pending = useMemo<PendingChange[]>(() => {
    if (!loaded || !publishedAt) return [];
    const list: PendingChange[] = [];
    const n = getDaysInMonth(monthLabel);
    sucursalWorkers.forEach((w) => {
      const snap = snapshots[w.id];
      const o = ocultos[w.id];
      if (o && o[0] <= 1 && o[1] >= n) {
        // Oculta todo el mes: no se le publica
        if (snap) list.push({ workerId: w.id, name: w.name, kind: 'sale', days: [] });
        return;
      }
      if (!snap) {
        list.push({ workerId: w.id, name: w.name, kind: 'nueva', days: [] });
        return;
      }
      const days = changedDays(ocultar(current[w.id], o), snap);
      if (days.length > 0) list.push({ workerId: w.id, name: w.name, kind: 'cambio', days });
    });
    const activeIds = new Set(todasSucursal.map((w) => w.id));
    Object.keys(snapshots).forEach((id) => {
      if (!activeIds.has(id)) {
        const w = workers.find((x) => x.id === id);
        // Con un área o cargo elegido, solo las que eran de ese filtro
        if (filtrado && (!w || !enFiltro(w))) return;
        const name = w?.name ?? 'Trabajadora';
        list.push({ workerId: id, name, kind: 'sale', days: [] });
      }
    });
    return list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [
    loaded,
    publishedAt,
    sucursalWorkers,
    todasSucursal,
    snapshots,
    ocultos,
    current,
    workers,
    monthLabel,
    filtrado,
    enFiltro,
  ]);

  return {
    monthKey,
    sucursal,
    filtrado,
    /** "Cajas" o "Cajas · Cajera": lo que se publica cuando hay filtro */
    filtroTexto: [...areas, ...cargos].join(' · '),
    loaded,
    publishedAt,
    visibleDesde,
    definitiva,
    snapshots,
    ocultos,
    current,
    pending,
    sucursalWorkers,
    refresh,
  };
}

export type PublishState = ReturnType<typeof usePublishState>;

function formatFecha(iso: string): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

function listDays(days: number[]): string {
  const nums = days.map((d) => String(d + 1));
  if (nums.length === 1) return `día ${nums[0]}`;
  return `días ${nums.slice(0, -1).join(', ')} y ${nums[nums.length - 1]}`;
}

interface PublishResult {
  firstTime: boolean;
  changedNames: string[];
  /** Nombres de quienes recibieron un cambio o entraron nuevas en esta publicación */
  publicadas: string[];
  /** Había cambios, pero entraron sin aviso porque la malla todavía no era definitiva */
  sinAviso: boolean;
  /** Fecha desde la que la ven, si es más adelante que hoy */
  programada: string | null;
}

export function PublishModal({
  state,
  monthLabel,
  onClose,
  areas = [],
  sucursales,
  onSucursalChange,
  publicadasAhora,
  onPublished,
}: {
  state: PublishState;
  monthLabel: string;
  onClose: () => void;
  /** Áreas elegidas en la malla: los avisos muestran solo esas ([] = todas) */
  areas?: string[];
  /** Varias sucursales elegidas en la malla: se cambia entre ellas para publicar cada una */
  sucursales?: string[];
  onSucursalChange?: (s: string) => void;
  /** Sucursales ya publicadas desde que se abrió la ventana (llevan ✓) */
  publicadasAhora?: Set<string>;
  onPublished?: (s: string) => void;
}) {
  const { getAllNonWorkingTypes } = useAppContext();
  const { sucursal, monthKey, publishedAt, pending, snapshots, current, sucursalWorkers } = state;
  const nDias = getDaysInMonth(monthLabel);
  // Días ocultos que se van a publicar (se editan aquí antes de publicar). El mes completo
  // oculto = a esa trabajadora no se le publica (es lo que hace desmarcarla en la lista).
  const [ocultos, setOcultos] = useState<Record<string, Oculto>>(state.ocultos);
  useEffect(() => setOcultos(state.ocultos), [state.ocultos]);
  const [nuevoOculto, setNuevoOculto] = useState('');
  const isMesCompleto = (o: Oculto | undefined) => !!o && o[0] <= 1 && o[1] >= nDias;
  const seleccionadas = sucursalWorkers.filter((w) => !isMesCompleto(ocultos[w.id]));

  // Filtros de la lista de a quién se le publica
  const [filtroAreas, setFiltroAreas] = useState<string[]>([]);
  const [filtroCargos, setFiltroCargos] = useState<string[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const cargoOptions = useCargoOptions(filtroAreas, filtroCargos, setFiltroCargos);
  const areaOptions = useMemo(
    () => [...new Set(sucursalWorkers.map((w) => w.area).filter(Boolean))].sort(),
    [sucursalWorkers]
  );
  const listaFiltrada = useMemo(() => {
    const q = normalizar(busqueda);
    return sucursalWorkers
      .filter(
        (w) =>
          (filtroAreas.length === 0 || filtroAreas.includes(w.area)) &&
          (filtroCargos.length === 0 || filtroCargos.includes(w.cargo)) &&
          (!q || normalizar(w.name).includes(q))
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [sucursalWorkers, filtroAreas, filtroCargos, busqueda]);

  const marcar = (ids: string[], publicar: boolean) =>
    setOcultos((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        if (publicar) {
          if (isMesCompleto(next[id])) delete next[id];
        } else {
          next[id] = [1, nDias];
        }
      });
      return next;
    });

  // Desde qué día la ven las trabajadoras
  const hoy = hoyChile();
  const [visibleDesde, setVisibleDesde] = useState(state.visibleDesde ?? hoy);
  useEffect(() => setVisibleDesde(state.visibleDesde ?? hoyChile()), [state.visibleDesde]);
  const programada = visibleDesde > hoy;
  const [definitiva, setDefinitiva] = useState(state.definitiva);
  useEffect(() => setDefinitiva(state.definitiva), [state.definitiva]);
  const [publishing, setPublishing] = useState(false);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [withoutPin, setWithoutPin] = useState<string[] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  // Cambios pendientes que se publican ahora. Los que se desmarcan quedan pendientes y
  // esas trabajadoras siguen viendo lo que ya tenían publicado.
  const [elegidos, setElegidos] = useState<Set<string>>(
    () => new Set(pending.map((p) => p.workerId))
  );
  useEffect(() => setElegidos(new Set(pending.map((p) => p.workerId))), [pending]);
  const toggleElegido = (id: string) =>
    setElegidos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const pendientesElegidos = pending.filter((p) => elegidos.has(p.workerId));
  // A quién se le cambió la visibilidad aquí (días ocultos o desmarcada): también se publica
  const ocultosCambiados = useMemo(() => {
    const ids = new Set([...Object.keys(ocultos), ...Object.keys(state.ocultos)]);
    return [...ids].filter(
      (id) => JSON.stringify(ocultos[id] ?? null) !== JSON.stringify(state.ocultos[id] ?? null)
    );
  }, [ocultos, state.ocultos]);
  // Solo a estas se les publica. null = a todas (la primera vez). Con un área o cargo
  // elegido en la malla, la primera vez se publica solo a las de ese filtro.
  const soloIds: string[] | null = !publishedAt
    ? state.filtrado
      ? sucursalWorkers.map((w) => w.id)
      : null
    : [...new Set([...pendientesElegidos.map((p) => p.workerId), ...ocultosCambiados])];
  const todosElegidos = pendientesElegidos.length === pending.length;
  const extraTypes = getAllNonWorkingTypes();

  // Días sin turno, para avisar antes de publicar (las horas sin nadie no se muestran:
  // el horario cambia según el día, p. ej. los domingos se abre más tarde)
  // Solo de las áreas elegidas en la malla (p. ej. Cajas), salvo que pida ver todas
  const [avisosTodas, setAvisosTodas] = useState(false);
  const areasAviso = useMemo(() => (avisosTodas ? [] : areas), [avisosTodas, areas]);
  const check = useMemo(() => {
    const all = checkMalla(sucursalWorkers, current, nDias, ocultos);
    if (areasAviso.length === 0) return all;
    const delArea = sucursalWorkers.filter((w) => areasAviso.includes(w.area));
    const nombres = new Set(delArea.map((w) => w.name));
    return { ...all, emptyDays: all.emptyDays.filter((e) => nombres.has(e.name)) };
  }, [sucursalWorkers, areasAviso, current, nDias, ocultos]);

  // Quiénes todavía no tienen clave para entrar a Mis turnos
  useEffect(() => {
    const ids = sucursalWorkers.map((w) => w.id);
    if (ids.length === 0) {
      setWithoutPin([]);
      return;
    }
    getSupabase()
      .rpc('worker_pin_status', { p_worker_ids: ids })
      .then(({ data, error }) => {
        if (error) {
          console.error('Error al revisar las claves:', error);
          return;
        }
        const conClave = new Set(
          ((data as { r_worker_id: string }[]) || []).map((r) => r.r_worker_id)
        );
        setWithoutPin(sucursalWorkers.filter((w) => !conClave.has(w.id)).map((w) => w.name));
      });
  }, [sucursalWorkers]);

  const handlePublish = async () => {
    if (!sucursal) return;
    setPublishing(true);
    const firstTime = !publishedAt;
    const supabase = getSupabase();
    let { data, error } = await supabase.rpc('publish_schedule', {
      p_month_key: monthKey,
      p_sucursal: sucursal,
      p_ocultos: ocultos,
      p_visible_desde: visibleDesde || hoy,
      p_definitiva: definitiva,
      p_solo: soloIds,
    });
    // Si en la base todavía no está "publicar solo los elegidos" (falta el SQL), se publica a
    // todas como antes, pero solo si no se dejó ningún cambio fuera
    if (error?.code === 'PGRST202' && todosElegidos && !state.filtrado) {
      ({ data, error } = await supabase.rpc('publish_schedule', {
        p_month_key: monthKey,
        p_sucursal: sucursal,
        p_ocultos: ocultos,
        p_visible_desde: visibleDesde || hoy,
        p_definitiva: definitiva,
      }));
    }
    // Si en la base todavía no está "Definitiva" (falta el SQL), se publica como antes
    if (error?.code === 'PGRST202' && todosElegidos && !state.filtrado) {
      ({ data, error } = await supabase.rpc('publish_schedule', {
        p_month_key: monthKey,
        p_sucursal: sucursal,
        p_ocultos: ocultos,
        p_visible_desde: visibleDesde || hoy,
      }));
    }
    // Si en la base todavía no está la fecha de visibilidad (falta el SQL), se publica sin ella
    if (error?.code === 'PGRST202' && todosElegidos && !state.filtrado && !programada) {
      ({ data, error } = await supabase.rpc('publish_schedule', {
        p_month_key: monthKey,
        p_sucursal: sucursal,
        p_ocultos: ocultos,
      }));
    }
    setPublishing(false);
    if (error) {
      console.error('Error al publicar:', error);
      toast.error(
        error.code === 'PGRST202'
          ? !todosElegidos
            ? 'Para publicar solo algunos cambios falta actualizar la base de datos. Marca todos los cambios o pide que la actualicen.'
            : state.filtrado
              ? 'Para publicar solo un área o cargo falta actualizar la base de datos. Quita el filtro o pide que la actualicen.'
              : 'Para publicar con fecha falta actualizar la base de datos. Publica "Desde hoy" o pide que la actualicen.'
          : 'No se pudo publicar la malla. Revisa tu conexión e intenta de nuevo.'
      );
      return;
    }
    const rows = (data as { r_worker_id: string; r_changed: number; r_is_new: boolean }[]) || [];
    const changedIds = new Set(rows.filter((r) => r.r_changed > 0).map((r) => r.r_worker_id));
    const changedNames = sucursalWorkers.filter((w) => changedIds.has(w.id)).map((w) => w.name);
    // Para el WhatsApp: solo a quienes se les publicó un cambio o entraron nuevas
    const publicadas = pendientesElegidos.filter((p) => p.kind !== 'sale').map((p) => p.name);
    setResult({
      firstTime,
      changedNames,
      publicadas,
      sinAviso:
        !firstTime && !state.definitiva && pendientesElegidos.some((p) => p.kind === 'cambio'),
      programada: programada ? visibleDesde : null,
    });
    toast.success(`Malla de ${sucursal} publicada`);
    if (sucursal) onPublished?.(sucursal);
    await state.refresh();
  };

  const desdeTexto = result?.programada ? ` desde el ${fechaLarga(result.programada)}` : '';
  const whatsappText = result
    ? result.firstTime || result.publicadas.length === 0
      ? `Hola equipo, la malla de ${monthLabel} de ${sucursal} ${result.programada ? `se podrá ver${desdeTexto}` : 'ya está publicada'}. Revísala en ${misTurnosUrl()} con tu RUT y tu clave. Ahí mismo puedes tocar «Instalar» para dejarla como app en tu celular.`
      : `Hola, se actualizó la malla de ${monthLabel} de ${sucursal}${result.programada ? ` (se podrá ver${desdeTexto})` : ''}. Cambió la de: ${result.publicadas.join(', ')}. Revísala en ${misTurnosUrl()}.`
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-title"
        className="bg-card w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-border shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-border">
          <div>
            <h2 id="publish-title" className="text-base font-bold text-foreground">
              Publicar malla para Mis turnos
            </h2>
            <p className="text-sm text-muted-foreground">
              {sucursal} · {monthLabel}
            </p>
            {state.filtrado && (
              <p className="text-xs font-semibold text-indigo-700 mt-1">
                Solo se publica: {state.filtroTexto}
              </p>
            )}
            {sucursales && sucursales.length > 1 && (
              <div className="flex flex-wrap gap-1.5 mt-2" role="tablist" aria-label="Sucursal">
                {sucursales.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="tab"
                    aria-selected={s === sucursal}
                    disabled={publishing}
                    onClick={() => {
                      setResult(null);
                      onSucursalChange?.(s);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      s === sucursal
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-card text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {publicadasAhora?.has(s) && (
                      <CheckCircle2
                        size={13}
                        aria-label="Publicada"
                        className={`inline -mt-0.5 mr-1 ${s === sucursal ? 'text-white' : 'text-green-600'}`}
                      />
                    )}
                    {s}
                  </button>
                ))}
              </div>
            )}
            {sucursales && sucursales.length > 1 && (
              <p className="text-xs text-muted-foreground mt-1.5">
                Publicadas ahora: {sucursales.filter((s) => publicadasAhora?.has(s)).length} de{' '}
                {sucursales.length}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-11 h-11 -mr-2 -mt-1 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4 flex flex-col gap-4 text-sm">
          {result ? (
            <>
              <div className="flex items-start gap-2 bg-green-50 border border-green-200 text-green-800 rounded-xl px-3 py-2.5">
                <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                <span>
                  Listo, la malla quedó publicada
                  {result.programada
                    ? `. Las trabajadoras la verán desde el ${fechaLarga(result.programada)}.`
                    : '.'}
                  {!result.firstTime &&
                    (result.sinAviso
                      ? ' Como todavía no era definitiva, los cambios entraron sin el aviso «Cambió».'
                      : result.changedNames.length === 0
                        ? ' Nadie tuvo cambios de turno.'
                        : ` ${result.changedNames.length} trabajadora(s) verán el aviso de que su malla cambió.`)}
                </span>
              </div>
              <a
                href={whatsappLink(whatsappText)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 h-12 rounded-xl bg-green-600 text-white font-bold hover:bg-green-700"
              >
                <Send size={16} />
                Avisar por WhatsApp
              </a>
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
                «{whatsappText}»
              </p>
            </>
          ) : (
            <>
              {!state.loaded ? (
                <p className="text-muted-foreground">Revisando lo publicado…</p>
              ) : !publishedAt ? (
                <p className="text-foreground">
                  Esta malla todavía no está publicada. Elige abajo a quiénes se les publica y desde
                  qué día la ven en Mis turnos.
                </p>
              ) : pending.length === 0 ? (
                <div className="flex items-start gap-2 text-green-800">
                  <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                  <span>
                    Publicada el {formatFecha(publishedAt)}.
                    {state.visibleDesde && state.visibleDesde > hoy
                      ? ` Se verá desde el ${fechaLarga(state.visibleDesde)}.`
                      : ''}{' '}
                    No hay cambios sin publicar.
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="flex items-start gap-2 text-amber-800">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                    <span>
                      Publicada el {formatFecha(publishedAt)}. Hay cambios sin publicar para{' '}
                      {pending.length} trabajadora(s).
                      {state.definitiva
                        ? ' Es definitiva, así que verán el aviso «Cambió» en esos días.'
                        : ' Todavía no es definitiva, así que se corrige sin el aviso «Cambió».'}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Solo se les publica a las que marques. Las demás siguen viendo lo que ya tenían
                    y sus cambios quedan pendientes para después.
                  </p>
                  <ul className="border border-border rounded-xl divide-y divide-border max-h-72 overflow-y-auto">
                    {pending.map((p) => (
                      <li key={p.workerId}>
                        <div className="flex items-center">
                          <label className="pl-3 pr-1 min-h-[44px] flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={elegidos.has(p.workerId)}
                              onChange={() => toggleElegido(p.workerId)}
                              aria-label={`Publicar el cambio de ${p.name}`}
                              className="w-4 h-4 accent-blue-700"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setExpanded(expanded === p.workerId ? null : p.workerId)}
                            disabled={p.kind !== 'cambio'}
                            aria-expanded={expanded === p.workerId}
                            className="flex-1 min-w-0 text-left pl-2 pr-3 py-2.5 flex items-center justify-between gap-2 min-h-[44px]"
                          >
                            <span
                              className={`font-semibold truncate shrink-0 max-w-[65%] ${elegidos.has(p.workerId) ? 'text-foreground' : 'text-muted-foreground'}`}
                            >
                              {p.name}
                            </span>
                            <span className="text-xs text-muted-foreground truncate min-w-0 text-right">
                              {p.kind === 'nueva'
                                ? 'Nueva en la malla'
                                : p.kind === 'sale'
                                  ? 'Ya no está en la sucursal'
                                  : p.days.length > 6
                                    ? `${p.days.length} días`
                                    : listDays(p.days)}
                            </span>
                          </button>
                        </div>
                        {expanded === p.workerId && p.kind === 'cambio' && (
                          <ul className="px-3 pb-2.5 flex flex-col gap-1 text-xs">
                            {p.days.map((d) => (
                              <li key={d} className="text-muted-foreground">
                                <span className="font-semibold text-foreground">Día {d + 1}:</span>{' '}
                                {dayText(snapshots[p.workerId]?.[d], extraTypes)} →{' '}
                                <span className="font-semibold text-foreground">
                                  {dayText(current[p.workerId]?.[d], extraTypes)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {check.emptyDays.length > 0 && (
                <div className="flex flex-col gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2.5">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                    <span>
                      Revisa esto antes de publicar
                      {areasAviso.length > 0 && ` (${areasAviso.join(', ')})`}
                    </span>
                  </div>
                  {check.emptyDays.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <p className="text-xs font-semibold uppercase tracking-wide">
                        Días sin turno
                      </p>
                      <ul className="flex flex-col gap-0.5 text-xs">
                        {check.emptyDays.slice(0, 8).map((e) => (
                          <li key={e.name}>
                            <b>{e.name}</b>:{' '}
                            {e.days.length > 10 ? `${e.days.length} días vacíos` : listDays(e.days)}
                          </li>
                        ))}
                        {check.emptyDays.length > 8 && (
                          <li>y {check.emptyDays.length - 8} trabajadoras más</li>
                        )}
                      </ul>
                    </div>
                  )}
                  <p className="text-xs">Puedes publicar igual y corregirlo después.</p>
                  {areas.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAvisosTodas((v) => !v)}
                      className="self-start text-xs font-semibold underline min-h-[32px]"
                    >
                      {avisosTodas ? `Ver solo ${areas.join(', ')}` : 'Ver todas las áreas'}
                    </button>
                  )}
                </div>
              )}

              {/* ── A quién se le publica ── */}
              <div className="flex flex-col gap-2 border border-border rounded-xl px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">¿A quién se le publica?</span>
                  <span className="text-xs text-muted-foreground">
                    {seleccionadas.length} de {sucursalWorkers.length}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  A las que desmarques no se les publica nada de este mes. Queda guardado para las
                  próximas publicaciones.
                </p>
                <div className="flex flex-wrap gap-2">
                  <MultiSelect
                    label="Área"
                    icon={Users}
                    options={areaOptions}
                    selected={filtroAreas}
                    onChange={setFiltroAreas}
                    allLabel="Todas"
                    className="flex flex-col gap-1 flex-1 min-w-[130px]"
                  />
                  <MultiSelect
                    label="Cargo"
                    icon={Briefcase}
                    options={cargoOptions}
                    selected={filtroCargos}
                    onChange={setFiltroCargos}
                    allLabel="Todos"
                    className="flex flex-col gap-1 flex-1 min-w-[130px]"
                  />
                </div>
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                  />
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Buscar por nombre…"
                    className="w-full h-10 pl-8 pr-3 rounded-lg border border-border bg-card text-sm"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      marcar(
                        listaFiltrada.map((w) => w.id),
                        true
                      )
                    }
                    className="flex-1 h-9 rounded-lg border border-border text-xs font-semibold hover:bg-muted"
                  >
                    {listaFiltrada.length === sucursalWorkers.length
                      ? 'Marcar todas'
                      : `Marcar las ${listaFiltrada.length} de la lista`}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      marcar(
                        listaFiltrada.map((w) => w.id),
                        false
                      )
                    }
                    className="flex-1 h-9 rounded-lg border border-border text-xs font-semibold hover:bg-muted"
                  >
                    {listaFiltrada.length === sucursalWorkers.length
                      ? 'Desmarcar todas'
                      : `Desmarcar las ${listaFiltrada.length} de la lista`}
                  </button>
                </div>
                <ul className="border border-border rounded-lg divide-y divide-border max-h-64 overflow-y-auto">
                  {listaFiltrada.length === 0 ? (
                    <li className="px-3 py-3 text-xs text-muted-foreground">
                      Nadie coincide con los filtros.
                    </li>
                  ) : (
                    listaFiltrada.map((w) => {
                      const publicar = !isMesCompleto(ocultos[w.id]);
                      return (
                        <li key={w.id}>
                          <label className="flex items-center gap-3 px-3 py-2 min-h-[44px] cursor-pointer hover:bg-muted/50">
                            <input
                              type="checkbox"
                              checked={publicar}
                              onChange={() => marcar([w.id], !publicar)}
                              className="w-4 h-4 accent-blue-700"
                            />
                            <span
                              className={`flex-1 min-w-0 truncate ${publicar ? 'text-foreground font-semibold' : 'text-muted-foreground line-through'}`}
                            >
                              {w.name}
                            </span>
                            {publicar && ocultos[w.id]?.[2] && (
                              <span className="text-xs text-amber-700 font-semibold shrink-0">
                                la ve desde el {fechaLarga(ocultos[w.id]![2]!)}
                              </span>
                            )}
                            <span className="text-xs text-muted-foreground shrink-0">
                              {w.cargo}
                            </span>
                          </label>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>

              {/* ── Ocultar algunos días ── */}
              <div className="flex flex-col gap-2 border border-border rounded-xl px-3 py-2.5">
                <div className="flex items-start gap-2 font-semibold text-foreground">
                  <EyeOff size={16} className="shrink-0 mt-0.5" />
                  <span>Ocultar días</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Esos días no se ven en Mis turnos (quedan en blanco). Si pones una fecha en «la ve
                  desde», esa trabajadora ve su malla recién ese día (por ejemplo, cuando empieza su
                  contrato nuevo). Queda guardado para las próximas publicaciones.
                </p>
                {Object.entries(ocultos)
                  .filter(([, o]) => !isMesCompleto(o))
                  .map(([id, o]) => ({ id, o, w: sucursalWorkers.find((x) => x.id === id) }))
                  .filter((x) => x.w)
                  .sort((a, b) => a.w!.name.localeCompare(b.w!.name, 'es'))
                  .map(({ id, o, w }) => {
                    // Al cambiar los días se mantiene la fecha propia (si tiene)
                    const set = (desde: number, hasta: number, fecha = o[2]) =>
                      setOcultos((prev) => ({
                        ...prev,
                        [id]: fecha ? [desde, hasta, fecha] : [desde, hasta],
                      }));
                    return (
                      <div key={id} className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-foreground min-w-[8rem] flex-1">
                          {w!.name}
                        </span>
                        <label className="flex items-center gap-1">
                          del
                          <select
                            value={o[0]}
                            onChange={(e) => {
                              const d = Number(e.target.value);
                              set(d, Math.max(d, o[1]));
                            }}
                            className="h-9 rounded-lg border border-border bg-card px-1"
                          >
                            {Array.from({ length: nDias }, (_, i) => (
                              <option key={i} value={i + 1}>
                                {i + 1}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-1">
                          al
                          <select
                            value={o[1]}
                            onChange={(e) => {
                              const d = Number(e.target.value);
                              set(Math.min(d, o[0]), d);
                            }}
                            className="h-9 rounded-lg border border-border bg-card px-1"
                          >
                            {Array.from({ length: nDias }, (_, i) => (
                              <option key={i} value={i + 1}>
                                {i + 1}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-1 basis-full sm:basis-auto">
                          la ve desde
                          <input
                            type="date"
                            value={o[2] ?? ''}
                            onChange={(e) => set(o[0], o[1], e.target.value || undefined)}
                            title="Vacío = desde la misma fecha que las demás"
                            className="h-9 rounded-lg border border-border bg-card px-1"
                          />
                          {!o[2] && <span className="text-muted-foreground">(como las demás)</span>}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setOcultos((prev) => {
                              const next = { ...prev };
                              delete next[id];
                              return next;
                            })
                          }
                          aria-label={`Quitar días ocultos de ${w!.name}`}
                          className="w-9 h-9 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                <div className="flex items-center gap-2">
                  <select
                    value={nuevoOculto}
                    onChange={(e) => setNuevoOculto(e.target.value)}
                    className="flex-1 h-9 rounded-lg border border-border bg-card px-2 text-xs"
                  >
                    <option value="">Elegir trabajadora…</option>
                    {seleccionadas
                      .filter((w) => !ocultos[w.id])
                      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!nuevoOculto}
                    onClick={() => {
                      setOcultos((prev) => ({ ...prev, [nuevoOculto]: [1, 1] }));
                      setNuevoOculto('');
                    }}
                    className="flex items-center gap-1 h-9 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted disabled:opacity-50"
                  >
                    <Plus size={14} />
                    Agregar
                  </button>
                </div>
              </div>

              {/* ── Desde cuándo la ven ── */}
              <div className="flex flex-col gap-2 border border-border rounded-xl px-3 py-2.5">
                <div className="flex items-start gap-2 font-semibold text-foreground">
                  <CalendarClock size={16} className="shrink-0 mt-0.5" />
                  <span>¿Desde qué día la pueden ver?</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={visibleDesde}
                    min={hoy}
                    onChange={(e) => setVisibleDesde(e.target.value || hoy)}
                    className="h-10 px-3 rounded-lg border border-border bg-card text-sm"
                  />
                  {visibleDesde !== hoy && (
                    <button
                      type="button"
                      onClick={() => setVisibleDesde(hoy)}
                      className="h-10 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted"
                    >
                      Desde hoy
                    </button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {programada
                    ? `Queda lista ahora, pero en Mis turnos aparece recién el ${fechaLarga(visibleDesde)}.`
                    : 'Las trabajadoras la ven apenas publiques.'}
                </p>
              </div>

              {/* ── Definitiva ── */}
              <label className="flex items-start gap-3 border border-border rounded-xl px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={definitiva}
                  onChange={(e) => setDefinitiva(e.target.checked)}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-green-600"
                />
                <span className="flex flex-col gap-1">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <BadgeCheck size={16} className="shrink-0" />
                    Malla definitiva
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {definitiva
                      ? 'Desde ahora, cada cambio que publiques les aparecerá marcado con «Cambió» en Mis turnos.'
                      : 'Borrador: puedes corregir y volver a publicar sin que les aparezca el aviso «Cambió». Márcala cuando ya no la vayas a corregir.'}
                  </span>
                </span>
              </label>

              {withoutPin && withoutPin.length > 0 && (
                <div className="flex items-start gap-2 text-muted-foreground bg-muted/40 rounded-xl px-3 py-2.5">
                  <KeyRound size={16} className="shrink-0 mt-0.5" />
                  <span>
                    {withoutPin.length === sucursalWorkers.length
                      ? 'Ninguna trabajadora tiene clave todavía.'
                      : `${withoutPin.length} trabajadora(s) todavía no tienen clave: ${withoutPin.slice(0, 8).join(', ')}${withoutPin.length > 8 ? '…' : ''}.`}{' '}
                    Se asigna en Personal, al editar a la trabajadora.
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing || !state.loaded}
                className="flex items-center justify-center gap-2 h-12 rounded-xl bg-secondary text-white font-bold hover:bg-blue-700 disabled:opacity-50"
              >
                <Send size={16} />
                {publishing
                  ? 'Publicando…'
                  : !publishedAt
                    ? `Publicar (${seleccionadas.length} de ${sucursalWorkers.length})`
                    : soloIds && soloIds.length > 0
                      ? `Publicar cambios a ${soloIds.length} trabajadora${soloIds.length === 1 ? '' : 's'}`
                      : 'Publicar de nuevo'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
