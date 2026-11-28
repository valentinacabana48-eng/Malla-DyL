'use client';
import { useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/context/AuthContext';

/** Mes actual en Chile, "YYYY-MM" */
function mesActualChile(): string {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}`;
}

/** Qué se oculta de un mes que viene sin publicar como definitivo */
export interface MesSinPublicar {
  /** Sucursales donde ya es definitivo (ahí se ve todo) */
  publicadas: Set<string>;
  /** Cargos cuyo borrador sí ve esta cuenta (vacío = ninguno) */
  cargosBorrador: string[];
}

/**
 * Quien no tiene «Malla: Publicar» ni «Ver borrador» solo ve un mes que viene cuando ya
 * está publicado como definitivo para la sucursal (la base de datos no le entrega lo demás).
 * Quien sí los tiene pero con cargos elegidos en «Borrador» (Ajustes → Usuarios) ve el
 * borrador solo de esos cargos. Devuelve null si esta cuenta ve el mes completo.
 */
export function useMesSinPublicar(monthKey: string): MesSinPublicar | null {
  const { can, borradorCargos } = useAuth();
  const veBorrador = can('malla_publicar') || can('malla_borrador');
  const restringido = (!veBorrador || !!borradorCargos) && monthKey > mesActualChile();
  const cargosKey = veBorrador ? (borradorCargos || []).join('|') : '';
  const [publicadas, setPublicadas] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!restringido) return;
    let active = true;
    setPublicadas(new Set());
    getSupabase()
      .from('published_schedules')
      .select('sucursal')
      .eq('month_key', monthKey)
      .eq('definitiva', true)
      .then(({ data }) => {
        if (active) setPublicadas(new Set((data || []).map((r) => r.sucursal as string)));
      });
    return () => {
      active = false;
    };
  }, [restringido, monthKey]);

  return useMemo(
    () =>
      restringido ? { publicadas, cargosBorrador: cargosKey ? cargosKey.split('|') : [] } : null,
    [restringido, publicadas, cargosKey]
  );
}

/** ¿Se ve esta trabajadora en ese mes? */
export function seVeEnMes(
  sin: MesSinPublicar | null,
  w: { sucursal: string; cargo: string }
): boolean {
  return !sin || sin.publicadas.has(w.sucursal) || sin.cargosBorrador.includes(w.cargo);
}
