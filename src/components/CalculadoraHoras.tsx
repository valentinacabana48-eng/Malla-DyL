'use client';
import React, { useState } from 'react';
import { X, Calculator, Copy, ChevronLeft, ChevronRight } from 'lucide-react';
import { HORAS_OPTIONS } from '@/context/AppContext';

// Calculadora de horas por semana, para llevar el control de las horas propias:
// se escribe la entrada, la salida y la colación de cada día (lunes a domingo) y
// dice las horas de cada día, el total de la semana y cuánto falta o sobra para
// el contrato. Cada semana queda guardada en este equipo (no en la base de datos).

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MESES_CORTOS = [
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
const CLAVE = 'dyl-calculadora-horas';

interface Dia {
  entrada: string;
  salida: string;
  /** Hora en que sale a colación */
  colIni?: string;
  /** Hora en que vuelve de colación */
  colFin?: string;
  /** Minutos de colación (versión anterior, solo para semanas ya guardadas) */
  colacion?: string;
}

interface Guardado {
  contrato?: number;
  /** Semanas por su lunes ("2026-12-28") */
  semanas?: Record<string, Dia[]>;
}

const diaVacio = (): Dia => ({ entrada: '', salida: '', colIni: '', colFin: '' });
const semanaVacia = () => DIAS.map(diaVacio);
const estaVacia = (s: Dia[]) =>
  s.every((d) => !d.entrada && !d.salida && !d.colIni && !d.colFin && !d.colacion);

/** Minutos entre dos horas (si la segunda es menor, pasa la medianoche) */
function minutosEntre(desde: string, hasta: string): number {
  const [dh, dm] = desde.split(':').map(Number);
  const [hh, hm] = hasta.split(':').map(Number);
  const mins = hh * 60 + hm - (dh * 60 + dm);
  return mins < 0 ? mins + 24 * 60 : mins;
}

/** Minutos de colación de un día: de la hora en que sale a la hora en que vuelve */
function minutosColacion(d: Dia): number {
  if (d.colIni && d.colFin) return minutosEntre(d.colIni, d.colFin);
  return Number(d.colacion) || 0;
}

function leer(): Guardado {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) || '{}') as Guardado;
  } catch {
    return {};
  }
}

