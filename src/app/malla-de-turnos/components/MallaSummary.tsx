'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart2,
  ArrowDownToLine,
  ArrowUpFromLine,
  Package,
  CalendarDays,
  Printer,
} from 'lucide-react';
import {
  type ShiftCode,
  type Shift,
  type Worker,
  timeToMinutes,
  useAppContext,
  INICIO_TARDE_RESUMEN,
} from '@/context/AppContext';
import { printElement } from '@/lib/printElement';
import {
  extrasDelDia as extrasFiltrados,
  hhmmExtra,
  isoDate,
  type ExtraRow,
  type ExtrasFiltro,
} from '@/hooks/useExtrasMes';

interface Props {
  workers: Worker[];
  scheduleData: Record<string, ShiftCode[]>;
  specialDaysData: Record<string, Record<number, string>>;
  shifts: Record<string, Shift>;
  totalCajas: number;
  daysInMonth: number;
  monthLabel: string;
  selectedCargo?: string;
  // Meses vecinos: para ver la semana completa cuando cruza de mes
  prevMonth?: NeighborMonth;
  nextMonth?: NeighborMonth;
  /** Filtros de la Malla para sumar los extras del día a la impresión (cargo = el del extra) */
  extrasFiltro?: ExtrasFiltro;
  /** Extras del mes (y unos días antes y después), leídos en la Malla */
  extras?: ExtraRow[];
}

const SIN_EXTRAS: ExtraRow[] = [];

interface NeighborMonth {
  scheduleData: Record<string, ShiftCode[]>;
  specialDaysData: Record<string, Record<number, string>>;
}

// Casillas para marcar a mano en la hoja impresa del día
// Cada casilla va al lado de la hora que le corresponde
const TIME_GROUPS = [
  { key: 'entrada', title: 'Entrada', check: 'Llegó', color: '#16a34a' },
  { key: 'colacion', title: 'Colación', check: 'Salió', color: '#7c3aed' },
  { key: 'salida', title: 'Salida', check: 'Se fue', color: '#dc2626' },
];
// Recuadros para anotar a mano los números de caja
const CAJA_BOXES = 4;
const GROUP_BORDER = '1.5px solid #9ca3af';
const TH: React.CSSProperties = {
  textAlign: 'center',
  padding: '4px 6px',
  borderBottom: '2px solid #d1d5db',
  fontWeight: '700',
  fontSize: '10px',
  textTransform: 'uppercase',
};
const TH_SUB: React.CSSProperties = {
  ...TH,
  fontSize: '9px',
  color: '#6b7280',
  padding: '2px 4px',
};
const TD: React.CSSProperties = { padding: '5px 6px', borderBottom: '1px solid #e5e7eb' };
const ORDER_BOX_STYLE: React.CSSProperties = {
  display: 'inline-block',
  width: '34px',
  height: '26px',
  border: '1.5px solid #374151',
  borderRadius: '3px',
};
const FONDO_BOX_STYLE: React.CSSProperties = { ...ORDER_BOX_STYLE, width: '44px' };
const CAJA_BOX_STYLE: React.CSSProperties = {
  display: 'inline-block',
  width: '28px',
  height: '26px',
  border: '1px solid #6b7280',
  borderRadius: '2px',
  marginRight: '3px',
};
const CHECKBOX_STYLE: React.CSSProperties = {
  display: 'inline-block',
  width: '14px',
  height: '14px',
  border: '1.5px solid #374151',
  borderRadius: '3px',
};

interface HourRow {
  hour: string;
  entering: number;
  exiting: number;
  active: number;
  vacantCajas: number;
}

export interface WorkerShiftDetail {
  name: string;
  sucursal: string;
  area: string;
  shiftLabel: string;
  start: string;
  end: string;
  colacion: number;
  /** Turno extra (módulo Extras): se marca con la etiqueta EXTRA */
  extra?: boolean;
}

const HOUR_SLOTS = [
  '06:00',
  '07:00',
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
  '21:00',
  '22:00',
];
/** Horas de entrada de mañana y de tarde en la tabla semanal, según desde qué hora es tarde */
function bloquesHoras(inicioTarde: number): { manana: string[]; tarde: string[] } {
  const hora = (h: string) => parseInt(h, 10);
  return {
    manana: HOUR_SLOTS.filter((h) => hora(h) < inicioTarde),
    tarde: HOUR_SLOTS.filter((h) => hora(h) >= inicioTarde && hora(h) <= 17),
  };
}

const horaLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Hora en que empieza la tarde para un grupo de sucursales: la de ellas si es una sola, si no null */
function inicioTardeComun(
  sucursales: string[],
  getInicioTarde: (s: string, fallback: number) => number
): number | null {
  const horas = new Set(sucursales.map((s) => getInicioTarde(s, INICIO_TARDE_RESUMEN)));
  if (horas.size === 0) return INICIO_TARDE_RESUMEN;
  return horas.size === 1 ? [...horas][0] : null;
}

function buildDayOptions(daysInMonth: number, monthLabel: string) {
  const options: { label: string; value: number }[] = [{ label: 'Todo el mes', value: -1 }];
  for (let d = 1; d <= daysInMonth; d++) {
    options.push({ label: `Día ${d} — ${monthLabel}`, value: d - 1 });
  }
  return options;
}

