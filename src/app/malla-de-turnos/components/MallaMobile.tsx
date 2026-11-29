'use client';
import type { RequestMark } from '@/hooks/useRequestMarks';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X } from 'lucide-react';
import {
  useAppContext,
  monthLabelToKey,
  shiftsForSucursales,
  pasilloLabel,
  bodegaLabel,
  type Shift,
  type ShiftCode,
  type Worker,
  timeToMinutes,
  shiftKind,
  SHIFT_KIND_COLORS,
  fechaDeDia,
} from '@/context/AppContext';
import { useReadonly } from '@/hooks/useReadonly';
import CoberturaHoras from './CoberturaHoras';
import { hhmmExtra, type ExtraRow } from '@/hooks/useExtrasMes';
import ColacionHoraPicker from '@/components/ColacionHoraPicker';

/** Línea bajo el nombre: solicitud aprobada (azul) o sin responder (ámbar) */
function MarkLine({ mark }: { mark?: RequestMark }) {
  if (!mark) return null;
  if (mark.pendiente)
    return <p className="text-xs font-medium text-amber-700">? Sin responder: {mark.text}</p>;
  return (
    <p className="text-xs font-medium text-blue-700">
      ⇄ {mark.text}
      {mark.antes && ` (antes ${mark.antes})`}
    </p>
  );
}

// Vista de la malla para celulares: un día a la vez (lista por hora de entrada) o el
// mes de una sola trabajadora. Tocar una fila abre un panel para cambiar el turno.

const SHOW_OFF_KEY = 'malla-libres-abierto';

