// Tiempo real: cuando cambia una tabla, se refrescan las consultas indicadas.
// Los avisos llegan en ráfagas (una jornada son decenas de cambios en segundos),
// así que se juntan: se refresca una vez cuando hay calma, o cada pocos segundos
// como máximo si la ráfaga sigue. Así la pantalla no se traba.
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DEMO_MODE, supabase } from './supabase';

const QUIET_MS = 900;
const MAX_WAIT_MS = 3000;

export function useRealtime(table: string, queryKeys: unknown[][], filter?: string) {
  const qc = useQueryClient();
  const keyStr = JSON.stringify(queryKeys);
  useEffect(() => {
    if (DEMO_MODE || !supabase) return;
    let quiet: ReturnType<typeof setTimeout> | null = null;
    let first = 0;
    const flush = () => {
      if (quiet) clearTimeout(quiet);
      quiet = null;
      first = 0;
      for (const k of JSON.parse(keyStr) as unknown[][]) qc.invalidateQueries({ queryKey: k });
    };
    const onChange = () => {
      const now = Date.now();
      if (!first) first = now;
      if (quiet) clearTimeout(quiet);
      if (now - first >= MAX_WAIT_MS) return flush();
      quiet = setTimeout(flush, QUIET_MS);
    };
    const channel = supabase
      .channel(`rt:${table}:${filter ?? 'all'}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, onChange)
      .subscribe();
    return () => {
      if (quiet) clearTimeout(quiet);
      supabase!.removeChannel(channel);
    };
  }, [table, filter, keyStr, qc]);
}
