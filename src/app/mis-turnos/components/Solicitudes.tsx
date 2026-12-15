'use client';
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Plus,
  X,
  XCircle,
} from 'lucide-react';
import { getPublicSupabase } from '@/lib/supabase/publicClient';
import { EVENTO_CAMBIO } from '@/lib/misTurnosVivo';
import { Adorno, useTema } from './DecoracionNavidad';

// Solicitudes de la trabajadora: pedir un día libre o un cambio de turno, y ver cómo van.
// El día libre es de dos tipos: «libre» (para la malla del mes siguiente) o «permiso»
// (un día del mes en curso, con o sin goce). En los dos puede marcar cumpleaños o vacaciones.

type Tipo = 'libre' | 'permiso' | 'cambio' | 'intercambio';
/** Motivo del día: '' = descanso (solo día libre) */
type Motivo = '' | 'PERMISO_CG' | 'PERMISO_SG' | 'CUMPLEANOS' | 'VACACIONES';

// Motivos que se pueden marcar en cada tipo
const MOTIVOS: Record<'libre' | 'permiso', readonly (readonly [Motivo, string])[]> = {
  libre: [
    ['', 'Descanso'],
    ['CUMPLEANOS', 'Cumpleaños'],
    ['VACACIONES', 'Vacaciones'],
  ],
  permiso: [
    ['PERMISO_CG', 'Con goce de sueldo'],
    ['PERMISO_SG', 'Sin goce de sueldo'],
    ['CUMPLEANOS', 'Cumpleaños'],
    ['VACACIONES', 'Vacaciones'],
  ],
};

// Al pasar de día libre a permiso (o al revés) se mantiene el motivo si existe en los dos
const motivoPara = (t: Tipo, m: Motivo): Motivo =>
  m === 'CUMPLEANOS' || m === 'VACACIONES' ? m : t === 'permiso' ? 'PERMISO_CG' : '';

interface Request {
  id: string;
  tipo: Tipo;
  fecha: string;
  /** Vacaciones de varios días: último día */
  hasta?: string | null;
  turno_actual: string;
  turno_pedido: string;
  /** Cambio con compañera: los turnos que le sirven (puede marcar varios) */
  turnos_opciones?: string[];
  /** Cambio con compañera: por_preaprobar → elegir → pendiente (responde ella) → aceptada */
  companera_status: '' | 'por_preaprobar' | 'elegir' | 'pendiente' | 'aceptada' | 'rechazada';
  turno_companera?: string;
  /** La hizo ella (si no, se la pidió una compañera) */
  mia: boolean;
  /** Nombre de la compañera del cambio */
  otra: string | null;
  motivo: string;
  status: 'pendiente' | 'aprobada' | 'rechazada' | 'cancelada';
  respuesta: string;
}

interface ShiftOption {
  code: string;
  start: string;
  end: string;
}

// De las compañeras solo llega el nombre: no se muestran sus horarios
interface Coworker {
  id: string;
  name: string;
  /** Cuál de los turnos que ella marcó tiene la compañera */
  turno: string;
}

// "HH:MM" a minutos, para ordenar por hora
const toMinutes = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

// Por hora de entrada y, si empiezan igual, por hora de salida
const byHour = (a: ShiftOption, b: ShiftOption) =>
  toMinutes(a.start) - toMinutes(b.start) || toMinutes(a.end) - toMinutes(b.end);

const STATUS: Record<Request['status'], { label: string; cls: string }> = {
  pendiente: { label: 'Pendiente', cls: 'bg-amber-100 text-amber-900' },
  aprobada: { label: 'Aprobada', cls: 'bg-green-100 text-green-800' },
  rechazada: { label: 'Rechazada', cls: 'bg-red-100 text-red-700' },
  cancelada: { label: 'Cancelada', cls: 'bg-gray-100 text-gray-600' },
};

const DOW = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function fechaText(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${DOW[date.getDay()]} ${d} de ${MONTHS[m - 1]}`;
}

const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(
    2,
    '0'
  )}`;

// Días entre dos fechas, contando las dos
function diasEntre(a: string, b: string) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
}

function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoOf(new Date(y, m - 1, d + n));
}

// «lunes 7 al viernes 18 de diciembre» o «lunes 28 de diciembre al viernes 8 de enero»
function rangoText(a: string, b: string) {
  const fa = fechaText(a);
  const fb = fechaText(b);
  return a.slice(0, 7) === b.slice(0, 7)
    ? `${fa.replace(/ de \S+$/, '')} al ${fb}`
    : `${fa} al ${fb}`;
}

