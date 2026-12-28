'use client';
import React, { useState } from 'react';
import { X, Plus, Trash2, Calculator } from 'lucide-react';

// Calculadora de horas: con la entrada, la salida y la colación de uno o varios
// turnos, dice cuántas horas son cada uno y el total. No guarda nada.

interface Fila {
  id: number;
  entrada: string;
  salida: string;
  /** Minutos de colación, como texto del campo */
  colacion: string;
}

let siguienteId = 1;
const filaNueva = (): Fila => ({ id: siguienteId++, entrada: '', salida: '', colacion: '' });

/** Minutos trabajados de una fila (si sale pasada la medianoche, cuenta hasta el otro día) */
export function minutosTrabajados(
  entrada: string,
  salida: string,
  colacion: number
): number | null {
  if (!entrada || !salida) return null;
  const [eh, em] = entrada.split(':').map(Number);
  const [sh, sm] = salida.split(':').map(Number);
  let mins = sh * 60 + sm - (eh * 60 + em);
  if (mins <= 0) mins += 24 * 60;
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
  const [filas, setFilas] = useState<Fila[]>(() => [filaNueva()]);

  const cambiar = (id: number, campo: keyof Omit<Fila, 'id'>, valor: string) =>
    setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, [campo]: valor } : f)));

  const resultados = filas.map((f) =>
    minutosTrabajados(f.entrada, f.salida, Number(f.colacion) || 0)
  );
  const conHoras = resultados.filter((r): r is number => r !== null);
  const total = conHoras.reduce((a, b) => a + b, 0);

  const input =
    'w-full min-w-0 px-2 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500';

  return (
    <div className="fixed inset-0 z-[60] flex items-end lg:items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calculadora-horas-title"
        className="relative w-full max-w-lg max-h-[90vh] flex flex-col bg-card rounded-t-3xl lg:rounded-2xl shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2
            id="calculadora-horas-title"
            className="flex items-center gap-2 text-lg font-bold text-foreground"
          >
            <Calculator size={20} className="text-blue-600" />
            Calculadora de horas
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
          <div className="grid grid-cols-[1fr_1fr_0.8fr_auto] gap-2 text-xs font-semibold text-muted-foreground mb-1">
            <span>Entrada</span>
            <span>Salida</span>
            <span>Colación (min)</span>
            <span className="w-9" />
          </div>
          <div className="flex flex-col gap-3">
            {filas.map((f, i) => {
              const r = resultados[i];
              return (
                <div key={f.id}>
                  <div className="grid grid-cols-[1fr_1fr_0.8fr_auto] gap-2 items-center">
                    <input
                      type="time"
                      value={f.entrada}
                      onChange={(e) => cambiar(f.id, 'entrada', e.target.value)}
                      className={input}
                      aria-label="Entrada"
                    />
                    <input
                      type="time"
                      value={f.salida}
                      onChange={(e) => cambiar(f.id, 'salida', e.target.value)}
                      className={input}
                      aria-label="Salida"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={5}
                      placeholder="0"
                      value={f.colacion}
                      onChange={(e) => cambiar(f.id, 'colacion', e.target.value)}
                      className={input}
                      aria-label="Colación en minutos"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFilas((fs) =>
                          fs.length === 1 ? [filaNueva()] : fs.filter((x) => x.id !== f.id)
                        )
                      }
                      className="w-9 h-9 flex items-center justify-center rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-50"
                      aria-label="Quitar turno"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <p className="text-xs mt-1 text-muted-foreground">
                    {r === null ? (
                      'Pon la entrada y la salida'
                    ) : (
                      <>
                        <span className="font-semibold text-foreground">{textoHoras(r)}</span>
                        {' · '}
                        {decimal(r)} h
                      </>
                    )}
                  </p>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setFilas((fs) => [...fs, filaNueva()])}
            className="mt-3 flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-blue-700 hover:bg-blue-50 border border-blue-200"
          >
            <Plus size={16} />
            Agregar otro turno
          </button>
        </div>

        <div className="px-5 pt-4 pb-6 mt-3 border-t border-border flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">
              Total{conHoras.length > 1 ? ` de ${conHoras.length} turnos` : ''}
            </p>
            <p className="text-2xl font-bold text-foreground">{textoHoras(total)}</p>
            <p className="text-xs text-muted-foreground">{decimal(total)} horas</p>
          </div>
          <button
            type="button"
            onClick={() => setFilas([filaNueva()])}
            className="px-3 py-2 rounded-lg text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted border border-border"
          >
            Limpiar
          </button>
        </div>
      </div>
    </div>
  );
}
