// Inicio: lo que pasa ahora en ARENA. Vivos y gala arriba; tu equipo; el
// torneo en juego con su tabla, líderes y gráfica; las figuras del momento.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronRight, Clapperboard, Crown, Flame, Radio, Shield, Star, Trophy } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { usePlayers, useTeams } from '@/lib/hooks';
import { useRealtime } from '@/lib/realtime';
import { DEMO_MODE, db } from '@/lib/supabase';
import { useGala } from '@/lib/gala';
import { getEditions, getLiveMatches, getMatches, getNews, getStandings, getTopPlayers, type Edition, type Match } from '@/lib/engine';
import { textOn } from '@/lib/theme';
import type { Team } from '@/lib/types';
import { Crest } from '@/components/Crest';
import { PlayerLink } from '@/components/PlayerLink';
import { StandingsTable } from '@/components/game';
import { Spinner, cn } from '@/components/ui';

type HMatch = Match & { experience?: boolean };

function useSeasonEditions() {
  const season = useQuery({
    queryKey: ['active-season'],
    enabled: !DEMO_MODE,
    queryFn: async () => (await db().from('seasons').select('id,number').eq('status', 'active').single()).data as { id: string; number: number },
  });
  const eds = useQuery({ queryKey: ['editions'], queryFn: getEditions });
  const list = useMemo(() => (eds.data ?? []).filter((e) => e.season_id === season.data?.id), [eds.data, season.data]);
  return { season: season.data, editions: list, loading: eds.isLoading || season.isLoading };
}

/** Los últimos resultados de la temporada (y de qué torneo viene la acción). */
function useRecent(editionIds: string[]) {
  return useQuery({
    queryKey: ['recent-results', editionIds.join(',')],
    enabled: editionIds.length > 0,
    queryFn: async () => ((await db().from('matches').select('*').in('edition_id', editionIds).eq('status', 'finished').order('finished_at', { ascending: false }).limit(16)).data ?? []) as HMatch[],
    refetchInterval: 20_000,
  });
}

export function HomePage() {
  const { profile } = useAuth();
  const { byId } = useTeams();
  const { season, editions, loading } = useSeasonEditions();
  const ids = editions.map((e) => e.id);
  const live = useQuery({ queryKey: ['live-matches'], queryFn: getLiveMatches, refetchInterval: 10_000 });
  const recent = useRecent(ids);
  const gala = useGala();
  // Al terminar cada partido: tabla, resultados, líderes, tu equipo y la gráfica al instante.
  useRealtime('matches', [['live-matches'], ['recent-results'], ['standings'], ['top'], ['my-team-matches'], ['my-team-top'], ['hot-players'], ['matches']], 'status=eq.finished');
  useRealtime('edition_standings', [['standings']]);
  const [picked, setPicked] = useState<string | null>(null);
  // El torneo en juego: el del último resultado, o el que elijas.
  const active = editions.find((e) => e.id === picked) ?? editions.find((e) => e.id === recent.data?.[0]?.edition_id) ?? editions.find((e) => e.status !== 'finished') ?? editions[0];
  const myTeamId = profile?.star_team_id ?? profile?.favorite_team_ids?.[0] ?? null;
  const myTeam = myTeamId ? byId.get(myTeamId) : undefined;

  if (loading) return <Spinner />;
  return (
    <div className="space-y-6">
      {gala.data?.status === 'live' && <GalaBanner />}
      <LiveStrip matches={(live.data ?? []) as HMatch[]} teams={byId} />

      {!live.data?.length && <Hero season={season?.number} last={recent.data?.[0]} teams={byId} editions={editions} />}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {myTeam ? <MyTeam team={myTeam} editionIds={ids} /> : <PickTeam />}
          {active && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-auto font-display text-3xl font-extrabold uppercase leading-none">El torneo</h2>
                {editions.map((e) => (
                  <button key={e.id} onClick={() => setPicked(e.id)} aria-pressed={active.id === e.id} className={cn('focus-ring min-h-9 rounded-full border px-3 text-xs font-semibold', active.id === e.id ? 'border-primary bg-primary/15 text-fg' : 'border-line text-muted hover:text-fg')}>
                    {e.name.split(' · ')[0]}
                  </button>
                ))}
              </div>
              <Tournament edition={active} highlight={myTeamId} />
            </section>
          )}
          {!editions.length && (
            <div className="card p-6 text-center text-muted">La temporada {season?.number} está por arrancar. En cuanto se jueguen los primeros partidos, aquí verás tablas, líderes y gráficas.</div>
          )}
        </div>
        <aside className="space-y-6">
          <HotPlayers />
          <RecentResults matches={recent.data ?? []} teams={byId} editions={editions} />
          <LatestNews />
        </aside>
      </div>
    </div>
  );
}

