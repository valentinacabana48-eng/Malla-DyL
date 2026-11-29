'use client';
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { useAuth } from '@/context/AuthContext';
import { safeInitials } from '@/lib/initials';
import { nombreBonito } from '@/lib/nombres';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ShiftCode = string | null;

export interface Shift {
  code: string;
  label: string;
  start: string;
  end: string;
  colorClass: string;
  legendColor: string;
  colacion: number;
  /** Sucursal dueña del turno; null/undefined = turno compartido por todas */
  sucursal?: string | null;
}

/** Turnos que se pueden asignar en esas sucursales: los compartidos y los propios de cada una */
export function shiftsForSucursales(
  shifts: Record<string, Shift>,
  sucursales: string[]
): Record<string, Shift> {
  return Object.fromEntries(
    Object.entries(shifts).filter(([, s]) => !s.sucursal || sucursales.includes(s.sucursal))
  );
}

// ─── Non-working day types ─────────────────────────────────────────────────────

export interface NonWorkingType {
  code: string;
  label: string;
  colorClass: string;
  legendColor: string;
  maxDaysPerMonth: number | null;
  icon: string;
  /** Tipo antiguo: se sigue mostrando donde ya existe, pero no se ofrece para asignar */
  legacy?: boolean;
}

export const NON_WORKING_TYPES: NonWorkingType[] = [
  {
    code: 'DESCANSO',
    label: 'Descanso',
    colorClass: 'bg-slate-50 text-slate-400 border border-slate-200',
    legendColor: 'bg-slate-400',
    maxDaysPerMonth: null,
    icon: '😴',
  },
  {
    code: 'NT',
    label: 'No trabajaba',
    colorClass: 'bg-gray-100 text-gray-500 border border-gray-300',
    legendColor: 'bg-gray-400',
    maxDaysPerMonth: null,
    icon: '🚫',
  },
  {
    code: 'FERIADO',
    label: 'Feriado',
    colorClass: 'bg-red-100 text-red-700 border border-red-300',
    legendColor: 'bg-red-500',
    maxDaysPerMonth: null,
    icon: '🇨🇱',
  },
  {
    code: 'LICENCIA',
    label: 'Licencia',
    colorClass: 'bg-violet-100 text-violet-800 border border-violet-300',
    legendColor: 'bg-violet-500',
    maxDaysPerMonth: null,
    icon: '🏥',
  },
  {
    code: 'CUMPLEANOS',
    label: 'Cumpleaños',
    colorClass: 'bg-pink-100 text-pink-700 border border-pink-300',
    legendColor: 'bg-pink-400',
    maxDaysPerMonth: 1,
    icon: '🎂',
  },
  {
    code: 'PERMISO_CG',
    label: 'Permiso con goce',
    colorClass: 'bg-teal-100 text-teal-800 border border-teal-300',
    legendColor: 'bg-teal-500',
    maxDaysPerMonth: 3,
    icon: '📋',
  },
  {
    code: 'PERMISO_SG',
    label: 'Permiso sin goce',
    colorClass: 'bg-orange-100 text-orange-800 border border-orange-300',
    legendColor: 'bg-orange-500',
    maxDaysPerMonth: 3,
    icon: '📝',
  },
  {
    // Días cargados antes de separar con/sin goce
    code: 'PERMISO',
    label: 'Permiso',
    colorClass: 'bg-teal-100 text-teal-800 border border-teal-300',
    legendColor: 'bg-teal-500',
    maxDaysPerMonth: 3,
    icon: '📋',
    legacy: true,
  },
  {
    code: 'VACACIONES',
    label: 'Vacaciones',
    colorClass: 'bg-cyan-100 text-cyan-800 border border-cyan-300',
    legendColor: 'bg-cyan-500',
    maxDaysPerMonth: null,
    icon: '🌴',
  },
];

export const NON_WORKING_COLOR_OPTIONS = [
  {
    label: 'Gris',
    colorClass: 'bg-slate-100 text-slate-700 border border-slate-300',
    legendColor: 'bg-slate-400',
  },
  {
    label: 'Violeta',
    colorClass: 'bg-violet-100 text-violet-800 border border-violet-300',
    legendColor: 'bg-violet-500',
  },
  {
    label: 'Rosado',
    colorClass: 'bg-pink-100 text-pink-700 border border-pink-300',
    legendColor: 'bg-pink-400',
  },
  {
    label: 'Teal',
    colorClass: 'bg-teal-100 text-teal-800 border border-teal-300',
    legendColor: 'bg-teal-500',
  },
  {
    label: 'Celeste',
    colorClass: 'bg-cyan-100 text-cyan-800 border border-cyan-300',
    legendColor: 'bg-cyan-500',
  },
  {
    label: 'Índigo',
    colorClass: 'bg-indigo-100 text-indigo-800 border border-indigo-300',
    legendColor: 'bg-indigo-500',
  },
  {
    label: 'Morado',
    colorClass: 'bg-purple-100 text-purple-800 border border-purple-300',
    legendColor: 'bg-purple-500',
  },
  {
    label: 'Naranja',
    colorClass: 'bg-orange-100 text-orange-800 border border-orange-300',
    legendColor: 'bg-orange-400',
  },
  {
    label: 'Rojo',
    colorClass: 'bg-red-100 text-red-800 border border-red-300',
    legendColor: 'bg-red-500',
  },
  {
    label: 'Fucsia',
    colorClass: 'bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-300',
    legendColor: 'bg-fuchsia-500',
  },
];

export type SpecialDaysMonth = Record<string, Record<number, string>>;
export type SpecialDaysData = Record<string, SpecialDaysMonth>;

export interface Worker {
  id: string;
  name: string;
  initials: string;
  rut: string;
  cargo: string;
  role: string;
  sucursal: string;
  area: string;
  horasContratadas: number;
  estado: 'Activo' | 'Inactivo';
  avatarColor: string;
  birthday: string;
  /** Trabaja todos los domingos (p. ej. contratos de fin de semana): sin alerta de domingos libres */
  exentoDomingos?: boolean;
  /** Pasillo fijo (p. ej. reponedoras); '' o undefined = sin pasillo */
  pasillo?: string;
  /** Bodega fija (p. ej. bodegueras); '' o undefined = sin bodega */
  bodega?: string;
  /** Entra a Mis turnos aunque su área no tenga acceso (se cambia solo desde Personal) */
  misTurnosExcepcion?: boolean;
}

/** Hora de colación elegida en la malla para un día (vale solo mientras tenga ese turno) */
export interface ColacionDia {
  turno: string;
  /** "HH:MM" */
  hora: string;
}

/** De dónde sale la hora de colación de un día */
export interface ColacionHora {
  hora: string;
  /** 'dia' = elegida en la malla para ese día · 'area' = la fija del área para ese turno */
  origen: 'dia' | 'area';
}

/** Hora "HH:MM" válida */
export function esHoraColacion(h: string | null | undefined): h is string {
  return !!h && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
}

/**
 * Horas de colación fijas de un área: por sucursal y turno.
 * La clave "*" vale para todas las sucursales: { "*": { M1: "13:00" }, "Casa Matriz": { M1: "13:30" } }
 */
export type ColacionHorasArea = Record<string, Record<string, string>>;
export const TODAS_SUCURSALES = '*';

/** Hora fija para ese turno en el área y sucursal (la de la sucursal gana sobre «Todas») */
export function horaFijaColacion(
  porArea: Record<string, ColacionHorasArea>,
  area: string,
  sucursal: string,
  turno: string
): string | undefined {
  const a = porArea[area];
  if (!a) return undefined;
  const h = a[sucursal]?.[turno] ?? a[TODAS_SUCURSALES]?.[turno];
  return esHoraColacion(h) ? h : undefined;
}

/** "2026-11" + índice de día (0 = día 1) → "2026-11-01" */
export function fechaDeDia(monthKey: string, dayIndex: number): string {
  return `${monthKey}-${String(dayIndex + 1).padStart(2, '0')}`;
}

export type MonthSchedule = Record<string, ShiftCode[]>;
export type ScheduleData = Record<string, MonthSchedule>;
export type AreaCargos = Record<string, string[]>;

export const HORAS_OPTIONS = [10, 20, 30, 42];

export type TipoAusencia = 'LICENCIA' | 'PERMISO_CG' | 'PERMISO_SG' | 'VACACIONES';

/** Licencia, permiso o vacaciones registrados desde la Malla (desde `desde`, `dias` días) */
export interface Licencia {
  id: string;
  workerId: string;
  tipo: TipoAusencia;
  /** Motivo u observación (sale en la hoja de permiso) */
  motivo: string;
  /** Cuándo se registró, "YYYY-MM-DD" */
  creada: string;
  /** Primer día, "YYYY-MM-DD" */
  desde: string;
  dias: number;
  /** Último día de licencia; vuelve el día siguiente */
  hasta: string;
  /** Turno que tenía programado cada día: { "2026-10-22": "M1" } */
  turnos: Record<string, string>;
  /** Día especial que había antes (descanso, etc.), para devolverlo si se quita */
  especiales: Record<string, string>;
  avisoResuelto: boolean;
}

