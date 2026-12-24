import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { buildLineup, DEFAULT_ENGINE_SETTINGS, type EnginePlayer } from '@shared/engine';
import { STYLE_LABELS } from '@shared/engine/settings';
import { useHistoricalRanking, usePlayers, useTeams } from '@/lib/hooks';
import { POSITION_SHORT, type Player } from '@/lib/types';
import { textOn } from '@/lib/theme';
import { Crest } from '@/components/Crest';
import { Badge, ErrorBox, RatingBar, SectionTitle, Spinner, Stat, cn, money } from '@/components/ui';
import { useQuery } from '@tanstack/react-query';
import { DEMO_MODE, db } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { StadiumView, type StadiumData } from '@/components/Stadium';
import { TeamHallOfFame } from '@/components/HallOfFame';
import { TeamStatusTags } from '@/components/TeamStatus';

export function TeamDetailPage() {
  const { key } = useParams();
  const { teams, isLoading, error } = useTeams();
  const team = teams.find((t) => t.key === key);
  const players = usePlayers(team?.id);
  const ranking = useHistoricalRanking();
  const { profile } = useAuth();
  const stadiumsOn = useQuery({ queryKey: ['setting', 'stadiums_enabled'], enabled: !DEMO_MODE, queryFn: async () => !!(await db().from('settings').select('value').eq('key', 'stadiums_enabled').maybeSingle()).data?.value });
  const stadium = useQuery({
    queryKey: ['stadium', team?.id],
    enabled: !DEMO_MODE && !!team && (!!stadiumsOn.data || profile?.role === 'admin'),
    queryFn: async () => (await db().from('stadiums').select('*').eq('team_id', team!.id).maybeSingle()).data as StadiumData | null,
  });

  const lineup = useMemo(() => {
    if (!players.data) return null;
    const engine: EnginePlayer[] = players.data.map((p) => ({
      id: p.id,
      name: `${p.first_name} ${p.last_name}`,
      number: p.number,
      position: p.position,
      rating: p.rating,
      form: p.form,
      morale: p.morale,
      injuryDays: p.injury_days,
    }));
    return buildLineup(engine, DEFAULT_ENGINE_SETTINGS);
  }, [players.data]);

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!team) return <ErrorBox error="Equipo no encontrado" />;

  const rank = (ranking.data ?? []).slice().sort((a, b) => b.points - a.points || b.titles - a.titles);
  const pos = rank.findIndex((r) => r.team_id === team.id) + 1;
  const entry = rank.find((r) => r.team_id === team.id);
  const byId = new Map((players.data ?? []).map((p) => [p.id, p]));
  const fg = textOn(team.primary_color);

  return (
    <div className="space-y-6">
      <Link to="/equipos" className="focus-ring inline-flex items-center gap-1 rounded text-sm text-muted hover:text-fg">
        <ArrowLeft size={16} /> Equipos
      </Link>

      <section
        className="relative overflow-hidden rounded-3xl p-5 sm:p-8"
        style={{ background: `linear-gradient(135deg, ${team.primary_color}, ${team.primary_color}cc 55%, ${team.secondary_color})`, color: fg }}
      >
        <div className="flex items-center gap-4 sm:gap-6">
          <Crest team={team} size={88} />
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-widest opacity-80">
              {team.division === 1 ? 'Primera División' : 'Segunda División'}
            </div>
            <h1 className="font-display text-4xl font-extrabold uppercase leading-none sm:text-6xl">{team.name}</h1>
            <div className="mt-2 text-sm opacity-90">Estilo: {STYLE_LABELS[team.play_style as keyof typeof STYLE_LABELS] ?? team.play_style}</div>
            <div className="mt-2">
              <TeamStatusTags teamId={team.id} />
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Ataque" value={Number(team.attack).toFixed(1)} />
        <Stat label="Defensa" value={Number(team.defense).toFixed(1)} />
        <Stat label="Portería" value={Number(team.goalie).toFixed(1)} />
        <Stat label="Ranking histórico" value={pos ? `#${pos}` : '—'} />
        <Stat label="Títulos" value={entry?.titles ?? 0} />
        <Stat label="Subcampeonatos" value={entry?.runners_up ?? 0} />
        <Stat label="Puntos de ranking" value={Math.round(entry?.points ?? 0).toLocaleString('es-MX')} />
        <Stat label="Plantilla" value={players.data?.length ?? '—'} />
      </div>

      <TeamHallOfFame team={team} />

      {stadium.data && (
        <section>
          <SectionTitle right={!stadiumsOn.data ? <Badge>Vista previa (estadios apagados)</Badge> : undefined}>Estadio</SectionTitle>
          <StadiumView s={stadium.data} team={team} />
        </section>
      )}

      <SeasonStats teamId={team.id} />

      {players.isLoading ? (
        <Spinner />
      ) : lineup ? (
        <section>
          <SectionTitle>Alineación titular</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="card p-3">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Portería</h3>
              <PlayerRow p={byId.get(lineup.goalie.id)} />
              {lineup.backupGoalie && <PlayerRow p={byId.get(lineup.backupGoalie.id)} sub />}
            </div>
            <div className="card p-3">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Parejas de defensa</h3>
              {lineup.pairs.map((pair, i) => (
                <div key={i} className="mb-2">
                  <div className="text-[11px] text-muted">Pareja {i + 1}</div>
                  {pair.map((p) => (
                    <PlayerRow key={p.id} p={byId.get(p.id)} />
                  ))}
                </div>
              ))}
            </div>
            <div className="card p-3">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Líneas de ataque</h3>
              {lineup.lines.map((line, i) => (
                <div key={i} className="mb-2">
                  <div className="text-[11px] text-muted">Línea {i + 1}</div>
                  {line.map((p) => (
                    <PlayerRow key={p.id} p={byId.get(p.id)} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          {(() => {
            // Quien no está en la alineación: lesionados y reserva.
            const inLineup = new Set([lineup.goalie.id, lineup.backupGoalie?.id, ...lineup.pairs.flat().map((x) => x.id), ...lineup.lines.flat().map((x) => x.id)]);
            const out = (players.data ?? []).filter((p) => !inLineup.has(p.id)).sort((a, b) => b.injury_days - a.injury_days || b.rating - a.rating);
            if (!out.length) return null;
            return (
              <div className="card mt-3 p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Fuera de la alineación</h3>
                <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                  {out.map((p) => (
                    <PlayerRow key={p.id} p={p} reserve={p.injury_days <= 0} />
                  ))}
                </div>
              </div>
            );
          })()}
        </section>
      ) : null}
    </div>
  );
}

function PlayerRow({ p, sub = false, reserve = false }: { p?: Player; sub?: boolean; reserve?: boolean }) {
  if (!p) return null;
  return (
    <div className="flex items-center gap-2 py-1">
      <span className="w-7 text-right font-display text-lg font-bold text-muted tabular">{p.number}</span>
      <div className="min-w-0 flex-1">
        <Link to={`/jugadores/${p.id}`} className="block truncate text-sm font-medium hover:underline">
          {p.first_name} {p.last_name}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
          <span>{POSITION_SHORT[p.position]}</span>
          <span>{p.age} años</span>
          <span>{money(p.salary)}</span>
          {sub && <span className="rounded bg-surface-2 px-1.5 py-px font-semibold uppercase text-fg">Suplente</span>}
          {reserve && <span className="rounded bg-surface-2 px-1.5 py-px font-semibold uppercase text-fg">Reserva</span>}
          {p.injury_days > 0 && (
            <span className="rounded bg-loss/20 px-1.5 py-px font-semibold uppercase text-loss">
              Lesionado · {p.injury_days} {p.injury_days === 1 ? 'partido' : 'partidos'}
            </span>
          )}
        </div>
      </div>
      <div className="w-16">
        <div className="text-right font-display text-lg font-bold tabular">{p.rating}</div>
        <RatingBar value={p.rating} />
      </div>
    </div>
  );
}

interface SeasonRow {
  player_id: string;
  edition_id: string;
  gp: number;
  goals: number;
  assists: number;
  plus_minus: number;
  mvps: number;
  shots: number;
  pim: number;
  goalie_gp: number;
  wins: number;
  shutouts: number;
  saves: number;
  goals_against: number;
}

/** Estadísticas de los jugadores del equipo en la temporada en curso, por competición o todas juntas. */
function SeasonStats({ teamId }: { teamId: string }) {
  const [comp, setComp] = useState<string>('all');
  const [sort, setSort] = useState<'pts' | 'goals' | 'assists' | 'gp' | 'pm'>('pts');
  const data = useQuery({
    queryKey: ['team-season-stats', teamId],
    enabled: !DEMO_MODE,
    queryFn: async () => {
      const season = (await db().from('seasons').select('id,number').eq('status', 'active').single()).data as { id: string; number: number } | null;
      if (!season) return null;
      const eds = ((await db().from('editions').select('id,name').eq('season_id', season.id)).data ?? []) as { id: string; name: string }[];
      if (!eds.length) return { season, eds, rows: [] as SeasonRow[], names: new Map<string, { name: string; number: number; position: string }>() };
      const rows = ((await db()
        .from('player_edition_stats')
        .select('player_id,edition_id,gp,goals,assists,plus_minus,mvps,shots,pim,goalie_gp,wins,shutouts,saves,goals_against')
        .eq('team_id', teamId)
        .in('edition_id', eds.map((e) => e.id))).data ?? []) as SeasonRow[];
      const ids = [...new Set(rows.map((r) => r.player_id))];
      const ps = ids.length ? (((await db().from('players').select('id,first_name,last_name,number,position').in('id', ids)).data ?? []) as { id: string; first_name: string; last_name: string; number: number; position: string }[]) : [];
      const names = new Map(ps.map((p) => [p.id, { name: `${p.first_name} ${p.last_name}`, number: p.number, position: p.position }]));
      return { season, eds: eds.filter((e) => rows.some((r) => r.edition_id === e.id)), rows, names };
    },
    refetchInterval: 30_000,
  });
  const d = data.data;
  const agg = useMemo(() => {
    const m = new Map<string, SeasonRow>();
    for (const r of d?.rows ?? []) {
      if (comp !== 'all' && r.edition_id !== comp) continue;
      const x = m.get(r.player_id) ?? { ...r, gp: 0, goals: 0, assists: 0, plus_minus: 0, mvps: 0, shots: 0, pim: 0, goalie_gp: 0, wins: 0, shutouts: 0, saves: 0, goals_against: 0 };
      for (const k of ['gp', 'goals', 'assists', 'plus_minus', 'mvps', 'shots', 'pim', 'goalie_gp', 'wins', 'shutouts', 'saves', 'goals_against'] as const) x[k] += r[k];
      m.set(r.player_id, x);
    }
    return [...m.values()];
  }, [d, comp]);
  if (data.isLoading || !d) return null;
  if (!d.rows.length) return null;
  const goalies = agg.filter((r) => d.names.get(r.player_id)?.position === 'G' && r.goalie_gp > 0);
  const key = (r: SeasonRow) => (sort === 'pts' ? r.goals + r.assists : sort === 'pm' ? r.plus_minus : r[sort]);
  const skaters = agg.filter((r) => !goalies.includes(r)).sort((a, b) => key(b) - key(a) || b.goals - a.goals);
  const th = 'px-2 py-2 text-right font-semibold';
  const sortBtn = (k: typeof sort, label: string) => (
    <th className={th}>
      <button onClick={() => setSort(k)} className={cn('focus-ring rounded uppercase', sort === k ? 'text-primary' : '')}>
        {label}
      </button>
    </th>
  );
  return (
    <section>
      <SectionTitle>Estadísticas · Temporada {d.season.number}</SectionTitle>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[{ id: 'all', name: 'Todas' }, ...d.eds].map((e) => (
          <button key={e.id} onClick={() => setComp(e.id)} aria-pressed={comp === e.id} className={cn('focus-ring min-h-9 rounded-full border px-3 text-xs font-semibold', comp === e.id ? 'border-primary bg-primary/15 text-fg' : 'border-line text-muted hover:text-fg')}>
            {e.name.split(' · ')[0]}
          </button>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm tabular">
          <thead className="text-[11px] uppercase tracking-wider text-muted">
            <tr className="border-b border-line">
              <th className="px-3 py-2 text-left font-semibold">Jugador</th>
              {sortBtn('gp', 'PJ')}
              {sortBtn('goals', 'G')}
              {sortBtn('assists', 'A')}
              {sortBtn('pts', 'Pts')}
              {sortBtn('pm', '+/-')}
              <th className={th}>MVP</th>
              <th className={th}>Tiros</th>
            </tr>
          </thead>
          <tbody>
            {skaters.map((r, i) => {
              const n = d.names.get(r.player_id);
              return (
                <tr key={r.player_id} className="border-b border-line/50 last:border-0">
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className={cn('w-5 text-right font-display font-bold', i < 3 ? 'text-yellow-300' : 'text-muted')}>{i + 1}</span>
                      <Link to={`/jugadores/${r.player_id}`} className="truncate font-medium hover:underline">
                        {n?.name ?? 'Jugador'}
                      </Link>
                      <span className="text-[11px] text-muted">{n ? POSITION_SHORT[n.position as keyof typeof POSITION_SHORT] : ''}</span>
                    </span>
                  </td>
                  <td className="px-2 py-2 text-right">{r.gp}</td>
                  <td className="px-2 py-2 text-right">{r.goals}</td>
                  <td className="px-2 py-2 text-right">{r.assists}</td>
                  <td className="px-2 py-2 text-right font-bold">{r.goals + r.assists}</td>
                  <td className={cn('px-2 py-2 text-right', r.plus_minus > 0 ? 'text-win' : r.plus_minus < 0 ? 'text-loss' : '')}>{r.plus_minus > 0 ? `+${r.plus_minus}` : r.plus_minus}</td>
                  <td className="px-2 py-2 text-right">{r.mvps}</td>
                  <td className="px-2 py-2 text-right text-muted">{r.shots}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {goalies.length > 0 && (
        <div className="card mt-3 overflow-x-auto">
          <table className="w-full text-sm tabular">
            <thead className="text-[11px] uppercase tracking-wider text-muted">
              <tr className="border-b border-line">
                <th className="px-3 py-2 text-left font-semibold">Portero</th>
                <th className={th}>PJ</th>
                <th className={th}>Victorias</th>
                <th className={th}>En cero</th>
                <th className={th}>Atajadas</th>
                <th className={th}>% Ataj.</th>
                <th className={th}>GC/PJ</th>
              </tr>
            </thead>
            <tbody>
              {goalies
                .sort((a, b) => b.goalie_gp - a.goalie_gp)
                .map((r) => {
                  const n = d.names.get(r.player_id);
                  const sv = r.saves + r.goals_against > 0 ? (r.saves / (r.saves + r.goals_against)) * 100 : 0;
                  return (
                    <tr key={r.player_id} className="border-b border-line/50 last:border-0">
                      <td className="px-3 py-2">
                        <Link to={`/jugadores/${r.player_id}`} className="font-medium hover:underline">
                          {n?.name ?? 'Portero'}
                        </Link>
                      </td>
                      <td className="px-2 py-2 text-right">{r.goalie_gp}</td>
                      <td className="px-2 py-2 text-right">{r.wins}</td>
                      <td className="px-2 py-2 text-right">{r.shutouts}</td>
                      <td className="px-2 py-2 text-right">{r.saves}</td>
                      <td className="px-2 py-2 text-right font-bold">{sv ? sv.toFixed(1) : '—'}</td>
                      <td className="px-2 py-2 text-right">{r.goalie_gp ? (r.goals_against / r.goalie_gp).toFixed(2) : '—'}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