function GalaBanner() {
  const reduce = useReducedMotion();
  return (
    <Link to="/gala" className="focus-ring relative block overflow-hidden rounded-3xl border border-yellow-400/50 p-5" style={{ background: 'radial-gradient(ellipse at 20% 0%, #facc1566, transparent 60%), linear-gradient(135deg, #1f1606, #0b0905)' }}>
      <div className="flex items-center gap-4">
        <motion.div animate={reduce ? undefined : { rotate: [0, 10, -10, 0] }} transition={{ duration: 4, repeat: Infinity }} className="h-14 w-14 shrink-0 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #fff7c2, #facc15 40%, #a16207)', boxShadow: '0 0 40px #facc1588' }} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-yellow-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-live" aria-hidden /> En vivo ahora
          </div>
          <div className="font-display text-3xl font-extrabold uppercase text-yellow-50">Gala del Balón de Oro</div>
        </div>
        <ChevronRight className="text-yellow-200" aria-hidden />
      </div>
    </Link>
  );
}

function LiveStrip({ matches, teams }: { matches: HMatch[]; teams: Map<string, Team> }) {
  if (!matches.length) return null;
  return (
    <section className="grid gap-3 md:grid-cols-2" aria-label="En vivo">
      {matches.map((m) => {
        const h = teams.get(m.home_team_id);
        const a = teams.get(m.away_team_id);
        return (
          <Link
            key={m.id}
            to={`/en-vivo/${m.id}`}
            className={cn('focus-ring relative overflow-hidden rounded-3xl border p-5 text-white transition hover:-translate-y-0.5', m.experience ? 'border-yellow-400/70' : 'border-live/60')}
            style={{ background: `linear-gradient(110deg, ${h?.primary_color ?? '#333'} 0%, #0b0b10 48%, #0b0b10 52%, ${a?.primary_color ?? '#333'} 100%)` }}
          >
            <div className="mb-3 flex items-center justify-between text-xs font-bold uppercase tracking-[0.2em]">
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-live" aria-hidden /> En vivo
              </span>
              {m.experience ? (
                <span className="flex items-center gap-1 text-yellow-300">
                  <Clapperboard size={13} aria-hidden /> Experiencia
                </span>
              ) : (
                <span className="truncate text-white/70">{m.event_name}</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              {h && <Crest team={h} size={64} />}
              <div className="min-w-0 text-center">
                <div className="font-display text-2xl font-extrabold uppercase leading-tight">
                  {h?.short_name} <span className="text-white/50">vs</span> {a?.short_name}
                </div>
                <div className="mt-1 text-xs text-white/70">{m.event_name}</div>
              </div>
              {a && <Crest team={a} size={64} />}
            </div>
          </Link>
        );
      })}
    </section>
  );
}

function Hero({ season, last, teams, editions }: { season?: number; last?: HMatch; teams: Map<string, Team>; editions: Edition[] }) {
  const h = last ? teams.get(last.home_team_id) : undefined;
  const a = last ? teams.get(last.away_team_id) : undefined;
  const ed = last ? editions.find((e) => e.id === last.edition_id) : undefined;
  return (
    <section
      className="relative overflow-hidden rounded-[2rem] border border-white/10 p-6 text-white sm:p-8"
      style={{ background: h && a ? `radial-gradient(ellipse at 0% 0%, ${h.primary_color}aa, transparent 55%), radial-gradient(ellipse at 100% 100%, ${a.primary_color}aa, transparent 55%), #0a0a10` : 'radial-gradient(ellipse at 20% 0%, rgb(var(--team-primary) / 0.5), transparent 60%), #0a0a10' }}
    >
      <div className="text-xs font-bold uppercase tracking-[0.35em] text-white/60">ARENA · Temporada {season ?? ''}</div>
      {last && h && a ? (
        <>
          <div className="mt-1 text-sm text-white/70">Último resultado · {ed?.name.split(' · ')[0]}</div>
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="flex flex-col items-center gap-2 text-center">
              <Crest team={h} size={88} />
              <span className="font-display text-xl font-bold uppercase sm:text-2xl">{h.name}</span>
            </div>
            <div className="font-display text-6xl font-extrabold tabular sm:text-8xl">
              {last.home_score}
              <span className="px-2 text-white/40">–</span>
              {last.away_score}
            </div>
            <div className="flex flex-col items-center gap-2 text-center">
              <Crest team={a} size={88} />
              <span className="font-display text-xl font-bold uppercase sm:text-2xl">{a.name}</span>
            </div>
          </div>
        </>
      ) : (
        <>
          <h1 className="mt-2 font-display text-5xl font-extrabold uppercase leading-none sm:text-7xl">La temporada está por empezar</h1>
          <p className="mt-2 max-w-xl text-white/70">Elige tu equipo favorito en tu perfil para seguir sus partidos desde aquí.</p>
        </>
      )}
    </section>
  );
}

function PickTeam() {
  return (
    <Link to="/perfil" className="focus-ring card flex items-center gap-3 p-4 hover:border-primary/60">
      <Shield className="text-primary" aria-hidden />
      <span className="flex-1">
        <b>Elige tu equipo favorito</b>
        <span className="block text-sm text-muted">Verás aquí sus partidos, su lugar en la tabla y sus figuras.</span>
      </span>
      <ChevronRight className="text-muted" aria-hidden />
    </Link>
  );
}

/** Tu equipo: próximo partido, últimos resultados, su lugar y su figura. */
function MyTeam({ team, editionIds }: { team: Team; editionIds: string[] }) {
  const { byId } = useTeams();
  const ms = useQuery({
    queryKey: ['my-team-matches', team.id, editionIds.join(',')],
    enabled: editionIds.length > 0,
    queryFn: async () =>
      ((await db().from('matches').select('*').in('edition_id', editionIds).or(`home_team_id.eq.${team.id},away_team_id.eq.${team.id}`).order('unit_index').limit(400)).data ?? []) as HMatch[],
    refetchInterval: 30_000,
  });
  const top = useQuery({
    queryKey: ['my-team-top', team.id, editionIds.join(',')],
    enabled: editionIds.length > 0,
    queryFn: async () => {
      const { data } = await db().from('player_edition_stats').select('player_id,goals,assists,gp').in('edition_id', editionIds).eq('team_id', team.id);
      const agg = new Map<string, { goals: number; assists: number; gp: number }>();
      for (const r of data ?? []) {
        const x = agg.get(r.player_id) ?? { goals: 0, assists: 0, gp: 0 };
        x.goals += r.goals;
        x.assists += r.assists;
        x.gp += r.gp;
        agg.set(r.player_id, x);
      }
      return [...agg.entries()].sort((a, b) => b[1].goals + b[1].assists - (a[1].goals + a[1].assists)).slice(0, 3);
    },
  });
  const players = usePlayers(team.id);
  const pname = (id: string) => {
    const p = players.data?.find((x) => x.id === id);
    return p ? `${p.first_name} ${p.last_name}` : 'Jugador';
  };
  const all = ms.data ?? [];
  const done = all.filter((m) => m.status === 'finished').sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''));
  const next = all.find((m) => m.status !== 'finished');
  const nextOpp = next ? byId.get(next.home_team_id === team.id ? next.away_team_id : next.home_team_id) : undefined;
  const res = (m: HMatch) => {
    const mine = m.home_team_id === team.id ? m.home_score! : m.away_score!;
    const theirs = m.home_team_id === team.id ? m.away_score! : m.home_score!;
    return { mine, theirs, win: mine > theirs };
  };
  return (
    <section className="overflow-hidden rounded-[2rem] border border-white/10" style={{ background: `linear-gradient(135deg, ${team.primary_color}, #0a0a10 70%)` }}>
      <div className="flex flex-wrap items-center gap-4 p-5 text-white sm:p-6">
        <Link to={`/equipos/${team.key}`} className="rounded-2xl bg-black/25 p-2">
          <Crest team={team} size={72} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.3em] text-white/70">
            <Star size={12} fill="currentColor" aria-hidden /> Tu equipo
          </div>
          <div className="font-display text-4xl font-extrabold uppercase leading-none">{team.name}</div>
          <div className="mt-2 flex gap-1">
            {done.slice(0, 5).reverse().map((m) => {
              const r = res(m);
              return (
                <span key={m.id} className={cn('grid h-7 w-7 place-items-center rounded-lg text-xs font-bold', r.win ? 'bg-emerald-400 text-emerald-950' : 'bg-rose-500 text-white')} title={`${r.mine}-${r.theirs}`}>
                  {r.win ? 'G' : 'P'}
                </span>
              );
            })}
          </div>
        </div>
        {next && nextOpp && (
          <div className="rounded-2xl bg-black/30 px-4 py-3 backdrop-blur">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/60">{next.status === 'live' ? 'Jugando ahora' : 'Próximo partido'}</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-sm">{next.home_team_id === team.id ? 'vs' : 'en'}</span>
              <Crest team={nextOpp} size={30} />
              <span className="font-display text-xl font-bold uppercase">{nextOpp.short_name}</span>
            </div>
            {next.status === 'live' && (
              <Link to={`/en-vivo/${next.id}`} className="mt-2 inline-flex items-center gap-1 rounded-lg bg-live px-2 py-1 text-xs font-bold">
                <Radio size={12} aria-hidden /> Ver en vivo
              </Link>
            )}
          </div>
        )}
      </div>
      <div className="grid gap-px bg-white/10 sm:grid-cols-2">
        <div className="bg-[#0a0a10]/85 p-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-muted">Últimos resultados</div>
          {done.length ? (
            <ul className="space-y-1.5">
              {done.slice(0, 4).map((m) => {
                const opp = byId.get(m.home_team_id === team.id ? m.away_team_id : m.home_team_id);
                const r = res(m);
                return (
                  <li key={m.id} className="flex items-center gap-2 text-sm">
                    <span className={cn('w-5 text-center text-xs font-bold', r.win ? 'text-win' : 'text-loss')}>{r.win ? 'G' : 'P'}</span>
                    {opp && <Crest team={opp} size={20} />}
                    <span className="min-w-0 flex-1 truncate">{opp?.name}</span>
                    <span className="font-display text-lg tabular">
                      {r.mine}–{r.theirs}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Aún no juega esta temporada.</p>
          )}
        </div>
        <div className="bg-[#0a0a10]/85 p-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-muted">Sus figuras</div>
          {(top.data ?? []).length ? (
            <ul className="space-y-1.5">
              {top.data!.map(([id, s], i) => (
                <li key={id} className="flex items-center gap-2 text-sm">
                  <span className={cn('w-5 text-center font-display font-bold', i === 0 ? 'text-yellow-300' : 'text-muted')}>{i + 1}</span>
                  <PlayerLink id={id} className="min-w-0 flex-1 truncate font-semibold">
                    {pname(id)}
                  </PlayerLink>
                  <span className="text-xs text-muted tabular">
                    {s.goals} G · {s.assists} A
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Sin números todavía.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Tabla, líderes y gráfica del torneo elegido. */
function Tournament({ edition, highlight }: { edition: Edition; highlight: string | null }) {
  const { byId } = useTeams();
  const standings = useQuery({ queryKey: ['standings', edition.id], queryFn: () => getStandings(edition.id), refetchInterval: 30_000 });
  const groups = edition.config.format === 'groups_knockout' || edition.config.format === 'swiss' ? false : true;
  const zones = { top: Number(edition.config.playoffTeams ?? 0) || undefined, bottom: Number(edition.config.relegated ?? 0) || undefined, promote: Number(edition.config.promoted ?? 0) || undefined };
  const rows = standings.data ?? [];
  const mainGroup = rows.filter((r) => r.group_label === (rows[0]?.group_label ?? ''));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-2 lg:col-span-2">
        {rows.length ? (
          <StandingsTable rows={groups ? mainGroup : rows.slice(0, 16)} teams={byId} zones={zones} highlight={highlight ? new Set([highlight]) : undefined} compact />
        ) : (
          <p className="card p-4 text-sm text-muted">Este torneo es de eliminación directa: sigue sus cruces en Competiciones.</p>
        )}
        <Link to={`/competiciones/${edition.id}`} className="focus-ring inline-flex items-center gap-1 rounded text-sm text-primary">
          Ver torneo completo <ChevronRight size={14} aria-hidden />
        </Link>
      </div>
      <Leaders edition={edition} />
      <PointsChart edition={edition} highlight={highlight} />
    </div>
  );
}

function Leaders({ edition }: { edition: Edition }) {
  const { byId } = useTeams();
  const goals = useQuery({ queryKey: ['top', edition.id, 'goals'], queryFn: () => getTopPlayers(edition.id, 'goals', 5) });
  const assists = useQuery({ queryKey: ['top', edition.id, 'assists'], queryFn: () => getTopPlayers(edition.id, 'assists', 5) });
  const ids = [...(goals.data ?? []), ...(assists.data ?? [])].map((p) => p.player_id);
  const names = useQuery({
    queryKey: ['names', ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => new Map(((await db().from('players').select('id,first_name,last_name,number').in('id', ids)).data ?? []).map((p: { id: string; first_name: string; last_name: string; number: number }) => [p.id, p])),
  });
  const block = (title: string, list: typeof goals.data, key: 'goals' | 'assists', icon: React.ReactNode) => (
    <div className="card p-4">
      <h3 className="mb-2 flex items-center gap-2 font-display text-xl font-bold uppercase">
        {icon} {title}
      </h3>
      <ol className="space-y-1.5">
        {(list ?? []).filter((p) => p[key] > 0).map((p, i) => {
          const t = p.team_id ? byId.get(p.team_id) : undefined;
          const n = names.data?.get(p.player_id);
          return (
            <li key={p.player_id} className={cn('flex items-center gap-2 rounded-xl px-2 py-1.5', i === 0 && 'bg-yellow-400/10')}>
              <span className={cn('w-5 text-center font-display text-lg font-bold', i === 0 ? 'text-yellow-300' : 'text-muted')}>{i + 1}</span>
              {t && <Crest team={t} size={22} />}
              <PlayerLink id={p.player_id} className="min-w-0 flex-1 truncate text-sm font-semibold">
                {n ? `${n.first_name} ${n.last_name}` : '…'}
              </PlayerLink>
              <span className="font-display text-xl font-extrabold tabular">{p[key]}</span>
            </li>
          );
        })}
        {!(list ?? []).some((p) => p[key] > 0) && <li className="text-sm text-muted">Sin datos aún.</li>}
      </ol>
    </div>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
      {block('Goleadores', goals.data, 'goals', <Flame size={18} className="text-orange-400" aria-hidden />)}
      {block('Asistidores', assists.data, 'assists', <Star size={18} className="text-sky-300" aria-hidden />)}
    </div>
  );
}

/** Puntos acumulados jornada a jornada de los primeros lugares. */
function PointsChart({ edition, highlight }: { edition: Edition; highlight: string | null }) {
  const { byId } = useTeams();
  const ms = useQuery({ queryKey: ['matches', edition.id], queryFn: () => getMatches(edition.id) });
  const data = useMemo(() => {
    const regular = (ms.data ?? []).filter((m) => m.status === 'finished' && m.stage !== 'playoff');
    if (!regular.length || edition.config.format === 'two_legged') return null;
    const pts = (edition.config as { points?: { win: number; otWin: number; otLoss: number; loss: number } }).points ?? { win: 3, otWin: 2, otLoss: 1, loss: 0 };
    const units = [...new Set(regular.map((m) => m.unit_index))].sort((a, b) => a - b);
    const total = new Map<string, number>();
    const series: Record<string, number | string>[] = [];
    for (const u of units) {
      for (const m of regular.filter((x) => x.unit_index === u)) {
        const hw = (m.home_score ?? 0) > (m.away_score ?? 0);
        const add = (t: string, won: boolean) => total.set(t, (total.get(t) ?? 0) + (won ? (m.overtime ? pts.otWin : pts.win) : m.overtime ? pts.otLoss : pts.loss));
        add(m.home_team_id, hw);
        add(m.away_team_id, !hw);
      }
      series.push({ j: u + 1, ...Object.fromEntries(total) });
    }
    const top = [...total.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t);
    if (highlight && total.has(highlight) && !top.includes(highlight)) top.push(highlight);
    return { series, top };
  }, [ms.data, edition, highlight]);
  if (!data || data.series.length < 2) return null;
  return (
    <div className="card p-4 lg:col-span-2">
      <h3 className="mb-1 flex items-center gap-2 font-display text-xl font-bold uppercase">
        <Trophy size={18} className="text-yellow-300" aria-hidden /> La carrera por el título
      </h3>
      <p className="mb-2 text-xs text-muted">Puntos acumulados por jornada de los primeros lugares{highlight ? ' (y tu equipo)' : ''}.</p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.series} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
            <XAxis dataKey="j" tick={{ fontSize: 11, fill: '#94a3b8' }} />
            <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
            <Tooltip
              contentStyle={{ background: '#0f1117', border: '1px solid #2a2f3a', borderRadius: 12 }}
              labelFormatter={(j) => `Jornada ${j}`}
              formatter={(v, k) => [v as number, byId.get(String(k))?.short_name ?? String(k)]}
            />
            {data.top.map((t) => {
              const team = byId.get(t);
              return <Line key={t} type="monotone" dataKey={t} stroke={team?.primary_color ?? '#888'} strokeWidth={t === highlight ? 4 : 2.5} dot={false} isAnimationActive />;
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {data.top.map((t) => {
          const team = byId.get(t);
          return team ? (
            <span key={t} className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: team.primary_color, color: textOn(team.primary_color) }}>
              {team.short_name}
            </span>
          ) : null;
        })}
      </div>
    </div>
  );
}

interface Hot {
  player_id: string;
  team_id: string;
  name: string;
  number: number;
  pos: string;
  gp: number;
  goals: number;
  assists: number;
  mvps: number;
  score: number;
}

/** Figuras del momento: lo mejor de los últimos partidos. */
function HotPlayers() {
  const { byId } = useTeams();
  const reduce = useReducedMotion();
  const q = useQuery({
    queryKey: ['hot-players'],
    enabled: !DEMO_MODE,
    queryFn: async () => ((await db().rpc('hot_players', { p_limit: 6 })).data ?? []) as Hot[],
    refetchInterval: 60_000,
  });
  if (!q.data?.length) return null;
  const [first, ...rest] = q.data;
  const t1 = byId.get(first.team_id);
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 font-display text-2xl font-extrabold uppercase">
        <Flame className="text-orange-400" aria-hidden /> En racha
      </h2>
      <motion.div initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <Link to={`/jugadores/${first.player_id}`} className="focus-ring relative block overflow-hidden rounded-3xl border border-white/10 p-5 text-white" style={{ background: `linear-gradient(150deg, ${t1?.primary_color ?? '#334155'}, #0a0a10 75%)` }}>
          <div className="absolute -right-3 -top-6 font-display text-[7rem] font-extrabold leading-none text-white/10" aria-hidden>
            {first.number}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-yellow-300">Figura del momento</div>
          <div className="mt-1 flex items-center gap-3">
            {t1 && <Crest team={t1} size={48} />}
            <div className="min-w-0">
              <div className="font-display text-3xl font-extrabold uppercase leading-none">{first.name}</div>
              <div className="text-xs text-white/70">{t1?.name}</div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            {[
              ['Goles', first.goals],
              ['Asist.', first.assists],
              ['MVP', first.mvps],
            ].map(([l, v]) => (
              <span key={l} className="rounded-xl bg-black/30 px-3 py-1.5 text-center">
                <b className="block font-display text-2xl leading-none">{v}</b>
                <span className="text-[10px] uppercase tracking-wider text-white/70">{l}</span>
              </span>
            ))}
          </div>
        </Link>
      </motion.div>
      <ul className="space-y-1.5">
        {rest.map((p) => {
          const t = byId.get(p.team_id);
          return (
            <li key={p.player_id}>
              <Link to={`/jugadores/${p.player_id}`} className="focus-ring card flex items-center gap-3 p-2.5 hover:border-primary/60">
                {t && <Crest team={t} size={30} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block text-xs text-muted">{t?.short_name}</span>
                </span>
                <span className="text-right text-xs text-muted tabular">
                  <b className="text-fg">{p.goals}</b> G · <b className="text-fg">{p.assists}</b> A
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link to="/top-historico" className="focus-ring inline-flex items-center gap-1 rounded text-sm text-primary">
        <Crown size={14} aria-hidden /> Top histórico de jugadores
      </Link>
    </section>
  );
}

function RecentResults({ matches, teams, editions }: { matches: HMatch[]; teams: Map<string, Team>; editions: Edition[] }) {
  if (!matches.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-display text-2xl font-extrabold uppercase">Resultados</h2>
      <ul className="card divide-y divide-line">
        {matches.slice(0, 10).map((m) => {
          const h = teams.get(m.home_team_id);
          const a = teams.get(m.away_team_id);
          const hw = (m.home_score ?? 0) > (m.away_score ?? 0);
          return (
            <li key={m.id}>
              <Link to={m.is_main_event ? `/en-vivo/${m.id}` : `/competiciones/${m.edition_id}`} className="focus-ring flex items-center gap-2 px-3 py-2 text-sm hover:bg-surface-2">
                <span className="w-16 shrink-0 truncate text-[10px] font-bold uppercase text-muted">{editions.find((e) => e.id === m.edition_id)?.name.split(' · ')[0]}</span>
                {h && <Crest team={h} size={20} />}
                <span className={cn('min-w-0 flex-1 truncate', hw ? 'font-semibold' : 'text-muted')}>{h?.short_name}</span>
                <span className="font-display text-lg tabular">
                  {m.home_score}–{m.away_score}
                </span>
                <span className={cn('min-w-0 flex-1 truncate text-right', !hw ? 'font-semibold' : 'text-muted')}>{a?.short_name}</span>
                {a && <Crest team={a} size={20} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LatestNews() {
  const news = useQuery({ queryKey: ['news', 4], queryFn: () => getNews(4) });
  if (!news.data?.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-display text-2xl font-extrabold uppercase">Noticias</h2>
      <ul className="space-y-2">
        {news.data.map((n) => (
          <li key={n.id}>
            <Link to={`/noticias#${n.id}`} className="focus-ring card block p-3 hover:border-primary/60">
              <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-secondary">{n.kind.replace('_', ' ')}</div>
              <div className="font-semibold leading-snug">{n.title}</div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