function escribir(g: Guardado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(g));
  } catch {
    // Sin espacio o en modo privado: la calculadora sigue funcionando sin guardar
  }
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Lunes de la semana de hoy */
function lunesDeHoy(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

const masDias = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** Lunes 28 de dic → "28 dic al 3 ene" */
function textoSemana(lunes: Date): string {
  const dom = masDias(lunes, 6);
  return `${lunes.getDate()} ${MESES_CORTOS[lunes.getMonth()]} al ${dom.getDate()} ${MESES_CORTOS[dom.getMonth()]}`;
}

/** Minutos trabajados de un día (si sale pasada la medianoche, cuenta hasta el otro día) */
export function minutosTrabajados(
  entrada: string,
  salida: string,
  colacion: number
): number | null {
  if (!entrada || !salida) return null;
  const mins = minutosEntre(entrada, salida) || 24 * 60;
  return Math.max(0, mins - (colacion > 0 ? colacion : 0));
}

/** 510 → "8 h 30 min" */
export function textoHoras(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** 510 → "8,5" */
const decimal = (mins: number) =>
  (Math.round((mins / 60) * 100) / 100).toLocaleString('es-CL', { maximumFractionDigits: 2 });

export default function CalculadoraHoras({ onClose }: { onClose: () => void }) {
  const [lunes, setLunes] = useState<Date>(lunesDeHoy);
  const clave = iso(lunes);
  const [semanas, setSemanas] = useState<Record<string, Dia[]>>(() => leer().semanas ?? {});
  const semana = semanas[clave] ?? semanaVacia();
  const [contrato, setContrato] = useState<number>(() => leer().contrato ?? 42);

  const guardarSemana = (s: Dia[]) => {
    const nuevas = { ...semanas };
    if (estaVacia(s)) delete nuevas[clave];
    else nuevas[clave] = s;
    setSemanas(nuevas);
    escribir({ ...leer(), semanas: nuevas });
  };

  const cambiar = (i: number, campo: keyof Dia, valor: string) =>
    guardarSemana(
      semana.map((d, j) => {
        if (j !== i) return d;
        const nuevo = { ...d, [campo]: valor };
        // Al anotar las horas de colación deja de contar los minutos de la versión anterior
        if (campo === 'colIni' || campo === 'colFin') delete nuevo.colacion;
        return nuevo;
      })
    );

  const cambiarContrato = (h: number) => {
    setContrato(h);
    escribir({ ...leer(), contrato: h });
  };

  const resultados = semana.map((d) => minutosTrabajados(d.entrada, d.salida, minutosColacion(d)));
  const diasTrabajados = resultados.filter((r): r is number => r !== null);
  const total = diasTrabajados.reduce((a, b) => a + b, 0);
  const diferencia = total - contrato * 60;

  // Copia el horario del lunes a los días de martes a viernes que estén vacíos
  const lun = semana[0];
  const puedeCopiar = !!lun.entrada && !!lun.salida;
  const copiarLunes = () =>
    guardarSemana(
      semana.map((d, i) => (i >= 1 && i <= 4 && !d.entrada && !d.salida ? { ...lun } : d))
    );

  const esEstaSemana = clave === iso(lunesDeHoy());
  const input =
    'w-full min-w-0 px-2 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500';
  const flecha =
    'w-9 h-9 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted';

  return (
    <div className="fixed inset-0 z-[60] flex items-end lg:items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calculadora-horas-title"
        className="relative w-full max-w-lg max-h-[92vh] flex flex-col bg-card rounded-t-3xl lg:rounded-2xl shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2
            id="calculadora-horas-title"
            className="flex items-center gap-2 text-lg font-bold text-foreground"
          >
            <Calculator size={20} className="text-blue-600" />
            Mis horas de la semana
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-muted text-muted-foreground"
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-5 overflow-y-auto flex-1">
          {/* Semana */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={() => setLunes((l) => masDias(l, -7))}
              className={flecha}
              aria-label="Semana anterior"
            >
              <ChevronLeft size={18} />
            </button>
            <div className="text-center">
              <p className="text-sm font-semibold text-foreground">Semana {textoSemana(lunes)}</p>
              {esEstaSemana ? (
                <p className="text-xs text-muted-foreground">Esta semana</p>
              ) : (
                <button
                  type="button"
                  onClick={() => setLunes(lunesDeHoy())}
                  className="text-xs font-semibold text-blue-700"
                >
                  Ir a esta semana
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLunes((l) => masDias(l, 7))}
              className={flecha}
              aria-label="Semana siguiente"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {semana.map((d, i) => {
              const r = resultados[i];
              const col = minutosColacion(d);
              const fecha = masDias(lunes, i);
              const dia = DIAS[i].toLowerCase();
              return (
                <div key={DIAS[i]} className="rounded-xl border border-border px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <span className="text-sm font-semibold text-foreground">
                      {DIAS[i]}{' '}
                      <span className="text-xs font-normal text-muted-foreground">
                        {fecha.getDate()} {MESES_CORTOS[fecha.getMonth()]}
                      </span>
                    </span>
                    {r !== null && (
                      <span className="text-sm font-bold text-foreground">
                        {textoHoras(r)}
                        {r % 60 !== 0 && (
                          <span className="text-xs font-normal text-muted-foreground">
                            {' '}
                            · {decimal(r)} h
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
                    <label className="text-xs text-muted-foreground">
                      Entrada
                      <input
                        type="time"
                        value={d.entrada}
                        onChange={(e) => cambiar(i, 'entrada', e.target.value)}
                        className={`${input} mt-0.5`}
                        aria-label={`Entrada del ${dia}`}
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Salida
                      <input
                        type="time"
                        value={d.salida}
                        onChange={(e) => cambiar(i, 'salida', e.target.value)}
                        className={`${input} mt-0.5`}
                        aria-label={`Salida del ${dia}`}
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Sale a colación
                      <input
                        type="time"
                        value={d.colIni ?? ''}
                        onChange={(e) => cambiar(i, 'colIni', e.target.value)}
                        className={`${input} mt-0.5`}
                        aria-label={`Sale a colación el ${dia}`}
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Vuelve de colación
                      <input
                        type="time"
                        value={d.colFin ?? ''}
                        onChange={(e) => cambiar(i, 'colFin', e.target.value)}
                        className={`${input} mt-0.5`}
                        aria-label={`Vuelve de colación el ${dia}`}
                      />
                    </label>
                  </div>
                  {col > 0 && (
                    <p className="text-xs mt-1.5 text-muted-foreground">
                      Colación de {textoHoras(col)}, ya descontada
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-muted-foreground mt-2">
            Deja en blanco los días libres. Lo que escribes queda guardado en este equipo.
          </p>
          <button
            type="button"
            onClick={copiarLunes}
            disabled={!puedeCopiar}
            className="mt-3 flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-blue-700 hover:bg-blue-50 border border-blue-200 disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Copy size={16} />
            Copiar el lunes a martes–viernes
          </button>
        </div>

        <div className="px-5 pt-4 pb-6 mt-3 border-t border-border">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">
                Total de la semana
                {diasTrabajados.length > 0 &&
                  ` · ${diasTrabajados.length} ${diasTrabajados.length === 1 ? 'día' : 'días'}`}
              </p>
              <p className="text-2xl font-bold text-foreground">{textoHoras(total)}</p>
              <p className="text-xs text-muted-foreground">{decimal(total)} horas</p>
            </div>
            <button
              type="button"
              onClick={() => guardarSemana(semanaVacia())}
              className="px-3 py-2 rounded-lg text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted border border-border"
            >
              Borrar semana
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2 text-sm flex-wrap">
            <label htmlFor="calculadora-contrato" className="text-muted-foreground">
              Contrato de
            </label>
            <select
              id="calculadora-contrato"
              value={contrato}
              onChange={(e) => cambiarContrato(Number(e.target.value))}
              className="px-2 py-1 rounded-lg border border-border bg-background text-sm text-foreground"
            >
              {HORAS_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  {h} h
                </option>
              ))}
            </select>
            {total > 0 && (
              <span
                className={`font-semibold ${
                  diferencia === 0
                    ? 'text-green-700'
                    : diferencia > 0
                      ? 'text-red-600'
                      : 'text-amber-700'
                }`}
              >
                {diferencia === 0
                  ? 'Justo lo del contrato'
                  : diferencia > 0
                    ? `Sobran ${textoHoras(diferencia)}`
                    : `Faltan ${textoHoras(-diferencia)}`}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
