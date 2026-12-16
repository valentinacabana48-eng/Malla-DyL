'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { X, Layers, Save, FolderOpen, Trash2, RefreshCw, Check, Eraser } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { useAppContext, type ShiftCode, type Worker } from '@/context/AppContext';

// ─── Propuestas de malla ──────────────────────────────────────────────────────
// Copias guardadas de la malla de un mes (por sucursal) para armar varias versiones,
// mostrarlas y elegir una. La malla de la pantalla es donde se arma; una propuesta se
// guarda desde ahí y se puede volver a abrir en ella. Las trabajadoras no ven nada:
// en Mis turnos solo aparece lo que se publica.

const RESPALDO = 'Respaldo automático';

type DatosTrabajadora = { days: ShiftCode[]; special: Record<string, string> };
type Datos = Record<string, DatosTrabajadora>;

export interface Propuesta {
  id: string;
  nombre: string;
  datos: Datos;
  updatedAt: string;
}

type MonthSched = Record<string, ShiftCode[]>;
type MonthSpecial = Record<string, Record<number, string>>;

/** Lo que hay ahora en la malla para esas personas, como se guarda en una propuesta */
function fotoDeLaMalla(workerIds: string[], sched: MonthSched, special: MonthSpecial): Datos {
  const datos: Datos = {};
  workerIds.forEach((id) => {
    const days = Array.from({ length: 31 }, (_, i) => sched[id]?.[i] ?? null);
    const sp: Record<string, string> = {};
    Object.entries(special[id] || {}).forEach(([k, v]) => {
      if (v) sp[String(k)] = v;
    });
    datos[id] = { days, special: sp };
  });
  return datos;
}

function mismaTrabajadora(a: DatosTrabajadora | undefined, b: DatosTrabajadora | undefined) {
  for (let i = 0; i < 31; i++) if ((a?.days?.[i] ?? null) !== (b?.days?.[i] ?? null)) return false;
  const ka = Object.keys(a?.special || {}).filter((k) => a!.special[k]);
  const kb = Object.keys(b?.special || {}).filter((k) => b!.special[k]);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => a!.special[k] === b?.special?.[k]);
}

function vacia(d: Datos) {
  return Object.values(d).every(
    (t) => t.days.every((x) => !x) && Object.values(t.special || {}).every((x) => !x)
  );
}

/** ¿La malla tiene ahora exactamente lo de esta propuesta (para sus personas)? */
function estaEnLaMalla(p: Propuesta, sched: MonthSched, special: MonthSpecial, ids: Set<string>) {
  const propias = Object.keys(p.datos).filter((id) => ids.has(id));
  if (propias.length === 0 || vacia(p.datos)) return false;
  const ahora = fotoDeLaMalla(propias, sched, special);
  return propias.every((id) => mismaTrabajadora(p.datos[id], ahora[id]));
}

