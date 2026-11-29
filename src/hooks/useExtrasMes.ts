'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase/client';
import { monthLabelToKey } from '@/context/AppContext';

/** Un extra anotado en Extras, con lo que la Malla necesita para mostrarlo */
export interface ExtraRow {
  fecha: string;
  sucursal: string;
  worker_id: string | null;
  nombre: string;
  area?: string;
  cargo: string;
  inicio: string;
  fin: string;
  colacion?: number;
}

/** Filtros de la Malla para sumar los extras del día (cargo = el del extra) */
export interface ExtrasFiltro {
  sucursales: string[];
  areas: string[];
  cargos: string[];
}

export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Hora siempre como HH:MM (algunos extras están guardados como "9:00" o "09:00:00") */
export const hhmmExtra = (t: string) => {
  const [h = '', m = ''] = (t || '').split(':');
  return h ? `${h.padStart(2, '0')}:${(m || '00').padStart(2, '0').slice(0, 2)}` : '';
};

/** "Noviembre 2026" → [2026, 10] */
function monthYear(monthLabel: string): [number, number] {
  const [y, m] = monthLabelToKey(monthLabel).split('-').map(Number);
  return [y, m - 1];
}

/**
 * Extras del mes (y unos días antes y después, por las semanas que cruzan de mes) de las
 * sucursales elegidas. Sin permiso de Extras o sin la tabla: lista vacía.
 */
export function useExtrasMes(monthLabel: string, filtro: ExtrasFiltro | undefined): ExtraRow[] {
  const [extras, setExtras] = useState<ExtraRow[]>([]);
  const filtroKey = JSON.stringify(filtro?.sucursales ?? null);
  useEffect(() => {
    if (!filtro || filtro.sucursales.length === 0) {
      setExtras([]);
      return;
    }
    const [year, monthIdx] = monthYear(monthLabel);
    if (!Number.isFinite(year) || monthIdx < 0) {
      setExtras([]);
      return;
    }
    const desde = isoDate(new Date(year, monthIdx, -6));
    const hasta = isoDate(new Date(year, monthIdx + 1, 7));
    let cancel = false;
    getSupabase()
      .from('extras')
      .select('fecha,sucursal,worker_id,nombre,area,cargo,inicio,fin,colacion')
      .gte('fecha', desde)
      .lte('fecha', hasta)
      .in('sucursal', filtro.sucursales)
      .then(({ data, error }) => {
        if (cancel) return;
        setExtras(error ? [] : ((data as ExtraRow[]) ?? []));
      });
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthLabel, filtroKey]);
  return extras;
}

/** Extras de un día del mes (día desde 1; puede salirse del mes) con el área y cargo elegidos */
export function extrasDelDia(
  extras: ExtraRow[],
  monthLabel: string,
  day: number,
  filtro: ExtrasFiltro | undefined
): ExtraRow[] {
  if (!filtro || extras.length === 0) return [];
  const [year, monthIdx] = monthYear(monthLabel);
  const fecha = isoDate(new Date(year, monthIdx, day));
  const { areas, cargos } = filtro;
  return extras.filter(
    (e) =>
      e.fecha === fecha &&
      (areas.length === 0 || !e.area || areas.includes(e.area)) &&
      (cargos.length === 0 || !e.cargo || cargos.includes(e.cargo)) &&
      !!hhmmExtra(e.inicio) &&
      !!hhmmExtra(e.fin)
  );
}
