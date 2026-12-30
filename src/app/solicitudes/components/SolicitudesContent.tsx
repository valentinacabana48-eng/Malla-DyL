'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Inbox, Printer, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/context/AuthContext';
import {
  calcNetHours,
  shiftsForSucursales,
  timeToMinutes,
  useAppContext,
  type TipoAusencia,
  type Worker,
} from '@/context/AppContext';
import { imprimirHoja, tipoLabel } from '@/app/malla-de-turnos/components/LicenciaModal';
import { imprimirHojaPermiso, type HojaPermiso } from '@/lib/hojaPermiso';

// Solicitudes que las trabajadoras hacen desde Mis turnos: día libre o cambio de turno.
// Al aprobar, la base de datos cambia la malla de ese día y lo publica al tiro en Mis turnos.

interface Request {
  id: string;
  worker_id: string;
  tipo: 'libre' | 'permiso' | 'cambio' | 'intercambio';
  companera_id: string | null;
  /** Cambio con compañera: por_preaprobar → elegir → pendiente (responde ella) → aceptada */
  companera_status: '' | 'por_preaprobar' | 'elegir' | 'pendiente' | 'aceptada' | 'rechazada';
  fecha: string;
  /** Vacaciones de varios días: último día */
  hasta?: string | null;
  turno_actual: string;
  turno_companera?: string;
  turno_pedido: string;
  /** Cambio con compañera: los turnos que le sirven (puede marcar varios) */
  turnos_opciones?: string[];
  /** Compañeras que dijeron que no (ella puede elegir a otra) */
  companeras_no?: string[];
  motivo: string;
  status: 'pendiente' | 'aprobada' | 'rechazada' | 'cancelada';
  respuesta: string;
  resolved_by_email: string;
  resolved_at: string | null;
  created_at: string;
}

const STATUS: Record<Request['status'], { label: string; cls: string }> = {
  pendiente: { label: 'Pendiente', cls: 'bg-amber-100 text-amber-900' },
  aprobada: { label: 'Aprobada', cls: 'bg-green-100 text-green-800' },
  rechazada: { label: 'Rechazada', cls: 'bg-red-100 text-red-700' },
  cancelada: { label: 'Cancelada por ella', cls: 'bg-gray-100 text-gray-600' },
};

const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// Cómo queda un día libre o permiso al aprobar
type Dia = 'DESC' | 'CUMPLEANOS' | TipoAusencia;
const ESPECIAL = ['CUMPLEANOS', 'VACACIONES'];
// Lo que lleva hoja para firmar
const HOJA = ['PERMISO_CG', 'PERMISO_SG', 'VACACIONES'];
const diaLabel = (d: Dia) => (d === 'CUMPLEANOS' ? 'Cumpleaños' : tipoLabel(d as TipoAusencia));

const fmtHoras = (h: number) => (Math.round(h * 10) / 10).toString().replace('.', ',');

// Vacaciones de varios días
const esRango = (r: { fecha: string; hasta?: string | null }) => !!r.hasta && r.hasta > r.fecha;