/** "2026-10-22" + n días → "YYYY-MM-DD" (fechas locales, sin problemas de zona horaria) */
export function addDaysISO(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function rowToLicencia(r: Record<string, unknown>): Licencia {
  return {
    id: r.id as string,
    workerId: r.worker_id as string,
    tipo: ((r.tipo as string) || 'LICENCIA') as TipoAusencia,
    motivo: (r.motivo as string) || '',
    creada: ((r.created_at as string) || '').slice(0, 10),
    desde: r.desde as string,
    dias: r.dias as number,
    hasta: (r.hasta as string) || addDaysISO(r.desde as string, (r.dias as number) - 1),
    turnos: (r.turnos as Record<string, string>) || {},
    especiales: (r.especiales as Record<string, string>) || {},
    avisoResuelto: r.aviso_resuelto === true,
  };
}

export interface Sucursal {
  name: string;
  cajas: number;
  /** Pasillos de la sucursal, para asignárselos a las trabajadoras que trabajan por pasillo */
  pasillos: string[];
  /** Bodegas de la sucursal, para asignárselas a las trabajadoras que trabajan en bodega */
  bodegas: string[];
  /** Hora (0–23) desde la que un turno cuenta como de tarde; sin valor = como siempre */
  inicioTarde?: number | null;
}

/** Hora desde la que un turno cuenta como de tarde en el Resumen y la hoja del día */
export const INICIO_TARDE_RESUMEN = 11;
/** Hora desde la que un turno cuenta como de tarde en Mis turnos, Asistencia y la sugerencia */
export const INICIO_TARDE_GENERAL = 12;

/** "3" → "Pasillo 3"; si ya dice "Pasillo…" lo deja igual */
export function pasilloLabel(p: string): string {
  return /^pasillo/i.test(p) ? p : `Pasillo ${p}`;
}

/** "2" → "Bodega 2"; si ya dice "Bodega…" lo deja igual */
export function bodegaLabel(b: string): string {
  return /^bodega/i.test(b) ? b : `Bodega ${b}`;
}

/** Ordena pasillos con los números en orden natural: 2 antes que 10 */
export function sortPasillos(list: string[]): string[] {
  return [...list].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

const DEFAULT_SUCURSALES_DATA: Sucursal[] = [
  { name: 'Mayorista Talca', cajas: 20, pasillos: [], bodegas: [] },
  { name: 'Mayorista Curicó', cajas: 20, pasillos: [], bodegas: [] },
  { name: 'Mayorista Linares', cajas: 20, pasillos: [], bodegas: [] },
  { name: 'Mayorista Rancagua', cajas: 20, pasillos: [], bodegas: [] },
];
const DEFAULT_AREAS = ['Cajas', 'Tesorería', 'Supermercado', 'Bodega'];

const MONTH_NAMES_LIST = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];
export const MESES: string[] = [];
for (let year = 2026; year <= 2030; year++) {
  for (const m of MONTH_NAMES_LIST) {
    MESES.push(`${m} ${year}`);
  }
}

export const DAYS_OF_WEEK_AUG_2026 = [
  'S',
  'D',
  'L',
  'M',
  'M',
  'J',
  'V',
  'S',
  'D',
  'L',
  'M',
  'M',
  'J',
  'V',
  'S',
  'D',
  'L',
  'M',
  'M',
  'J',
  'V',
  'S',
  'D',
  'L',
  'M',
  'M',
  'J',
  'V',
  'S',
  'D',
  'L',
];

export function monthLabelToKey(monthLabel: string): string {
  const MONTH_NAMES: Record<string, number> = {
    Enero: 1,
    Febrero: 2,
    Marzo: 3,
    Abril: 4,
    Mayo: 5,
    Junio: 6,
    Julio: 7,
    Agosto: 8,
    Septiembre: 9,
    Octubre: 10,
    Noviembre: 11,
    Diciembre: 12,
  };
  const parts = monthLabel.split(' ');
  const monthNum = MONTH_NAMES[parts[0]] ?? 1;
  const year = parseInt(parts[1] || '2026', 10);
  return `${year}-${String(monthNum).padStart(2, '0')}`;
}

export function getDaysOfWeekForMonth(monthLabel: string): string[] {
  const MONTH_NAMES: Record<string, number> = {
    Enero: 0,
    Febrero: 1,
    Marzo: 2,
    Abril: 3,
    Mayo: 4,
    Junio: 5,
    Julio: 6,
    Agosto: 7,
    Septiembre: 8,
    Octubre: 9,
    Noviembre: 10,
    Diciembre: 11,
  };
  const parts = monthLabel.split(' ');
  const monthIdx = MONTH_NAMES[parts[0]] ?? 7;
  const year = parseInt(parts[1] || '2026', 10);
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const DOW_LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const result: string[] = [];
  for (let d = 1; d <= 31; d++) {
    if (d <= daysInMonth) {
      const date = new Date(year, monthIdx, d);
      result.push(DOW_LETTERS[date.getDay()]);
    } else {
      result.push('');
    }
  }
  return result;
}

export function getDaysInMonth(monthLabel: string): number {
  const MONTH_NAMES: Record<string, number> = {
    Enero: 0,
    Febrero: 1,
    Marzo: 2,
    Abril: 3,
    Mayo: 4,
    Junio: 5,
    Julio: 6,
    Agosto: 7,
    Septiembre: 8,
    Octubre: 9,
    Noviembre: 10,
    Diciembre: 11,
  };
  const parts = monthLabel.split(' ');
  const monthIdx = MONTH_NAMES[parts[0]] ?? 7;
  const year = parseInt(parts[1] || '2026', 10);
  return new Date(year, monthIdx + 1, 0).getDate();
}

/** Hora "6:00" o "06:00" en minutos, para ordenar turnos (sin hora = al final) */
export function timeToMinutes(t: string | undefined | null): number {
  const m = /^(\d{1,2}):(\d{2})/.exec((t || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : Number.POSITIVE_INFINITY;
}

export function calcNetHours(shift: Shift): number {
  if (!shift.start || !shift.end) return 0;
  const [sh, sm] = shift.start.split(':').map(Number);
  const [eh, em] = shift.end.split(':').map(Number);
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60;
  const grossHours = mins / 60;
  if (grossHours > 5 && shift.colacion > 0) {
    return Math.round((grossHours - shift.colacion / 60) * 100) / 100;
  }
  return Math.round(grossHours * 100) / 100;
}

// ─── Color de los turnos según el tipo ────────────────────────────────────────
// El color ya no se elige: sale solo del horario, para que la malla se lea de un vistazo.
//   Cierre: sale a las 21:00 o más tarde, o pasa la medianoche (p. ej. 17:00–01:30)
//   Media jornada: 6 horas o menos
//   Apertura: entra antes de las 9:00
//   Intermedio: todo lo demás

export type ShiftKind = 'apertura' | 'intermedio' | 'cierre' | 'media';

export const SHIFT_KIND_COLORS: Record<
  ShiftKind,
  { label: string; colorClass: string; legendColor: string }
> = {
  apertura: {
    label: 'Apertura',
    colorClass: 'bg-blue-100 text-blue-800 border border-blue-300',
    legendColor: 'bg-blue-500',
  },
  intermedio: {
    label: 'Intermedio',
    colorClass: 'bg-emerald-100 text-emerald-800 border border-emerald-300',
    legendColor: 'bg-emerald-500',
  },
  cierre: {
    label: 'Cierre',
    colorClass: 'bg-amber-100 text-amber-900 border border-amber-300',
    legendColor: 'bg-amber-400',
  },
  media: {
    label: 'Media jornada',
    colorClass: 'bg-slate-100 text-slate-700 border border-slate-300',
    legendColor: 'bg-slate-400',
  },
};

function toMinutes(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || '');
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}

export function shiftKind(start: string, end: string): ShiftKind | null {
  const a = toMinutes(start);
  const b = toMinutes(end);
  if (a === null || b === null) return null;
  const pasaMedianoche = b < a;
  const largo = pasaMedianoche ? b + 24 * 60 - a : b - a;
  if (pasaMedianoche || b >= 21 * 60) return 'cierre';
  if (largo <= 6 * 60) return 'media';
  if (a < 9 * 60) return 'apertura';
  return 'intermedio';
}

/** Color del turno según su horario; si no tiene horario, el que tenía guardado */
export function shiftColor(
  start: string,
  end: string,
  fallback?: { colorClass: string; legendColor: string }
) {
  const kind = shiftKind(start, end);
  if (!kind) return fallback ?? SHIFT_KIND_COLORS.media;
  const { colorClass, legendColor } = SHIFT_KIND_COLORS[kind];
  return { colorClass, legendColor };
}

export const SHIFT_COLOR_OPTIONS = [
  {
    label: 'Azul',
    colorClass: 'bg-blue-100 text-blue-800 border border-blue-300',
    legendColor: 'bg-blue-500',
  },
  {
    label: 'Verde',
    colorClass: 'bg-green-100 text-green-800 border border-green-300',
    legendColor: 'bg-green-600',
  },
  {
    label: 'Naranja',
    colorClass: 'bg-orange-100 text-orange-800 border border-orange-300',
    legendColor: 'bg-orange-400',
  },
  {
    label: 'Morado',
    colorClass: 'bg-purple-100 text-purple-800 border border-purple-300',
    legendColor: 'bg-purple-500',
  },
  {
    label: 'Rojo',
    colorClass: 'bg-red-100 text-red-800 border border-red-300',
    legendColor: 'bg-red-500',
  },
  {
    label: 'Rosado',
    colorClass: 'bg-pink-100 text-pink-800 border border-pink-300',
    legendColor: 'bg-pink-500',
  },
  {
    label: 'Celeste',
    colorClass: 'bg-cyan-100 text-cyan-800 border border-cyan-300',
    legendColor: 'bg-cyan-500',
  },
  {
    label: 'Amarillo',
    colorClass: 'bg-yellow-100 text-yellow-800 border border-yellow-300',
    legendColor: 'bg-yellow-500',
  },
  {
    label: 'Gris',
    colorClass: 'bg-slate-100 text-slate-700 border border-slate-300',
    legendColor: 'bg-slate-400',
  },
  {
    label: 'Teal',
    colorClass: 'bg-teal-100 text-teal-800 border border-teal-300',
    legendColor: 'bg-teal-500',
  },
];

// ─── Context ──────────────────────────────────────────────────────────────────

interface AppContextValue {
  workers: Worker[];
  shifts: Record<string, Shift>;
  scheduleData: ScheduleData;
  specialDays: SpecialDaysData;
  /** Carga esos meses de la malla si todavía no están ("YYYY-MM") */
  ensureMonths: (monthKeys: string[]) => Promise<void>;
  /** Carga esos meses y devuelve la malla al día (para exportar meses que no se ven) */
  loadMonths: (
    monthKeys: string[]
  ) => Promise<{ scheduleData: ScheduleData; specialDays: SpecialDaysData }>;
  /** Si la malla de ese mes ya está completa */
  isMonthLoaded: (monthKey: string) => boolean;
  sucursales: Sucursal[];
  areas: string[];
  areaCargos: AreaCargos;
  /** Áreas sin acceso a Mis turnos */
  areasSinMisTurnos: string[];
  /** Sucursales de cada área (si el área no está, es para todas) */
  areaSucursales: Record<string, string[]>;
  /** Áreas que hay en esas sucursales ([] = todas las áreas) */
  areasDeSucursales: (sucursales: string[]) => string[];
  /** Con acceso a Mis turnos, solo en estas sucursales / para estos cargos (si no está, todas / todos) */
  misTurnosLimites: Record<string, MisTurnosLimites>;
  /** Hora de colación fija de cada área, por sucursal y turno: { Cajas: { "*": { M1: "13:00" } } } */
  areaColacionHoras: Record<string, ColacionHorasArea>;
  /** Guarda las horas fijas de un área en una sucursal ("*" = todas; {} = ninguna) */
  setAreaColacionHoras: (area: string, sucursal: string, horas: Record<string, string>) => void;
  /**
   * Hora de colación de una persona un día con ese turno: la elegida en la malla para ese día
   * o, si no hay, la fija de su área. null si no tiene hora (o el turno no tiene colación).
   */
  getColacionHora: (
    worker: Pick<Worker, 'id' | 'area' | 'sucursal'>,
    fecha: string,
    turno: ShiftCode | undefined
  ) => ColacionHora | null;
  /** Elige la hora de colación de esos días (hora null = vuelve a la del área) */
  setColacionDias: (
    items: { workerId: string; fecha: string; turno: string; hora: string | null }[]
  ) => Promise<boolean>;
  /** Por qué la trabajadora no entra a Mis turnos según su área (null = sí entra), sin contar la excepción */
  motivoSinMisTurnos: (w: Pick<Worker, 'area' | 'sucursal' | 'cargo'>) => string | null;
  selectedMes: string;
  globalSucursal: string;
  setGlobalSucursal: (s: string) => void;
  globalArea: string;
  setGlobalArea: (a: string) => void;
  /** Cargo elegido al ingresar ('Todos' = todos los cargos del área) */
  globalCargo: string;
  setGlobalCargo: (c: string) => void;
  /** Cargos que esta persona puede ver en un área */
  cargosDeArea: (area: string) => string[];
  customNonWorkingTypes: NonWorkingType[];
  loading: boolean;
  setSelectedMes: (mes: string) => void;
  addWorker: (w: Worker) => void;
  updateWorker: (w: Worker) => void;
  deleteWorker: (id: string) => void;
  addShift: (s: Shift) => void;
  updateShift: (s: Shift) => void;
  deleteShift: (code: string) => void;
  setCellShift: (
    workerId: string,
    dayIndex: number,
    shift: ShiftCode,
    overrideMonthKey?: string
  ) => Promise<boolean>;
  bulkAssign: (
    workerIds: string[],
    dayIndices: number[],
    shift: ShiftCode,
    overrideMonthKey?: string
  ) => Promise<boolean>;
  getScheduleForWorker: (workerId: string) => ShiftCode[];
  setSpecialDay: (
    workerId: string,
    dayIndex: number,
    typeCode: string | null,
    overrideMonthKey?: string
  ) => void;
  bulkAssignSpecialDay: (
    workerIds: string[],
    dayIndices: number[],
    typeCode: string | null,
    overrideMonthKey?: string
  ) => void;
  getSpecialDaysForWorker: (workerId: string) => Record<number, string>;
  addSucursal: (
    name: string,
    cajas?: number,
    pasillos?: string[],
    bodegas?: string[],
    inicioTarde?: number | null
  ) => void;
  updateSucursal: (
    oldName: string,
    newName: string,
    cajas?: number,
    pasillos?: string[],
    bodegas?: string[],
    inicioTarde?: number | null
  ) => void;
  deleteSucursal: (name: string) => void;
  getSucursalCajas: (name: string) => number;
  /** Hora desde la que un turno es de tarde en esa sucursal; si no la tiene, `fallback` */
  getInicioTarde: (sucursal: string | null | undefined, fallback: number) => number;
  addArea: (name: string) => void;
  updateArea: (oldName: string, newName: string) => void;
  deleteArea: (name: string) => void;
  setAreaCargos: (area: string, cargos: string[]) => void;
  setAreaMisTurnos: (area: string, acceso: boolean) => void;
  /** null o [] = el área es para todas las sucursales */
  setAreaSucursales: (area: string, sucursales: string[] | null) => void;
  /** null o [] = todas las sucursales / todos los cargos */
  setAreaMisTurnosLimites: (area: string, limites: MisTurnosLimites) => void;
  setWorkerMisTurnosExcepcion: (workerId: string, excepcion: boolean) => Promise<boolean>;
  addCustomNonWorkingType: (t: NonWorkingType) => void;
  updateCustomNonWorkingType: (t: NonWorkingType) => void;
  deleteCustomNonWorkingType: (code: string) => void;
  getAllNonWorkingTypes: () => NonWorkingType[];
  licencias: Licencia[];
  /**
   * Pone LICENCIA desde `desde` por `dias` días corridos y guarda los turnos que tenía.
   * Un permiso o vacaciones solo marca los días en que tenía turno.
   */
  registrarLicencia: (
    workerId: string,
    desde: string,
    dias: number,
    tipo?: TipoAusencia,
    motivo?: string
  ) => Promise<boolean>;
  /** Quita la licencia y devuelve los turnos que tenía */
  quitarLicencia: (id: string) => Promise<boolean>;
  resolverAvisoLicencia: (id: string) => Promise<void>;
  /** Turno que tenía programado un día de licencia (o undefined) */
  getLicenciaTurno: (workerId: string, dateStr: string) => string | undefined;
}

const AppContext = createContext<AppContextValue | null>(null);

// ─── DB row → app type helpers ────────────────────────────────────────────────

function rowToWorker(row: Record<string, unknown>): Worker {
  return {
    id: row.id as string,
    name: row.name as string,
    initials: safeInitials(row.initials as string, row.name as string),
    rut: (row.rut as string) || '',
    cargo: (row.cargo as string) || '',
    role: (row.role as string) || '',
    sucursal: (row.sucursal as string) || '',
    area: (row.area as string) || '',
    horasContratadas: (row.horas_contratadas as number) || 42,
    estado: (row.estado as 'Activo' | 'Inactivo') || 'Activo',
    avatarColor: (row.avatar_color as string) || '',
    birthday: (row.birthday as string) || '',
    exentoDomingos: row.exento_domingos === true,
    pasillo: (row.pasillo as string) || '',
    bodega: (row.bodega as string) || '',
    misTurnosExcepcion: row.mis_turnos_excepcion === true,
  };
}

function workerToRow(w: Worker) {
  return {
    id: w.id,
    name: w.name,
    initials: w.initials,
    rut: w.rut,
    cargo: w.cargo,
    role: w.role,
    sucursal: w.sucursal,
    area: w.area,
    horas_contratadas: w.horasContratadas,
    estado: w.estado,
    avatar_color: w.avatarColor,
    birthday: w.birthday,
    exento_domingos: !!w.exentoDomingos,
    pasillo: w.pasillo || '',
    bodega: w.bodega || '',
  };
}

function rowToShift(row: Record<string, unknown>): Shift {
  const start = (row.start_time as string) || '';
  const end = (row.end_time as string) || '';
  const color = shiftColor(start, end, {
    colorClass: (row.color_class as string) || '',
    legendColor: (row.legend_color as string) || '',
  });
  return {
    code: row.code as string,
    label: row.label as string,
    start,
    end,
    colorClass: color.colorClass,
    legendColor: color.legendColor,
    colacion: (row.colacion as number) || 0,
    sucursal: (row.sucursal as string | null) ?? null,
  };
}

function shiftToRow(s: Shift) {
  return {
    code: s.code,
    label: s.label,
    start_time: s.start,
    end_time: s.end,
    color_class: s.colorClass,
    legend_color: s.legendColor,
    colacion: s.colacion,
    sucursal: s.sucursal ?? null,
  };
}

// El descanso va en un gris muy suave, para que los días con turno resalten más
const DESCANSO_COLOR = 'bg-slate-50 text-slate-400 border border-slate-200';

// Los días especiales no usan los colores de los turnos (azul, verde, amarillo), para no
// confundir p. ej. una licencia con un cierre o unas vacaciones con un intermedio
const VIOLETA = {
  colorClass: 'bg-violet-100 text-violet-800 border border-violet-300',
  legendColor: 'bg-violet-500',
};
const CELESTE = {
  colorClass: 'bg-cyan-100 text-cyan-800 border border-cyan-300',
  legendColor: 'bg-cyan-500',
};
const INDIGO = {
  colorClass: 'bg-indigo-100 text-indigo-800 border border-indigo-300',
  legendColor: 'bg-indigo-500',
};

function specialDayColor(code: string, colorClass: string, legendColor: string) {
  if (code === 'DESCANSO') return { colorClass: DESCANSO_COLOR, legendColor: 'bg-slate-300' };
  if (/\bbg-(yellow|amber)-/.test(colorClass)) return VIOLETA;
  if (/\bbg-(green|emerald|lime)-/.test(colorClass)) return CELESTE;
  if (/\bbg-blue-/.test(colorClass)) return INDIGO;
  return { colorClass, legendColor };
}

function rowToNWT(row: Record<string, unknown>): NonWorkingType {
  const color = specialDayColor(
    row.code as string,
    (row.color_class as string) || '',
    (row.legend_color as string) || ''
  );
  return {
    code: row.code as string,
    label: row.label as string,
    colorClass: color.colorClass,
    legendColor: color.legendColor,
    maxDaysPerMonth: row.max_days_per_month != null ? (row.max_days_per_month as number) : null,
    icon: (row.icon as string) || '',
  };
}

function nwtToRow(t: NonWorkingType) {
  return {
    code: t.code,
    label: t.label,
    color_class: t.colorClass,
    legend_color: t.legendColor,
    max_days_per_month: t.maxDaysPerMonth,
    icon: t.icon,
  };
}

// ─── DB helpers ───────────────────────────────────────────────────────────────

type DbResult = { error: { message: string } | null };

/** Muestra un aviso si la escritura falla, para que nunca se pierdan cambios en silencio. */
async function dbWrite(op: PromiseLike<DbResult>, what: string): Promise<boolean> {
  try {
    const { error } = await op;
    if (error) {
      console.error(`Error al guardar ${what}:`, error);
      toast.error(`No se pudo guardar ${what}. Revisa tu conexión e intenta de nuevo.`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`Error al guardar ${what}:`, err);
    toast.error(`No se pudo guardar ${what}. Revisa tu conexión e intenta de nuevo.`);
    return false;
  }
}

/** "2026-10" desplazado n meses → "2027-01" */
function shiftMonthKey(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Meses que se cargan al abrir: desde 3 meses antes hasta 3 después del actual */
function initialMonthKeys(): string[] {
  const now = new Date();
  const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return Array.from({ length: 7 }, (_, i) => shiftMonthKey(cur, i - 3));
}

const MONTH_KEY_RE = /^\d{4}-\d{2}$/;

/** Filas de la malla y de los días especiales de esos meses */
async function fetchMonths(monthKeys: string[]) {
  const supabase = getSupabase();
  const [scheduleRows, specialRows] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from('schedule_data')
        .select('*')
        .in('month_key', monthKeys)
        .order('id')
        .range(from, to)
    ),
    fetchAll((from, to) =>
      supabase
        .from('special_days_v2')
        .select('*')
        .in('month_key', monthKeys)
        .order('id')
        .range(from, to)
    ),
  ]);
  const sd: ScheduleData = {};
  const spd: SpecialDaysData = {};
  monthKeys.forEach((mk) => {
    sd[mk] = {};
    spd[mk] = {};
  });
  scheduleRows.forEach((r) => {
    sd[r.month_key as string][r.worker_id as string] =
      (r.days as ShiftCode[]) || Array(31).fill(null);
  });
  specialRows.forEach((r) => {
    const workerDays: Record<number, string> = {};
    Object.entries((r.days as Record<string, string>) || {}).forEach(([di, tc]) => {
      workerDays[Number(di)] = tc;
    });
    spd[r.month_key as string][r.worker_id as string] = workerDays;
  });
  return { sd, spd };
}

/**
 * Envuelve la malla (por mes) para que leer un mes no cargado lo pida. El pedido se hace
 * fuera del render para no actualizar estado mientras React dibuja.
 */
function lazyMonths<T extends object>(
  data: T,
  requested: React.MutableRefObject<Set<string>>,
  ensure: (keys: string[]) => Promise<void>
): T {
  return new Proxy(data, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && MONTH_KEY_RE.test(prop) && !requested.current.has(prop)) {
        queueMicrotask(() => ensure([prop]));
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

function fetchAllRows(table: string, orderBy: string): Promise<Record<string, unknown>[]> {
  return fetchAll((from, to) =>
    getSupabase().from(table).select('*').order(orderBy).range(from, to)
  );
}

// ─── Provider ─────────────────────────────────────────────────────────────────

// El mes elegido es de cada dispositivo: si una persona cambia de mes no le cambia a las demás.
const SELECTED_MES_KEY = 'dyl_selected_mes';

function currentMonthLabel(): string {
  const now = new Date();
  const label = `${MONTH_NAMES_LIST[now.getMonth()]} ${now.getFullYear()}`;
  return MESES.includes(label) ? label : MESES[0];
}

function loadSelectedMes(): string {
  try {
    const saved = localStorage.getItem(SELECTED_MES_KEY);
    if (saved && MESES.includes(saved)) return saved;
  } catch {
    // localStorage no disponible (modo privado): se usa el mes actual
  }
  return currentMonthLabel();
}

// La sucursal y el área elegidas también son de cada dispositivo: así no se vuelven a pedir
// cada vez que se abre la app.
const SUCURSAL_KEY = 'dyl_sucursal';
const AREA_KEY = 'dyl_area';
const CARGO_KEY = 'dyl_cargo';

function loadSaved(key: string): string {
  if (typeof window === 'undefined') return 'Todas';
  try {
    return localStorage.getItem(key) || 'Todas';
  } catch {
    return 'Todas';
  }
}

function saveChoice(key: string, value: string) {
  try {
    if (value === 'Todas') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // localStorage no disponible: la elección dura solo esta sesión
  }
}

export interface MisTurnosLimites {
  sucursales: string[] | null;
  cargos: string[] | null;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const supabase = getSupabase();
  const { can, allowedSucursales, allowedAreas, allowedCargos } = useAuth();
  const canEditMalla = can('malla_editar');

  const [workers, setWorkers] = useState<Worker[]>([]);
  const [shifts, setShifts] = useState<Record<string, Shift>>({});
  const [sucursales, setSucursales] = useState<Sucursal[]>(DEFAULT_SUCURSALES_DATA);
  const [areas, setAreas] = useState<string[]>(DEFAULT_AREAS);
  const [areaCargos, setAreaCargosState] = useState<AreaCargos>({});
  const [areasSinMisTurnos, setAreasSinMisTurnos] = useState<string[]>([]);
  const [areaSucursales, setAreaSucursalesState] = useState<Record<string, string[]>>({});
  const [misTurnosLimites, setMisTurnosLimitesState] = useState<Record<string, MisTurnosLimites>>(
    {}
  );
  const [areaColacionHoras, setAreaColacionHorasState] = useState<
    Record<string, ColacionHorasArea>
  >({});
  // Horas de colación elegidas en la malla: "workerId|YYYY-MM-DD" → { turno, hora }
  const [colacionDias, setColacionDiasState] = useState<Record<string, ColacionDia>>({});
  const [selectedMes, setSelectedMesState] = useState<string>(() =>
    typeof window === 'undefined' ? currentMonthLabel() : loadSelectedMes()
  );
  const [globalSucursal, setGlobalSucursalState] = useState<string>(() => loadSaved(SUCURSAL_KEY));
  const [globalArea, setGlobalAreaState] = useState<string>(() => loadSaved(AREA_KEY));
  const setGlobalSucursal = useCallback((s: string) => {
    setGlobalSucursalState(s);
    saveChoice(SUCURSAL_KEY, s);
  }, []);
  const setGlobalArea = useCallback((a: string) => {
    setGlobalAreaState(a);
    saveChoice(AREA_KEY, a);
  }, []);
  const [globalCargo, setGlobalCargoState] = useState<string>(() => {
    const c = loadSaved(CARGO_KEY);
    return c === 'Todas' ? 'Todos' : c;
  });
  const setGlobalCargo = useCallback((c: string) => {
    setGlobalCargoState(c);
    saveChoice(CARGO_KEY, c === 'Todos' ? 'Todas' : c);
  }, []);
  const [scheduleData, setScheduleData] = useState<ScheduleData>({});
  const [specialDays, setSpecialDaysState] = useState<SpecialDaysData>({});
  const [customNonWorkingTypes, setCustomNonWorkingTypes] = useState<NonWorkingType[]>([]);
  const [licencias, setLicencias] = useState<Licencia[]>([]);
  const [loading, setLoading] = useState(true);

  // ── Malla por meses: al abrir se cargan solo los meses cercanos y los demás cuando
  // alguna pantalla los pide. loadedMonths dice qué meses ya están completos. ──
  const [loadedMonths, setLoadedMonths] = useState<ReadonlySet<string>>(() => new Set());
  const requestedMonthsRef = useRef<Set<string>>(new Set());
  const loadedMonthsRef = useRef<Set<string>>(new Set());
  const ensureMonths = useCallback(async (monthKeys: string[]) => {
    const missing = monthKeys.filter(
      (mk) => MONTH_KEY_RE.test(mk) && !requestedMonthsRef.current.has(mk)
    );
    if (missing.length === 0) return;
    missing.forEach((mk) => requestedMonthsRef.current.add(mk));
    // Horas de colación de esos meses (aparte: si la tabla aún no existe, la malla carga igual)
    fetchAll((from, to) =>
      getSupabase()
        .from('colacion_dia')
        .select('worker_id, fecha, turno, hora')
        .in('month_key', missing)
        .order('worker_id')
        .order('fecha')
        .range(from, to)
    )
      .then((rows) => {
        if (rows.length === 0) return;
        setColacionDiasState((prev) => {
          const next: Record<string, ColacionDia> = {};
          rows.forEach((r) => {
            next[`${r.worker_id}|${r.fecha}`] = {
              turno: r.turno as string,
              hora: (r.hora as string).slice(0, 5),
            };
          });
          // Lo guardado mientras tanto es más nuevo
          return { ...next, ...prev };
        });
      })
      .catch((err) => console.warn('Horas de colación no disponibles:', err?.message ?? err));
    try {
      const { sd, spd } = await fetchMonths(missing);
      // Lo que llegó mientras tanto (cambios en vivo o recién guardados) es más nuevo.
      // Las referencias se actualizan al tiro para quien lea justo después de esperar.
      const nextSd = { ...scheduleDataRef.current };
      const nextSpd = { ...specialDaysRef.current };
      missing.forEach((mk) => {
        nextSd[mk] = { ...sd[mk], ...(nextSd[mk] || {}) };
        nextSpd[mk] = { ...spd[mk], ...(nextSpd[mk] || {}) };
      });
      scheduleDataRef.current = nextSd;
      specialDaysRef.current = nextSpd;
      setScheduleData((prev) => {
        const next = { ...prev };
        missing.forEach((mk) => (next[mk] = { ...sd[mk], ...(prev[mk] || {}) }));
        return next;
      });
      setSpecialDaysState((prev) => {
        const next = { ...prev };
        missing.forEach((mk) => (next[mk] = { ...spd[mk], ...(prev[mk] || {}) }));
        return next;
      });
      missing.forEach((mk) => loadedMonthsRef.current.add(mk));
      setLoadedMonths((prev) => new Set([...prev, ...missing]));
    } catch (err) {
      // Se puede volver a pedir
      missing.forEach((mk) => requestedMonthsRef.current.delete(mk));
      console.error('Error al cargar la malla de', missing.join(', '), err);
      toast.error('No se pudo cargar la malla de ese mes. Revisa tu conexión.');
    }
  }, []);
  const isMonthLoaded = useCallback(
    (monthKey: string) => loadedMonths.has(monthKey),
    [loadedMonths]
  );

  // Sucursales que esta persona puede ver (null = todas)
  const visibleSucursales = useMemo(
    () =>
      allowedSucursales ? sucursales.filter((s) => allowedSucursales.includes(s.name)) : sucursales,
    [sucursales, allowedSucursales]
  );

  // Áreas que esta persona puede ver (null = todas). Si solo ve algunos cargos, solo las
  // áreas que tienen esos cargos (p. ej. una jefa de caja que ve cajeras → Cajas).
  const visibleAreas = useMemo(() => {
    let list = allowedAreas ? areas.filter((a) => allowedAreas.includes(a)) : areas;
    if (allowedCargos) {
      const withCargo = list.filter((a) =>
        (areaCargos[a] || []).some((c) => allowedCargos.includes(c))
      );
      if (withCargo.length > 0) list = withCargo;
    }
    return list;
  }, [areas, allowedAreas, allowedCargos, areaCargos]);

  const areasDeSucursales = useCallback(
    (sucs: string[]) =>
      sucs.length === 0
        ? visibleAreas
        : visibleAreas.filter((a) => {
            const propias = areaSucursales[a];
            return !propias || propias.some((s) => sucs.includes(s));
          }),
    [visibleAreas, areaSucursales]
  );

  // Cargos del área (los configurados y los que tiene el personal), solo los que esta persona ve
  const cargosDeArea = useCallback(
    (area: string) => {
      const set = new Set<string>(areaCargos[area] || []);
      workers.forEach((w) => {
        if (w.area === area && w.cargo) set.add(w.cargo);
      });
      return [...set]
        .filter((c) => !allowedCargos || allowedCargos.includes(c))
        .sort((a, b) => a.localeCompare(b, 'es'));
    },
    [areaCargos, workers, allowedCargos]
  );

  // El cargo guardado se usa solo si sigue existiendo en el área elegida
  useEffect(() => {
    if (loading || globalCargo === 'Todos') return;
    if (globalArea === 'Todas' || !cargosDeArea(globalArea).includes(globalCargo))
      setGlobalCargo('Todos');
  }, [loading, globalArea, globalCargo, cargosDeArea, setGlobalCargo]);

  // La sucursal y el área guardadas en el dispositivo se usan solo si esta persona todavía
  // puede verlas (pudieron borrarse o cambiarle los permisos); si no, se vuelven a pedir.
  useEffect(() => {
    if (loading) return;
    if (globalSucursal !== 'Todas' && !visibleSucursales.some((s) => s.name === globalSucursal)) {
      setGlobalSucursal('Todas');
      return;
    }
    if (
      globalArea !== 'Todas' &&
      !areasDeSucursales(globalSucursal === 'Todas' ? [] : [globalSucursal]).includes(globalArea)
    )
      setGlobalArea('Todas');
  }, [
    loading,
    globalSucursal,
    globalArea,
    visibleSucursales,
    areasDeSucursales,
    setGlobalSucursal,
    setGlobalArea,
  ]);

  // Igual que mis_turnos_permitido en la base
  const motivoSinMisTurnos = useCallback(
    (w: Pick<Worker, 'area' | 'sucursal' | 'cargo'>) => {
      if (areasSinMisTurnos.includes(w.area)) return `El área ${w.area} no tiene Mis turnos`;
      const l = misTurnosLimites[w.area];
      if (l?.sucursales && !l.sucursales.includes(w.sucursal))
        return `En ${w.area}, Mis turnos no está habilitado para la sucursal ${w.sucursal}`;
      if (l?.cargos && !l.cargos.includes(w.cargo))
        return `En ${w.area}, Mis turnos no está habilitado para el cargo ${w.cargo || '(sin cargo)'}`;
      return null;
    },
    [areasSinMisTurnos, misTurnosLimites]
  );

  // ── Initial data load ──
  useEffect(() => {
    async function loadAll() {
      try {
        const [workersData, shiftsData, sucursalesData, areasData, areaCargosData, nwtData] =
          await Promise.all([
            fetchAllRows('workers', 'name'),
            fetchAllRows('shifts', 'label'),
            fetchAllRows('sucursales', 'name'),
            fetchAllRows('areas', 'name'),
            fetchAllRows('area_cargos', 'area_name'),
            fetchAllRows('custom_non_working_types', 'label'),
            // La malla: solo los meses cercanos al actual (los demás, cuando se piden)
            ensureMonths(initialMonthKeys()),
          ]);

        if (workersData)
          setWorkers(workersData.map((r) => rowToWorker(r as Record<string, unknown>)));
        if (shiftsData) {
          const shiftsMap: Record<string, Shift> = {};
          shiftsData.forEach((r) => {
            const s = rowToShift(r as Record<string, unknown>);
            shiftsMap[s.code] = s;
          });
          setShifts(shiftsMap);
        }
        if (sucursalesData && sucursalesData.length > 0) {
          setSucursales(
            sucursalesData.map((r) => ({
              name: r.name as string,
              cajas: r.cajas as number,
              pasillos: Array.isArray(r.pasillos) ? (r.pasillos as string[]) : [],
              bodegas: Array.isArray(r.bodegas) ? (r.bodegas as string[]) : [],
              inicioTarde: typeof r.inicio_tarde === 'number' ? r.inicio_tarde : null,
            }))
          );
        }
        if (areasData && areasData.length > 0) {
          setAreas(areasData.map((r) => r.name as string));
          setAreasSinMisTurnos(
            areasData.filter((r) => r.mis_turnos === false).map((r) => r.name as string)
          );
          const porSucursal: Record<string, string[]> = {};
          areasData.forEach((r) => {
            if (Array.isArray(r.sucursales) && r.sucursales.length > 0)
              porSucursal[r.name as string] = r.sucursales as string[];
          });
          setAreaSucursalesState(porSucursal);
          const lista = (v: unknown) => (Array.isArray(v) && v.length > 0 ? (v as string[]) : null);
          const limites: Record<string, MisTurnosLimites> = {};
          areasData.forEach((r) => {
            const l = {
              sucursales: lista(r.mis_turnos_sucursales),
              cargos: lista(r.mis_turnos_cargos),
            };
            if (l.sucursales || l.cargos) limites[r.name as string] = l;
          });
          setMisTurnosLimitesState(limites);
          const colHoras: Record<string, ColacionHorasArea> = {};
          const soloHoras = (v: unknown): Record<string, string> =>
            v && typeof v === 'object' && !Array.isArray(v)
              ? Object.fromEntries(
                  Object.entries(v as Record<string, unknown>).filter(
                    (e): e is [string, string] => typeof e[1] === 'string' && esHoraColacion(e[1])
                  )
                )
              : {};
          areasData.forEach((r) => {
            const h = r.colacion_horas;
            if (!h || typeof h !== 'object' || Array.isArray(h)) return;
            const porSuc: ColacionHorasArea = {};
            Object.entries(h as Record<string, unknown>).forEach(([suc, v]) => {
              const horas = soloHoras(v);
              if (Object.keys(horas).length > 0) porSuc[suc] = horas;
            });
            if (Object.keys(porSuc).length > 0) colHoras[r.name as string] = porSuc;
          });
          setAreaColacionHorasState(colHoras);
        }
        if (areaCargosData) {
          const ac: AreaCargos = {};
          areaCargosData.forEach((r) => {
            ac[r.area_name as string] = (r.cargos as string[]) || [];
          });
          setAreaCargosState(ac);
        }
        if (nwtData)
          setCustomNonWorkingTypes(nwtData.map((r) => rowToNWT(r as Record<string, unknown>)));
      } catch (err) {
        console.error('Error loading data from Supabase:', err);
        toast.error('No se pudieron cargar los datos. Recarga la página para intentar de nuevo.');
      } finally {
        setLoading(false);
      }
    }
    loadAll();
  }, [ensureMonths]);

  // El mes elegido y sus vecinos siempre cargados (las funciones de la Malla los usan)
  useEffect(() => {
    const key = monthLabelToKey(selectedMes);
    ensureMonths([-1, 0, 1].map((n) => shiftMonthKey(key, n)));
  }, [selectedMes, ensureMonths]);

  const loadMonths = useCallback(
    async (monthKeys: string[]) => {
      await ensureMonths(monthKeys);
      // Si otra pantalla ya lo estaba pidiendo, se espera a que termine
      for (let i = 0; i < 100 && monthKeys.some((mk) => !loadedMonthsRef.current.has(mk)); i++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      return { scheduleData: scheduleDataRef.current, specialDays: specialDaysRef.current };
    },
    [ensureMonths]
  );

  // Para las pantallas: leer un mes que todavía no está cargado lo pide a la base; mientras
  // llega se ve vacío y al llegar la pantalla se actualiza sola
  const scheduleDataView = useMemo(
    () => lazyMonths(scheduleData, requestedMonthsRef, ensureMonths),
    [scheduleData, ensureMonths]
  );
  const specialDaysView = useMemo(
    () => lazyMonths(specialDays, requestedMonthsRef, ensureMonths),
    [specialDays, ensureMonths]
  );

  // ── Licencias (aparte: si la tabla aún no existe, el resto de la app sigue funcionando) ──
  const reloadLicencias = useCallback(async () => {
    let data: Record<string, unknown>[];
    try {
      data = await fetchAll((from, to) =>
        supabase.from('licencias').select('*').order('desde').order('id').range(from, to)
      );
    } catch (error) {
      console.warn('Licencias no disponibles:', (error as Error).message);
      return;
    }
    setLicencias((data || []).map((r) => rowToLicencia(r as Record<string, unknown>)));
  }, [supabase]);

  useEffect(() => {
    reloadLicencias();
    const channel = supabase
      .channel('realtime-licencias')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'licencias' }, () => {
        reloadLicencias();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, reloadLicencias]);

  // ── Supabase real-time subscriptions ──────────────────────────────────────
  useEffect(() => {
    // Si cambian muchas trabajadoras o turnos seguidos (p. ej. al importar un Excel),
    // se espera a que terminen y se recarga la lista una sola vez.
    const RELOAD_DELAY_MS = 800;
    let workersTimer: ReturnType<typeof setTimeout> | undefined;
    let shiftsTimer: ReturnType<typeof setTimeout> | undefined;
    let workersReq = 0;
    let shiftsReq = 0;

    const reloadWorkers = async () => {
      const req = ++workersReq;
      try {
        const data = await fetchAllRows('workers', 'name');
        // Si mientras tanto se pidió otra recarga, esta respuesta ya quedó vieja
        if (req === workersReq) setWorkers(data.map(rowToWorker));
      } catch (err) {
        console.error('Error reloading workers:', err);
      }
    };

    const reloadShifts = async () => {
      const req = ++shiftsReq;
      const { data } = await supabase.from('shifts').select('*').order('label');
      if (data && req === shiftsReq) {
        const map: Record<string, Shift> = {};
        data.forEach((r) => {
          const s = rowToShift(r as Record<string, unknown>);
          map[s.code] = s;
        });
        setShifts(map);
      }
    };

    const channel = supabase
      .channel('realtime-app-data')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'schedule_data' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const old = payload.old as Record<string, unknown>;
            if (!old?.month_key || !old?.worker_id) return;
            setScheduleData((prev) => {
              const monthSched = { ...(prev[old.month_key as string] || {}) };
              delete monthSched[old.worker_id as string];
              return { ...prev, [old.month_key as string]: monthSched };
            });
            return;
          }
          const row = payload.new as Record<string, unknown>;
          if (!row || !row.month_key || !row.worker_id) return;
          const monthKey = row.month_key as string;
          const workerId = row.worker_id as string;
          const days = (row.days as ShiftCode[]) || Array(31).fill(null);
          setScheduleData((prev) => ({
            ...prev,
            [monthKey]: {
              ...(prev[monthKey] || {}),
              [workerId]: days,
            },
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'special_days_v2' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const old = payload.old as Record<string, unknown>;
            if (!old?.month_key || !old?.worker_id) return;
            const monthKey = old.month_key as string;
            const workerId = old.worker_id as string;
            setSpecialDaysState((prev) => {
              const monthData = { ...(prev[monthKey] || {}) };
              delete monthData[workerId];
              return { ...prev, [monthKey]: monthData };
            });
          } else {
            const row = payload.new as Record<string, unknown>;
            if (!row) return;
            const monthKey = row.month_key as string;
            const workerId = row.worker_id as string;
            const daysObj = (row.days as Record<string, string>) || {};
            const workerDays: Record<number, string> = {};
            Object.entries(daysObj).forEach(([di, tc]) => {
              workerDays[Number(di)] = tc;
            });
            setSpecialDaysState((prev) => {
              const monthData = { ...(prev[monthKey] || {}) };
              monthData[workerId] = workerDays;
              return { ...prev, [monthKey]: monthData };
            });
          }
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workers' }, () => {
        clearTimeout(workersTimer);
        workersTimer = setTimeout(reloadWorkers, RELOAD_DELAY_MS);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts' }, () => {
        clearTimeout(shiftsTimer);
        shiftsTimer = setTimeout(reloadShifts, RELOAD_DELAY_MS);
      })
      .subscribe();

    return () => {
      clearTimeout(workersTimer);
      clearTimeout(shiftsTimer);
      supabase.removeChannel(channel);
    };
  }, [supabase]);
  // ─────────────────────────────────────────────────────────────────────────

  // ── setSelectedMes ──
  const setSelectedMes = useCallback(
    async (mes: string) => {
      const prevMonthKey = monthLabelToKey(selectedMes);
      const newMonthKey = monthLabelToKey(mes);
      setSelectedMesState(mes);
      try {
        localStorage.setItem(SELECTED_MES_KEY, mes);
      } catch {
        // localStorage no disponible: el mes solo dura esta sesión
      }

      // Arrastre: el turno del último día del mes anterior pasa al día 1 del mes nuevo,
      // solo si ese día está vacío. Lo hace la BD de forma atómica y solo para los
      // trabajadores que esta persona puede editar, así no pisa a nadie.
      if (!canEditMalla || prevMonthKey === newMonthKey) return;
      const [prevYear, prevMonth] = prevMonthKey.split('-').map(Number);
      // Solo al avanzar al mes siguiente. Si se salta de mes (octubre → diciembre) o se
      // retrocede, el "último día del mes anterior" sería de otro mes y se copiaría mal.
      const nextOfPrev = new Date(prevYear, prevMonth, 1);
      const expectedNewKey = `${nextOfPrev.getFullYear()}-${String(nextOfPrev.getMonth() + 1).padStart(2, '0')}`;
      if (newMonthKey !== expectedNewKey) return;
      const lastDayIdx = new Date(prevYear, prevMonth, 0).getDate() - 1;
      const { data, error } = await supabase.rpc('carry_over_month', {
        p_prev_month: prevMonthKey,
        p_new_month: newMonthKey,
        p_last_day_index: lastDayIdx,
      });
      if (error) {
        console.error('carry_over_month error:', error);
        return;
      }
      const rows = (data as { r_worker_id: string; r_days: ShiftCode[] }[] | null) || [];
      if (rows.length === 0) return;
      setScheduleData((prev) => {
        const monthSched = { ...(prev[newMonthKey] || {}) };
        rows.forEach((r) => {
          monthSched[r.r_worker_id] = r.r_days;
        });
        return { ...prev, [newMonthKey]: monthSched };
      });
    },
    [selectedMes, supabase, canEditMalla]
  );

  // ── Workers ──
  const addWorker = useCallback(
    async (nuevo: Worker) => {
      const w = { ...nuevo, name: nombreBonito(nuevo.name) };
      setWorkers((prev) => [...prev, w]);
      const ok = await dbWrite(
        supabase.from('workers').upsert(workerToRow(w), { onConflict: 'id' }),
        'el trabajador'
      );
      if (!ok) setWorkers((prev) => prev.filter((x) => x.id !== w.id));
    },
    [supabase]
  );

  const updateWorker = useCallback(
    async (cambiado: Worker) => {
      const updated = { ...cambiado, name: nombreBonito(cambiado.name) };
      setWorkers((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      await dbWrite(
        supabase.from('workers').upsert(workerToRow(updated), { onConflict: 'id' }),
        'los cambios del trabajador'
      );
    },
    [supabase]
  );

  const deleteWorker = useCallback(
    async (id: string) => {
      setWorkers((prev) => prev.filter((w) => w.id !== id));
      setScheduleData((prev) => {
        const next: ScheduleData = {};
        Object.entries(prev).forEach(([mk, ms]) => {
          const nm = { ...ms };
          delete nm[id];
          next[mk] = nm;
        });
        return next;
      });
      // Primero la malla y los días especiales; el trabajador al final, para no dejar datos huérfanos
      const scheduleDeleted = await dbWrite(
        supabase.from('schedule_data').delete().eq('worker_id', id),
        'la eliminación de la malla del trabajador'
      );
      if (!scheduleDeleted) return;
      const specialDeleted = await dbWrite(
        supabase.from('special_days_v2').delete().eq('worker_id', id),
        'la eliminación de los días especiales'
      );
      if (!specialDeleted) return;
      await dbWrite(
        supabase.from('workers').delete().eq('id', id),
        'la eliminación del trabajador'
      );
    },
    [supabase]
  );

  // ── Shifts ──
  const addShift = useCallback(
    async (s: Shift) => {
      setShifts((prev) => ({ ...prev, [s.code]: s }));
      await dbWrite(
        supabase.from('shifts').upsert(shiftToRow(s), { onConflict: 'code' }),
        'el turno'
      );
    },
    [supabase]
  );

  const updateShift = useCallback(
    async (s: Shift) => {
      setShifts((prev) => ({ ...prev, [s.code]: s }));
      await dbWrite(
        supabase.from('shifts').upsert(shiftToRow(s), { onConflict: 'code' }),
        'el turno'
      );
    },
    [supabase]
  );

  const deleteShift = useCallback(
    async (code: string) => {
      setShifts((prev) => {
        const next = { ...prev };
        delete next[code];
        return next;
      });
      // Remove deleted shift from all schedule rows in state
      setScheduleData((prev) => {
        const next: ScheduleData = {};
        Object.entries(prev).forEach(([mk, ms]) => {
          next[mk] = {};
          Object.entries(ms).forEach(([wId, days]) => {
            next[mk][wId] = days.map((d) => (d === code ? null : d));
          });
        });
        return next;
      });
      if (
        !(await dbWrite(
          supabase.from('shifts').delete().eq('code', code),
          'la eliminación del turno'
        ))
      )
        return;
      // Actualizar solo las filas de la malla que contienen este turno
      let affectedRows: Record<string, unknown>[];
      try {
        affectedRows = await fetchAll((from, to) =>
          supabase
            .from('schedule_data')
            .select('id, days')
            .contains('days', [code])
            .order('id')
            .range(from, to)
        );
      } catch (error) {
        console.error('Error buscando mallas con el turno eliminado:', error);
        return;
      }
      await Promise.all(
        (affectedRows || []).map((row) => {
          const days = (row.days as ShiftCode[]).map((d) => (d === code ? null : d));
          return dbWrite(
            supabase.from('schedule_data').update({ days }).eq('id', row.id),
            'la malla'
          );
        })
      );
    },
    [supabase]
  );

  // Keep a ref to always have the latest scheduleData for async DB writes
  const scheduleDataRef = useRef<ScheduleData>({});
  useEffect(() => {
    scheduleDataRef.current = scheduleData;
  }, [scheduleData]);

  // Keep a ref to always have the latest specialDays for sync reads in callbacks
  const specialDaysRef = useRef<SpecialDaysData>({});
  useEffect(() => {
    specialDaysRef.current = specialDays;
  }, [specialDays]);

  // ── Schedule (per-month) ──
  const setCellShift = useCallback(
    (
      workerId: string,
      dayIndex: number,
      shift: ShiftCode,
      overrideMonthKey?: string
    ): Promise<boolean> => {
      const monthKey = overrideMonthKey ?? monthLabelToKey(selectedMes);

      // Never overwrite a cell that already has a special day (DESCANSO, LICENCIA, etc.)
      const existingSpecial = (specialDaysRef.current[monthKey] || {})[workerId]?.[dayIndex];
      if (existingSpecial) {
        return Promise.resolve(true); // silently skip — special day takes priority
      }

      // Read the current array synchronously from the ref BEFORE any async gap.
      // This is the same pattern used by bulkAssign and avoids the setTimeout race
      // condition where the ref might not yet reflect the latest optimistic state.
      const currentArr = [
        ...((scheduleDataRef.current[monthKey] || {})[workerId] || Array(31).fill(null)),
      ];
      currentArr[dayIndex] = shift;

      // Update React state optimistically
      setScheduleData((prev) => {
        const monthSched = prev[monthKey] || {};
        return { ...prev, [monthKey]: { ...monthSched, [workerId]: currentArr } };
      });

      // Persistir solo esta celda: es atómico en la BD, así dos ediciones simultáneas no se pisan
      return (async (): Promise<boolean> => {
        const { error } = await supabase.rpc('set_schedule_cell', {
          p_month_key: monthKey,
          p_worker_id: workerId,
          p_day_index: dayIndex,
          p_shift: shift,
        });
        if (error) {
          console.error('setCellShift error:', error);
          toast.error('No se pudo guardar el turno. Intenta de nuevo.');
          return false;
        }
        return true;
      })();
    },
    [selectedMes, supabase]
  );

  const bulkAssign = useCallback(
    async (
      workerIds: string[],
      dayIndices: number[],
      shift: ShiftCode,
      overrideMonthKey?: string
    ): Promise<boolean> => {
      const monthKey = overrideMonthKey ?? monthLabelToKey(selectedMes);
      // Compute updated arrays from current ref snapshot, skipping cells that have special days
      const currentMonthSched = scheduleDataRef.current[monthKey] || {};
      const currentSpecialDays = specialDaysRef.current[monthKey] || {};
      const updatedArrays: Record<string, ShiftCode[]> = {};
      workerIds.forEach((id) => {
        const arr = [...(currentMonthSched[id] || Array(31).fill(null))];
        const workerSpecial = currentSpecialDays[id] || {};
        dayIndices.forEach((di) => {
          // Never overwrite a cell that already has a special day
          if (!workerSpecial[di]) {
            arr[di] = shift;
          }
        });
        updatedArrays[id] = arr;
      });
      // Update React state
      setScheduleData((prev) => {
        const monthSched = { ...(prev[monthKey] || {}) };
        Object.entries(updatedArrays).forEach(([id, arr]) => {
          monthSched[id] = arr;
        });
        return { ...prev, [monthKey]: monthSched };
      });

      // Persistir: la BD cambia solo esas casillas de cada trabajador (atómico), así no se
      // pisan cambios que otra persona haya hecho en otros días del mismo trabajador.
      let hasError = false;
      await Promise.all(
        workerIds.map((id) =>
          supabase
            .rpc('set_schedule_cells', {
              p_month_key: monthKey,
              p_worker_id: id,
              p_day_indices: dayIndices,
              p_shift: shift,
            })
            .then(({ data, error }) => {
              if (error) {
                console.error('bulkAssign error:', error);
                hasError = true;
                return;
              }
              if (Array.isArray(data)) {
                setScheduleData((prev) => ({
                  ...prev,
                  [monthKey]: { ...(prev[monthKey] || {}), [id]: data as ShiftCode[] },
                }));
              }
            })
        )
      );
      if (hasError) toast.error('Algunos turnos no se pudieron guardar. Intenta de nuevo.');

      return !hasError;
    },
    [selectedMes, supabase]
  );

  const getScheduleForWorker = useCallback(
    (workerId: string): ShiftCode[] => {
      const monthKey = monthLabelToKey(selectedMes);
      return (scheduleData[monthKey] || {})[workerId] || Array(31).fill(null);
    },
    [scheduleData, selectedMes]
  );

  // ── Special Days ──
  const setSpecialDay = useCallback(
    async (
      workerId: string,
      dayIndex: number,
      typeCode: string | null,
      overrideMonthKey?: string
    ) => {
      const monthKey = overrideMonthKey ?? monthLabelToKey(selectedMes);

      // Build the updated days object FIRST (before any state updates)
      // so we have the correct value to persist to DB
      const currentWorkerDays = { ...((specialDaysRef.current[monthKey] || {})[workerId] || {}) };
      if (typeCode === null) {
        delete currentWorkerDays[dayIndex];
      } else {
        currentWorkerDays[dayIndex] = typeCode;
      }

      // Convert numeric keys to string keys for JSONB storage
      const daysForDb: Record<string, string> = {};
      Object.entries(currentWorkerDays).forEach(([k, v]) => {
        daysForDb[String(k)] = v;
      });

      // Optimistically update React state
      setSpecialDaysState((prev) => {
        const monthData = { ...(prev[monthKey] || {}) };
        const workerData = { ...(monthData[workerId] || {}) };
        if (typeCode === null) {
          delete workerData[dayIndex];
        } else {
          workerData[dayIndex] = typeCode;
        }
        monthData[workerId] = workerData;
        return { ...prev, [monthKey]: monthData };
      });

      // When assigning any special day, also clear any shift for this cell in React state
      if (typeCode !== null) {
        setScheduleData((prev) => {
          const monthSched = prev[monthKey] || {};
          const arr = [...(monthSched[workerId] || Array(31).fill(null))];
          if (arr[dayIndex] !== null) {
            arr[dayIndex] = null;
            return { ...prev, [monthKey]: { ...monthSched, [workerId]: arr } };
          }
          return prev;
        });
      }

      // Una sola llamada atómica: guarda el día especial y, si se asigna, limpia el turno de esa celda
      const { error } = await supabase.rpc('set_special_day_cell', {
        p_month_key: monthKey,
        p_worker_id: workerId,
        p_day_index: dayIndex,
        p_type_code: typeCode,
      });
      if (error) {
        console.error('setSpecialDay error:', error);
        toast.error('No se pudo guardar el día especial. Intenta de nuevo.');
      }
    },
    [selectedMes, supabase]
  );

  const bulkAssignSpecialDay = useCallback(
    async (
      workerIds: string[],
      dayIndices: number[],
      typeCode: string | null,
      overrideMonthKey?: string
    ) => {
      const monthKey = overrideMonthKey ?? monthLabelToKey(selectedMes);

      // Optimistically update React state
      setSpecialDaysState((prev) => {
        const monthData = { ...(prev[monthKey] || {}) };
        workerIds.forEach((wId) => {
          const workerData = { ...(monthData[wId] || {}) };
          dayIndices.forEach((di) => {
            if (typeCode === null) {
              delete workerData[di];
            } else {
              workerData[di] = typeCode;
            }
          });
          monthData[wId] = workerData;
        });
        return { ...prev, [monthKey]: monthData };
      });

      // When assigning any special day, also clear shifts for those cells in state
      if (typeCode !== null) {
        setScheduleData((prev) => {
          const monthSched = { ...(prev[monthKey] || {}) };
          let changed = false;
          workerIds.forEach((wId) => {
            const arr = [...(monthSched[wId] || Array(31).fill(null))];
            dayIndices.forEach((di) => {
              if (arr[di] !== null) {
                arr[di] = null;
                changed = true;
              }
            });
            if (changed) monthSched[wId] = arr;
          });
          return changed ? { ...prev, [monthKey]: monthSched } : prev;
        });
      }

      // Persistir de forma atómica por trabajador (solo esas casillas)
      let hasError = false;
      await Promise.all(
        workerIds.map(async (wId) => {
          const { error } = await supabase.rpc('set_special_day_cells', {
            p_month_key: monthKey,
            p_worker_id: wId,
            p_day_indices: dayIndices,
            p_type_code: typeCode,
          });
          if (error) {
            console.error('bulkAssignSpecialDay error:', error);
            hasError = true;
          }
        })
      );
      if (hasError) toast.error('Algunos días especiales no se pudieron guardar.');
    },
    [selectedMes, supabase]
  );

  const getSpecialDaysForWorker = useCallback(
    (workerId: string): Record<number, string> => {
      const monthKey = monthLabelToKey(selectedMes);
      return (specialDays[monthKey] || {})[workerId] || {};
    },
    [specialDays, selectedMes]
  );

  // ── Sucursales ──
  const addSucursal = useCallback(
    async (
      name: string,
      cajas: number = 20,
      pasillos: string[] = [],
      bodegas: string[] = [],
      inicioTarde: number | null = null
    ) => {
      setSucursales((prev) =>
        prev.some((s) => s.name === name)
          ? prev
          : [...prev, { name, cajas, pasillos, bodegas, inicioTarde }]
      );
      await dbWrite(
        supabase
          .from('sucursales')
          .upsert(
            { name, cajas, pasillos, bodegas, inicio_tarde: inicioTarde },
            { onConflict: 'name' }
          ),
        'la sucursal'
      );
    },
    [supabase]
  );

  const updateSucursal = useCallback(
    async (
      oldName: string,
      newName: string,
      cajas?: number,
      pasillos?: string[],
      bodegas?: string[],
      inicioTarde?: number | null
    ) => {
      const current = sucursales.find((s) => s.name === oldName);
      const newPasillos = pasillos ?? current?.pasillos ?? [];
      const newBodegas = bodegas ?? current?.bodegas ?? [];
      const newInicioTarde =
        inicioTarde !== undefined ? inicioTarde : (current?.inicioTarde ?? null);
      setSucursales((prev) =>
        prev.map((s) =>
          s.name === oldName
            ? {
                name: newName,
                cajas: cajas !== undefined ? cajas : s.cajas,
                pasillos: newPasillos,
                bodegas: newBodegas,
                inicioTarde: newInicioTarde,
              }
            : s
        )
      );
      setWorkers((prev) =>
        prev.map((w) => (w.sucursal === oldName ? { ...w, sucursal: newName } : w))
      );
      // Las áreas que eran solo de esa sucursal siguen con ella
      const areasConSucursal = Object.entries(areaSucursales).filter(([, sucs]) =>
        sucs.includes(oldName)
      );
      if (oldName !== newName && areasConSucursal.length > 0) {
        const cambiadas = areasConSucursal.map(
          ([area, sucs]) => [area, sucs.map((s) => (s === oldName ? newName : s))] as const
        );
        setAreaSucursalesState((prev) => ({ ...prev, ...Object.fromEntries(cambiadas) }));
        await Promise.all(
          cambiadas.map(([area, sucs]) =>
            dbWrite(
              supabase.from('areas').update({ sucursales: sucs }).eq('name', area),
              'las sucursales del área'
            )
          )
        );
      }
      const limitesConSucursal = Object.entries(misTurnosLimites).filter(([, l]) =>
        l.sucursales?.includes(oldName)
      );
      if (oldName !== newName && limitesConSucursal.length > 0) {
        const cambiados = limitesConSucursal.map(
          ([area, l]) =>
            [
              area,
              { ...l, sucursales: l.sucursales!.map((s) => (s === oldName ? newName : s)) },
            ] as const
        );
        setMisTurnosLimitesState((prev) => ({ ...prev, ...Object.fromEntries(cambiados) }));
        await Promise.all(
          cambiados.map(([area, l]) =>
            dbWrite(
              supabase
                .from('areas')
                .update({ mis_turnos_sucursales: l.sucursales })
                .eq('name', area),
              'el acceso a Mis turnos del área'
            )
          )
        );
      }
      if (oldName !== newName) {
        // Crear la nueva primero y borrar la antigua al final: si algo falla no se pierde la sucursal
        const newCajas = cajas !== undefined ? cajas : 20;
        const ok =
          (await dbWrite(
            supabase.from('sucursales').upsert(
              {
                name: newName,
                cajas: newCajas,
                pasillos: newPasillos,
                bodegas: newBodegas,
                inicio_tarde: newInicioTarde,
              },
              { onConflict: 'name' }
            ),
            'la sucursal'
          )) &&
          (await dbWrite(
            supabase.from('workers').update({ sucursal: newName }).eq('sucursal', oldName),
            'la sucursal de los trabajadores'
          )) &&
          (await dbWrite(
            supabase.from('sucursales').delete().eq('name', oldName),
            'el cambio de nombre de la sucursal'
          ));
        if (!ok)
          toast.error(
            'El cambio de nombre quedó incompleto. Recarga la página y revisa la sucursal.'
          );
      } else if (
        cajas !== undefined ||
        pasillos !== undefined ||
        bodegas !== undefined ||
        inicioTarde !== undefined
      ) {
        await dbWrite(
          supabase
            .from('sucursales')
            .update({
              ...(cajas !== undefined ? { cajas } : {}),
              ...(pasillos !== undefined ? { pasillos } : {}),
              ...(bodegas !== undefined ? { bodegas } : {}),
              ...(inicioTarde !== undefined ? { inicio_tarde: inicioTarde } : {}),
            })
            .eq('name', oldName),
          'la sucursal'
        );
      }
    },
    [supabase, sucursales, areaSucursales, misTurnosLimites]
  );

  const deleteSucursal = useCallback(
    async (name: string) => {
      setSucursales((prev) => prev.filter((s) => s.name !== name));
      await dbWrite(
        supabase.from('sucursales').delete().eq('name', name),
        'la eliminación de la sucursal'
      );
    },
    [supabase]
  );

  // Hora desde la que un turno es de tarde en esa sucursal (si no la tiene, la de siempre)
  const getInicioTarde = useCallback(
    (name: string | null | undefined, fallback: number): number => {
      const h = sucursales.find((s) => s.name === name)?.inicioTarde;
      return typeof h === 'number' ? h : fallback;
    },
    [sucursales]
  );

  const getSucursalCajas = useCallback(
    (name: string): number => {
      const found = sucursales.find((s) => s.name === name);
      return found ? found.cajas : 20;
    },
    [sucursales]
  );

  // ── Areas ──
  const addArea = useCallback(
    async (name: string) => {
      setAreas((prev) => (prev.includes(name) ? prev : [...prev, name]));
      await dbWrite(supabase.from('areas').upsert({ name }, { onConflict: 'name' }), 'el área');
    },
    [supabase]
  );

  const updateArea = useCallback(
    async (oldName: string, newName: string) => {
      // Mismo nombre: no hay nada que mover (si se sigue, los cargos se borran de la pantalla)
      if (oldName === newName) return;
      setAreas((prev) => prev.map((a) => (a === oldName ? newName : a)));
      setAreasSinMisTurnos((prev) => prev.map((a) => (a === oldName ? newName : a)));
      setAreaSucursalesState((prev) => {
        if (!prev[oldName]) return prev;
        const next = { ...prev, [newName]: prev[oldName] };
        delete next[oldName];
        return next;
      });
      setMisTurnosLimitesState((prev) => {
        if (!prev[oldName]) return prev;
        const next = { ...prev, [newName]: prev[oldName] };
        delete next[oldName];
        return next;
      });
      setAreaColacionHorasState((prev) => {
        if (!prev[oldName]) return prev;
        const next = { ...prev, [newName]: prev[oldName] };
        delete next[oldName];
        return next;
      });
      setWorkers((prev) => prev.map((w) => (w.area === oldName ? { ...w, area: newName } : w)));
      setAreaCargosState((prev) => {
        const next = { ...prev };
        if (next[oldName]) {
          next[newName] = next[oldName];
          delete next[oldName];
        }
        return next;
      });
      if (oldName !== newName) {
        // Crear la nueva primero y borrar la antigua al final: si algo falla no se pierde el área
        let ok =
          (await dbWrite(
            supabase.from('areas').upsert(
              {
                name: newName,
                // Sin acceso a Mis turnos: el área nueva tampoco lo tiene
                ...(areasSinMisTurnos.includes(oldName) ? { mis_turnos: false } : {}),
                // Lo mismo con sus sucursales y los límites de Mis turnos
                ...(areaSucursales[oldName] ? { sucursales: areaSucursales[oldName] } : {}),
                ...(misTurnosLimites[oldName]
                  ? {
                      mis_turnos_sucursales: misTurnosLimites[oldName].sucursales,
                      mis_turnos_cargos: misTurnosLimites[oldName].cargos,
                    }
                  : {}),
                // Y sus horas de colación fijas
                ...(areaColacionHoras[oldName]
                  ? { colacion_horas: areaColacionHoras[oldName] }
                  : {}),
              },
              { onConflict: 'name' }
            ),
            'el área'
          )) &&
          (await dbWrite(
            supabase.from('workers').update({ area: newName }).eq('area', oldName),
            'el área de los trabajadores'
          ));
        // Move area_cargos
        const { data: existing } = await supabase
          .from('area_cargos')
          .select('cargos')
          .eq('area_name', oldName)
          .maybeSingle();
        if (ok && existing) {
          ok =
            (await dbWrite(
              supabase
                .from('area_cargos')
                .upsert(
                  { area_name: newName, cargos: existing.cargos },
                  { onConflict: 'area_name' }
                ),
              'los cargos del área'
            )) &&
            (await dbWrite(
              supabase.from('area_cargos').delete().eq('area_name', oldName),
              'los cargos del área'
            ));
        }
        if (ok)
          ok = await dbWrite(
            supabase.from('areas').delete().eq('name', oldName),
            'el cambio de nombre del área'
          );
        if (!ok)
          toast.error('El cambio de nombre quedó incompleto. Recarga la página y revisa el área.');
      }
    },
    [supabase, areasSinMisTurnos, areaSucursales, misTurnosLimites, areaColacionHoras]
  );

  const deleteArea = useCallback(
    async (name: string) => {
      setAreas((prev) => prev.filter((a) => a !== name));
      setAreasSinMisTurnos((prev) => prev.filter((a) => a !== name));
      setAreaSucursalesState((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      setMisTurnosLimitesState((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      setAreaColacionHorasState((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      setAreaCargosState((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      await dbWrite(
        supabase.from('area_cargos').delete().eq('area_name', name),
        'los cargos del área'
      );
      await dbWrite(supabase.from('areas').delete().eq('name', name), 'la eliminación del área');
    },
    [supabase]
  );

  // ── Hora de colación ──
  const setAreaColacionHoras = useCallback(
    async (area: string, sucursal: string, horas: Record<string, string>) => {
      const limpio = Object.fromEntries(Object.entries(horas).filter(([, h]) => esHoraColacion(h)));
      const nextArea: ColacionHorasArea = { ...(areaColacionHoras[area] ?? {}) };
      if (Object.keys(limpio).length > 0) nextArea[sucursal] = limpio;
      else delete nextArea[sucursal];
      setAreaColacionHorasState((prev) => {
        const next = { ...prev };
        if (Object.keys(nextArea).length > 0) next[area] = nextArea;
        else delete next[area];
        return next;
      });
      await dbWrite(
        supabase
          .from('areas')
          .upsert({ name: area, colacion_horas: nextArea }, { onConflict: 'name' }),
        'la hora de colación del área'
      );
    },
    [supabase, areaColacionHoras]
  );

  const getColacionHora = useCallback(
    (
      worker: Pick<Worker, 'id' | 'area' | 'sucursal'>,
      fecha: string,
      turno: ShiftCode | undefined
    ) => {
      if (!turno || !(shifts[turno]?.colacion > 0)) return null;
      const dia = colacionDias[`${worker.id}|${fecha}`];
      if (dia && dia.turno === turno && esHoraColacion(dia.hora))
        return { hora: dia.hora, origen: 'dia' as const };
      const fija = horaFijaColacion(areaColacionHoras, worker.area, worker.sucursal, turno);
      return fija ? { hora: fija, origen: 'area' as const } : null;
    },
    [shifts, colacionDias, areaColacionHoras]
  );

  const setColacionDias = useCallback(
    async (items: { workerId: string; fecha: string; turno: string; hora: string | null }[]) => {
      if (items.length === 0) return true;
      const antes = colacionDias;
      setColacionDiasState((prev) => {
        const next = { ...prev };
        items.forEach((it) => {
          const key = `${it.workerId}|${it.fecha}`;
          if (it.hora && esHoraColacion(it.hora)) next[key] = { turno: it.turno, hora: it.hora };
          else delete next[key];
        });
        return next;
      });
      const guardar = items.filter((it) => it.hora && esHoraColacion(it.hora));
      const quitar = items.filter((it) => !it.hora);
      let ok = true;
      if (guardar.length > 0)
        ok = await dbWrite(
          supabase.from('colacion_dia').upsert(
            guardar.map((it) => ({
              worker_id: it.workerId,
              fecha: it.fecha,
              month_key: it.fecha.slice(0, 7),
              turno: it.turno,
              hora: it.hora,
              updated_at: new Date().toISOString(),
            })),
            { onConflict: 'worker_id,fecha' }
          ),
          'la hora de colación'
        );
      const quitarPorPersona = new Map<string, string[]>();
      quitar.forEach((it) =>
        quitarPorPersona.set(it.workerId, [...(quitarPorPersona.get(it.workerId) ?? []), it.fecha])
      );
      for (const [workerId, fechas] of quitarPorPersona) {
        if (!ok) break;
        ok = await dbWrite(
          supabase.from('colacion_dia').delete().eq('worker_id', workerId).in('fecha', fechas),
          'la hora de colación'
        );
      }
      if (!ok) setColacionDiasState(antes);
      return ok;
    },
    [supabase, colacionDias]
  );

  // ── Acceso a Mis turnos ──
  const setAreaMisTurnos = useCallback(
    async (area: string, acceso: boolean) => {
      setAreasSinMisTurnos((prev) =>
        acceso ? prev.filter((a) => a !== area) : prev.includes(area) ? prev : [...prev, area]
      );
      await dbWrite(
        supabase.from('areas').upsert({ name: area, mis_turnos: acceso }, { onConflict: 'name' }),
        'el acceso a Mis turnos del área'
      );
    },
    [supabase]
  );

  // ── Sucursales de cada área ──
  const setAreaSucursales = useCallback(
    async (area: string, sucs: string[] | null) => {
      const lista = sucs && sucs.length > 0 ? sucs : null;
      setAreaSucursalesState((prev) => {
        const next = { ...prev };
        if (lista) next[area] = lista;
        else delete next[area];
        return next;
      });
      await dbWrite(
        supabase.from('areas').upsert({ name: area, sucursales: lista }, { onConflict: 'name' }),
        'las sucursales del área'
      );
    },
    [supabase]
  );

  const setAreaMisTurnosLimites = useCallback(
    async (area: string, limites: MisTurnosLimites) => {
      const l = {
        sucursales: limites.sucursales?.length ? limites.sucursales : null,
        cargos: limites.cargos?.length ? limites.cargos : null,
      };
      setMisTurnosLimitesState((prev) => {
        const next = { ...prev };
        if (l.sucursales || l.cargos) next[area] = l;
        else delete next[area];
        return next;
      });
      await dbWrite(
        supabase
          .from('areas')
          .upsert(
            { name: area, mis_turnos_sucursales: l.sucursales, mis_turnos_cargos: l.cargos },
            { onConflict: 'name' }
          ),
        'el acceso a Mis turnos del área'
      );
    },
    [supabase]
  );

  const setWorkerMisTurnosExcepcion = useCallback(
    async (workerId: string, excepcion: boolean) => {
      const ok = await dbWrite(
        supabase.from('workers').update({ mis_turnos_excepcion: excepcion }).eq('id', workerId),
        'el acceso a Mis turnos'
      );
      if (ok)
        setWorkers((prev) =>
          prev.map((w) => (w.id === workerId ? { ...w, misTurnosExcepcion: excepcion } : w))
        );
      return ok;
    },
    [supabase]
  );

  // ── Area Cargos ──
  const setAreaCargos = useCallback(
    async (area: string, cargos: string[]) => {
      setAreaCargosState((prev) => ({ ...prev, [area]: cargos }));
      await dbWrite(
        supabase
          .from('area_cargos')
          .upsert({ area_name: area, cargos }, { onConflict: 'area_name' }),
        'los cargos del área'
      );
    },
    [supabase]
  );

  // ── Custom Non-Working Types ──
  const addCustomNonWorkingType = useCallback(
    async (t: NonWorkingType) => {
      setCustomNonWorkingTypes((prev) => [...prev, t]);
      await dbWrite(
        supabase.from('custom_non_working_types').upsert(nwtToRow(t), { onConflict: 'code' }),
        'el tipo de día especial'
      );
    },
    [supabase]
  );

  const updateCustomNonWorkingType = useCallback(
    async (t: NonWorkingType) => {
      setCustomNonWorkingTypes((prev) => prev.map((x) => (x.code === t.code ? t : x)));
      await dbWrite(
        supabase.from('custom_non_working_types').upsert(nwtToRow(t), { onConflict: 'code' }),
        'el tipo de día especial'
      );
    },
    [supabase]
  );

  const deleteCustomNonWorkingType = useCallback(
    async (code: string) => {
      setCustomNonWorkingTypes((prev) => prev.filter((x) => x.code !== code));
      setSpecialDaysState((prev) => {
        const next: SpecialDaysData = {};
        Object.entries(prev).forEach(([mk, md]) => {
          next[mk] = {};
          Object.entries(md).forEach(([wId, wd]) => {
            const cleaned: Record<number, string> = {};
            Object.entries(wd).forEach(([di, tc]) => {
              if (tc !== code) cleaned[Number(di)] = tc;
            });
            next[mk][wId] = cleaned;
          });
        });
        return next;
      });
      // Quitar el tipo de todas las mallas (special_days_v2 y la tabla antigua) y luego borrarlo
      if (
        await dbWrite(
          supabase.rpc('remove_special_day_type', { p_code: code }),
          'la limpieza del tipo de día especial'
        )
      ) {
        await dbWrite(
          supabase.from('custom_non_working_types').delete().eq('code', code),
          'la eliminación del tipo de día especial'
        );
      }
    },
    [supabase]
  );

  // ── Licencias ──
  // Agrupa fechas "YYYY-MM-DD" por mes: { "2026-10": [21, 22], "2026-11": [0] }
  function groupByMonth(dates: string[]): Record<string, number[]> {
    const out: Record<string, number[]> = {};
    dates.forEach((d) => {
      const mk = d.slice(0, 7);
      (out[mk] ||= []).push(Number(d.slice(8, 10)) - 1);
    });
    return out;
  }

  const registrarLicencia = useCallback(
    async (
      workerId: string,
      desde: string,
      dias: number,
      tipo: TipoAusencia = 'LICENCIA',
      motivo = ''
    ): Promise<boolean> => {
      const allDates = Array.from({ length: dias }, (_, i) => addDaysISO(desde, i));
      // Hay que tener cargados esos meses para saber qué turno tenía
      await ensureMonths([...new Set(allDates.map((d) => d.slice(0, 7)))]);
      // Lo que había antes en la malla, para mostrarlo y poder devolverlo
      const turnos: Record<string, string> = {};
      const especiales: Record<string, string> = {};
      const conTurno = new Set<string>();
      allDates.forEach((d) => {
        const mk = d.slice(0, 7);
        const di = Number(d.slice(8, 10)) - 1;
        const sp = ((specialDaysRef.current[mk] || {})[workerId] || {})[di];
        const sh = ((scheduleDataRef.current[mk] || {})[workerId] || [])[di];
        if (sp && sp !== tipo) especiales[d] = sp;
        else if (sh) {
          turnos[d] = sh;
          if (!sp && sh !== 'DESC' && sh !== 'NOT') conTurno.add(d);
        }
      });
      // La licencia corre todos los días; un permiso o vacaciones solo los días con turno
      const dates = tipo === 'LICENCIA' ? allDates : allDates.filter((d) => conTurno.has(d));
      if (dates.length === 0) {
        toast.error('Esos días no tiene turno: ya está libre, no necesita permiso.');
        return false;
      }
      if (tipo !== 'LICENCIA') {
        Object.keys(especiales).forEach((d) => delete especiales[d]);
        Object.keys(turnos).forEach((d) => !conTurno.has(d) && delete turnos[d]);
      }

      const { data, error } = await supabase
        .from('licencias')
        .insert({ worker_id: workerId, desde, dias, turnos, especiales, tipo, motivo })
        .select()
        .single();
      if (error || !data) {
        console.error('registrarLicencia error:', error);
        toast.error('No se pudo guardar. Intenta de nuevo.');
        return false;
      }
      setLicencias((prev) => [...prev, rowToLicencia(data as Record<string, unknown>)]);

      const byMonth = groupByMonth(dates);
      setSpecialDaysState((prev) => {
        const next = { ...prev };
        Object.entries(byMonth).forEach(([mk, idxs]) => {
          const workerData = { ...((next[mk] || {})[workerId] || {}) };
          idxs.forEach((di) => (workerData[di] = tipo));
          next[mk] = { ...(next[mk] || {}), [workerId]: workerData };
        });
        return next;
      });
      setScheduleData((prev) => {
        const next = { ...prev };
        Object.entries(byMonth).forEach(([mk, idxs]) => {
          const arr = [...((next[mk] || {})[workerId] || Array(31).fill(null))];
          idxs.forEach((di) => (arr[di] = null));
          next[mk] = { ...(next[mk] || {}), [workerId]: arr };
        });
        return next;
      });

      let ok = true;
      for (const [mk, idxs] of Object.entries(byMonth)) {
        const { error: e } = await supabase.rpc('set_special_day_cells', {
          p_month_key: mk,
          p_worker_id: workerId,
          p_day_indices: idxs,
          p_type_code: tipo,
        });
        if (e) {
          console.error('registrarLicencia malla error:', e);
          ok = false;
        }
      }
      if (!ok) toast.error('Quedó registrado, pero algunos días no se marcaron en la malla.');
      return ok;
    },
    [supabase, ensureMonths]
  );

  const quitarLicencia = useCallback(
    async (id: string): Promise<boolean> => {
      const lic = licencias.find((l) => l.id === id);
      if (!lic) return false;
      const dates = Array.from({ length: lic.dias }, (_, i) => addDaysISO(lic.desde, i));
      await ensureMonths([...new Set(dates.map((d) => d.slice(0, 7)))]);
      // Solo los días que siguen marcados (si alguien ya los cambió a mano, se respetan)
      const still = dates.filter((d) => {
        const mk = d.slice(0, 7);
        const di = Number(d.slice(8, 10)) - 1;
        return ((specialDaysRef.current[mk] || {})[lic.workerId] || {})[di] === lic.tipo;
      });

      let ok = true;
      for (const [mk, idxs] of Object.entries(groupByMonth(still))) {
        const { error } = await supabase.rpc('set_special_day_cells', {
          p_month_key: mk,
          p_worker_id: lic.workerId,
          p_day_indices: idxs,
          p_type_code: null,
        });
        if (error) ok = false;
      }
      // Devolver los turnos y días especiales que tenía
      for (const d of still) {
        const mk = d.slice(0, 7);
        const di = Number(d.slice(8, 10)) - 1;
        if (lic.especiales[d]) {
          const { error } = await supabase.rpc('set_special_day_cell', {
            p_month_key: mk,
            p_worker_id: lic.workerId,
            p_day_index: di,
            p_type_code: lic.especiales[d],
          });
          if (error) ok = false;
        } else if (lic.turnos[d]) {
          const { error } = await supabase.rpc('set_schedule_cell', {
            p_month_key: mk,
            p_worker_id: lic.workerId,
            p_day_index: di,
            p_shift: lic.turnos[d],
          });
          if (error) ok = false;
        }
      }

      setSpecialDaysState((prev) => {
        const next = { ...prev };
        still.forEach((d) => {
          const mk = d.slice(0, 7);
          const di = Number(d.slice(8, 10)) - 1;
          const workerData = { ...((next[mk] || {})[lic.workerId] || {}) };
          if (lic.especiales[d]) workerData[di] = lic.especiales[d];
          else delete workerData[di];
          next[mk] = { ...(next[mk] || {}), [lic.workerId]: workerData };
        });
        return next;
      });
      setScheduleData((prev) => {
        const next = { ...prev };
        still.forEach((d) => {
          if (!lic.turnos[d] || lic.especiales[d]) return;
          const mk = d.slice(0, 7);
          const di = Number(d.slice(8, 10)) - 1;
          const arr = [...((next[mk] || {})[lic.workerId] || Array(31).fill(null))];
          arr[di] = lic.turnos[d];
          next[mk] = { ...(next[mk] || {}), [lic.workerId]: arr };
        });
        return next;
      });

      if (!ok) {
        toast.error('No se pudieron devolver todos los turnos. Revisa la malla de esos días.');
        return false;
      }
      const { error } = await supabase.from('licencias').delete().eq('id', id);
      if (error) {
        toast.error('No se pudo quitar la licencia. Intenta de nuevo.');
        return false;
      }
      setLicencias((prev) => prev.filter((l) => l.id !== id));
      return true;
    },
    [licencias, supabase, ensureMonths]
  );

  const resolverAvisoLicencia = useCallback(
    async (id: string) => {
      setLicencias((prev) => prev.map((l) => (l.id === id ? { ...l, avisoResuelto: true } : l)));
      const { error } = await supabase
        .from('licencias')
        .update({ aviso_resuelto: true })
        .eq('id', id);
      if (error) {
        console.error('resolverAvisoLicencia error:', error);
        setLicencias((prev) => prev.map((l) => (l.id === id ? { ...l, avisoResuelto: false } : l)));
        toast.error('No se pudo guardar. Intenta de nuevo.');
      }
    },
    [supabase]
  );

  const getLicenciaTurno = useCallback(
    (workerId: string, dateStr: string): string | undefined => {
      const lic = licencias.find(
        (l) => l.workerId === workerId && l.desde <= dateStr && dateStr <= l.hasta
      );
      return lic?.turnos[dateStr];
    },
    [licencias]
  );

  const getAllNonWorkingTypes = useCallback((): NonWorkingType[] => {
    return [...NON_WORKING_TYPES, ...customNonWorkingTypes];
  }, [customNonWorkingTypes]);

  return (
    <AppContext.Provider
      value={{
        workers,
        shifts,
        scheduleData: scheduleDataView,
        specialDays: specialDaysView,
        ensureMonths,
        loadMonths,
        isMonthLoaded,
        sucursales: visibleSucursales,
        areas: visibleAreas,
        areaCargos,
        areasSinMisTurnos,
        areaSucursales,
        areasDeSucursales,
        misTurnosLimites,
        areaColacionHoras,
        setAreaColacionHoras,
        getColacionHora,
        setColacionDias,
        motivoSinMisTurnos,
        selectedMes,
        setSelectedMes,
        globalSucursal,
        setGlobalSucursal,
        globalArea,
        setGlobalArea,
        globalCargo,
        setGlobalCargo,
        cargosDeArea,
        customNonWorkingTypes,
        loading,
        addWorker,
        updateWorker,
        deleteWorker,
        addShift,
        updateShift,
        deleteShift,
        setCellShift,
        bulkAssign,
        getScheduleForWorker,
        setSpecialDay,
        bulkAssignSpecialDay,
        getSpecialDaysForWorker,
        addSucursal,
        updateSucursal,
        deleteSucursal,
        getSucursalCajas,
        getInicioTarde,
        addArea,
        updateArea,
        deleteArea,
        setAreaCargos,
        setAreaMisTurnos,
        setAreaSucursales,
        setAreaMisTurnosLimites,
        setWorkerMisTurnosExcepcion,
        addCustomNonWorkingType,
        updateCustomNonWorkingType,
        deleteCustomNonWorkingType,
        getAllNonWorkingTypes,
        licencias,
        registrarLicencia,
        quitarLicencia,
        resolverAvisoLicencia,
        getLicenciaTurno,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used within AppProvider');
  return ctx;
}

// Feriados nacionales de Chile. Devuelve índices de día (0 = día 1) del mes indicado.
export function getChileanHolidays(monthIdx: number, year: number): number[] {
  const dates: Date[] = [];
  const add = (m: number, d: number) => dates.push(new Date(year, m, d));
  const dow = (m: number, d: number) => new Date(year, m, d).getDay();

  // Feriados de fecha fija
  const fixed: [number, number][] = [
    [0, 1], // Año Nuevo
    [4, 1], // Día del Trabajo
    [4, 21], // Glorias Navales
    [6, 16], // Virgen del Carmen
    [7, 15], // Asunción de la Virgen
    [8, 18], // Independencia Nacional
    [8, 19], // Glorias del Ejército
    [10, 1], // Todos los Santos
    [11, 8], // Inmaculada Concepción
    [11, 25], // Navidad
  ];
  fixed.forEach(([m, d]) => add(m, d));

  // Ley 19.668: San Pedro y San Pablo y Encuentro de Dos Mundos se corren al lunes.
  // Mar/Mié/Jue -> lunes de esa semana; Vie -> lunes siguiente.
  const movable = (m: number, d: number) => {
    const w = dow(m, d);
    if (w >= 2 && w <= 4) add(m, d - (w - 1));
    else if (w === 5) add(m, d + 3);
    else add(m, d);
  };
  movable(5, 29);
  movable(9, 12);

  // Ley 20.299: Iglesias Evangélicas. Si el 31/10 cae martes -> viernes 27/10;
  // si cae miércoles -> viernes 2/11.
  const evang = dow(9, 31);
  if (evang === 2) add(9, 27);
  else if (evang === 3) add(10, 2);
  else add(9, 31);

  // Ley 20.215: si el 18/9 cae martes, el 17/9 es feriado; si cae miércoles, el 20/9.
  const sept18 = dow(8, 18);
  if (sept18 === 2) add(8, 17);
  else if (sept18 === 3) add(8, 20);

  // Ley 21.357: Día Nacional de los Pueblos Indígenas, día del solsticio de invierno (hora de Chile).
  if (year >= 2021) {
    const y = (year - 2000) / 1000;
    const jde =
      2451716.56767 + 365241.62603 * y + 0.00325 * y * y + 0.00888 * y ** 3 - 0.0003 * y ** 4;
    const utcMs = (jde - 2440587.5) * 86400000;
    const chile = new Date(utcMs - 4 * 3600000);
    add(5, chile.getUTCDate());
  }

  // Semana Santa
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d2 = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d2 - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m2 = Math.floor((a + 11 * h + 22 * l) / 451);
  const easterMonth = Math.floor((h + l - 7 * m2 + 114) / 31) - 1;
  const easterDay = ((h + l - 7 * m2 + 114) % 31) + 1;
  add(easterMonth, easterDay - 2); // Viernes Santo
  add(easterMonth, easterDay - 1); // Sábado Santo

  const holidays: number[] = [];
  dates.forEach((dt) => {
    if (dt.getMonth() === monthIdx && !holidays.includes(dt.getDate() - 1)) {
      holidays.push(dt.getDate() - 1);
    }
  });
  return holidays;
}
