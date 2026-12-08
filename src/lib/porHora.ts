// Cuántas personas hay a cada hora: una sola regla para todos los gráficos del Dashboard.
// «Hay» = está trabajando a la hora en punto (entró a esa hora o antes y todavía no sale).
// «Entran» y «salen» = entran o salen entre esa hora y la siguiente (14:00 a 14:59).

/** "7:30" → 450 */
export function minutosDe(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export interface Tramo {
  /** Entrada, en minutos desde las 00:00 */
  ini: number;
  /** Salida, en minutos (si pasa la medianoche, más de 1440) */
  fin: number;
}

export function tramoDe(start: string, end: string): Tramo {
  const ini = minutosDe(start);
  let fin = minutosDe(end);
  if (fin <= ini) fin += 1440;
  return { ini, fin };
}

/** ¿Está trabajando a esa hora en punto? */
export function estaALas(t: Tramo, hora: number): boolean {
  return t.ini <= hora * 60 && t.fin > hora * 60;
}

export function entraEnHora(t: Tramo, hora: number): boolean {
  return t.ini >= hora * 60 && t.ini < (hora + 1) * 60;
}

export function saleEnHora(t: Tramo, hora: number): boolean {
  return t.fin >= hora * 60 && t.fin < (hora + 1) * 60;
}

/** Horas que se muestran: desde la primera entrada hasta la hora de la última salida */
export function horasDelDia(tramos: Tramo[]): number[] {
  if (tramos.length === 0) return [];
  const desde = Math.floor(Math.min(...tramos.map((t) => t.ini)) / 60);
  const hasta = Math.floor(Math.max(...tramos.map((t) => t.fin)) / 60);
  return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
}