function diasDe(desde: string, hasta: string) {
  const out: string[] = [];
  const [y, m, d] = desde.split('-').map(Number);
  for (let i = 0; ; i++) {
    const x = new Date(y, m - 1, d + i);
    const iso = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(
      x.getDate()
    ).padStart(2, '0')}`;
    if (iso > hasta || i > 60) break;
    out.push(iso);
  }
  return out;
}

function fechaText(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  // En el historial de una persona pueden salir fechas de otro año
  const year = y !== new Date().getFullYear() ? ` ${y}` : '';
  return `${DOW[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]}${year}`;
}

// Día y hora en que ella hizo la solicitud (hora de Chile del computador o celular)
function pedidaText(ts: string) {
  const x = new Date(ts);
  if (isNaN(x.getTime())) return '';
  const iso = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(
    x.getDate()
  ).padStart(2, '0')}`;
  const hora = `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
  return `${fechaText(iso)}, ${hora}`;
}

// Para buscar por nombre sin importar tildes ni mayúsculas
const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const FILTROS = [
  ['todas', 'Todas'],
  ['aprobada', 'Aprobadas'],
  ['rechazada', 'Rechazadas'],
  ['pendiente', 'Pendientes'],
  ['cancelada', 'Canceladas'],
] as const;
type Filtro = (typeof FILTROS)[number][0];

export default function SolicitudesContent() {
  const supabase = getSupabase();
  const {
    workers,
    shifts,
    scheduleData,
    specialDays,
    getAllNonWorkingTypes,
    licencias,
    registrarLicencia,
  } = useAppContext();
  // Sin la casilla "Responder" se ven las solicitudes, pero no se aprueban ni rechazan
  const { can, solicitudesCargos } = useAuth();
  const canResponder = can('solicitudes_responder');
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);
  const [tab, setTab] = useState<'pendientes' | 'respondidas'>('pendientes');
  // Buscar por nombre: muestra todas las solicitudes de esa persona y cómo terminaron
  const [query, setQuery] = useState('');
  const [personaId, setPersonaId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [historial, setHistorial] = useState<Request[]>([]);
  const [loadingHist, setLoadingHist] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  // Turno que queda a cada una al aprobar (se puede ajustar antes de aprobar)
  // En un día libre con turno: cómo queda (descanso o permiso con/sin goce)
  const [chosen, setChosen] = useState<
    Record<string, { turno?: string; comp?: string; dia?: Dia }>
  >({});

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from('shift_requests')
      .select('*')
      .or(`status.eq.pendiente,fecha.gte.${since}`)
      .order('fecha', { ascending: true })
      .limit(500);
    if (error) {
      setMissingTable(/shift_requests/.test(error.message));
      console.error('Solicitudes:', error);
    } else {
      setMissingTable(false);
      setRequests((data as Request[]) ?? []);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    load();
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const workerById = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);
  const multiSucursal = new Set(workers.map((w) => w.sucursal)).size > 1;
  const nonWorking = getAllNonWorkingTypes();

  const shiftText = (code: string) => {
    if (!code) return 'Sin turno';
    if (code === 'DESC') return 'Libre';
    const s = shifts[code];
    if (s?.start) return `${s.start} a ${s.end}`;
    return nonWorking.find((t) => t.code === code)?.label ?? code;
  };

  // Turno de la malla ese día (o lo especial: vacaciones, permiso…)
  const codeOn = (wid: string, date: Date): string => {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const di = date.getDate() - 1;
    return specialDays[key]?.[wid]?.[di] ?? scheduleData[key]?.[wid]?.[di] ?? '';
  };

  // Horas de la semana (lunes a domingo) de esa fecha, con el turno que quedaría ese día
  const weekHours = (wid: string, iso: string, code: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    const monday = new Date(y, m - 1, d - ((target.getDay() + 6) % 7));
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const c = day.getTime() === target.getTime() ? code : codeOn(wid, day);
      const sh = shifts[c];
      if (sh?.start) total += calcNetHours(sh);
    }
    return total;
  };

  const shiftOptions = (w: Worker | undefined) =>
    Object.values(w ? shiftsForSucursales(shifts, [w.sucursal]) : shifts)
      .filter((sh) => sh.start)
      .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));

  const defaults = (r: Request) => ({
    turno:
      chosen[r.id]?.turno ?? (r.tipo === 'libre' || r.tipo === 'permiso' ? 'DESC' : r.turno_pedido),
    comp: chosen[r.id]?.comp ?? (r.turno_actual || 'DESC'),
    // Parte con lo que pidió ella (con o sin goce, cumpleaños, vacaciones)
    dia:
      chosen[r.id]?.dia ??
      (ESPECIAL.includes(r.turno_pedido) || r.turno_pedido === 'PERMISO_SG'
        ? (r.turno_pedido as Dia)
        : r.tipo === 'permiso'
          ? 'PERMISO_CG'
          : 'DESC'),
  });

  // Turno que tiene en la malla el día de la solicitud (si tiene uno de verdad)
  const turnoHoy = (r: Request): string | null => {
    const [y, m, d] = r.fecha.split('-').map(Number);
    const code = codeOn(r.worker_id, new Date(y, m - 1, d));
    return shifts[code]?.start ? code : null;
  };

  // Permiso o vacaciones registrado ese día (al aprobar un día libre como permiso)
  const permisoDe = (r: Request) =>
    licencias.find(
      (l) =>
        l.tipo !== 'LICENCIA' &&
        l.workerId === r.worker_id &&
        l.desde <= r.fecha &&
        r.fecha <= l.hasta
    );

  // Cuántas del mismo cargo y sucursal hay a cada hora ese día, hoy y si se aprueba
  const coverage = (r: Request, turno: string, comp: string) => {
    const w = workerById.get(r.worker_id);
    if (!w) return null;
    const [y, m, d] = r.fecha.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const span = (code: string) => {
      const sh = shifts[code];
      if (!sh?.start || !sh?.end) return null;
      const start = timeToMinutes(sh.start);
      let end = timeToMinutes(sh.end);
      if (end <= start) end += 1440;
      return { start, end };
    };
    const before: { start: number; end: number }[] = [];
    const after: { start: number; end: number }[] = [];
    workers.forEach((o) => {
      if (o.sucursal !== w.sucursal || o.cargo !== w.cargo) return;
      const now = codeOn(o.id, date);
      const next =
        o.id === r.worker_id
          ? turno
          : r.tipo === 'intercambio' && o.id === r.companera_id
            ? comp
            : now;
      const a = span(now);
      const b = span(next);
      if (a) before.push(a);
      if (b) after.push(b);
    });
    const all = [...before, ...after];
    if (all.length === 0) return null;
    const from = Math.floor(Math.min(...all.map((t) => t.start)) / 60);
    const to = Math.ceil(Math.max(...all.map((t) => t.end)) / 60) - 1;
    const count = (list: typeof before, at: number) =>
      list.filter((t) => t.start <= at && t.end > at).length;
    const rows = [];
    for (let h = from; h <= to; h++)
      rows.push({ hour: h, before: count(before, h * 60), after: count(after, h * 60) });
    // Lo más bajo entre las horas que cambian (las de apertura y cierre siempre son pocas)
    const changed = rows.filter((x) => x.before !== x.after);
    const min = changed.length
      ? changed.reduce((a, b) => (b.after < a.after ? b : a), changed[0])
      : null;
    return { cargo: w.cargo || 'personas', changed, min };
  };

  // Solo las de los cargos elegidos para esta persona en Ajustes → Usuarios
  const soloMisCargos = (rs: Request[]) =>
    solicitudesCargos
      ? rs.filter((r) =>
          [r.worker_id, r.companera_id].some((id) => {
            const c = id ? workerById.get(id)?.cargo : undefined;
            return !!c && solicitudesCargos.includes(c);
          })
        )
      : rs;
  const mine = soloMisCargos(requests);
  const pending = mine.filter((r) => r.status === 'pendiente');
  const answered = mine
    .filter((r) => r.status !== 'pendiente')
    .sort((a, b) => (b.resolved_at ?? b.created_at).localeCompare(a.resolved_at ?? a.created_at));

  // Personas cuyo nombre calza con lo buscado
  const q = normalizar(query);
  const encontradas = useMemo(
    () =>
      q
        ? workers
            .filter((w) => normalizar(w.name).includes(q))
            .filter((w) => !solicitudesCargos || solicitudesCargos.includes(w.cargo))
        : [],
    [q, workers, solicitudesCargos]
  );
  const idsBuscados = (
    personaId && encontradas.some((w) => w.id === personaId)
      ? [personaId]
      : encontradas.map((w) => w.id)
  )
    .slice(0, 50)
    .join(',');

  // Todo el historial de esas personas (no solo los últimos 45 días)
  useEffect(() => {
    if (!idsBuscados) {
      setHistorial([]);
      return;
    }
    let cancel = false;
    setLoadingHist(true);
    const t = setTimeout(async () => {
      const { data, error } = await supabase
        .from('shift_requests')
        .select('*')
        .in('worker_id', idsBuscados.split(','))
        .order('fecha', { ascending: false })
        .limit(1000);
      if (cancel) return;
      if (error) console.error('Historial:', error);
      setHistorial((data as Request[]) ?? []);
      setLoadingHist(false);
    }, 250);
    return () => {
      cancel = true;
      clearTimeout(t);
    };
    // requests: se vuelve a cargar después de aprobar o rechazar
  }, [idsBuscados, supabase, requests]);

  const buscando = q.length > 0;
  const conteo = (s: Filtro) =>
    s === 'todas' ? historial.length : historial.filter((r) => r.status === s).length;
  const porTipo = [
    ['libre', 'día libre', 'días libres'],
    ['permiso', 'permiso', 'permisos'],
    ['cambio', 'cambio de turno', 'cambios de turno'],
    ['intercambio', 'cambio con compañera', 'cambios con compañera'],
  ]
    .map(([t, uno, varios]) => {
      const n = historial.filter((r) => r.tipo === t).length;
      return n ? `${n} ${n === 1 ? uno : varios}` : '';
    })
    .filter(Boolean)
    .join(' · ');
  const persona = idsBuscados && !idsBuscados.includes(',') ? workerById.get(idsBuscados) : null;

  const list = buscando
    ? historial.filter((r) => filtro === 'todas' || r.status === filtro)
    : tab === 'pendientes'
      ? pending
      : answered;

  const resolve = async (r: Request, aprobar: boolean) => {
    setBusy(r.id);
    const pick = defaults(r);
    // Permiso: la malla mantiene el turno y después se marca el permiso,
    // que guarda el turno que tenía (igual que una licencia)
    const actual = turnoHoy(r);
    const diaLibre =
      aprobar && (r.tipo === 'libre' || r.tipo === 'permiso') && pick.turno === 'DESC';
    const comoPermiso =
      diaLibre && (pick.dia === 'PERMISO_CG' || pick.dia === 'PERMISO_SG') && !!actual;
    // Cumpleaños o vacaciones: la base marca los días que aún no tienen nada en la malla
    const comoEspecial = diaLibre && ESPECIAL.includes(pick.dia);
    // Vacaciones: los días con turno quedan como vacaciones guardando el turno (hoja para firmar)
    const dias = diasDe(r.fecha, esRango(r) ? r.hasta! : r.fecha);
    const conTurno =
      comoEspecial &&
      pick.dia === 'VACACIONES' &&
      dias.some((d) => {
        const [y, m, dd] = d.split('-').map(Number);
        return !!shifts[codeOn(r.worker_id, new Date(y, m - 1, dd))]?.start;
      });
    const nota = (notes[r.id] ?? '').trim();
    const { error } = await supabase.rpc('resolve_shift_request', {
      p_id: r.id,
      p_aprobar: aprobar,
      p_respuesta:
        comoPermiso || comoEspecial ? `${diaLabel(pick.dia)}.${nota ? ` ${nota}` : ''}` : nota,
      p_turno: aprobar ? (comoPermiso ? actual : comoEspecial ? pick.dia : pick.turno) : null,
      p_turno_companera: aprobar && r.tipo === 'intercambio' ? pick.comp : null,
    });
    if (error) {
      setBusy(null);
      toast.error(error.message || 'No se pudo responder la solicitud.');
      return;
    }
    if (comoPermiso || conTurno) {
      await registrarLicencia(
        r.worker_id,
        r.fecha,
        comoPermiso ? 1 : dias.length,
        pick.dia as TipoAusencia,
        r.motivo
      );
      // El permiso se marca después de aprobar: se publica ese día de nuevo
      const { error: pubError } = await supabase.rpc('publicar_dia_solicitud', { p_id: r.id });
      if (pubError) console.error('Publicar día:', pubError);
    }
    setBusy(null);
    toast.success(aprobar ? 'Aprobada. El cambio ya se ve en Mis turnos.' : 'Rechazada.');
    window.dispatchEvent(new Event('solicitudes-cambiaron'));
    await load();
  };

  // Cambio con compañera: al pre aprobar, ella puede ver quiénes tienen ese turno y elegir
  const preapprove = async (r: Request) => {
    setBusy(r.id);
    const { error } = await supabase.rpc('preapprove_shift_request', {
      p_id: r.id,
      p_respuesta: (notes[r.id] ?? '').trim(),
    });
    setBusy(null);
    if (error) {
      toast.error(error.message || 'No se pudo pre aprobar.');
      return;
    }
    toast.success('Pre aprobada. Ahora ella elige con qué compañera cambiar.');
    window.dispatchEvent(new Event('solicitudes-cambiaron'));
    await load();
  };

  return (
    <div className="p-4 lg:p-6 xl:p-8 max-w-5xl mx-auto">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-foreground section-header-line flex items-center gap-2">
          <Inbox size={20} className="text-secondary" />
          Solicitudes
        </h1>
        <p className="text-muted-foreground text-sm mt-1 ml-7">
          Días libres, permisos y cambios de turno pedidos desde Mis turnos
        </p>
      </div>

      <div className="relative mb-3 max-w-sm">
        <Search
          size={15}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPersonaId(null);
            setFiltro('todas');
          }}
          placeholder="Buscar por nombre"
          className="w-full pl-9 pr-9 py-2.5 bg-card border border-border rounded-xl text-base lg:text-sm focus:outline-none focus:ring-2 focus:ring-ring placeholder:text-muted-foreground/60"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setPersonaId(null);
              setFiltro('todas');
            }}
            aria-label="Borrar búsqueda"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-muted-foreground hover:bg-muted"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {buscando && (
        <div className="bg-card border border-border rounded-2xl px-4 py-3 mb-4 flex flex-col gap-2.5">
          {encontradas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nadie se llama así.</p>
          ) : (
            <>
              {encontradas.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {encontradas.slice(0, 12).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setPersonaId(personaId === w.id ? null : w.id);
                        setFiltro('todas');
                      }}
                      aria-pressed={personaId === w.id}
                      className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${
                        personaId === w.id
                          ? 'border-secondary bg-secondary text-white'
                          : 'border-border text-foreground hover:bg-muted/50'
                      }`}
                    >
                      {w.name}
                    </button>
                  ))}
                  {encontradas.length > 12 && (
                    <span className="text-xs text-muted-foreground self-center">
                      y {encontradas.length - 12} más. Escribe más del nombre.
                    </span>
                  )}
                </div>
              )}
              <div>
                <p className="font-semibold text-foreground">
                  {persona ? persona.name : `${encontradas.length} personas`}
                  {persona && (
                    <span className="font-normal text-muted-foreground text-sm">
                      {' '}
                      {[persona.cargo, multiSucursal ? persona.sucursal : null]
                        .filter(Boolean)
                        .map((x) => `· ${x}`)
                        .join(' ')}
                    </span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {loadingHist
                    ? 'Buscando…'
                    : historial.length === 0
                      ? 'No ha hecho solicitudes.'
                      : `${historial.length} ${
                          historial.length === 1 ? 'solicitud' : 'solicitudes'
                        } en total${porTipo ? `: ${porTipo}` : ''}`}
                </p>
              </div>
              {!loadingHist && historial.length > 0 && (
                <div className="grid grid-cols-5 gap-1.5">
                  {FILTROS.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFiltro(key)}
                      aria-pressed={filtro === key}
                      className={`flex flex-col items-center rounded-xl border px-0.5 py-1.5 min-w-0 ${
                        filtro === key
                          ? 'border-secondary ring-1 ring-secondary bg-muted/40'
                          : 'border-border hover:bg-muted/40'
                      } ${key !== 'todas' ? STATUS[key].cls : ''}`}
                    >
                      <span className="text-lg font-bold leading-tight tabular-nums">
                        {conteo(key)}
                      </span>
                      <span className="text-[8.5px] min-[380px]:text-[9.5px] sm:text-[11px] font-semibold leading-tight tracking-tight whitespace-nowrap">
                        {label}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div
        className={`grid grid-cols-2 gap-1 bg-muted p-1 rounded-xl mb-4 max-w-sm ${
          buscando ? 'hidden' : ''
        }`}
      >
        {(
          [
            ['pendientes', `Pendientes (${pending.length})`],
            ['respondidas', 'Respondidas'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className={`py-2 rounded-lg text-sm font-semibold ${
              tab === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {missingTable ? (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          Falta preparar la base de datos para las solicitudes (el SQL de Supabase).
        </p>
      ) : loading || (buscando && loadingHist) ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : list.length === 0 ? (
        buscando ? null : (
          <p className="text-sm text-muted-foreground bg-card border border-border rounded-2xl px-4 py-8 text-center">
            {tab === 'pendientes' ? 'No hay solicitudes por responder.' : 'Aún no hay respondidas.'}
          </p>
        )
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((r) => {
            const w = workerById.get(r.worker_id);
            const comp = r.companera_id ? workerById.get(r.companera_id) : undefined;
            const pick = defaults(r);
            const waiting = r.tipo === 'intercambio' && r.companera_status !== 'aceptada';
            // Antes de elegir compañera: solo se pre aprueba o se rechaza
            const pre = r.companera_status === 'por_preaprobar' || r.companera_status === 'elegir';
            // Fila para elegir el turno que queda y ver cómo queda su semana
            const pickRow = (
              who: Worker | undefined,
              wid: string,
              value: string,
              before: string,
              onChange: (v: string) => void
            ) => {
              const now = weekHours(wid, r.fecha, value);
              const prev = weekHours(wid, r.fecha, before);
              const target = who?.horasContratadas ?? 0;
              const ok = target > 0 && Math.abs(now - target) < 0.01;
              return (
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <span className="text-sm font-semibold text-foreground sm:w-40 truncate">
                    {who?.name ?? 'Trabajadora'}
                  </span>
                  <select
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-border bg-background text-sm sm:w-44"
                  >
                    <option value="DESC">Libre</option>
                    {shiftOptions(who).map((sh) => (
                      <option key={sh.code} value={sh.code}>
                        {sh.start} a {sh.end}
                      </option>
                    ))}
                  </select>
                  <span
                    className={`text-xs font-semibold ${ok ? 'text-green-700' : 'text-amber-700'}`}
                  >
                    Semana: {fmtHoras(now)}
                    {target > 0 && ` de ${target}`} h {ok ? '✓' : ''}
                    <span className="font-normal text-muted-foreground">
                      {' '}
                      (antes {fmtHoras(prev)})
                    </span>
                  </span>
                </div>
              );
            };
            return (
              <li
                key={r.id}
                className="bg-card border border-border rounded-2xl px-4 py-3 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">
                      {w?.name ?? 'Trabajadora'}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {[w?.cargo, multiSucursal ? w?.sucursal : null].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-bold rounded-full px-2.5 py-1 ${STATUS[r.status].cls}`}
                  >
                    {STATUS[r.status].label}
                  </span>
                </div>

                <div className="text-sm">
                  <span className="font-bold text-foreground">
                    {ESPECIAL.includes(r.turno_pedido) &&
                    (r.tipo === 'libre' || r.tipo === 'permiso')
                      ? `${r.turno_pedido === 'CUMPLEANOS' ? 'Cumpleaños' : 'Vacaciones'}${
                          r.tipo === 'libre' ? ' (próxima malla)' : ''
                        }`
                      : r.tipo === 'libre'
                        ? 'Día libre (próxima malla)'
                        : r.tipo === 'permiso'
                          ? r.turno_pedido === 'PERMISO_SG'
                            ? 'Permiso sin goce'
                            : r.turno_pedido === 'PERMISO_CG' || r.status === 'pendiente'
                              ? 'Permiso con goce'
                              : permisoDe(r)?.tipo === 'PERMISO_SG'
                                ? 'Permiso sin goce'
                                : permisoDe(r)?.tipo === 'PERMISO_CG'
                                  ? 'Permiso con goce'
                                  : 'Permiso'
                          : r.tipo === 'cambio'
                            ? 'Turno pedido'
                            : comp
                              ? `Cambio con ${comp.name}`
                              : 'Cambio con compañera'}{' '}
                    ·{' '}
                    {esRango(r)
                      ? `${fechaText(r.fecha)} al ${fechaText(r.hasta!)} (${
                          diasDe(r.fecha, r.hasta!).length
                        } días)`
                      : fechaText(r.fecha)}
                  </span>
                  <p className="text-muted-foreground">
                    Tenía: {shiftText(r.turno_actual)}
                    {r.tipo === 'intercambio' && comp && r.status !== 'aprobada' && (
                      <>
                        {' '}
                        · {comp?.name?.split(' ')[0] ?? 'Ella'} tenía: {shiftText(r.turno_pedido)}
                      </>
                    )}
                    {(r.tipo === 'cambio' || (r.tipo === 'intercambio' && !comp)) &&
                      r.status !== 'aprobada' && (
                        <>
                          {' '}
                          · Pide:{' '}
                          <span className="font-semibold text-foreground">
                            {r.tipo === 'intercambio' && r.turnos_opciones?.length
                              ? r.turnos_opciones.map(shiftText).join(' o ')
                              : shiftText(r.turno_pedido)}
                          </span>
                        </>
                      )}
                  </p>
                  {r.status === 'aprobada' && (
                    <p className="text-muted-foreground">
                      Quedó:{' '}
                      <span className="font-semibold text-foreground">
                        {(r.tipo === 'libre' || r.tipo === 'permiso') && permisoDe(r)
                          ? tipoLabel(permisoDe(r)!.tipo)
                          : shiftText(r.turno_pedido)}
                      </span>
                      {r.tipo === 'intercambio' && (
                        <>
                          {' '}
                          · {comp?.name?.split(' ')[0] ?? 'Ella'}:{' '}
                          <span className="font-semibold text-foreground">
                            {shiftText(r.turno_companera || r.turno_actual)}
                          </span>
                        </>
                      )}
                    </p>
                  )}
                  {r.motivo && <p className="text-muted-foreground mt-0.5">«{r.motivo}»</p>}
                  {r.created_at && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Pedida el {pedidaText(r.created_at)}
                    </p>
                  )}
                  {r.tipo === 'intercambio' && (r.companeras_no?.length ?? 0) > 0 && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      No aceptaron:{' '}
                      {r
                        .companeras_no!.map((id) => workerById.get(id)?.name ?? 'Compañera')
                        .join(', ')}
                    </p>
                  )}
                </div>

                {r.status === 'pendiente' && pre && (
                  <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5">
                    {r.companera_status === 'por_preaprobar'
                      ? 'Si la pre apruebas, ella verá quiénes tienen ese turno ese día y elegirá con quién cambiar. Después acepta la compañera y tú apruebas el cambio definitivo.'
                      : (r.companeras_no?.length ?? 0) > 0
                        ? 'La compañera no aceptó. Esperando que ella elija a otra compañera.'
                        : 'Pre aprobada. Esperando que ella elija con qué compañera cambiar.'}
                  </p>
                )}

                {r.status === 'pendiente' && esRango(r) && (
                  <p className="text-xs text-muted-foreground border-t border-border pt-2">
                    Al aprobar, los días con turno quedan como vacaciones (se guarda el turno y
                    puedes imprimir la hoja para firmar). Los días libres siguen libres y los días
                    sin malla armada quedan marcados como vacaciones.
                  </p>
                )}

                {r.status === 'pendiente' && !pre && !esRango(r) && (
                  <div className="flex flex-col gap-2 border-t border-border pt-2">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Al aprobar queda
                    </span>
                    {pickRow(w, r.worker_id, pick.turno, r.turno_actual, (v) =>
                      setChosen((c) => ({ ...c, [r.id]: { ...c[r.id], turno: v } }))
                    )}
                    {pick.turno === 'DESC' &&
                      ((r.tipo === 'permiso' && turnoHoy(r)) ||
                        ((r.tipo === 'libre' || r.tipo === 'permiso') &&
                          ESPECIAL.includes(r.turno_pedido))) && (
                        <div className="flex flex-col gap-1.5">
                          <span className="text-xs text-muted-foreground">
                            {turnoHoy(r) ? 'Ese día tiene turno. ¿Cómo queda?' : '¿Cómo queda?'}
                          </span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ...(r.tipo === 'permiso' && turnoHoy(r)
                                  ? ([
                                      ['PERMISO_CG', 'Permiso con goce'],
                                      ['PERMISO_SG', 'Permiso sin goce'],
                                    ] as const)
                                  : []),
                                ['CUMPLEANOS', 'Cumpleaños'],
                                ['VACACIONES', 'Vacaciones'],
                                ['DESC', 'Descanso'],
                              ] as const
                            ).map(([code, label]) => (
                              <button
                                key={code}
                                type="button"
                                onClick={() =>
                                  setChosen((c) => ({ ...c, [r.id]: { ...c[r.id], dia: code } }))
                                }
                                aria-pressed={pick.dia === code}
                                className={`px-2 py-2 rounded-xl border text-xs font-semibold ${
                                  pick.dia === code
                                    ? 'border-secondary bg-secondary text-white'
                                    : 'border-border text-muted-foreground hover:bg-muted/50'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          {pick.dia !== 'DESC' && pick.dia !== 'CUMPLEANOS' && turnoHoy(r) && (
                            <span className="text-xs text-muted-foreground">
                              Se guarda el turno que tenía y después puedes imprimir la hoja para
                              firmar.
                            </span>
                          )}
                        </div>
                      )}
                    {r.tipo === 'intercambio' &&
                      r.companera_id &&
                      pickRow(comp, r.companera_id, pick.comp, r.turno_pedido, (v) =>
                        setChosen((c) => ({ ...c, [r.id]: { ...c[r.id], comp: v } }))
                      )}
                    {(() => {
                      const cov = coverage(r, pick.turno, pick.comp);
                      if (!cov) return null;
                      const { changed, min } = cov;
                      const max = Math.max(1, ...changed.map((x) => Math.max(x.before, x.after)));
                      const hh = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
                      const plural = cov.cargo === 'Cajera' ? 'cajeras' : cov.cargo.toLowerCase();
                      return (
                        <div className="rounded-xl border border-border bg-muted/30 px-3 py-2.5">
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                            {plural} ese día si apruebas
                          </p>
                          {changed.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No cambia cuántas hay a ninguna hora.
                            </p>
                          ) : (
                            <div className="grid grid-cols-[3rem_1fr_4.5rem] gap-x-2 gap-y-1 items-center text-xs">
                              {changed.map((x) => (
                                <React.Fragment key={x.hour}>
                                  <span className="tabular-nums text-foreground">{hh(x.hour)}</span>
                                  <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        x.hour === min?.hour ? 'bg-amber-500' : 'bg-blue-500'
                                      }`}
                                      style={{ width: `${(x.after / max) * 100}%` }}
                                    />
                                  </div>
                                  <span className="text-right tabular-nums">
                                    <b
                                      className={
                                        x.hour === min?.hour ? 'text-amber-700' : 'text-foreground'
                                      }
                                    >
                                      {x.after}
                                    </b>{' '}
                                    <span className="text-muted-foreground">(hoy {x.before})</span>
                                  </span>
                                </React.Fragment>
                              ))}
                            </div>
                          )}
                          {min && (
                            <p className="text-xs font-semibold text-amber-800 mt-1.5">
                              Lo más bajo: {min.after} {plural} a las {hh(min.hour)}
                            </p>
                          )}
                          <p className="text-[11px] text-muted-foreground">
                            Solo salen las horas que cambian. Si eliges otro turno arriba, se
                            recalcula.
                          </p>
                        </div>
                      );
                    })()}
                    {waiting && (
                      <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5">
                        Esperando que {comp?.name ?? 'la compañera'} acepte el cambio en su Mis
                        turnos.
                      </p>
                    )}
                  </div>
                )}

                {r.status === 'pendiente'
                  ? canResponder && (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          value={notes[r.id] ?? ''}
                          onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                          placeholder="Respuesta (opcional)"
                          maxLength={300}
                          className="flex-1 px-3 py-2 rounded-xl border border-border bg-background text-sm"
                        />
                        <div className="grid grid-cols-2 gap-2 sm:flex">
                          <button
                            type="button"
                            disabled={busy === r.id}
                            onClick={() => resolve(r, false)}
                            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 text-red-700 bg-red-50 text-sm font-semibold disabled:opacity-50"
                          >
                            <X size={15} />
                            Rechazar
                          </button>
                          {r.companera_status === 'por_preaprobar' ? (
                            <button
                              type="button"
                              disabled={busy === r.id}
                              onClick={() => preapprove(r)}
                              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
                            >
                              <Check size={15} />
                              Pre aprobar
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy === r.id || waiting}
                              title={waiting ? 'Falta que la compañera acepte' : undefined}
                              onClick={() => resolve(r, true)}
                              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
                            >
                              <Check size={15} />
                              Aprobar
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  : (r.respuesta || r.resolved_by_email) && (
                      <p className="text-xs text-muted-foreground">
                        {r.respuesta && <>Respuesta: «{r.respuesta}» </>}
                        {r.resolved_by_email && <>· {r.resolved_by_email}</>}
                      </p>
                    )}
                {r.status === 'aprobada' &&
                  (r.tipo === 'libre' || r.tipo === 'permiso') &&
                  permisoDe(r) && (
                    <button
                      type="button"
                      onClick={() =>
                        imprimirHoja(permisoDe(r)!, w, {
                          fecha: r.created_at.slice(0, 10),
                          autorizada: (r.resolved_at ?? r.created_at).slice(0, 10),
                        })
                      }
                      className="self-start flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border text-sm font-semibold hover:bg-muted/50"
                    >
                      <Printer size={15} />
                      Imprimir hoja de permiso
                    </button>
                  )}
                {/* Pendiente: la hoja sale con lo que se eligió, sin marcar la resolución */}
                {r.status === 'pendiente' &&
                  !pre &&
                  (r.tipo === 'libre' || r.tipo === 'permiso') &&
                  pick.turno === 'DESC' &&
                  HOJA.includes(pick.dia) && (
                    <button
                      type="button"
                      onClick={() =>
                        imprimirHojaPermiso({
                          nombre: w?.name ?? '',
                          cargo: w?.cargo || w?.role || '',
                          area: w?.area ?? '',
                          tipo: pick.dia as HojaPermiso['tipo'],
                          desde: r.fecha,
                          hasta: esRango(r) ? r.hasta! : r.fecha,
                          observacion: r.motivo,
                          fecha: r.created_at.slice(0, 10),
                        })
                      }
                      className="self-start flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border text-sm font-semibold hover:bg-muted/50"
                    >
                      <Printer size={15} />
                      Imprimir hoja de permiso
                    </button>
                  )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