function fechaCorta(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('es-CL', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Propuestas guardadas de un mes y sucursal, y cuál está ahora en la malla */
export function usePropuestas(
  monthKey: string,
  sucursal: string | null,
  workers: Worker[],
  sched: MonthSched,
  special: MonthSpecial,
  activo: boolean
) {
  const [lista, setLista] = useState<Propuesta[]>([]);
  const [cargando, setCargando] = useState(false);
  // false si la base todavía no tiene la tabla (falta ejecutar el SQL)
  const [disponible, setDisponible] = useState(true);

  const recargar = useCallback(async () => {
    if (!activo || !sucursal) {
      setLista([]);
      return;
    }
    setCargando(true);
    const { data, error } = await getSupabase()
      .from('malla_propuestas')
      .select('id, nombre, datos, updated_at')
      .eq('month_key', monthKey)
      .eq('sucursal', sucursal)
      .order('created_at');
    setCargando(false);
    if (error) {
      console.error('propuestas:', error);
      setDisponible(false);
      setLista([]);
      return;
    }
    setDisponible(true);
    setLista(
      (data || []).map((r) => ({
        id: r.id as string,
        nombre: r.nombre as string,
        datos: (r.datos as Datos) || {},
        updatedAt: r.updated_at as string,
      }))
    );
  }, [monthKey, sucursal, activo]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  const ids = useMemo(() => new Set(workers.map((w) => w.id)), [workers]);
  const abierta = useMemo(
    () => lista.find((p) => p.nombre !== RESPALDO && estaEnLaMalla(p, sched, special, ids)) || null,
    [lista, sched, special, ids]
  );

  return { lista, cargando, disponible, recargar, abierta };
}

interface ModalProps {
  monthKey: string;
  monthLabel: string;
  sucursal: string;
  /** Personas que se ven en la malla (las que se guardan en la propuesta) */
  workers: Worker[];
  sched: MonthSched;
  special: MonthSpecial;
  propuestas: ReturnType<typeof usePropuestas>;
  bloqueada: boolean;
  onClose: () => void;
}

export function PropuestasModal({
  monthKey,
  monthLabel,
  sucursal,
  workers,
  sched,
  special,
  propuestas,
  bloqueada,
  onClose,
}: ModalProps) {
  const { lista, disponible, recargar, abierta } = propuestas;
  const visibles = lista.filter((p) => p.nombre !== RESPALDO);
  const respaldo = lista.find((p) => p.nombre === RESPALDO) || null;
  const [nombre, setNombre] = useState(`Propuesta ${visibles.length + 1}`);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarLimpiar, setConfirmarLimpiar] = useState(false);
  const { bulkAssign, bulkAssignSpecialDay } = useAppContext();
  const [confirmar, setConfirmar] = useState<{
    id: string;
    accion: 'abrir' | 'borrar' | 'reemplazar';
  } | null>(null);

  useEffect(() => {
    setNombre(`Propuesta ${visibles.length + 1}`);
  }, [visibles.length]);

  const ids = useMemo(() => new Set(workers.map((w) => w.id)), [workers]);
  const fotoActual = useCallback(
    () =>
      fotoDeLaMalla(
        workers.map((w) => w.id),
        sched,
        special
      ),
    [workers, sched, special]
  );
  const mallaVacia = useMemo(() => vacia(fotoActual()), [fotoActual]);

  const nombreAreas = useCallback(
    (p: Propuesta) => {
      const ws = workers.filter((w) => p.datos[w.id]);
      const areas = [...new Set(ws.map((w) => w.area).filter(Boolean))];
      const n = Object.keys(p.datos).length;
      return `${n} persona${n === 1 ? '' : 's'}${areas.length ? ` · ${areas.join(', ')}` : ''}`;
    },
    [workers]
  );

  const guardarNueva = async () => {
    const limpio = nombre.trim();
    if (!limpio) return;
    if (lista.some((p) => p.nombre.toLowerCase() === limpio.toLowerCase())) {
      toast.error('Ya hay una propuesta con ese nombre. Elige otro.');
      return;
    }
    setOcupado(true);
    const { error } = await getSupabase().from('malla_propuestas').insert({
      month_key: monthKey,
      sucursal,
      nombre: limpio,
      datos: fotoActual(),
    });
    setOcupado(false);
    if (error) {
      console.error(error);
      toast.error('No se pudo guardar la propuesta.');
      return;
    }
    toast.success(`Guardada como «${limpio}»`);
    recargar();
  };

  const reemplazar = async (p: Propuesta) => {
    setOcupado(true);
    const { error } = await getSupabase()
      .from('malla_propuestas')
      .update({ datos: fotoActual(), updated_at: new Date().toISOString() })
      .eq('id', p.id);
    setOcupado(false);
    setConfirmar(null);
    if (error) {
      toast.error('No se pudo guardar la propuesta.');
      return;
    }
    toast.success(`«${p.nombre}» quedó igual a la malla`);
    recargar();
  };

  const borrar = async (p: Propuesta) => {
    setOcupado(true);
    const { error } = await getSupabase().from('malla_propuestas').delete().eq('id', p.id);
    setOcupado(false);
    setConfirmar(null);
    if (error) {
      toast.error('No se pudo borrar la propuesta.');
      return;
    }
    recargar();
  };

  /**
   * Si lo que hay en la malla no está guardado en ninguna propuesta, lo guarda como
   * respaldo para poder volver a eso. false si no se pudo guardar.
   */
  const guardarRespaldo = async (): Promise<boolean> => {
    const supabase = getSupabase();
    const foto = fotoActual();
    const guardada = lista.some(
      (x) =>
        x.nombre !== RESPALDO &&
        Object.keys(foto).every((id) => x.datos[id] && mismaTrabajadora(x.datos[id], foto[id]))
    );
    if (!vacia(foto) && !guardada) {
      const { error } = respaldo
        ? await supabase
            .from('malla_propuestas')
            .update({ datos: foto, updated_at: new Date().toISOString() })
            .eq('id', respaldo.id)
        : await supabase.from('malla_propuestas').insert({
            month_key: monthKey,
            sucursal,
            nombre: RESPALDO,
            datos: foto,
          });
      if (error) return false;
    }
    return true;
  };

  /**
   * Deja la malla en blanco para armar otra propuesta: borra los turnos y los días libres
   * de estas personas en el mes. Licencias, vacaciones, permisos, cumpleaños y feriados se
   * quedan, porque son de verdad. Las propuestas guardadas no cambian.
   */
  const limpiar = async () => {
    setOcupado(true);
    if (!(await guardarRespaldo())) {
      setOcupado(false);
      toast.error('No se pudo guardar un respaldo de la malla. No se limpió.');
      return;
    }
    const todos = Array.from({ length: 31 }, (_, i) => i);
    // Primero los días libres de cada persona, después los turnos
    await Promise.all(
      workers.map((w) => {
        const libres = Object.entries(special[w.id] || {})
          .filter(([, v]) => v === 'DESCANSO')
          .map(([k]) => Number(k));
        return libres.length > 0
          ? bulkAssignSpecialDay([w.id], libres, null, monthKey)
          : Promise.resolve();
      })
    );
    const ok = await bulkAssign(
      workers.map((w) => w.id),
      todos,
      null,
      monthKey
    );
    setOcupado(false);
    setConfirmarLimpiar(false);
    if (ok) {
      toast.success('La malla quedó en blanco. Ya puedes armar la otra propuesta.');
      recargar();
      onClose();
    }
  };

  const abrir = async (p: Propuesta) => {
    setOcupado(true);
    const supabase = getSupabase();
    if (!(await guardarRespaldo())) {
      setOcupado(false);
      toast.error('No se pudo guardar un respaldo de la malla. No se abrió la propuesta.');
      return;
    }
    const { data, error } = await supabase.rpc('abrir_propuesta_malla', { p_id: p.id });
    setOcupado(false);
    setConfirmar(null);
    if (error) {
      console.error(error);
      toast.error('No se pudo abrir la propuesta.');
      return;
    }
    const n = typeof data === 'number' ? data : 0;
    toast.success(`«${p.nombre}» está ahora en la malla (${n} persona${n === 1 ? '' : 's'})`);
    recargar();
    onClose();
  };

  const fila = (p: Propuesta, esRespaldo = false) => {
    const enMalla = abierta?.id === p.id || (esRespaldo && estaEnLaMalla(p, sched, special, ids));
    const conf = confirmar?.id === p.id ? confirmar.accion : null;
    return (
      <div
        key={p.id}
        className={`rounded-xl border px-4 py-3 ${enMalla ? 'border-indigo-300 bg-indigo-50' : 'border-border'}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              {p.nombre}
              {enMalla && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 bg-indigo-100 rounded-full px-2 py-0.5">
                  <Check size={11} /> En la malla ahora
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {esRespaldo
                ? `Cómo estaba la malla antes de abrir una propuesta · ${fechaCorta(p.updatedAt)}`
                : `${nombreAreas(p)} · guardada ${fechaCorta(p.updatedAt)}`}
            </p>
          </div>
          {!conf && (
            <div className="flex items-center gap-1.5 shrink-0">
              {!enMalla && (
                <button
                  type="button"
                  disabled={ocupado || bloqueada}
                  title={bloqueada ? 'La malla está bloqueada' : undefined}
                  onClick={() => setConfirmar({ id: p.id, accion: 'abrir' })}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  <FolderOpen size={13} /> Abrir
                </button>
              )}
              {!esRespaldo && !enMalla && (
                <button
                  type="button"
                  disabled={ocupado || mallaVacia}
                  onClick={() => setConfirmar({ id: p.id, accion: 'reemplazar' })}
                  title="Guardar en esta propuesta lo que hay ahora en la malla"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border text-muted-foreground hover:bg-muted/50 disabled:opacity-40"
                >
                  <RefreshCw size={13} />
                  <span className="hidden sm:inline">Guardar aquí</span>
                </button>
              )}
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setConfirmar({ id: p.id, accion: 'borrar' })}
                aria-label={`Borrar ${p.nombre}`}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
              >
                <Trash2 size={14} />
              </button>
            </div>
          )}
        </div>
        {conf && (
          <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-900">
            <p>
              {conf === 'abrir' &&
                `La malla de ${monthLabel} pasa a quedar como «${p.nombre}». Si lo que hay ahora no está guardado en una propuesta, se guarda solo como «${RESPALDO}».`}
              {conf === 'reemplazar' &&
                `«${p.nombre}» se cambia por lo que hay ahora en la malla. Lo que tenía antes se pierde.`}
              {conf === 'borrar' && `Se borra «${p.nombre}». La malla no cambia.`}
            </p>
            <div className="mt-2 flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmar(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-300 bg-white hover:bg-amber-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() =>
                  conf === 'abrir' ? abrir(p) : conf === 'reemplazar' ? reemplazar(p) : borrar(p)
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold text-white disabled:opacity-40 ${conf === 'borrar' ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}
              >
                {conf === 'abrir'
                  ? 'Sí, abrir'
                  : conf === 'reemplazar'
                    ? 'Sí, guardar'
                    : 'Sí, borrar'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center">
              <Layers size={16} className="text-indigo-600" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground">Propuestas de malla</h2>
              <p className="text-xs text-muted-foreground">
                {monthLabel} · {sucursal}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {!disponible ? (
            <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
              Falta activar las propuestas en la base de datos (archivo «propuestas_malla.sql»).
              Cuando esté listo, vuelve a abrir esta ventana.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Arma la malla como siempre y guárdala aquí como propuesta. Después puedes cambiarla
                y guardar otra. Para mostrar o imprimir una, ábrela y queda en la malla. Las
                trabajadoras no ven nada hasta que publiques.
              </p>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                  Guardar la malla de ahora ({workers.length} persona
                  {workers.length === 1 ? '' : 's'})
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    maxLength={60}
                    className="flex-1 min-w-0 px-3 py-2 text-sm border border-border rounded-xl bg-background focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={guardarNueva}
                    disabled={ocupado || !nombre.trim() || mallaVacia}
                    title={mallaVacia ? 'La malla está vacía' : undefined}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    <Save size={14} /> Guardar
                  </button>
                </div>
                {abierta && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    La malla está igual a «{abierta.nombre}».
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Guardadas
                </p>
                {visibles.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Todavía no hay propuestas de este mes.
                  </p>
                ) : (
                  visibles.map((p) => fila(p))
                )}
                {respaldo && fila(respaldo, true)}
              </div>

              <div className="border-t border-border pt-4">
                {!confirmarLimpiar ? (
                  <button
                    type="button"
                    onClick={() => setConfirmarLimpiar(true)}
                    disabled={ocupado || mallaVacia || bloqueada}
                    title={
                      bloqueada
                        ? 'La malla está bloqueada'
                        : mallaVacia
                          ? 'La malla ya está vacía'
                          : undefined
                    }
                    className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold border border-border text-foreground hover:bg-muted/50 disabled:opacity-40"
                  >
                    <Eraser size={14} /> Limpiar la malla para empezar otra
                  </button>
                ) : (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-900">
                    <p>
                      Se borran los turnos y los días libres de {workers.length} persona
                      {workers.length === 1 ? '' : 's'} en {monthLabel}. Las licencias, vacaciones,
                      permisos y feriados se quedan. Las propuestas guardadas no cambian, y si lo
                      que hay ahora no está guardado, se guarda solo como «{RESPALDO}».
                    </p>
                    <div className="mt-2 flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setConfirmarLimpiar(false)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-300 bg-white hover:bg-amber-100"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={limpiar}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40"
                      >
                        Sí, limpiar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Aviso arriba de la malla cuando lo que se ve es una propuesta guardada */
export function PropuestaAbiertaAviso({ nombre, onVer }: { nombre: string; onVer: () => void }) {
  return (
    <button
      type="button"
      onClick={onVer}
      className="mb-4 w-full text-left flex items-center gap-2 bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-xl px-4 py-3 text-sm font-medium hover:bg-indigo-100"
    >
      <Layers size={16} className="shrink-0" />
      <span>
        En la malla está la propuesta «{nombre}». <strong className="underline">Propuestas</strong>
      </span>
    </button>
  );
}