const DOW_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTH_NAMES = [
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

interface MallaMobileProps {
  workers: Worker[];
  scheduleData: Record<string, ShiftCode[]>;
  specialDaysData: Record<string, Record<number, string>>;
  shifts: Record<string, Shift>;
  daysInMonth: number;
  monthLabel: string;
  holidayDayIndices: Set<number>;
  isLocked: boolean;
  onCellChange: (workerId: string, dayIndex: number, shift: ShiftCode) => void;
  onSpecialDayChange: (workerId: string, dayIndex: number, typeCode: string | null) => void;
  /** Casillas que cambiaron por una solicitud aprobada */
  requestMarks?: Record<string, RequestMark>;
  /** Extras anotados ese día (dayIndex desde 0) */
  extrasDeDia?: (dayIndex: number) => ExtraRow[];
}

type Cell =
  | { kind: 'shift'; code: string; shift: Shift | undefined }
  | { kind: 'special'; code: string; label: string; icon: string; colorClass: string }
  | { kind: 'empty' };

function shiftTime(s: Shift | undefined) {
  return s?.start ? `${s.start}–${s.end}` : '';
}

export default function MallaMobile({
  workers,
  scheduleData,
  specialDaysData,
  shifts,
  daysInMonth,
  monthLabel,
  holidayDayIndices,
  isLocked,
  onCellChange,
  onSpecialDayChange,
  requestMarks = {},
  extrasDeDia,
}: MallaMobileProps) {
  const { getAllNonWorkingTypes, getColacionHora } = useAppContext();
  const nonWorkingTypes = getAllNonWorkingTypes();
  const isReadonly = useReadonly();
  const canEdit = !isLocked && !isReadonly;

  const monthKey = monthLabelToKey(monthLabel);
  const [year, month] = monthKey.split('-').map(Number);
  /** Hora de colación de esa persona ese día ("13:00") o null */
  const colHora = (w: Worker, di: number) =>
    getColacionHora(w, fechaDeDia(monthKey, di), scheduleData[w.id]?.[di] ?? undefined)?.hora ??
    null;

  const [view, setView] = useState<'dia' | 'persona'>('dia');
  const [dayIndex, setDayIndex] = useState(0);
  const [workerId, setWorkerId] = useState('');
  const [editing, setEditing] = useState<{ workerId: string; dayIndex: number } | null>(null);
  // "Libres, permisos y sin turno" parte cerrado; se recuerda en este equipo
  const [showOff, setShowOff] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(SHOW_OFF_KEY) === '1') setShowOff(true);
    } catch {
      // sin almacenamiento: queda cerrado
    }
  }, []);
  const toggleOff = () =>
    setShowOff((v) => {
      try {
        localStorage.setItem(SHOW_OFF_KEY, v ? '0' : '1');
      } catch {
        // sin almacenamiento: no se recuerda
      }
      return !v;
    });

  // Al cambiar de mes se abre hoy (si es de ese mes) o el día 1
  useEffect(() => {
    const now = new Date();
    const isThisMonth = now.getFullYear() === year && now.getMonth() + 1 === month;
    setDayIndex(isThisMonth ? now.getDate() - 1 : 0);
  }, [year, month]);

  useEffect(() => {
    if (!workers.some((w) => w.id === workerId)) setWorkerId(workers[0]?.id ?? '');
  }, [workers, workerId]);

  const getCell = (wid: string, di: number): Cell => {
    const special = specialDaysData[wid]?.[di];
    if (special) {
      const t = nonWorkingTypes.find((n) => n.code === special);
      return {
        kind: 'special',
        code: special,
        label: t?.label ?? special,
        icon: t?.icon ?? '📌',
        colorClass: t?.colorClass ?? 'bg-slate-100 text-slate-700 border border-slate-300',
      };
    }
    const code = scheduleData[wid]?.[di];
    if (!code) return { kind: 'empty' };
    return { kind: 'shift', code, shift: shifts[code] };
  };

  const dayTitle = (di: number) => {
    const d = new Date(year, month - 1, di + 1);
    return `${DOW_NAMES[d.getDay()]} ${di + 1} de ${MONTH_NAMES[month - 1]}`;
  };

  // Día: una sola lista de las que trabajan (por hora de entrada) y al final
  // las que no trabajan (libres / permisos / sin turno)
  // Extras del día, por hora de entrada (como en la malla impresa)
  const extrasHoy = useMemo(
    () =>
      (extrasDeDia?.(dayIndex) ?? [])
        .map((e) => ({ ...e, inicio: hhmmExtra(e.inicio), fin: hhmmExtra(e.fin) }))
        .sort(
          (a, b) =>
            timeToMinutes(a.inicio) - timeToMinutes(b.inicio) ||
            a.nombre.localeCompare(b.nombre, 'es')
        ),
    [extrasDeDia, dayIndex]
  );

  const dayGroups = useMemo(() => {
    const working: { worker: Worker; shift: Shift | undefined }[] = [];
    const off: { worker: Worker; cell: Cell }[] = [];
    // Quien vino de extra ese día sale en «Extras», no en «No trabajan»
    const conExtra = new Set(extrasHoy.map((e) => e.worker_id).filter(Boolean));
    workers.forEach((w) => {
      const cell = getCell(w.id, dayIndex);
      if (cell.kind === 'shift' && cell.shift?.start) {
        working.push({ worker: w, shift: cell.shift });
      } else if (!conExtra.has(w.id)) {
        off.push({ worker: w, cell });
      }
    });
    working.sort(
      (a, b) =>
        timeToMinutes(a.shift?.start) - timeToMinutes(b.shift?.start) ||
        timeToMinutes(a.shift?.end) - timeToMinutes(b.shift?.end) ||
        a.worker.name.localeCompare(b.worker.name, 'es')
    );
    return { working, off };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workers, dayIndex, scheduleData, specialDaysData, shifts, extrasHoy]);

  const editingWorker = editing ? workers.find((w) => w.id === editing.workerId) : undefined;
  const editingCell = editing ? getCell(editing.workerId, editing.dayIndex) : null;

  const selectShift = (code: string) => {
    if (!editing) return;
    if (editingCell?.kind === 'special')
      onSpecialDayChange(editing.workerId, editing.dayIndex, null);
    onCellChange(editing.workerId, editing.dayIndex, code);
    setEditing(null);
  };

  const selectSpecial = (code: string | null) => {
    if (!editing) return;
    onSpecialDayChange(editing.workerId, editing.dayIndex, code);
    setEditing(null);
  };

  const clearCell = () => {
    if (!editing) return;
    if (editingCell?.kind === 'special')
      onSpecialDayChange(editing.workerId, editing.dayIndex, null);
    else onCellChange(editing.workerId, editing.dayIndex, null);
    setEditing(null);
  };

  const rowClass =
    'w-full flex items-center gap-3 px-4 py-3 min-h-[56px] text-left border-b border-border/60 last:border-b-0';

  const cellBadge = (cell: Cell, hora?: string | null) => {
    if (cell.kind === 'special')
      return (
        <span className={`text-sm font-semibold rounded-lg px-2 py-1 ${cell.colorClass}`}>
          {cell.icon} {cell.label}
        </span>
      );
    if (cell.kind === 'shift')
      return (
        <span
          className={`text-sm font-semibold rounded-lg px-2 py-1 ${cell.shift?.colorClass ?? ''}`}
        >
          {cell.shift?.start ? shiftTime(cell.shift) : cell.shift?.label || cell.code}
          {hora && <span className="block text-xs font-medium opacity-80">Colación {hora}</span>}
        </span>
      );
    return <span className="text-sm text-muted-foreground">Sin turno</span>;
  };

  // Turnos compartidos y los de la sucursal de la trabajadora que se está editando
  const sortedShifts = Object.values(
    editingWorker ? shiftsForSucursales(shifts, [editingWorker.sucursal]) : shifts
  ).sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));

  return (
    <div className="space-y-4">
      {/* Selector de vista */}
      <div
        role="group"
        aria-label="Tipo de vista"
        className="grid grid-cols-2 gap-1 bg-muted p-1 rounded-xl"
      >
        {(
          [
            ['dia', 'Por día'],
            ['persona', 'Por persona'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            aria-pressed={view === key}
            className={`py-2.5 rounded-lg text-sm font-semibold ${
              view === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'dia' ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Día anterior"
              disabled={dayIndex === 0}
              onClick={() => setDayIndex((d) => Math.max(0, d - 1))}
              className="w-11 h-11 flex items-center justify-center rounded-xl border border-border bg-card disabled:opacity-40"
            >
              <ChevronLeft size={20} />
            </button>
            <div className="text-center">
              <p className="text-base font-bold text-foreground">{dayTitle(dayIndex)}</p>
              {holidayDayIndices.has(dayIndex) && (
                <p className="text-xs font-semibold text-red-600">Feriado</p>
              )}
            </div>
            <button
              type="button"
              aria-label="Día siguiente"
              disabled={dayIndex >= daysInMonth - 1}
              onClick={() => setDayIndex((d) => Math.min(daysInMonth - 1, d + 1))}
              className="w-11 h-11 flex items-center justify-center rounded-xl border border-border bg-card disabled:opacity-40"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          {workers.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">
              No hay trabajadoras con estos filtros.
            </p>
          )}

          {workers.length > 0 && (
            <CoberturaHoras
              workers={workers}
              scheduleData={scheduleData}
              specialDaysData={specialDaysData}
              shifts={shifts}
              dayIndex={dayIndex}
              collapsible
              extrasDeDia={extrasDeDia}
            />
          )}

          {dayGroups.working.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-bold text-foreground px-0.5">
                Trabajan ({dayGroups.working.length})
              </h2>
              <div className="bg-card rounded-2xl border border-border overflow-hidden">
                {dayGroups.working.map(({ worker: w, shift }) => {
                  const kind = shift ? shiftKind(shift.start, shift.end) : null;
                  const hora = colHora(w, dayIndex);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setEditing({ workerId: w.id, dayIndex })}
                      className={rowClass}
                    >
                      <span
                        aria-hidden
                        className={`w-1.5 self-stretch rounded-full shrink-0 ${shift?.legendColor || 'bg-slate-400'}`}
                      />
                      <div className="w-14 shrink-0">
                        <p className="text-lg font-extrabold text-foreground leading-tight tabular-nums">
                          {shift?.start}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">a {shift?.end}</p>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-semibold text-foreground truncate">{w.name}</p>
                        <p className="text-sm text-muted-foreground truncate">
                          {w.cargo || w.role}
                          {kind ? ` · ${SHIFT_KIND_COLORS[kind].label}` : ''}
                          {w.pasillo ? ` · ${pasilloLabel(w.pasillo)}` : ''}
                          {w.bodega ? ` · ${bodegaLabel(w.bodega)}` : ''}
                        </p>
                        {hora && (
                          <p className="text-sm font-semibold text-amber-700">☕ Colación {hora}</p>
                        )}
                        <MarkLine mark={requestMarks[`${w.id}-${dayIndex}`]} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {extrasHoy.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-bold text-foreground px-0.5">
                Extras ({extrasHoy.length})
              </h2>
              <div className="bg-card rounded-2xl border border-border overflow-hidden">
                {extrasHoy.map((e, i) => (
                  <div key={`${e.nombre}-${e.inicio}-${i}`} className={rowClass}>
                    <span
                      aria-hidden
                      className="w-1.5 self-stretch rounded-full shrink-0 bg-violet-500"
                    />
                    <div className="w-14 shrink-0">
                      <p className="text-lg font-extrabold text-foreground leading-tight tabular-nums">
                        {e.inicio}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">a {e.fin}</p>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-base font-semibold text-foreground truncate">{e.nombre}</p>
                      <p className="text-sm text-muted-foreground truncate">
                        {e.cargo}
                        {e.area ? ` · ${e.area}` : ''}
                      </p>
                    </div>
                    <span className="text-xs font-bold rounded-lg px-2 py-1 bg-violet-100 text-violet-800">
                      EXTRA
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {dayGroups.off.length > 0 && (
            <section className="space-y-2">
              <button
                type="button"
                onClick={toggleOff}
                aria-expanded={showOff}
                className="w-full flex items-center justify-between gap-2 py-1 px-0.5 text-left"
              >
                <h2 className="text-sm font-bold text-foreground">
                  No trabajan ({dayGroups.off.length})
                </h2>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {showOff ? 'Ocultar' : 'Ver'}
                  {showOff ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </span>
              </button>
              {showOff && (
                <div className="bg-card rounded-2xl border border-border overflow-hidden">
                  {dayGroups.off.map(({ worker: w, cell }) => (
                    <button
                      key={w.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setEditing({ workerId: w.id, dayIndex })}
                      className={rowClass}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-semibold text-foreground truncate">{w.name}</p>
                        <p className="text-sm text-muted-foreground truncate">
                          {w.cargo || w.role}
                          {w.pasillo ? ` · ${pasilloLabel(w.pasillo)}` : ''}
                          {w.bodega ? ` · ${bodegaLabel(w.bodega)}` : ''}
                        </p>
                        <MarkLine mark={requestMarks[`${w.id}-${dayIndex}`]} />
                      </div>
                      {cellBadge(cell)}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      ) : (
        <>
          <label className="block">
            <span className="text-sm font-semibold text-foreground">Trabajadora</span>
            <select
              value={workerId}
              onChange={(e) => setWorkerId(e.target.value)}
              className="mt-1 w-full px-3 py-3 text-base border border-border rounded-xl bg-card text-foreground"
            >
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          {workerId && (
            <div className="bg-card rounded-2xl border border-border overflow-hidden">
              {Array.from({ length: daysInMonth }, (_, di) => {
                const d = new Date(year, month - 1, di + 1);
                const isSunday = d.getDay() === 0;
                return (
                  <button
                    key={di}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setEditing({ workerId, dayIndex: di })}
                    className={`${rowClass} ${isSunday ? 'bg-muted/40' : ''}`}
                  >
                    <div className="w-12 shrink-0 text-center">
                      <p className="text-xs text-muted-foreground">
                        {DOW_NAMES[d.getDay()].slice(0, 3)}
                      </p>
                      <p className="text-lg font-bold text-foreground leading-tight">{di + 1}</p>
                    </div>
                    <div className="flex-1 min-w-0">
                      {holidayDayIndices.has(di) && (
                        <p className="text-xs font-semibold text-red-600">Feriado</p>
                      )}
                    </div>
                    {cellBadge(
                      getCell(workerId, di),
                      (() => {
                        const w = workers.find((x) => x.id === workerId);
                        return w ? colHora(w, di) : null;
                      })()
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Panel para cambiar el turno de una trabajadora en un día */}
      {editing && editingWorker && (
        <>
          <div className="fixed inset-0 bg-black/50 z-40" onClick={() => setEditing(null)} />
          <div className="fixed inset-x-0 bottom-0 z-50 max-h-[calc(var(--app-height,100dvh)*0.85)] overflow-y-auto bg-card rounded-t-3xl px-4 pt-3 pb-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-foreground">{editingWorker.name}</h2>
                <p className="text-sm text-muted-foreground">{dayTitle(editing.dayIndex)}</p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setEditing(null)}
                className="w-11 h-11 flex items-center justify-center rounded-xl text-muted-foreground"
              >
                <X size={20} />
              </button>
            </div>

            {editingCell?.kind === 'shift' && (editingCell.shift?.colacion ?? 0) > 0 && (
              <div className="mt-3 p-3 rounded-2xl bg-amber-50/60 border border-amber-200">
                <ColacionHoraPicker
                  worker={editingWorker}
                  monthKey={monthKey}
                  dayIndex={editing.dayIndex}
                  turno={editingCell.code}
                  diasMismoTurno={(scheduleData[editingWorker.id] || []).flatMap((c, i) =>
                    c === editingCell.code ? [i] : []
                  )}
                  size="lg"
                  onDone={() => setEditing(null)}
                />
              </div>
            )}

            <p className="mt-4 mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Turnos
            </p>
            <div className="grid grid-cols-2 gap-2">
              {sortedShifts.map((s) => {
                const active = editingCell?.kind === 'shift' && editingCell.code === s.code;
                return (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => selectShift(s.code)}
                    aria-pressed={active}
                    className={`min-h-[52px] px-3 rounded-xl text-left ${s.colorClass} ${
                      active ? 'ring-2 ring-offset-1 ring-blue-600' : ''
                    }`}
                  >
                    <span className="block text-sm font-bold">{shiftTime(s) || s.label}</span>
                    {s.colacion > 0 && (
                      <span className="block text-xs opacity-80">Colación {s.colacion} min</span>
                    )}
                  </button>
                );
              })}
            </div>

            <p className="mt-5 mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Días especiales
            </p>
            <div className="grid grid-cols-2 gap-2">
              {nonWorkingTypes
                .filter((t) => !t.legacy)
                .map((t) => {
                  const active = editingCell?.kind === 'special' && editingCell.code === t.code;
                  return (
                    <button
                      key={t.code}
                      type="button"
                      onClick={() => selectSpecial(t.code)}
                      aria-pressed={active}
                      className={`min-h-[48px] px-3 rounded-xl text-left text-sm font-semibold ${t.colorClass} ${
                        active ? 'ring-2 ring-offset-1 ring-blue-600' : ''
                      }`}
                    >
                      {t.icon} {t.label}
                    </button>
                  );
                })}
            </div>

            {editingCell?.kind !== 'empty' && (
              <button
                type="button"
                onClick={clearCell}
                className="mt-5 w-full py-3.5 rounded-xl border border-border text-base font-semibold text-foreground"
              >
                Dejar sin turno
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