function buildWeekOptions(
  daysInMonth: number,
  monthLabel: string
): { label: string; startDay: number; endDay: number }[] {
  const MONTH_NAMES_MAP: Record<string, number> = {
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
  const parts = (monthLabel || '').split(' ');
  const monthIdx = MONTH_NAMES_MAP[parts[0]] ?? 0;
  const year = parseInt(parts[1] || '2026', 10);

  // Cada semana va de lunes a domingo completa: startDay puede ser < 1 (días del mes anterior)
  // y endDay > daysInMonth (días del mes siguiente)
  const weeks: { label: string; startDay: number; endDay: number }[] = [];
  let weekNum = 1;
  let d = 1;
  while (d <= daysInMonth) {
    const date = new Date(year, monthIdx, d);
    const dow = (date.getDay() + 6) % 7;
    const startDay = d - dow;
    const endDay = startDay + 6;
    const label =
      startDay < 1 || endDay > daysInMonth
        ? `${formatShortDate(year, monthIdx, startDay)} – ${formatShortDate(year, monthIdx, endDay)}`
        : `${startDay}–${endDay} ${parts[0]}`;
    weeks.push({ label: `Semana ${weekNum} (${label})`, startDay, endDay });
    weekNum++;
    d = endDay + 1;
  }
  return weeks;
}

const MONTH_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

// "30 nov": día real aunque `day` se salga del mes (0 = último día del mes anterior, etc.)
function formatShortDate(year: number, monthIdx: number, day: number): string {
  const date = new Date(year, monthIdx, day);
  return `${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`;
}

// Datos del día `day` de la semana, que puede caer en el mes anterior o el siguiente
type DaySource = {
  scheduleData: Record<string, ShiftCode[]>;
  specialDaysData: Record<string, Record<number, string>>;
  dayIdx: number;
};

// Minutos de la hora de salida (si pasa la medianoche, se suma un día)
export function salidaMins(start: string, end: string): number | null {
  const m = (t: string) => {
    const x = /^(\d{1,2}):(\d{2})/.exec(t || '');
    return x ? parseInt(x[1], 10) * 60 + parseInt(x[2], 10) : null;
  };
  const a = m(start);
  const b = m(end);
  if (a === null || b === null) return null;
  return b <= a ? b + 1440 : b;
}

/** Margen para contar como «cierra»: sale hasta 30 minutos antes del último turno del día */
export const MARGEN_CIERRE = 30;

// Cuántas cierran el día: las que salen a la hora del último turno del día (o hasta 30 min antes)
function contarCierre(salidas: number[]): { cierran: number; hora: string | null } {
  if (salidas.length === 0) return { cierran: 0, hora: null };
  const ultima = Math.max(...salidas);
  const m = ultima % 1440;
  const hora = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { cierran: salidas.filter((s) => s >= ultima - MARGEN_CIERRE).length, hora };
}

/** De mañana, largo (entra antes de la tarde y se queda hasta el cierre) o de tarde */
export type GrupoTurno = 'manana' | 'largo' | 'tarde';

/**
 * Clasifica un turno. `inicioTarde` es la hora de la sucursal; `conLargos` solo si la sucursal
 * tiene su hora en Ajustes. `ultimaSalida` es la salida más tarde del día (en minutos).
 */
export function grupoTurno(
  startMin: number,
  salida: number | null,
  inicioTarde: number,
  conLargos: boolean,
  ultimaSalida: number | null
): GrupoTurno {
  if (startMin >= inicioTarde * 60) return 'tarde';
  if (
    conLargos &&
    salida !== null &&
    ultimaSalida !== null &&
    salida >= ultimaSalida - MARGEN_CIERRE
  )
    return 'largo';
  return 'manana';
}

/** Clasificador de turnos de una sucursal, con la salida más tarde del día */
export type Clasificar = (
  sucursal: string,
  start: string,
  end: string,
  ultimaSalida: number | null
) => GrupoTurno;

// Returns per-day, per-hour entry counts for a week range
// (hourMap: los de mañana y tarde; largoMap: los largos, por la hora en que entran)
function buildWeeklySummary(
  workers: Worker[],
  resolveDay: (day: number) => DaySource,
  shifts: Record<string, Shift>,
  startDay: number,
  endDay: number,
  clasificar: Clasificar,
  extrasDe: (day: number) => { start: string; end: string; sucursal: string }[] = () => []
): {
  day: number;
  hourMap: Record<string, number>;
  largoMap: Record<string, number>;
  descanso: number;
  cierran: number;
  horaCierre: string | null;
}[] {
  const slotHour = (time: string) => parseInt(time.split(':')[0], 10);
  const result = [];
  for (let d = startDay; d <= endDay; d++) {
    const { scheduleData, specialDaysData, dayIdx } = resolveDay(d);
    const hourMap: Record<string, number> = {};
    const largoMap: Record<string, number> = {};
    HOUR_SLOTS.forEach((h) => {
      hourMap[h] = 0;
      largoMap[h] = 0;
    });
    let descanso = 0;
    const salidas: number[] = [];
    const entradas: { start: string; end: string; sucursal: string }[] = [];

    workers.forEach((w) => {
      const sched = scheduleData[w.id] || [];
      const workerSpecialDays = specialDaysData[w.id] || {};
      const shiftCode = sched[dayIdx];
      const specialDay = workerSpecialDays[dayIdx];
      if (shiftCode === 'DESC' || specialDay === 'DESCANSO') {
        descanso++;
        return;
      }
      if (specialDay) return;
      if (!shiftCode) return;
      const shift = shifts[shiftCode];
      if (!shift) return;
      entradas.push({ start: shift.start, end: shift.end, sucursal: w.sucursal });
    });
    // Los extras del día también cuentan en la hora en que entran y en cuántas cierran
    extrasDe(d).forEach((e) => entradas.push(e));

    entradas.forEach((e) => {
      const salida = salidaMins(e.start, e.end);
      if (salida !== null) salidas.push(salida);
    });
    const ultima = salidas.length > 0 ? Math.max(...salidas) : null;
    entradas.forEach((e) => {
      const startH = slotHour(e.start);
      const map = clasificar(e.sucursal, e.start, e.end, ultima) === 'largo' ? largoMap : hourMap;
      HOUR_SLOTS.forEach((h) => {
        if (slotHour(h) === startH) map[h]++;
      });
    });

    const cierre = contarCierre(salidas);
    result.push({
      day: d,
      hourMap,
      largoMap,
      descanso,
      cierran: cierre.cierran,
      horaCierre: cierre.hora,
    });
  }
  return result;
}

const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

// "Noviembre 2026" → [2026, 10]
function monthYear(monthLabel: string): [number, number] {
  const MONTH_NAMES_MAP: Record<string, number> = {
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
  const parts = (monthLabel || '').split(' ');
  return [parseInt(parts[1] || '2026', 10), MONTH_NAMES_MAP[parts[0]] ?? 0];
}

function getDayName(day: number, monthLabel: string): string {
  const [year, monthIdx] = monthYear(monthLabel);
  const date = new Date(year, monthIdx, day);
  return DAY_NAMES[(date.getDay() + 6) % 7];
}

// Hoja de un día: lista de trabajadoras con turno, casillas para marcar y HE.
// La usan la impresión por día y la por semana (una hoja por día), para que sean iguales.
const startMins = (w: WorkerShiftDetail) => {
  const [h, m] = (w.start || '00:00').split(':').map(Number);
  return h * 60 + (m || 0);
};
const HOUR_GROUP_ROW_STYLE: React.CSSProperties = { borderTop: '2px solid #374151' };
const EXTRA_ROW_STYLE: React.CSSProperties = { background: '#fff4d6' };
const EXTRA_TAG_STYLE: React.CSSProperties = {
  display: 'inline-block',
  marginLeft: '6px',
  padding: '0 6px',
  border: '1.5px solid #b45309',
  borderRadius: '3px',
  color: '#b45309',
  fontSize: '9px',
  fontWeight: '800',
  letterSpacing: '0.08em',
  verticalAlign: '1px',
};
const TOTAL_ROW_STYLE: React.CSSProperties = {
  padding: '4px 10px',
  textAlign: 'right',
  fontWeight: '700',
  fontSize: '11px',
  background: '#f3f4f6',
  borderBottom: '1px solid #d1d5db',
};

const GRUPO_ORDEN: GrupoTurno[] = ['manana', 'largo', 'tarde'];
const GRUPO_TOTAL: Record<GrupoTurno, string> = {
  manana: 'Total mañana',
  largo: 'Total largos',
  tarde: 'Total tarde',
};
const GRUPO_HEADER_STYLE: Record<GrupoTurno, React.CSSProperties> = {
  manana: {},
  largo: {
    background: '#f0fdf4',
    borderBottom: '1px solid #bbf7d0',
    borderTop: '2px solid #22c55e',
    color: '#15803d',
  },
  tarde: {
    background: '#fff7ed',
    borderBottom: '1px solid #fed7aa',
    borderTop: '2px solid #fb923c',
    color: '#c2410c',
  },
};

/** Clasificador de turnos según la hora de tarde de cada sucursal (Ajustes) */
export function useClasificar(): Clasificar {
  const { getInicioTarde } = useAppContext();
  return useCallback(
    (sucursal, start, end, ultimaSalida) => {
      const propia = getInicioTarde(sucursal, -1);
      return grupoTurno(
        timeToMinutes(start),
        salidaMins(start, end),
        propia >= 0 ? propia : INICIO_TARDE_RESUMEN,
        propia >= 0,
        ultimaSalida
      );
    },
    [getInicioTarde]
  );
}

export function DaySheet({ workerDetails: lista }: { workerDetails: WorkerShiftDetail[] }) {
  // Mañana, largos y tarde según la hora de tarde de cada sucursal (en Ajustes)
  const { getInicioTarde } = useAppContext();
  const clasificar = useClasificar();
  const salidas = lista
    .map((w) => salidaMins(w.start, w.end))
    .filter((x): x is number => x !== null);
  const ultima = salidas.length > 0 ? Math.max(...salidas) : null;
  const grupoDe = (w: WorkerShiftDetail) => clasificar(w.sucursal, w.start, w.end, ultima);
  // Primero los de mañana, después los largos y al final los de tarde, cada grupo en su orden
  const workerDetails = GRUPO_ORDEN.flatMap((g) => lista.filter((w) => grupoDe(w) === g));
  const grupos = workerDetails.map(grupoDe);
  const cuenta = (g: GrupoTurno) => grupos.filter((x) => x === g).length;
  const mananaCount = cuenta('manana');
  const largoCount = cuenta('largo');
  const tardeCount = cuenta('tarde');
  const tardeDesde = inicioTardeComun(
    workerDetails.filter((_, i) => grupos[i] !== 'manana').map((w) => w.sucursal),
    getInicioTarde
  );
  const grupoTitulo: Record<GrupoTurno, string> = {
    manana: 'Mañana',
    largo: `Largos${tardeDesde !== null ? ` (entran antes de ${horaLabel(tardeDesde)} y cierran)` : ''}`,
    tarde: `Tarde${tardeDesde !== null ? ` (desde ${horaLabel(tardeDesde)})` : ''}`,
  };
  // Recuadros de N° de caja solo en la hoja de Cajas; en Sala o Bodega no van
  const showCajas = workerDetails.length > 0 && workerDetails.every((w) => w.area === 'Cajas');
  // Columna de sucursal solo si la hoja mezcla varias sucursales
  const multiSucursal = new Set(workerDetails.map((w) => w.sucursal)).size > 1;
  // (N° de fondo), Orden, Nombre, (Sucursal), (Cajas), 3 × (hora + casilla), HE
  const dayColumnCount =
    2 + (multiSucursal ? 1 : 0) + (showCajas ? 2 : 0) + TIME_GROUPS.length * 2 + 1;
  return (
    <>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
        <thead>
          <tr style={{ background: '#f3f4f6' }}>
            {/* N° de fondo (de caja) para anotarlo a mano, solo en la hoja de Cajas */}
            {showCajas && (
              <th rowSpan={2} style={{ ...TH, width: '48px' }}>
                N° de fondo
              </th>
            )}
            <th rowSpan={2} style={{ ...TH, width: '34px' }}>
              Orden
            </th>
            <th rowSpan={2} style={{ ...TH, textAlign: 'left', padding: '4px 8px' }}>
              Nombre
            </th>
            {multiSucursal && (
              <th rowSpan={2} style={{ ...TH, textAlign: 'left' }}>
                Sucursal
              </th>
            )}
            {showCajas && (
              <th rowSpan={2} style={{ ...TH, borderLeft: GROUP_BORDER }}>
                N° de caja
              </th>
            )}
            {TIME_GROUPS.map((g) => (
              <th
                key={`grp-${g.key}`}
                colSpan={2}
                style={{
                  ...TH,
                  color: g.color,
                  borderLeft: GROUP_BORDER,
                  borderBottom: '1px solid #d1d5db',
                }}
              >
                {g.title}
              </th>
            ))}
            <th rowSpan={2} style={{ ...TH, width: '56px', borderLeft: GROUP_BORDER }}>
              HE
            </th>
          </tr>
          <tr style={{ background: '#f3f4f6' }}>
            {TIME_GROUPS.map((g) => (
              <React.Fragment key={`sub-${g.key}`}>
                <th style={{ ...TH_SUB, borderLeft: GROUP_BORDER }}>Hora</th>
                <th style={TH_SUB}>{g.check}</th>
              </React.Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {workerDetails.map((wd, i) => {
            const grupo = grupos[i];
            // Título al empezar los largos o la tarde; total al terminar cada grupo
            const startsGroup = grupo !== 'manana' && (i === 0 || grupos[i - 1] !== grupo);
            const endsGroup = i === workerDetails.length - 1 || grupos[i + 1] !== grupo;
            // Línea más marcada cuando cambia la hora de entrada (agrupa los de la misma hora)
            const newHour =
              i > 0 && !startsGroup && startMins(workerDetails[i - 1]) !== startMins(wd);
            const times: Record<string, string> = {
              entrada: wd.start,
              colacion: wd.colacion > 0 ? `${wd.colacion} min` : wd.extra ? '—' : '0',
              salida: wd.end,
            };
            return (
              <React.Fragment key={`day-row-${i}`}>
                {startsGroup && (
                  <tr>
                    <td
                      colSpan={dayColumnCount}
                      style={{
                        padding: '6px 10px',
                        ...GRUPO_HEADER_STYLE[grupo],
                        fontWeight: '700',
                        fontSize: '10px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}
                    >
                      — {grupoTitulo[grupo]} —
                    </td>
                  </tr>
                )}
                <tr
                  style={{
                    ...(newHour ? HOUR_GROUP_ROW_STYLE : {}),
                    ...(wd.extra ? EXTRA_ROW_STYLE : {}),
                  }}
                >
                  {showCajas && (
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <span style={FONDO_BOX_STYLE} />
                    </td>
                  )}
                  <td style={{ ...TD, textAlign: 'center' }}>
                    <span style={ORDER_BOX_STYLE} />
                  </td>
                  <td style={{ ...TD, padding: '5px 8px', fontWeight: '600' }}>
                    {wd.name}
                    {wd.extra && <span style={EXTRA_TAG_STYLE}>EXTRA</span>}
                  </td>
                  {multiSucursal && (
                    <td style={{ ...TD, fontSize: '10px', color: '#4b5563' }}>{wd.sucursal}</td>
                  )}
                  {showCajas && (
                    <td
                      style={{
                        ...TD,
                        borderLeft: GROUP_BORDER,
                        whiteSpace: 'nowrap',
                        textAlign: 'center',
                      }}
                    >
                      {Array.from({ length: CAJA_BOXES }, (_, k) => (
                        <span key={k} style={CAJA_BOX_STYLE} />
                      ))}
                    </td>
                  )}
                  {TIME_GROUPS.map((g) => (
                    <React.Fragment key={`t-${i}-${g.key}`}>
                      <td
                        style={{
                          ...TD,
                          borderLeft: GROUP_BORDER,
                          textAlign: 'center',
                          fontWeight: '700',
                          color: g.color,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {times[g.key]}
                      </td>
                      <td style={{ ...TD, textAlign: 'center' }}>
                        <span style={CHECKBOX_STYLE} />
                      </td>
                    </React.Fragment>
                  ))}
                  <td style={{ ...TD, borderLeft: GROUP_BORDER }} />
                </tr>
                {endsGroup && (
                  <tr>
                    <td colSpan={dayColumnCount} style={TOTAL_ROW_STYLE}>
                      {GRUPO_TOTAL[grupo]}: {cuenta(grupo)}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      <div
        style={{
          marginTop: '8px',
          fontSize: '10px',
          color: '#6b7280',
          borderTop: '2px solid #d1d5db',
          paddingTop: '6px',
        }}
      >
        Total del día: <strong>{workerDetails.length}</strong> (mañana {mananaCount}
        {largoCount > 0 && ` · largos ${largoCount}`} · tarde {tardeCount})
        <span style={{ marginLeft: '16px' }}>
          {showCajas && 'N° de fondo: anotar el fondo que se le entrega. '}
          Orden: anotar en qué orden llegaron. Marcar ✓ al llegar, al salir a colación y al irse.
          HE: anotar horas extra del día.
        </span>
      </div>
      <HourlyCountStrip workerDetails={workerDetails} />
    </>
  );
}

export interface Ausente {
  name: string;
  estado: string;
}

/** Quién no viene ese día por licencia, vacaciones, permiso, etc. (el descanso no se lista) */
export function Ausentes({ ausentes }: { ausentes: Ausente[] }) {
  if (ausentes.length === 0) return null;
  // En dos columnas, para que no ocupe tanta hoja cuando son muchas
  return (
    <div style={{ marginTop: '10px', breakInside: 'avoid' }}>
      <div style={{ fontSize: '11px', fontWeight: '700', marginBottom: '3px' }}>
        No vienen este día ({ausentes.length})
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          columnGap: '16px',
          fontSize: '10px',
        }}
      >
        {ausentes.map((a, i) => (
          <div
            key={`aus-${i}`}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: '8px',
              padding: '3px 8px',
              borderBottom: '1px solid #e5e7eb',
            }}
          >
            <span style={{ fontWeight: '600' }}>{a.name}</span>
            <span style={{ fontWeight: '700', color: '#b45309', whiteSpace: 'nowrap' }}>
              {a.estado}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Días especiales que no se listan como ausencia */
export const NO_ES_AUSENCIA = new Set(['NT']);

/** Estado de quien no trabaja ese día: el día especial, o "Descanso" si en la malla tiene DESC */
export function estadoAusencia(
  special: string | undefined,
  code: ShiftCode | string | null | undefined,
  label: (c: string) => string,
  horasContratadas = 42
): string | null {
  const estado = special
    ? NO_ES_AUSENCIA.has(special)
      ? null
      : label(special)
    : code === 'DESC'
      ? 'Descanso'
      : null;
  // Las de 10 horas trabajan solo los domingos: su descanso de la semana no se lista
  if (estado === 'Descanso' && horasContratadas <= 10) return null;
  return estado;
}

/** Primero licencias, vacaciones, permisos…; al final los descansos */
export const ordenAusentes = (a: Ausente, b: Ausente) =>
  Number(a.estado === 'Descanso') - Number(b.estado === 'Descanso') ||
  a.estado.localeCompare(b.estado) ||
  a.name.localeCompare(b.name, 'es');

// Cuántas hay trabajando a cada hora en punto (la que sale a esa hora ya no cuenta)
function HourlyCountStrip({ workerDetails }: { workerDetails: WorkerShiftDetail[] }) {
  const turnos = workerDetails
    .filter((w) => w.start && w.end)
    .map((w) => {
      const start = timeToMinutes(w.start);
      let end = timeToMinutes(w.end);
      if (end <= start) end += 1440;
      return { start, end };
    })
    .filter((t) => Number.isFinite(t.start) && Number.isFinite(t.end));
  if (turnos.length === 0) return null;
  const from = Math.floor(Math.min(...turnos.map((t) => t.start)) / 60);
  const to = Math.floor(Math.max(...turnos.map((t) => t.end)) / 60);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const counts = hours.map((h) => turnos.filter((t) => t.start <= h * 60 && t.end > h * 60).length);
  const max = Math.max(...counts);
  const cell: React.CSSProperties = {
    border: '1px solid #9ca3af',
    padding: '3px 2px',
    textAlign: 'center',
  };
  return (
    <div style={{ marginTop: '10px', breakInside: 'avoid' }}>
      <div style={{ fontSize: '11px', fontWeight: '700', marginBottom: '3px' }}>
        Trabajando a cada hora
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px' }}>
        <tbody>
          <tr style={{ background: '#f3f4f6' }}>
            <th style={{ ...cell, textAlign: 'left', padding: '3px 6px' }}>Hora</th>
            {hours.map((h) => (
              <th key={h} style={cell}>
                {String(h % 24).padStart(2, '0')}:00
              </th>
            ))}
          </tr>
          <tr>
            <th style={{ ...cell, textAlign: 'left', padding: '3px 6px' }}>Personas</th>
            {counts.map((n, i) => (
              <td
                key={hours[i]}
                style={{
                  ...cell,
                  fontSize: '12px',
                  fontWeight: '700',
                  background: n === max ? '#dbeafe' : undefined,
                }}
              >
                {n}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function MallaSummary({
  workers,
  scheduleData,
  specialDaysData,
  shifts,
  totalCajas,
  daysInMonth,
  monthLabel,
  selectedCargo = 'Todos',
  prevMonth,
  nextMonth,
  extrasFiltro,
  extras = SIN_EXTRAS,
}: Props) {
  const [selectedDay, setSelectedDay] = useState<number>(-1);

  const filtroKey = JSON.stringify(extrasFiltro ?? null);

  // Extras de un día (día del mes; puede ser < 1 o > días del mes)
  const extrasDeFecha = (day: number): ExtraRow[] => {
    if (extras.length === 0) return [];
    const [year, monthIdx] = monthYear(monthLabel);
    const fecha = isoDate(new Date(year, monthIdx, day));
    return extras.filter((e) => e.fecha === fecha);
  };
  // Los que salen en la hoja: con el área y el cargo elegidos en la Malla.
  // Cuenta el cargo con que viene en el extra, no el de su ficha.
  const extrasDelDia = (day: number): WorkerShiftDetail[] => {
    if (!extrasFiltro) return [];
    const { areas } = extrasFiltro;
    return extrasFiltrados(extras, monthLabel, day, extrasFiltro).map((e) => ({
      name: e.nombre,
      sucursal: e.sucursal,
      area: e.area || (areas.length === 1 ? areas[0] : ''),
      shiftLabel: '',
      start: hhmmExtra(e.inicio),
      end: hhmmExtra(e.fin),
      colacion: e.colacion ?? 0,
      extra: true,
    }));
  };
  const { getAllNonWorkingTypes, getInicioTarde } = useAppContext();
  const clasificar = useClasificar();
  // Desde qué hora es tarde en las sucursales que se ven (null = distintas horas)
  const tardeDesde = inicioTardeComun(
    Array.from(new Set(workers.map((w) => w.sucursal))),
    getInicioTarde
  );
  const { manana: MANANA_HOURS, tarde: TARDE_HOURS } = bloquesHoras(
    tardeDesde ?? INICIO_TARDE_RESUMEN
  );
  const estadoLabel = useMemo(() => {
    const map = new Map(getAllNonWorkingTypes().map((t) => [t.code, t.label]));
    return (code: string) => map.get(code) ?? code;
  }, [getAllNonWorkingTypes]);
  // day: día del mes (puede salirse del mes en la semana); el domingo no se listan descansos
  const ausentesDe = (
    sd: Record<string, Record<number, string>>,
    sched: Record<string, ShiftCode[]>,
    dayIdx: number,
    day: number
  ): Ausente[] => {
    const [year, monthIdx] = monthYear(monthLabel);
    const domingo = new Date(year, monthIdx, day).getDay() === 0;
    // Quien vino de extra ese día no se cuenta como que no viene
    const conExtra = new Set(extrasDeFecha(day).map((e) => e.worker_id));
    return workers
      .filter((w) => !conExtra.has(w.id))
      .map((w) => ({
        name: w.name,
        estado: estadoAusencia(
          sd[w.id]?.[dayIdx],
          sched[w.id]?.[dayIdx],
          estadoLabel,
          w.horasContratadas
        ),
      }))
      .filter((x): x is Ausente => !!x.estado && !(domingo && x.estado === 'Descanso'))
      .sort(ordenAusentes);
  };
  const ausentesDia =
    selectedDay >= 0 ? ausentesDe(specialDaysData, scheduleData, selectedDay, selectedDay + 1) : [];
  const [printMode, setPrintMode] = useState<'day' | 'week'>('week');
  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number>(0);

  const dayOptions = useMemo(
    () => buildDayOptions(daysInMonth, monthLabel),
    [daysInMonth, monthLabel]
  );
  const weekOptions = useMemo(
    () => buildWeekOptions(daysInMonth, monthLabel),
    [daysInMonth, monthLabel]
  );

  // Día de hoy dentro del mes que se está viendo (0 = día 1), o -1 si hoy es de otro mes
  const todayIdx = useMemo(() => {
    const [year, monthIdx] = monthYear(monthLabel);
    const now = new Date();
    return now.getFullYear() === year && now.getMonth() === monthIdx ? now.getDate() - 1 : -1;
  }, [monthLabel]);

  // Al abrir (o cambiar de mes) se parte en la semana de hoy; si hoy es de otro mes, en la primera.
  // Después se puede elegir otra semana a mano.
  useEffect(() => {
    const idx =
      todayIdx >= 0
        ? weekOptions.findIndex((w) => todayIdx + 1 >= w.startDay && todayIdx + 1 <= w.endDay)
        : -1;
    setSelectedWeekIdx(idx >= 0 ? idx : 0);
  }, [weekOptions, todayIdx]);

  const cajasOnlyCargo = selectedCargo === 'Cajera';

  // Días de la semana fuera del mes: se leen del mes anterior o siguiente
  const resolveDay = (day: number): DaySource => {
    if (day < 1) {
      const [year, monthIdx] = monthYear(monthLabel);
      const prevDays = new Date(year, monthIdx, 0).getDate();
      return {
        scheduleData: prevMonth?.scheduleData ?? {},
        specialDaysData: prevMonth?.specialDaysData ?? {},
        dayIdx: prevDays + day - 1,
      };
    }
    if (day > daysInMonth) {
      return {
        scheduleData: nextMonth?.scheduleData ?? {},
        specialDaysData: nextMonth?.specialDaysData ?? {},
        dayIdx: day - daysInMonth - 1,
      };
    }
    return { scheduleData, specialDaysData, dayIdx: day - 1 };
  };
  const isOtherMonth = (day: number) => day < 1 || day > daysInMonth;
  // Columnas de otro mes: en gris y más tenues, para que se note que no son de este mes
  const otherMonthCell = (day: number): React.CSSProperties | undefined =>
    isOtherMonth(day) ? { background: '#f1f5f9', opacity: 0.7 } : undefined;
  const realDayNum = (day: number) => {
    const [year, monthIdx] = monthYear(monthLabel);
    return new Date(year, monthIdx, day).getDate();
  };
  const otherMonthShort = (day: number) => {
    const [year, monthIdx] = monthYear(monthLabel);
    return MONTH_SHORT[new Date(year, monthIdx, day).getMonth()];
  };

  const summary = useMemo((): HourRow[] => {
    const targetWorkers = workers;
    const slotHour = (time: string) => parseInt(time.split(':')[0], 10);

    const rows: HourRow[] = HOUR_SLOTS.map((hour) => {
      const slotH = slotHour(hour);
      let entering = 0;
      let exiting = 0;
      let active = 0;

      targetWorkers.forEach((w) => {
        const sched = scheduleData[w.id] || [];
        const workerSpecialDays = specialDaysData[w.id] || {};

        if (selectedDay >= 0) {
          // Single day: skip if worker has any special day entry
          const specialDay = workerSpecialDays[selectedDay];
          if (specialDay) return;
          const shiftCode = sched[selectedDay];
          if (!shiftCode || shiftCode === 'DESC') return;
          const shift = shifts[shiftCode];
          if (!shift) return;
          const startH = slotHour(shift.start);
          const endH = slotHour(shift.end);
          if (startH === slotH) entering++;
          if (endH === slotH) exiting++;
          if (startH <= slotH && endH > slotH) active++;
        } else {
          // All month: iterate each day index
          sched.forEach((shiftCode, dayIdx) => {
            const specialDay = workerSpecialDays[dayIdx];
            if (specialDay) return;
            if (!shiftCode || shiftCode === 'DESC') return;
            const shift = shifts[shiftCode];
            if (!shift) return;
            const startH = slotHour(shift.start);
            const endH = slotHour(shift.end);
            if (startH === slotH) entering++;
            if (endH === slotH) exiting++;
            if (startH <= slotH && endH > slotH) active++;
          });
        }
      });

      const vacantCajas = cajasOnlyCargo ? Math.max(0, totalCajas - active) : 0;
      return { hour, entering, exiting, active, vacantCajas };
    });

    return rows.filter((r) => r.entering > 0 || r.exiting > 0);
  }, [workers, scheduleData, specialDaysData, shifts, totalCajas, selectedDay, cajasOnlyCargo]);

  const descansoCount = useMemo((): number => {
    let count = 0;
    workers.forEach((w) => {
      const sched = scheduleData[w.id] || [];
      const workerSpecialDays = specialDaysData[w.id] || {};
      if (selectedDay >= 0) {
        if (sched[selectedDay] === 'DESC' || workerSpecialDays[selectedDay] === 'DESCANSO') count++;
      } else {
        sched.forEach((code) => {
          if (code === 'DESC') count++;
        });
        Object.values(workerSpecialDays).forEach((code) => {
          if (code === 'DESCANSO') count++;
        });
      }
    });
    return count;
  }, [workers, scheduleData, specialDaysData, selectedDay]);

  const perDayDescanso = useMemo((): { day: number; count: number }[] => {
    const result: { day: number; count: number }[] = [];
    for (let d = 0; d < daysInMonth; d++) {
      let count = 0;
      workers.forEach((w) => {
        const sched = scheduleData[w.id] || [];
        const workerSpecialDays = specialDaysData[w.id] || {};
        if (sched[d] === 'DESC' || workerSpecialDays[d] === 'DESCANSO') count++;
      });
      if (count > 0) result.push({ day: d + 1, count });
    }
    return result;
  }, [workers, scheduleData, specialDaysData, daysInMonth]);

  const perDayMTD = useMemo((): {
    day: number;
    manana: number;
    largo: number;
    tarde: number;
    descanso: number;
    cierran: number;
    horaCierre: string | null;
    colaciones: number[];
  }[] => {
    const result: {
      day: number;
      manana: number;
      largo: number;
      tarde: number;
      descanso: number;
      cierran: number;
      horaCierre: string | null;
      colaciones: number[];
    }[] = [];
    for (let d = 0; d < daysInMonth; d++) {
      let descanso = 0;
      const colacionSet = new Set<number>();
      const salidas: number[] = [];
      const entradas: { start: string; end: string; sucursal: string }[] = [];
      workers.forEach((w) => {
        const sched = scheduleData[w.id] || [];
        const workerSpecialDays = specialDaysData[w.id] || {};
        const shiftCode = sched[d];
        const specialDay = workerSpecialDays[d];
        if (shiftCode === 'DESC' || specialDay === 'DESCANSO') {
          descanso++;
          return;
        }
        if (specialDay) return;
        if (!shiftCode) return;
        const shift = shifts[shiftCode];
        if (!shift) return;
        entradas.push({ start: shift.start, end: shift.end, sucursal: w.sucursal });
        if ((shift.colacion || 0) > 0) colacionSet.add(shift.colacion);
      });
      // Los extras del día también suman en mañana/tarde y en cuántas cierran
      extrasDelDia(d + 1).forEach((e) => entradas.push(e));
      entradas.forEach((e) => {
        const salida = salidaMins(e.start, e.end);
        if (salida !== null) salidas.push(salida);
      });
      const ultima = salidas.length > 0 ? Math.max(...salidas) : null;
      const cuenta = { manana: 0, largo: 0, tarde: 0 };
      entradas.forEach((e) => cuenta[clasificar(e.sucursal, e.start, e.end, ultima)]++);
      const cierre = contarCierre(salidas);
      result.push({
        day: d + 1,
        ...cuenta,
        descanso,
        cierran: cierre.cierran,
        horaCierre: cierre.hora,
        colaciones: Array.from(colacionSet).sort((a, b) => a - b),
      });
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workers, scheduleData, specialDaysData, shifts, daysInMonth, extras, filtroKey, clasificar]);

  const hayLargos = perDayMTD.some((d) => d.largo > 0);

  const workerDetails = useMemo((): WorkerShiftDetail[] => {
    if (selectedDay < 0) return [];
    const details: WorkerShiftDetail[] = [];
    workers.forEach((w) => {
      const sched = scheduleData[w.id] || [];
      const workerSpecialDays = specialDaysData[w.id] || {};
      // Skip workers with any special day (DESCANSO, VACACIONES, LICENCIA, etc.)
      const specialDay = workerSpecialDays[selectedDay];
      if (specialDay) return;
      const shiftCode = sched[selectedDay];
      if (!shiftCode || shiftCode === 'DESC') return;
      const shift = shifts[shiftCode];
      if (!shift) return;
      details.push({
        name: w.name,
        sucursal: w.sucursal,
        area: w.area,
        shiftLabel: shift.label,
        start: shift.start,
        end: shift.end,
        colacion: (shift as { colacion?: number }).colacion ?? 0,
      });
    });
    details.push(...extrasDelDia(selectedDay + 1));
    details.sort((a, b) => {
      const toMins = (t: string) => {
        const [h, m] = (t || '00:00').split(':').map(Number);
        return h * 60 + (m || 0);
      };
      const diff = toMins(a.start) - toMins(b.start);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
    return details;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workers, scheduleData, specialDaysData, shifts, selectedDay, extras, filtroKey]);

  const weekWorkerDetails = useMemo(() => {
    const wk = weekOptions[selectedWeekIdx];
    if (!wk) return [];
    const result: { day: number; workers: WorkerShiftDetail[]; ausentes: Ausente[] }[] = [];
    for (let d = wk.startDay; d <= wk.endDay; d++) {
      const { scheduleData, specialDaysData, dayIdx } = resolveDay(d);
      const dayWorkers: WorkerShiftDetail[] = [];
      workers.forEach((w) => {
        const sched = scheduleData[w.id] || [];
        const workerSpecialDays = specialDaysData[w.id] || {};
        // Skip workers with any special day (DESCANSO, VACACIONES, LICENCIA, etc.)
        const specialDay = workerSpecialDays[dayIdx];
        if (specialDay) return;
        const shiftCode = sched[dayIdx];
        if (!shiftCode || shiftCode === 'DESC') return;
        const shift = shifts[shiftCode];
        if (!shift) return;
        dayWorkers.push({
          name: w.name,
          sucursal: w.sucursal,
          area: w.area,
          shiftLabel: shift.label,
          start: shift.start,
          end: shift.end,
          colacion: (shift as { colacion?: number }).colacion ?? 0,
        });
      });
      dayWorkers.push(...extrasDelDia(d));
      dayWorkers.sort((a, b) => {
        const toMins = (t: string) => {
          const [h, m] = (t || '00:00').split(':').map(Number);
          return h * 60 + (m || 0);
        };
        const diff = toMins(a.start) - toMins(b.start);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });
      result.push({
        day: d,
        workers: dayWorkers,
        ausentes: ausentesDe(specialDaysData, scheduleData, dayIdx, d),
      });
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    workers,
    scheduleData,
    specialDaysData,
    prevMonth,
    nextMonth,
    shifts,
    weekOptions,
    selectedWeekIdx,
    extras,
    filtroKey,
  ]);

  const weeklySummary = useMemo(() => {
    const wk = weekOptions[selectedWeekIdx];
    if (!wk) return [];
    return buildWeeklySummary(
      workers,
      resolveDay,
      shifts,
      wk.startDay,
      wk.endDay,
      clasificar,
      extrasDelDia
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    workers,
    scheduleData,
    specialDaysData,
    prevMonth,
    nextMonth,
    shifts,
    weekOptions,
    selectedWeekIdx,
    extras,
    filtroKey,
    clasificar,
  ]);

  // Se imprime solo la hoja (del día o de la semana), armada aparte: así no salen hojas de
  // más (ni en blanco) por el resto de la página de Malla
  const handlePrint = () => {
    const report = document.getElementById('malla-print-report');
    if (!report) return;
    const title =
      printMode === 'day'
        ? `Horario ${selectedDay >= 0 ? `día ${selectedDay + 1}` : ''} ${monthLabel}`
        : `Horario semanal ${weekOptions[selectedWeekIdx]?.label ?? ''}`;
    printElement(report, { title });
  };

  if (workers.length === 0) return null;

  const cargoLabel =
    selectedCargo === 'Cajera'
      ? 'Cajeras'
      : selectedCargo === 'Jefa de Caja'
        ? 'Jefas de Caja'
        : 'Todos los cargos';

  // ── Weekly grouped table helpers ──
  const wk = weekOptions[selectedWeekIdx];
  const weekDays = wk
    ? Array.from({ length: wk.endDay - wk.startDay + 1 }, (_, i) => wk.startDay + i)
    : [];

  // For each hour and day, get entry count
  const getCount = (day: number, hour: string): number => {
    const dayData = weeklySummary.find((d) => d.day === day);
    return dayData ? (dayData.hourMap[hour] ?? 0) : 0;
  };

  // Row total across all days for a given hour
  const getHourTotal = (hour: string): number =>
    weekDays.reduce((sum, day) => sum + getCount(day, hour), 0);

  // Subtotal per day for a block of hours
  const getBlockDayTotal = (day: number, hours: string[]): number =>
    hours.reduce((sum, h) => sum + getCount(day, h), 0);

  // Largos (entran antes de la tarde y cierran), por la hora en que entran
  const getLargo = (day: number, hour: string): number => {
    const dayData = weeklySummary.find((d) => d.day === day);
    return dayData ? (dayData.largoMap[hour] ?? 0) : 0;
  };
  const getLargoDayTotal = (day: number): number =>
    HOUR_SLOTS.reduce((sum, h) => sum + getLargo(day, h), 0);

  // Grand total per day (mañana + largos + tarde)
  const getDayGrandTotal = (day: number): number =>
    getBlockDayTotal(day, MANANA_HOURS) +
    getLargoDayTotal(day) +
    getBlockDayTotal(day, TARDE_HOURS);

  // Cuántas cierran cada día y a qué hora es el cierre
  const getCierre = (day: number): { cierran: number; hora: string | null } => {
    const dayData = weeklySummary.find((d) => d.day === day);
    return dayData
      ? { cierran: dayData.cierran, hora: dayData.horaCierre }
      : { cierran: 0, hora: null };
  };

  // Descanso per day
  const getDescanso = (day: number): number => {
    const dayData = weeklySummary.find((d) => d.day === day);
    return dayData ? dayData.descanso : 0;
  };

  // Filter hours that have at least one entry across the week
  const activeMananaHours = MANANA_HOURS.filter((h) => getHourTotal(h) > 0);
  const activeTardeHours = TARDE_HOURS.filter((h) => getHourTotal(h) > 0);
  const activeLargoHours = HOUR_SLOTS.filter((h) => weekDays.some((day) => getLargo(day, h) > 0));

  return (
    <>
      {/* ── Print-only report ── */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 15mm 12mm;
          }
          body, html {
            margin: 0 !important;
            padding: 0 !important;
          }
          body * { visibility: hidden !important; }
          #malla-print-report, #malla-print-report * { visibility: visible !important; }
          #malla-print-report {
            position: absolute !important;
            top: 0 !important;
            left: 0 !important;
            width: 100% !important;
            height: auto !important;
            padding: 0 !important;
            margin: 0 !important;
            background: white !important;
            z-index: 9999 !important;
            overflow: visible !important;
          }
          #malla-print-report table {
            page-break-inside: auto;
          }
          #malla-print-report tr {
            page-break-inside: avoid;
          }
          #malla-print-report .week-day-block {
            page-break-inside: avoid;
          }
        }
      `}</style>

      <div id="malla-print-report" className="hidden print:block">
        <div style={{ fontFamily: 'sans-serif', color: '#111' }}>
          {printMode === 'day' ? (
            <>
              <h1 style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '2px' }}>
                Horario — {selectedDay >= 0 ? `Día ${selectedDay + 1}` : 'Todo el mes'}
              </h1>
              <p style={{ fontSize: '11px', color: '#555', marginBottom: '12px' }}>{monthLabel}</p>
              {workerDetails.length === 0 ? (
                <p style={{ fontSize: '12px', color: '#888' }}>
                  No hay turnos asignados para este día.
                </p>
              ) : (
                <DaySheet workerDetails={workerDetails} />
              )}
              <Ausentes ausentes={ausentesDia} />
            </>
          ) : (
            <>
              {weekWorkerDetails.map(({ day, workers: dayWorkers, ausentes }, dayIdx) => {
                return (
                  <div
                    key={`week-day-${day}`}
                    className="week-day-block"
                    // Cada día en su propia hoja, igual que la impresión por día
                    style={{
                      marginBottom: '18px',
                      breakAfter: dayIdx < weekWorkerDetails.length - 1 ? 'page' : 'auto',
                    }}
                  >
                    <h2 style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '2px' }}>
                      Horario — {getDayName(day, monthLabel)} {realDayNum(day)}
                      {isOtherMonth(day) && ` ${otherMonthShort(day)}`}
                    </h2>
                    <p style={{ fontSize: '11px', color: '#555', marginBottom: '12px' }}>
                      {monthLabel} · {weekOptions[selectedWeekIdx]?.label || ''}
                    </p>
                    {dayWorkers.length === 0 ? (
                      <p style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '6px' }}>
                        Sin turnos asignados
                      </p>
                    ) : (
                      <DaySheet workerDetails={dayWorkers} />
                    )}
                    <Ausentes ausentes={ausentes} />
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* ── Screen card ── */}
      <div className="bg-card rounded-xl border border-border shadow-sm">
        <div className="px-5 py-3 border-b border-border flex flex-wrap items-center gap-3">
          <BarChart2 size={16} className="text-secondary" />
          <h2 className="text-sm font-bold text-foreground uppercase tracking-wider">
            Resumen por Horario
          </h2>

          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
              selectedCargo === 'Cajera'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : selectedCargo === 'Jefa de Caja'
                  ? 'bg-purple-50 text-purple-700 border-purple-200'
                  : 'bg-muted text-muted-foreground border-border'
            }`}
          >
            {cargoLabel}
          </span>

          {/* Print controls */}
          <div className="flex items-center flex-wrap gap-2 ml-auto">
            <div className="flex items-center rounded-lg border border-border overflow-hidden text-xs">
              <button
                onClick={() => {
                  setPrintMode('day');
                  // «Por día» parte en el día de hoy si todavía no se eligió uno
                  if (selectedDay < 0 && todayIdx >= 0) setSelectedDay(todayIdx);
                }}
                className={`px-2.5 py-1.5 font-medium transition-colors ${printMode === 'day' ? 'bg-secondary text-white' : 'bg-background text-muted-foreground hover:bg-muted/50'}`}
              >
                Por día
              </button>
              <button
                onClick={() => setPrintMode('week')}
                className={`px-2.5 py-1.5 font-medium transition-colors ${printMode === 'week' ? 'bg-secondary text-white' : 'bg-background text-muted-foreground hover:bg-muted/50'}`}
              >
                Por semana
              </button>
            </div>

            {printMode === 'week' && (
              <select
                value={selectedWeekIdx}
                onChange={(e) => setSelectedWeekIdx(Number(e.target.value))}
                className="pl-2 pr-3 py-1.5 bg-background border border-border rounded-lg text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                {weekOptions.map((wk, idx) => (
                  <option key={`wk-opt-${idx}`} value={idx}>
                    {wk.label}
                  </option>
                ))}
              </select>
            )}

            {printMode === 'day' && (
              <div className="flex items-center gap-2">
                <CalendarDays size={14} className="text-muted-foreground" />
                <select
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(Number(e.target.value))}
                  className="pl-2 pr-3 py-1.5 bg-background border border-border rounded-lg text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                >
                  {dayOptions.map((opt) => (
                    <option key={`day-opt-${opt.value}`} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 border bg-secondary text-white border-secondary hover:bg-blue-700 active:scale-95 shadow-sm"
            >
              <Printer size={13} />
              Imprimir
            </button>
          </div>
        </div>

        {/* ── WEEKLY VIEW: grouped Mañana / Tarde table ── */}
        {printMode === 'week' ? (
          <div className="overflow-x-auto w-full">
            {weeklySummary.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                No hay turnos asignados para esta semana.
              </div>
            ) : (
              <table className="w-full border-collapse text-xs" style={{ minWidth: '480px' }}>
                <thead>
                  {/* Row 1: "Hora / Fecha" + day names + Total */}
                  <tr className="border-b-2 border-border" style={{ background: '#dbeafe' }}>
                    <th
                      colSpan={2}
                      className="text-center px-3 py-2 font-bold text-blue-800 border-r border-blue-300"
                      style={{ minWidth: '100px' }}
                    >
                      Hora
                    </th>
                    {weekDays.map((day) =>
                      isOtherMonth(day) ? (
                        <th
                          key={`hd-${day}`}
                          className="text-center px-2 py-1 font-bold text-slate-500 border-r border-blue-200"
                          style={{ minWidth: '52px', background: '#e2e8f0' }}
                          title="Día de otro mes"
                        >
                          <div className="text-[11px] font-bold">{getDayName(day, monthLabel)}</div>
                          <div className="text-[10px] font-normal">
                            {realDayNum(day)}{' '}
                            <span className="uppercase font-semibold">{otherMonthShort(day)}</span>
                          </div>
                        </th>
                      ) : (
                        <th
                          key={`hd-${day}`}
                          className="text-center px-2 py-1 font-bold text-blue-800 border-r border-blue-200"
                          style={{ minWidth: '52px' }}
                        >
                          <div className="text-[11px] font-bold">{getDayName(day, monthLabel)}</div>
                          <div className="text-[10px] font-normal text-blue-600">{day}</div>
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {/* ── MAÑANA BLOCK ── */}
                  {activeMananaHours.map((hour, i) => (
                    <tr
                      key={`m-${hour}`}
                      className="border-b border-blue-100"
                      style={{ background: i % 2 === 0 ? '#eff6ff' : '#dbeafe33' }}
                    >
                      {/* Block label: only on first row, rowspan */}
                      {i === 0 && (
                        <td
                          rowSpan={activeMananaHours.length}
                          className="text-center font-bold text-blue-700 border-r border-blue-200 align-middle"
                          style={{
                            background: '#bfdbfe',
                            writingMode: 'vertical-rl',
                            transform: 'rotate(180deg)',
                            padding: '8px 6px',
                            fontSize: '12px',
                            letterSpacing: '0.05em',
                          }}
                        >
                          Mañana
                        </td>
                      )}
                      {/* Hour number */}
                      <td
                        className="text-center px-3 py-2 font-bold text-blue-800 border-r border-blue-200"
                        style={{ background: '#dbeafe' }}
                      >
                        {hour.replace(':00', '')}
                      </td>
                      {/* Day counts */}
                      {weekDays.map((day) => {
                        const val = getCount(day, hour);
                        return (
                          <td
                            key={`mc-${day}-${hour}`}
                            style={otherMonthCell(day)}
                            className="text-center px-2 py-2 border-r border-blue-100"
                          >
                            {val > 0 ? (
                              <span className="font-bold text-blue-900 text-[13px]">{val}</span>
                            ) : (
                              <span className="text-blue-200 text-[11px]">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {/* Mañana subtotal row */}
                  <tr className="border-b-2 border-blue-300" style={{ background: '#bfdbfe' }}>
                    <td
                      colSpan={2}
                      className="text-center px-3 py-2 font-bold text-blue-800 text-[11px] uppercase tracking-wide border-r border-blue-300"
                    >
                      Total Mañana
                    </td>
                    {weekDays.map((day) => (
                      <td
                        key={`mst-${day}`}
                        style={otherMonthCell(day)}
                        className="text-center px-2 py-2 border-r border-blue-200"
                      >
                        <span className="font-bold text-blue-900 text-[13px]">
                          {getBlockDayTotal(day, MANANA_HOURS)}
                        </span>
                      </td>
                    ))}
                  </tr>

                  {activeLargoHours.length > 0 && (
                    <>
                      {/* ── LARGOS: entran antes de la tarde y se quedan hasta el cierre ── */}
                      {activeLargoHours.map((hour, i) => (
                        <tr
                          key={`l-${hour}`}
                          className="border-b border-green-100"
                          style={{ background: i % 2 === 0 ? '#f0fdf4' : '#bbf7d033' }}
                        >
                          {i === 0 && (
                            <td
                              rowSpan={activeLargoHours.length}
                              className="text-center font-bold text-green-700 border-r border-green-200 align-middle"
                              style={{
                                background: '#bbf7d0',
                                writingMode: 'vertical-rl',
                                transform: 'rotate(180deg)',
                                padding: '8px 6px',
                                fontSize: '12px',
                                letterSpacing: '0.05em',
                              }}
                            >
                              Largos
                            </td>
                          )}
                          <td
                            className="text-center px-3 py-2 font-bold text-green-800 border-r border-green-200"
                            style={{ background: '#dcfce7' }}
                          >
                            {hour.replace(':00', '')}
                          </td>
                          {weekDays.map((day) => {
                            const val = getLargo(day, hour);
                            return (
                              <td
                                key={`lc-${day}-${hour}`}
                                style={otherMonthCell(day)}
                                className="text-center px-2 py-2 border-r border-green-100"
                              >
                                {val > 0 ? (
                                  <span className="font-bold text-green-900 text-[13px]">
                                    {val}
                                  </span>
                                ) : (
                                  <span className="text-green-200 text-[11px]">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {/* Largos subtotal row */}
                      <tr className="border-b-2 border-green-300" style={{ background: '#bbf7d0' }}>
                        <td
                          colSpan={2}
                          className="text-center px-3 py-2 font-bold text-green-800 text-[11px] uppercase tracking-wide border-r border-green-300"
                        >
                          Total Largos
                        </td>
                        {weekDays.map((day) => (
                          <td
                            key={`lst-${day}`}
                            style={otherMonthCell(day)}
                            className="text-center px-2 py-2 border-r border-green-200"
                          >
                            <span className="font-bold text-green-900 text-[13px]">
                              {getLargoDayTotal(day)}
                            </span>
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                  {/* ── TARDE BLOCK ── */}
                  {activeTardeHours.map((hour, i) => (
                    <tr
                      key={`t-${hour}`}
                      className="border-b border-orange-100"
                      style={{ background: i % 2 === 0 ? '#fff7ed' : '#fed7aa33' }}
                    >
                      {i === 0 && (
                        <td
                          rowSpan={activeTardeHours.length}
                          className="text-center font-bold text-orange-700 border-r border-orange-200 align-middle"
                          style={{
                            background: '#fed7aa',
                            writingMode: 'vertical-rl',
                            transform: 'rotate(180deg)',
                            padding: '8px 6px',
                            fontSize: '12px',
                            letterSpacing: '0.05em',
                          }}
                        >
                          Tarde
                        </td>
                      )}
                      <td
                        className="text-center px-3 py-2 font-bold text-orange-800 border-r border-orange-200"
                        style={{ background: '#ffedd5' }}
                      >
                        {hour.replace(':00', '')}
                      </td>
                      {weekDays.map((day) => {
                        const val = getCount(day, hour);
                        return (
                          <td
                            key={`tc-${day}-${hour}`}
                            style={otherMonthCell(day)}
                            className="text-center px-2 py-2 border-r border-orange-100"
                          >
                            {val > 0 ? (
                              <span className="font-bold text-orange-900 text-[13px]">{val}</span>
                            ) : (
                              <span className="text-orange-200 text-[11px]">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {/* Tarde subtotal row */}
                  <tr className="border-b-2 border-orange-300" style={{ background: '#fed7aa' }}>
                    <td
                      colSpan={2}
                      className="text-center px-3 py-2 font-bold text-orange-800 text-[11px] uppercase tracking-wide border-r border-orange-300"
                    >
                      Total Tarde
                    </td>
                    {weekDays.map((day) => (
                      <td
                        key={`tst-${day}`}
                        style={otherMonthCell(day)}
                        className="text-center px-2 py-2 border-r border-orange-200"
                      >
                        <span className="font-bold text-orange-900 text-[13px]">
                          {getBlockDayTotal(day, TARDE_HOURS)}
                        </span>
                      </td>
                    ))}
                  </tr>

                  {/* ── CIERRAN ROW: las que están hasta el final (de tarde o de día completo) ── */}
                  <tr className="border-b-2 border-violet-300" style={{ background: '#ede9fe' }}>
                    <td
                      colSpan={2}
                      className="text-center px-3 py-2 font-bold text-violet-800 text-[11px] uppercase tracking-wide border-r border-violet-300"
                    >
                      🔒 Cierran
                    </td>
                    {weekDays.map((day) => {
                      const { cierran, hora } = getCierre(day);
                      return (
                        <td
                          key={`cie-${day}`}
                          style={otherMonthCell(day)}
                          className="text-center px-2 py-1.5 border-r border-violet-200"
                        >
                          {cierran > 0 ? (
                            <>
                              <div className="font-bold text-violet-900 text-[13px]">{cierran}</div>
                              {hora && (
                                <div className="text-[9px] text-violet-500">a las {hora}</div>
                              )}
                            </>
                          ) : (
                            <span className="text-violet-200 text-[11px]">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* ── DESCANSO ROW ── */}
                  <tr className="border-b border-slate-200" style={{ background: '#f1f5f9' }}>
                    <td
                      colSpan={2}
                      className="text-center px-3 py-2 font-bold text-slate-600 text-[11px] uppercase tracking-wide border-r border-slate-300"
                    >
                      🌙 Descanso
                    </td>
                    {weekDays.map((day) => {
                      const val = getDescanso(day);
                      return (
                        <td
                          key={`desc-${day}`}
                          style={otherMonthCell(day)}
                          className="text-center px-2 py-2 border-r border-slate-200"
                        >
                          {val > 0 ? (
                            <span className="font-bold text-slate-700 text-[13px]">{val}</span>
                          ) : (
                            <span className="text-slate-300 text-[11px]">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* ── GRAND TOTAL ROW ── */}
                  <tr style={{ background: '#fef9c3' }}>
                    <td
                      colSpan={2}
                      className="text-center px-3 py-2.5 font-bold text-yellow-800 text-[12px] uppercase tracking-wide border-r border-yellow-300"
                    >
                      Total
                    </td>
                    {weekDays.map((day) => (
                      <td
                        key={`gt-${day}`}
                        style={otherMonthCell(day)}
                        className="text-center px-2 py-2.5 border-r border-yellow-200"
                      >
                        <span className="font-bold text-yellow-900 text-[14px]">
                          {getDayGrandTotal(day)}
                        </span>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            )}
            {weekDays.some(isOtherMonth) && (
              <p className="px-5 py-2 text-[11px] text-muted-foreground">
                Las columnas en gris son días de otro mes.
              </p>
            )}
          </div>
        ) : summary.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-muted-foreground">
            No hay turnos asignados{' '}
            {selectedDay >= 0 ? `para el día ${selectedDay + 1}` : 'este mes'}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/20 border-b border-border">
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Hora
                  </th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-green-600 uppercase tracking-wider">
                    <span className="flex items-center justify-center gap-1">
                      <ArrowDownToLine size={12} />
                      Entran
                    </span>
                  </th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-red-500 uppercase tracking-wider">
                    <span className="flex items-center justify-center gap-1">
                      <ArrowUpFromLine size={12} />
                      Salen
                    </span>
                  </th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-blue-600 uppercase tracking-wider">
                    Activas
                  </th>
                  {cajasOnlyCargo && (
                    <th className="text-center px-4 py-2.5 text-xs font-semibold text-orange-500 uppercase tracking-wider">
                      <span className="flex items-center justify-center gap-1">
                        <Package size={12} />
                        Cajas vacías
                      </span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {summary.map((row, i) => (
                  <tr
                    key={row.hour}
                    className={`border-b border-border/50 ${i % 2 === 0 ? '' : 'bg-muted/5'}`}
                  >
                    <td className="px-4 py-2.5 font-bold text-foreground">{row.hour}</td>
                    <td className="px-4 py-2.5 text-center">
                      {row.entering > 0 ? (
                        <span className="inline-flex items-center justify-center min-w-[2rem] h-7 px-2 rounded-lg bg-green-100 text-green-700 font-bold text-sm">
                          {row.entering}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/30">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.exiting > 0 ? (
                        <span className="inline-flex items-center justify-center min-w-[2rem] h-7 px-2 rounded-lg bg-red-100 text-red-600 font-bold text-sm">
                          {row.exiting}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/30">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span className="inline-flex items-center justify-center min-w-[2rem] h-7 px-2 rounded-lg bg-blue-100 text-blue-700 font-bold text-sm">
                        {row.active}
                      </span>
                    </td>
                    {cajasOnlyCargo && (
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex items-center justify-center min-w-[2rem] h-7 px-2 rounded-lg font-bold text-sm ${row.vacantCajas > 5 ? 'bg-orange-100 text-orange-600' : 'bg-slate-100 text-slate-600'}`}
                        >
                          {row.vacantCajas}
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
                <tr className="border-t-2 border-border bg-slate-50/60">
                  <td className="px-4 py-2.5 font-bold text-slate-600 text-xs uppercase tracking-wide">
                    🌙 Descanso
                  </td>
                  <td colSpan={cajasOnlyCargo ? 4 : 3} className="px-4 py-2.5">
                    {selectedDay >= 0 ? (
                      <span className="inline-flex items-center justify-center min-w-[2rem] h-7 px-2 rounded-lg bg-slate-200 text-slate-700 font-bold text-sm">
                        {descansoCount}
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {perDayDescanso.length === 0 ? (
                          <span className="text-xs text-muted-foreground/50">—</span>
                        ) : (
                          perDayDescanso.map(({ day, count }) => (
                            <span
                              key={`desc-day-${day}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[11px] font-semibold"
                            >
                              <span className="text-slate-500 font-normal">d{day}</span>
                              <span>{count}</span>
                            </span>
                          ))
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* ── Mañana / Tarde / Descanso per-day breakdown ── */}
            <div className="border-t-2 border-border">
              <div className="px-4 py-2 bg-muted/10 border-b border-border flex items-center gap-2">
                <CalendarDays size={13} className="text-muted-foreground" />
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {selectedDay >= 0
                    ? `Distribución — Día ${selectedDay + 1}`
                    : 'Distribución por día'}
                </span>
              </div>
              {selectedDay >= 0 ? (
                <div className="px-4 py-3 flex flex-wrap gap-3">
                  {(() => {
                    const d = perDayMTD[selectedDay];
                    if (!d) return null;
                    return (
                      <>
                        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200">
                          <span className="text-sm">🌅</span>
                          <div>
                            <div className="text-[10px] font-semibold text-amber-600 uppercase tracking-wide">
                              Mañana
                            </div>
                            <div className="text-lg font-bold text-amber-700">{d.manana}</div>
                            <div className="text-[9px] text-amber-500">
                              {tardeDesde !== null
                                ? `antes de ${horaLabel(tardeDesde)}`
                                : 'según sucursal'}
                            </div>
                          </div>
                        </div>
                        {d.largo > 0 && (
                          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-50 border border-green-200">
                            <span className="text-sm">⏳</span>
                            <div>
                              <div className="text-[10px] font-semibold text-green-600 uppercase tracking-wide">
                                Largos
                              </div>
                              <div className="text-lg font-bold text-green-700">{d.largo}</div>
                              <div className="text-[9px] text-green-600">hasta el cierre</div>
                            </div>
                          </div>
                        )}
                        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-50 border border-orange-200">
                          <span className="text-sm">🌇</span>
                          <div>
                            <div className="text-[10px] font-semibold text-orange-600 uppercase tracking-wide">
                              Tarde
                            </div>
                            <div className="text-lg font-bold text-orange-700">{d.tarde}</div>
                            <div className="text-[9px] text-orange-500">
                              {tardeDesde !== null
                                ? `desde ${horaLabel(tardeDesde)}`
                                : 'según sucursal'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-50 border border-violet-200">
                          <span className="text-sm">🔒</span>
                          <div>
                            <div className="text-[10px] font-semibold text-violet-600 uppercase tracking-wide">
                              Cierran
                            </div>
                            <div className="text-lg font-bold text-violet-700">{d.cierran}</div>
                            {d.horaCierre && (
                              <div className="text-[9px] text-violet-500">a las {d.horaCierre}</div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-sm">🌙</span>
                          <div>
                            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                              Descanso
                            </div>
                            <div className="text-lg font-bold text-slate-600">{d.descanso}</div>
                          </div>
                        </div>
                        {d.colaciones.length > 0 && (
                          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-purple-50 border border-purple-200">
                            <span className="text-sm">🍽</span>
                            <div>
                              <div className="text-[10px] font-semibold text-purple-600 uppercase tracking-wide">
                                Colación
                              </div>
                              <div className="text-lg font-bold text-purple-700">
                                {d.colaciones.map((c) => `${c}m`).join(' / ')}
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/10 border-b border-border">
                        <th className="text-left px-3 py-2 text-[10px] font-semibold text-muted-foreground uppercase tracking-wide w-10 border-r border-border/50">
                          Día
                        </th>
                        <th className="text-center px-2 py-2 text-[10px] font-semibold text-amber-600 uppercase tracking-wide">
                          🌅 Mañana
                        </th>
                        {hayLargos && (
                          <th className="text-center px-2 py-2 text-[10px] font-semibold text-green-600 uppercase tracking-wide">
                            ⏳ Largos
                          </th>
                        )}
                        <th className="text-center px-2 py-2 text-[10px] font-semibold text-orange-600 uppercase tracking-wide">
                          🌇 Tarde
                        </th>
                        <th className="text-center px-2 py-2 text-[10px] font-semibold text-violet-600 uppercase tracking-wide">
                          🔒 Cierran
                        </th>
                        <th className="text-center px-2 py-2 text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                          🌙 Descanso
                        </th>
                        <th className="text-center px-2 py-2 text-[10px] font-semibold text-purple-600 uppercase tracking-wide">
                          🍽 Colación
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {perDayMTD.map(
                        (
                          { day, manana, largo, tarde, cierran, horaCierre, descanso, colaciones },
                          i
                        ) => (
                          <tr
                            key={`mtd-${day}`}
                            className={`border-b border-border/30 ${i % 2 === 0 ? '' : 'bg-muted/5'}`}
                          >
                            <td className="px-3 py-1.5 font-bold text-foreground text-[11px] border-r border-border/50">
                              {day}
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              {manana > 0 ? (
                                <span className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1.5 rounded-md bg-amber-100 text-amber-700 font-bold text-[11px]">
                                  {manana}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/30 text-[10px]">—</span>
                              )}
                            </td>
                            {hayLargos && (
                              <td className="px-2 py-1.5 text-center">
                                {largo > 0 ? (
                                  <span className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1.5 rounded-md bg-green-100 text-green-700 font-bold text-[11px]">
                                    {largo}
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground/30 text-[10px]">—</span>
                                )}
                              </td>
                            )}
                            <td className="px-2 py-1.5 text-center">
                              {tarde > 0 ? (
                                <span className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1.5 rounded-md bg-orange-100 text-orange-700 font-bold text-[11px]">
                                  {tarde}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/30 text-[10px]">—</span>
                              )}
                            </td>
                            <td
                              className="px-2 py-1.5 text-center"
                              title={horaCierre ? `Cierre a las ${horaCierre}` : undefined}
                            >
                              {cierran > 0 ? (
                                <span className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1.5 rounded-md bg-violet-100 text-violet-700 font-bold text-[11px]">
                                  {cierran}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/30 text-[10px]">—</span>
                              )}
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              {descanso > 0 ? (
                                <span className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1.5 rounded-md bg-slate-200 text-slate-600 font-bold text-[11px]">
                                  {descanso}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/30 text-[10px]">—</span>
                              )}
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              {colaciones.length > 0 ? (
                                <span className="inline-flex items-center justify-center h-6 px-1.5 rounded-md bg-purple-100 text-purple-700 font-bold text-[11px]">
                                  {colaciones.map((c) => `${c}m`).join(' / ')}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/30 text-[10px]">—</span>
                              )}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