function todayIso() {
  return isoOf(new Date());
}

// «Pedir turno» se pide solo para el mes siguiente: el mes en curso ya está armado
function nextMonth() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 2, 0);
  return { min: isoOf(first), max: isoOf(last), name: MONTHS[first.getMonth()] };
}

// Día libre y permiso: desde el lunes de la semana siguiente (la jefatura programa por semana)
function lunesSiguiente() {
  const now = new Date();
  return addDays(isoOf(now), (8 - now.getDay()) % 7 || 7);
}

// Permiso: desde el lunes de la semana siguiente hasta fin del mes en curso
function thisMonth() {
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { min: lunesSiguiente(), max: isoOf(last), name: MONTHS[now.getMonth()] };
}

export default function Solicitudes({
  token,
  fecha,
  onSessionEnd,
  onPendientes,
}: {
  token: string;
  /** Avisa cuántas solicitudes siguen pendientes (para la campanita) */
  onPendientes?: (n: number) => void;
  /** Día elegido en el calendario (YYYY-MM-DD), para partir con ese día */
  fecha: string | null;
  onSessionEnd: () => void;
}) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [shifts, setShifts] = useState<ShiftOption[]>([]);
  const [open, setOpen] = useState(false);
  const [tipo, setTipo] = useState<Tipo>('libre');
  // Turnos que hay ese día entre sus compañeras (sin nombres)
  const [dayShifts, setDayShifts] = useState<ShiftOption[] | null>(null);
  const [mine, setMine] = useState('');
  // Elegir compañera después de la pre aprobación
  const [picking, setPicking] = useState<string | null>(null);
  const [coworkers, setCoworkers] = useState<Coworker[] | null>(null);
  const [companera, setCompanera] = useState('');
  const [pickError, setPickError] = useState('');
  const [day, setDay] = useState('');
  // Vacaciones: hasta qué día (vacío = un solo día)
  const [hasta, setHasta] = useState('');
  const [turno, setTurno] = useState('');
  // Con compañera: puede marcar varios turnos que le sirven
  const [turnos, setTurnos] = useState<string[]>([]);
  const [motivo, setMotivo] = useState('');
  // Día libre o permiso: el motivo (con o sin goce, cumpleaños, vacaciones)
  const [goce, setGoce] = useState<Motivo>('PERMISO_CG');
  const vacaciones = (tipo === 'libre' || tipo === 'permiso') && goce === 'VACACIONES';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const navidad = useTema() === 'navidad';
  // Por defecto se ven solo las pendientes; «Ver todas» muestra también las respondidas
  const [verTodas, setVerTodas] = useState(false);
  const mes = nextMonth();
  const mesActual = thisMonth();
  // Día libre del mes siguiente: tampoco antes del lunes de la semana siguiente
  const mesLibre = { ...mes, min: mes.min > mesActual.min ? mes.min : mesActual.min };
  // Días que se pueden elegir según lo que pide
  const rango =
    tipo === 'libre'
      ? mesLibre
      : tipo === 'cambio'
        ? mes
        : tipo === 'permiso'
          ? mesActual
          : { min: todayIso(), max: undefined as string | undefined };
  const fueraDeRango = (t: Tipo, d: string) =>
    t === 'libre'
      ? d < mesLibre.min || d > mesLibre.max
      : t === 'cambio'
        ? d < mes.min || d > mes.max
        : t === 'permiso'
          ? d < mesActual.min || d > mesActual.max
          : false;

  const loadRequests = useCallback(async () => {
    const { data } = await getPublicSupabase().rpc('mis_turnos_requests', { p_token: token });
    const r = data as { ok: boolean; error?: string; requests?: Request[] } | null;
    if (r?.ok) setRequests(r.requests ?? []);
    else if (r?.error === 'sesion') onSessionEnd();
  }, [token, onSessionEnd]);

  const loadShifts = useCallback(async () => {
    const { data } = await getPublicSupabase().rpc('mis_turnos_shifts', { p_token: token });
    const r = data as { ok: boolean; shifts?: ShiftOption[] } | null;
    if (r?.ok) setShifts([...(r.shifts ?? [])].sort(byHour));
  }, [token]);

  useEffect(() => {
    loadRequests();
    loadShifts();
  }, [loadRequests, loadShifts]);

  useEffect(() => {
    // Solo lo que le toca hacer a ella: elegir compañera o responderle a una compañera
    onPendientes?.(
      requests.filter(
        (x) =>
          x.status === 'pendiente' &&
          ((x.mia && x.companera_status === 'elegir') ||
            (!x.mia && x.companera_status === 'pendiente'))
      ).length
    );
  }, [requests, onPendientes]);

  // En vivo: si la jefatura o una compañera responde, la lista se actualiza sola
  useEffect(() => {
    const onCambio = () => loadRequests();
    window.addEventListener(EVENTO_CAMBIO, onCambio);
    return () => window.removeEventListener(EVENTO_CAMBIO, onCambio);
  }, [loadRequests]);

  // Turnos que tienen ese día sus compañeras, distintos al suyo
  useEffect(() => {
    if (!open || tipo !== 'intercambio' || !day) return;
    let active = true;
    setDayShifts(null);
    setTurnos([]);
    getPublicSupabase()
      .rpc('mis_turnos_day_shifts', { p_token: token, p_fecha: day })
      .then(({ data }) => {
        const r = data as { ok: boolean; mine?: string; shifts?: ShiftOption[] } | null;
        if (!active) return;
        setDayShifts(r?.ok ? [...(r.shifts ?? [])].sort(byHour) : []);
        setMine(r?.mine ?? '');
      });
    return () => {
      active = false;
    };
  }, [open, tipo, day, token]);

  // Ya pre aprobada: quiénes tienen ese turno ese día (solo nombres)
  const openPick = async (id: string) => {
    setPicking(id);
    setCoworkers(null);
    setCompanera('');
    setPickError('');
    const { data } = await getPublicSupabase().rpc('mis_turnos_coworkers', {
      p_token: token,
      p_id: id,
    });
    const r = data as { ok: boolean; error?: string; coworkers?: Coworker[] } | null;
    if (r?.error === 'sesion') return onSessionEnd();
    if (!r?.ok) setPickError(r?.error || 'No se pudo cargar.');
    setCoworkers(
      r?.ok ? [...(r.coworkers ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'es')) : []
    );
  };

  const pick = async (id: string) => {
    if (!companera) return setPickError('Elige a la compañera.');
    setSaving(true);
    setPickError('');
    try {
      const { data, error: rpcError } = await getPublicSupabase().rpc('mis_turnos_request_pick', {
        p_token: token,
        p_id: id,
        p_companera: companera,
      });
      if (rpcError) throw rpcError;
      const r = data as { ok: boolean; error?: string };
      if (!r.ok) {
        if (r.error === 'sesion') return onSessionEnd();
        setPickError(r.error || 'No se pudo enviar.');
        return;
      }
      setPicking(null);
      setSent(
        'Listo. Ahora tiene que aceptar tu compañera y después la jefatura. Si no acepta, puedes elegir a otra.'
      );
      await loadRequests();
    } catch {
      setPickError('No se pudo enviar. Revisa tu internet.');
    } finally {
      setSaving(false);
    }
  };

  const openForm = async () => {
    // Parte como día libre o permiso: desde el lunes de la semana siguiente
    const min = mesActual.min;
    const dia = fecha && fecha >= min ? fecha : '';
    setDay(dia);
    setHasta('');
    // Si tocó un día de este mes, parte como permiso; si no, día libre del mes siguiente
    const t: Tipo = dia && dia <= mesActual.max ? 'permiso' : 'libre';
    setTipo(t);
    setGoce(t === 'permiso' ? 'PERMISO_CG' : '');
    setTurno('');
    setTurnos([]);
    setMotivo('');
    setError('');
    setSent('');
    setOpen(true);
    if (shifts.length === 0) await loadShifts();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!day) return setError(vacaciones ? 'Elige desde qué día.' : 'Elige el día.');
    if (vacaciones && hasta && hasta < day)
      return setError('El último día tiene que ser después del primero.');
    if (vacaciones && hasta && diasEntre(day, hasta) > 30)
      return setError('Las vacaciones se piden de hasta 30 días seguidos.');
    if ((tipo === 'libre' || tipo === 'permiso') && day < mesActual.min)
      return setError(
        `El permiso se pide desde la semana siguiente: desde el ${fechaText(mesActual.min)}.`
      );
    if (tipo === 'cambio' && fueraDeRango(tipo, day))
      return setError(`Un turno en especial se pide solo para días de ${mes.name}.`);
    if (tipo === 'libre' && fueraDeRango(tipo, day))
      return setError(
        `El día libre se pide para ${mes.name}. Para un día de ${mesActual.name}, pide permiso.`
      );
    if (tipo === 'permiso' && fueraDeRango(tipo, day))
      return setError(
        `El permiso es para días de ${mesActual.name}. Para ${mes.name}, pide día libre.`
      );
    if (tipo === 'cambio' && !turno) return setError('Elige el turno que quieres.');
    if (tipo === 'intercambio' && turnos.length === 0)
      return setError('Marca al menos un turno que te sirva.');
    setSaving(true);
    setError('');
    try {
      const { data, error: rpcError } = await getPublicSupabase().rpc('mis_turnos_request_create', {
        p_token: token,
        p_tipo: tipo,
        p_fecha: day,
        p_turno:
          tipo === 'libre'
            ? goce || null
            : tipo === 'permiso'
              ? goce
              : tipo === 'intercambio'
                ? turnos[0]
                : turno,
        p_motivo: motivo,
        ...(vacaciones && hasta && hasta > day ? { p_hasta: hasta } : {}),
        ...(tipo === 'intercambio' ? { p_turnos: turnos } : {}),
      });
      if (rpcError) throw rpcError;
      const r = data as { ok: boolean; error?: string };
      if (!r.ok) {
        if (r.error === 'sesion') return onSessionEnd();
        setError(r.error || 'No se pudo enviar.');
        return;
      }
      setOpen(false);
      setSent(
        tipo === 'intercambio'
          ? 'Solicitud enviada. Si la jefatura la pre aprueba, vas a poder elegir con quién cambiar.'
          : 'Solicitud enviada. Te avisamos aquí cuando la respondan.'
      );
      await loadRequests();
    } catch {
      setError('No se pudo enviar. Revisa tu internet.');
    } finally {
      setSaving(false);
    }
  };

  const answer = async (id: string, acepta: boolean) => {
    await getPublicSupabase().rpc('mis_turnos_request_answer', {
      p_token: token,
      p_id: id,
      p_acepta: acepta,
    });
    await loadRequests();
  };

  // Mientras espera a la compañera: le retira la solicitud y vuelve a elegir a otra
  const otra = async (id: string) => {
    const { data } = await getPublicSupabase().rpc('mis_turnos_request_otra', {
      p_token: token,
      p_id: id,
    });
    const r = data as { ok: boolean; error?: string } | null;
    if (r?.error === 'sesion') return onSessionEnd();
    await loadRequests();
    if (r?.ok) openPick(id);
  };

  const cancel = async (id: string) => {
    await getPublicSupabase().rpc('mis_turnos_request_cancel', { p_token: token, p_id: id });
    await loadRequests();
  };

  const shiftText = (code: string) => {
    if (!code || code === 'DESC') return 'libre';
    const s = shifts.find((x) => x.code === code);
    return s ? `${s.start} a ${s.end}` : code;
  };

  // Turnos que le sirven, en texto: «08:00 a 16:00 o 09:00 a 17:00»
  const opcionesText = (r: Request) => {
    const ops = r.turnos_opciones?.length ? r.turnos_opciones : [r.turno_pedido];
    return ops.map(shiftText).join(' o ');
  };

  const title = (r: Request) =>
    r.tipo === 'libre' && !['CUMPLEANOS', 'VACACIONES'].includes(r.turno_pedido)
      ? 'Día libre'
      : r.turno_pedido === 'CUMPLEANOS'
        ? 'Cumpleaños'
        : r.turno_pedido === 'VACACIONES'
          ? 'Vacaciones'
          : r.tipo === 'permiso'
            ? r.turno_pedido === 'PERMISO_SG'
              ? 'Permiso sin goce'
              : r.turno_pedido === 'PERMISO_CG'
                ? 'Permiso con goce'
                : 'Permiso'
            : r.tipo === 'cambio'
              ? 'Cambio de turno'
              : r.mia
                ? r.otra
                  ? `Cambio con ${r.otra}`
                  : 'Cambio con compañera'
                : `${r.otra ?? 'Una compañera'} te pide cambiar`;

  // Estado que ve ella en un cambio con compañera: pre aprobación, elegir, que acepte la compañera
  const statusOf = (r: Request) => {
    if (r.status === 'pendiente' && r.companera_status === 'por_preaprobar')
      return { label: 'Esperando a la jefatura', cls: 'bg-amber-100 text-amber-900' };
    if (r.status === 'pendiente' && r.companera_status === 'elegir')
      return { label: 'Pre aprobada: elige compañera', cls: 'bg-blue-100 text-blue-800' };
    if (r.status === 'pendiente' && r.companera_status === 'pendiente')
      return r.mia
        ? { label: 'Esperando a tu compañera', cls: 'bg-amber-100 text-amber-900' }
        : { label: 'Te toca responder', cls: 'bg-blue-100 text-blue-800' };
    return STATUS[r.status];
  };

  return (
    <div
      id="solicitudes"
      className="scroll-mt-3 bg-white shadow-[0_8px_24px_-10px_rgba(30,64,175,0.25)] rounded-3xl overflow-hidden"
    >
      <div
        className={`relative bg-violet-50 px-4 py-3 flex items-center justify-between gap-2 ${navidad ? 'pr-20' : ''}`}
      >
        {navidad && (
          <>
            <Adorno nombre="rama-esquina" className="-top-7 -right-3 w-[78px] rotate-[200deg]" />
            <Adorno nombre="esfera-dorada" className="top-0 right-[58px] w-[20px]" />
          </>
        )}
        <span className="flex items-center gap-2.5 text-[17px] font-bold text-slate-900">
          <span className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center">
            <ClipboardCheck size={20} aria-hidden="true" />
          </span>
          Mis Solicitudes
        </span>
        {requests.some((x) => x.status !== 'pendiente') && (
          <button
            type="button"
            onClick={() => setVerTodas((v) => !v)}
            className="text-[13px] font-semibold text-slate-600 flex items-center gap-0.5"
          >
            {verTodas ? 'Solo pendientes' : 'Ver todas'}
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="p-4 flex flex-col gap-3">
        {sent && !open && (
          <p className="text-sm text-green-800 bg-green-50 rounded-lg px-2.5 py-2">{sent}</p>
        )}

        {open && (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-1 bg-gray-100 p-1 rounded-xl">
              {(
                [
                  ['libre', 'Día libre'],
                  ['cambio', 'Pedir turno'],
                  ['intercambio', 'Con compañera'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    // «Día libre» parte según el día elegido: este mes es permiso
                    const t: Tipo =
                      key === 'libre' && day && !fueraDeRango('permiso', day) ? 'permiso' : key;
                    setTipo(t);
                    setGoce((g) => motivoPara(t, g));
                    if (day && fueraDeRango(t, day)) setDay('');
                  }}
                  aria-pressed={
                    key === 'libre' ? tipo === 'libre' || tipo === 'permiso' : tipo === key
                  }
                  className={`py-2.5 px-1 rounded-lg text-[13px] leading-tight font-bold ${
                    (key === 'libre' ? tipo === 'libre' || tipo === 'permiso' : tipo === key)
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {(tipo === 'libre' || tipo === 'permiso') && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-gray-700">¿Para cuándo?</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['libre', `Libre en ${mes.name}`, 'Para la próxima malla'],
                      ['permiso', `Permiso en ${mesActual.name}`, 'Desde la semana siguiente'],
                    ] as const
                  )
                    // El último día del mes ya no quedan días para pedir permiso
                    .filter(([key]) => key === 'libre' || mesActual.min <= mesActual.max)
                    .map(([key, label, sub]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setTipo(key);
                          setGoce((g) => motivoPara(key, g));
                          if (day && fueraDeRango(key, day)) setDay('');
                        }}
                        aria-pressed={tipo === key}
                        className={`text-left px-3 py-2.5 rounded-xl border-2 ${
                          tipo === key ? 'border-blue-700 bg-blue-50' : 'border-gray-200 bg-white'
                        }`}
                      >
                        <span className="block text-[14px] font-bold text-gray-900">{label}</span>
                        <span className="block text-[12px] text-gray-500 leading-tight mt-0.5">
                          {sub}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {(tipo === 'libre' || tipo === 'permiso') && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-gray-700">
                  {tipo === 'libre' ? 'Tipo de día libre' : 'Tipo de permiso'}
                </span>
                <div
                  className={`grid ${
                    tipo === 'libre' ? 'grid-cols-3' : 'grid-cols-2'
                  } gap-1 bg-gray-100 p-1 rounded-xl`}
                >
                  {MOTIVOS[tipo].map(([key, label]) => (
                    <button
                      key={key || 'DESC'}
                      type="button"
                      onClick={() => setGoce(key)}
                      aria-pressed={goce === key}
                      className={`py-2.5 px-1 rounded-lg text-[13px] leading-tight font-bold ${
                        goce === key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-gray-700">
                {vacaciones ? 'Desde' : 'Día'}
              </span>
              <input
                type="date"
                value={day}
                min={rango.min}
                max={rango.max}
                onChange={(e) => setDay(e.target.value)}
                className="h-12 px-3 rounded-xl border border-gray-300 bg-gray-50 text-base"
              />
              {tipo === 'cambio' && (
                <span className="text-[13px] text-gray-500">
                  Pide el horario que necesitas un día de {mes.name}. El mes en curso ya está
                  armado.
                </span>
              )}
              {tipo === 'libre' && (
                <span className="text-[13px] text-gray-500">
                  {vacaciones ? 'El primer día es' : 'Elige un día'}{' '}
                  {mesLibre.min > mes.min
                    ? `desde el ${fechaText(mesLibre.min)}`
                    : `de ${mes.name}`}
                  . Si lo aprueban, queda{' '}
                  {goce === 'CUMPLEANOS'
                    ? 'como cumpleaños'
                    : goce === 'VACACIONES'
                      ? 'como vacaciones'
                      : 'libre'}{' '}
                  en la malla de {mes.name}.
                </span>
              )}
              {tipo === 'permiso' && (
                <span className="text-[13px] text-gray-500">
                  {vacaciones ? 'El primer día es' : 'Elige un día'} desde el{' '}
                  {fechaText(mesActual.min)}: se pide desde la semana siguiente. Si lo aprueban,{' '}
                  {goce === 'CUMPLEANOS'
                    ? 'queda como cumpleaños.'
                    : goce === 'VACACIONES'
                      ? 'queda como vacaciones y se firma la hoja.'
                      : 'queda como permiso y se firma la hoja de permiso.'}
                </span>
              )}
            </label>

            {vacaciones && (
              <label className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-gray-700">Hasta</span>
                <input
                  type="date"
                  value={hasta}
                  min={day || rango.min}
                  max={day ? addDays(day, 29) : undefined}
                  onChange={(e) => setHasta(e.target.value)}
                  className="h-12 px-3 rounded-xl border border-gray-300 bg-gray-50 text-base"
                />
                <span className="text-[13px] text-gray-500">
                  {day && hasta && hasta > day
                    ? `${diasEntre(day, hasta)} días. Los días que ya tienes libres siguen libres.`
                    : 'Último día de vacaciones. Si es un solo día, déjalo vacío.'}
                </span>
              </label>
            )}

            {tipo === 'cambio' && (
              <label className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-gray-700">Turno que quieres</span>
                <select
                  value={turno}
                  onChange={(e) => setTurno(e.target.value)}
                  className="h-12 px-3 rounded-xl border border-gray-300 bg-gray-50 text-base"
                >
                  <option value="">Elige un turno</option>
                  {shifts.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.start} a {s.end}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {tipo === 'intercambio' && day && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-gray-700">
                  Turnos que te sirven {mine && <>(tú tienes {shiftText(mine)})</>}
                </span>
                {dayShifts === null ? (
                  <p className="text-sm text-gray-500">Buscando turnos…</p>
                ) : dayShifts.length === 0 ? (
                  <p className="text-sm text-gray-500">Ese día no hay otros turnos para cambiar.</p>
                ) : (
                  <div className="flex flex-col rounded-xl border border-gray-300 overflow-hidden max-h-64 overflow-y-auto">
                    {dayShifts.map((sh) => (
                      <label
                        key={sh.code}
                        className={`flex items-center gap-3 px-3 py-2.5 border-b border-gray-100 last:border-b-0 ${
                          turnos.includes(sh.code) ? 'bg-blue-50' : 'bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={turnos.includes(sh.code)}
                          onChange={(e) =>
                            setTurnos((prev) =>
                              e.target.checked
                                ? [...prev, sh.code]
                                : prev.filter((c) => c !== sh.code)
                            )
                          }
                          className="w-5 h-5 accent-blue-700"
                        />
                        <span className="text-sm font-semibold text-gray-900">
                          {sh.start} a {sh.end}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="text-[13px] text-gray-500">
                  Puedes marcar varios. Si la jefatura lo pre aprueba, después eliges con qué
                  compañera cambiar, y si una no acepta, puedes elegir a otra.
                </p>
              </div>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-gray-700">Motivo (opcional)</span>
              <textarea
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={300}
                rows={2}
                className="px-3 py-2.5 rounded-xl border border-gray-300 bg-gray-50 text-base"
              />
            </label>

            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-12 rounded-xl border border-gray-300 text-gray-700 font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-12 rounded-xl bg-blue-700 text-white font-bold disabled:opacity-60"
              >
                {saving ? 'Enviando...' : 'Enviar'}
              </button>
            </div>
          </form>
        )}

        {requests.length === 0 && !open ? (
          <p className="text-[13px] text-gray-500">
            Si necesitas un día libre o cambiar un turno, pídelo aquí.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-100">
            {(verTodas ? requests : requests.filter((x) => x.status === 'pendiente')).map((r) => {
              const st = statusOf(r);
              const noAcepto = /no aceptó/.test(r.respuesta);
              // Etiqueta corta a la derecha, como en el diseño
              const pill =
                r.status === 'pendiente'
                  ? { Icon: Clock, label: 'Pendiente', cls: 'bg-amber-100 text-amber-800' }
                  : r.status === 'aprobada'
                    ? { Icon: CheckCircle2, label: 'Aprobada', cls: 'bg-green-100 text-green-800' }
                    : r.status === 'rechazada'
                      ? { Icon: XCircle, label: 'Rechazada', cls: 'bg-red-100 text-red-700' }
                      : { Icon: X, label: 'Cancelada', cls: 'bg-slate-100 text-slate-600' };
              // Turno con que quedaría (o quedó)
              const turnoTxt =
                r.tipo === 'libre' || r.tipo === 'permiso'
                  ? ''
                  : r.tipo === 'cambio'
                    ? r.turno_actual
                      ? `${shiftText(r.turno_actual)} → ${shiftText(r.turno_pedido)}`
                      : shiftText(r.turno_pedido)
                    : r.mia &&
                        r.status === 'pendiente' &&
                        (r.companera_status === 'por_preaprobar' || r.companera_status === 'elegir')
                      ? opcionesText(r)
                      : shiftText(r.mia ? r.turno_pedido : r.turno_companera || r.turno_actual);
              const fecha =
                r.hasta && r.hasta > r.fecha
                  ? `${rangoText(r.fecha, r.hasta)} (${diasEntre(r.fecha, r.hasta)} días)`
                  : fechaText(r.fecha);
              return (
                <li key={r.id} className="py-3 first:pt-0 last:pb-0 flex gap-3">
                  <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[15px] font-bold text-gray-900 pt-0.5">{title(r)}</p>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 text-[12px] font-semibold rounded-full px-2.5 py-1 ${pill.cls}`}
                      >
                        <pill.Icon size={13} aria-hidden="true" />
                        {pill.label}
                      </span>
                    </div>
                    <p className="-mt-1 text-[13px] text-gray-700">
                      {fecha.charAt(0).toUpperCase() + fecha.slice(1)}
                      {turnoTxt && ` • ${turnoTxt}`}
                    </p>
                    {r.status === 'pendiente' && (
                      <p className="flex items-center gap-1.5 text-[13px] text-gray-500">
                        <Clock size={14} className="shrink-0" aria-hidden="true" />
                        {st.label === 'Pendiente' ? 'Esperando respuesta de la jefatura' : st.label}
                      </p>
                    )}
                    {/* Pasos del cambio con compañera */}
                    {r.tipo === 'intercambio' &&
                      r.mia &&
                      r.status === 'pendiente' &&
                      (() => {
                        const paso = ['por_preaprobar', 'elegir', 'pendiente', 'aceptada'].indexOf(
                          r.companera_status
                        );
                        if (paso < 0) return null;
                        return (
                          <div className="flex gap-1" aria-label={`Paso ${paso + 1} de 4`}>
                            {['Jefatura', 'Eliges', 'Compañera', 'Aprobación'].map((label, n) => (
                              <div key={label} className="flex-1 min-w-0">
                                <div
                                  className={`h-1.5 rounded-full ${
                                    n < paso
                                      ? 'bg-blue-600'
                                      : n === paso
                                        ? 'bg-blue-300'
                                        : 'bg-slate-200'
                                  }`}
                                />
                                <p
                                  className={`mt-0.5 text-[10px] truncate ${
                                    n === paso ? 'font-bold text-blue-800' : 'text-slate-400'
                                  }`}
                                >
                                  {label}
                                </p>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    {r.motivo && <p className="text-[13px] text-gray-500">«{r.motivo}»</p>}
                    {r.respuesta &&
                      (noAcepto && r.status === 'pendiente' ? (
                        <p className="flex items-start gap-1.5 text-[13px] text-amber-900 bg-amber-50 rounded-lg px-2.5 py-1.5">
                          <AlertCircle size={15} className="shrink-0 mt-px" aria-hidden="true" />
                          {r.respuesta}
                        </p>
                      ) : (
                        <p className="text-[13px] text-gray-700 bg-slate-100/70 rounded-lg px-2.5 py-1.5">
                          {r.respuesta}
                        </p>
                      ))}
                    {!r.mia && r.status === 'pendiente' && r.companera_status === 'pendiente' && (
                      <div className="grid grid-cols-2 gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => answer(r.id, false)}
                          className="h-11 rounded-xl border border-gray-300 text-gray-700 text-sm font-semibold"
                        >
                          No acepto
                        </button>
                        <button
                          type="button"
                          onClick={() => answer(r.id, true)}
                          className="h-11 rounded-xl bg-blue-700 text-white text-sm font-bold"
                        >
                          Acepto el cambio
                        </button>
                      </div>
                    )}
                    {r.mia &&
                      r.status === 'pendiente' &&
                      r.companera_status === 'elegir' &&
                      (picking !== r.id ? (
                        <button
                          type="button"
                          onClick={() => openPick(r.id)}
                          className="self-start h-11 px-3.5 rounded-xl bg-blue-700 text-white text-sm font-bold"
                        >
                          {noAcepto ? 'Elegir otra compañera' : 'Elegir compañera'}
                        </button>
                      ) : (
                        <div className="flex flex-col gap-2 mt-1">
                          <span className="text-sm font-semibold text-gray-700">
                            Compañeras con {opcionesText(r)} ese día:
                          </span>
                          {coworkers === null ? (
                            <p className="text-sm text-gray-500">Buscando compañeras…</p>
                          ) : coworkers.length === 0 ? (
                            <p className="text-sm text-gray-500">
                              No queda ninguna compañera con ese turno ese día. Puedes cancelar la
                              solicitud y hacer otra.
                            </p>
                          ) : (
                            <div className="flex flex-col rounded-xl border border-gray-300 overflow-hidden max-h-64 overflow-y-auto">
                              {coworkers.map((c) => (
                                <label
                                  key={c.id}
                                  className={`flex items-center gap-3 px-3 py-2.5 border-b border-gray-100 last:border-b-0 ${
                                    companera === c.id ? 'bg-blue-50' : 'bg-white'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`companera-${r.id}`}
                                    checked={companera === c.id}
                                    onChange={() => setCompanera(c.id)}
                                    className="w-5 h-5 accent-blue-700"
                                  />
                                  <span className="flex-1 min-w-0 text-sm font-semibold text-gray-900 truncate">
                                    {c.name}
                                  </span>
                                  {(r.turnos_opciones?.length ?? 0) > 1 && (
                                    <span className="shrink-0 text-[13px] text-gray-600">
                                      quedarías {shiftText(c.turno)}
                                    </span>
                                  )}
                                </label>
                              ))}
                            </div>
                          )}
                          {pickError && (
                            <p role="alert" className="text-sm text-red-700">
                              {pickError}
                            </p>
                          )}
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setPicking(null)}
                              className="h-11 rounded-xl border border-gray-300 text-gray-700 text-sm font-semibold"
                            >
                              Volver
                            </button>
                            <button
                              type="button"
                              disabled={saving || !coworkers?.length}
                              onClick={() => pick(r.id)}
                              className="h-11 rounded-xl bg-blue-700 text-white text-sm font-bold disabled:opacity-60"
                            >
                              {saving ? 'Enviando...' : 'Pedirle el cambio'}
                            </button>
                          </div>
                        </div>
                      ))}
                    {r.mia && r.status === 'pendiente' && r.companera_status === 'pendiente' && (
                      <button
                        type="button"
                        onClick={() => otra(r.id)}
                        className="self-start h-10 px-3 rounded-xl border border-gray-300 text-gray-700 text-[13px] font-semibold"
                      >
                        Pedírselo a otra compañera
                      </button>
                    )}
                    {r.mia && r.status === 'pendiente' && (
                      <button
                        type="button"
                        onClick={() => cancel(r.id)}
                        className="self-start text-[12px] text-gray-500 flex items-center gap-1"
                      >
                        <X size={13} />
                        Cancelar solicitud
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {!open && (
          <button
            type="button"
            onClick={openForm}
            className="h-11 rounded-full bg-blue-700 text-white text-[14px] font-bold flex items-center justify-center gap-1.5"
          >
            <Plus size={17} aria-hidden="true" />
            Hacer una solicitud
          </button>
        )}
      </div>
    </div>
  );
}
