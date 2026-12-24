// Gala del Balón de Oro: categorías, nominados y los pasos de la ceremonia.
// El administrador avanza `step`; todos los espectadores ven el mismo paso.
import { useQuery } from '@tanstack/react-query';
import { DEMO_MODE, db } from './supabase';
import { useRealtime } from './realtime';

export interface GalaNominee {
  player_id: string;
  team_id: string;
  name: string;
  number: number;
  pos: 'G' | 'D' | 'F';
  age: number;
  stats: Record<string, number | string | null>;
  titles?: string[];
}

export interface GalaCategory {
  key: string;
  title: string;
  subtitle: string;
  nominees: GalaNominee[];
  winner?: string | null;
}

export interface Gala {
  id: string;
  season_id: string;
  status: 'draft' | 'live' | 'finished';
  step: number;
  categories: GalaCategory[];
  started_at: string | null;
  updated_at: string;
}

export type GalaStep =
  | { kind: 'intro' }
  | { kind: 'nominees'; cat: number }
  | { kind: 'winner'; cat: number }
  | { kind: 'ideal'; cat: number }
  | { kind: 'podium'; cat: number; place: 3 | 2 }
  | { kind: 'ballon'; cat: number }
  | { kind: 'outro' };

/** Pasos de la ceremonia a partir de las categorías (igual para todos). */
export function galaSteps(cats: GalaCategory[]): GalaStep[] {
  const out: GalaStep[] = [{ kind: 'intro' }];
  cats.forEach((c, i) => {
    if (!c.nominees.length) return;
    if (c.key === 'ideal') out.push({ kind: 'ideal', cat: i });
    else if (c.key === 'balon_oro') {
      out.push({ kind: 'nominees', cat: i });
      if (c.nominees.length >= 3) out.push({ kind: 'podium', cat: i, place: 3 }, { kind: 'podium', cat: i, place: 2 });
      out.push({ kind: 'ballon', cat: i });
    } else out.push({ kind: 'nominees', cat: i }, { kind: 'winner', cat: i });
  });
  out.push({ kind: 'outro' });
  return out;
}

/** El ganador elegido (o el primero de la lista) y el orden del podio sin él. */
export function winnerOf(c: GalaCategory): GalaNominee | undefined {
  return c.nominees.find((n) => n.player_id === c.winner) ?? c.nominees[0];
}
export function podiumOf(c: GalaCategory): GalaNominee[] {
  const w = winnerOf(c);
  return [w, ...c.nominees.filter((n) => n.player_id !== w?.player_id)].filter(Boolean) as GalaNominee[];
}

export function useGala(seasonId?: string) {
  useRealtime('gala', [['gala', seasonId ?? 'latest']]);
  return useQuery({
    queryKey: ['gala', seasonId ?? 'latest'],
    enabled: !DEMO_MODE,
    queryFn: async () => {
      let qy = db().from('gala').select('*');
      qy = seasonId ? qy.eq('season_id', seasonId) : qy.neq('status', 'draft').order('updated_at', { ascending: false }).limit(1);
      const { data, error } = await qy;
      if (error) throw new Error(error.message);
      return ((data ?? [])[0] ?? null) as Gala | null;
    },
    refetchInterval: 15_000,
  });
}
