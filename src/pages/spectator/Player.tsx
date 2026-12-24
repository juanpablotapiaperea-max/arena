// Ficha de jugador: quién es, qué ha hecho, qué ha ganado y cómo viene jugando.
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Award, Crown, Star, Trophy } from 'lucide-react';
import { db } from '@/lib/supabase';
import { useTeams } from '@/lib/hooks';
import { textOn } from '@/lib/theme';
import { Crest } from '@/components/Crest';
import { EmptyState } from '@/components/game';
import { Spinner, cn } from '@/components/ui';

interface Profile {
  player: { id: string; first_name: string; last_name: string; number: number; pos: 'G' | 'D' | 'F'; age: number; team_id: string | null; retired: boolean } | null;
  career: { gp: number; goals: number; assists: number; mvps: number; hat_tricks: number; gwg: number; goalie_gp: number; wins: number; shutouts: number; saves: number; goals_against: number; value: number };
  seasons: { season: number; comp: string; team_id: string; gp: number; goals: number; assists: number; mvps: number; goalie_gp: number; wins: number; shutouts: number; saves: number; goals_against: number; champion: boolean }[];
  titles: string[];
  awards: { kind: string; label: string }[];
  recent: { match_id: string; date: string; home: string; away: string; hs: number; as: number; side: 'home' | 'away'; goals: number; assists: number; mvp: boolean; saves: number; goalie: boolean }[];
}

const POS = { G: 'Portero', D: 'Defensa', F: 'Delantero' } as const;

export function PlayerPage() {
  const { id } = useParams();
  const reduce = useReducedMotion();
  const { byId } = useTeams();
  const q = useQuery({
    queryKey: ['player-profile', id],
    queryFn: async () => {
      const r = await db().rpc('player_profile', { p_player: id });
      if (r.error) throw new Error(r.error.message);
      return r.data as Profile;
    },
  });
  if (q.isLoading) return <Spinner />;
  const d = q.data;
  if (!d?.player) return <EmptyState title="Jugador no encontrado" />;
  const p = d.player;
  const team = p.team_id ? byId.get(p.team_id) : undefined;
  const c = team?.primary_color ?? '#334155';
  const goalie = p.pos === 'G';
  const k = d.career;
  const svp = k.saves + k.goals_against > 0 ? (k.saves / (k.saves + k.goals_against)) * 100 : 0;
  const big: [string, string | number][] = goalie
    ? [
        ['Partidos', k.goalie_gp],
        ['Victorias', k.wins],
        ['En cero', k.shutouts],
        ['% atajadas', svp ? svp.toFixed(1) : '—'],
      ]
    : [
        ['Partidos', k.gp],
        ['Goles', k.goals],
        ['Asistencias', k.assists],
        ['Puntos', k.goals + k.assists],
        ['MVP', k.mvps],
        ['Pts / PJ', k.gp ? ((k.goals + k.assists) / k.gp).toFixed(2) : '—'],
      ];
  const form = d.recent.slice(0, 10).reverse();

  return (
    <div className="space-y-5">
      <button onClick={() => history.back()} className="focus-ring inline-flex items-center gap-1 rounded text-sm text-muted hover:text-fg">
        <ArrowLeft size={16} aria-hidden /> Volver
      </button>

      {/* Tarjeta principal */}
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[2rem] border border-white/10 p-6 sm:p-8"
        style={{ background: `radial-gradient(ellipse at 85% 0%, ${team?.secondary_color ?? c}55, transparent 55%), linear-gradient(135deg, ${c}, #0a0a10 75%)`, color: '#fff' }}
      >
        <div className="pointer-events-none absolute -right-6 -top-10 select-none font-display text-[12rem] font-extrabold leading-none text-white/10 sm:text-[16rem]" aria-hidden>
          {p.number}
        </div>
        <div className="relative flex flex-wrap items-end gap-5">
          {team && (
            <Link to={`/equipos/${team.key}`} className="rounded-3xl bg-black/25 p-3">
              <Crest team={team} size={96} />
            </Link>
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-[0.3em] text-white/70">
              {POS[p.pos]} · #{p.number} · {p.retired ? 'Retirado' : `${p.age} años`}
            </div>
            <h1 className="font-display text-5xl font-extrabold uppercase leading-[0.9] sm:text-7xl">
              {p.first_name}
              <br />
              {p.last_name}
            </h1>
            {team && (
              <span className="mt-2 inline-block rounded-lg px-2 py-0.5 text-sm font-bold" style={{ background: team.secondary_color, color: textOn(team.secondary_color) }}>
                {team.name}
              </span>
            )}
          </div>
        </div>
        <div className="relative mt-6 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {big.map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-black/30 px-3 py-2 text-center backdrop-blur">
              <div className="font-display text-3xl font-extrabold tabular">{v}</div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70">{l}</div>
            </div>
          ))}
        </div>
      </motion.section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          {/* Racha */}
          {form.length > 0 && (
            <section className="card p-4">
              <h2 className="mb-3 font-display text-2xl font-bold uppercase">Últimos partidos</h2>
              <div className="flex items-end gap-1.5" aria-label="Puntos por partido">
                {form.map((r) => {
                  const pts = r.goals + r.assists;
                  return (
                    <div key={r.match_id} className="flex flex-1 flex-col items-center gap-1" title={`${pts} puntos`}>
                      <div className="flex w-full items-end justify-center" style={{ height: 70 }}>
                        <motion.div initial={reduce ? false : { height: 0 }} animate={{ height: `${Math.max(6, Math.min(100, pts * 28))}%` }} className="w-full max-w-8 rounded-t-lg" style={{ background: r.mvp ? '#facc15' : c }} />
                      </div>
                      <span className="text-[10px] font-semibold tabular text-muted">{goalie ? r.saves : pts}</span>
                    </div>
                  );
                })}
              </div>
              <ul className="mt-4 divide-y divide-line">
                {d.recent.map((r) => {
                  const opp = byId.get(r.side === 'home' ? r.away : r.home);
                  const mine = r.side === 'home' ? r.hs : r.as;
                  const theirs = r.side === 'home' ? r.as : r.hs;
                  return (
                    <li key={r.match_id} className="flex items-center gap-3 py-2 text-sm">
                      <span className={cn('w-6 rounded text-center text-xs font-bold', mine > theirs ? 'bg-win/20 text-win' : 'bg-loss/20 text-loss')}>{mine > theirs ? 'G' : 'P'}</span>
                      {opp && <Crest team={opp} size={22} />}
                      <span className="min-w-0 flex-1 truncate">
                        {r.side === 'home' ? 'vs' : 'en'} {opp?.name}
                      </span>
                      <span className="font-display text-lg tabular">
                        {mine}–{theirs}
                      </span>
                      <span className="w-24 text-right text-xs text-muted">
                        {goalie ? `${r.saves} atajadas` : `${r.goals} G · ${r.assists} A`}
                        {r.mvp && <Star size={12} className="ml-1 inline text-yellow-300" fill="currentColor" aria-label="MVP" />}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Por temporada y competición */}
          <section className="card overflow-x-auto p-4">
            <h2 className="mb-3 font-display text-2xl font-bold uppercase">Trayectoria</h2>
            {d.seasons.length === 0 ? (
              <p className="text-sm text-muted">Todavía no ha jugado en ARENA.</p>
            ) : (
              <table className="w-full text-sm tabular">
                <thead className="text-left text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="py-1 pr-2">Temp.</th>
                    <th className="py-1 pr-2">Competición</th>
                    <th className="py-1 pr-2">Equipo</th>
                    <th className="py-1 text-right">PJ</th>
                    {goalie ? (
                      <>
                        <th className="py-1 text-right">V</th>
                        <th className="py-1 text-right">EC</th>
                      </>
                    ) : (
                      <>
                        <th className="py-1 text-right">G</th>
                        <th className="py-1 text-right">A</th>
                        <th className="py-1 text-right">Pts</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {d.seasons.map((s, i) => {
                    const t = byId.get(s.team_id);
                    return (
                      <tr key={i} className="border-t border-line/60">
                        <td className="py-1.5 pr-2 text-muted">T{s.season}</td>
                        <td className="py-1.5 pr-2 font-medium">
                          {s.comp} {s.champion && <Trophy size={12} className="ml-0.5 inline text-yellow-300" aria-label="Campeón" />}
                        </td>
                        <td className="py-1.5 pr-2">
                          <span className="flex items-center gap-1.5">
                            {t && <Crest team={t} size={18} />}
                            <span className="truncate">{t?.short_name}</span>
                          </span>
                        </td>
                        <td className="py-1.5 text-right">{goalie ? s.goalie_gp : s.gp}</td>
                        {goalie ? (
                          <>
                            <td className="py-1.5 text-right">{s.wins}</td>
                            <td className="py-1.5 text-right">{s.shutouts}</td>
                          </>
                        ) : (
                          <>
                            <td className="py-1.5 text-right">{s.goals}</td>
                            <td className="py-1.5 text-right">{s.assists}</td>
                            <td className="py-1.5 text-right font-semibold">{s.goals + s.assists}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="mb-2 flex items-center gap-2 font-display text-xl font-bold uppercase">
              <Award size={18} className="text-purple-300" aria-hidden /> Premios
            </h2>
            {d.awards.length ? (
              <ul className="space-y-1.5">
                {d.awards.map((a, i) => (
                  <li key={i} className={cn('flex items-center gap-2 rounded-xl px-3 py-2 text-sm', a.kind === 'balon_oro' ? 'border border-yellow-400/50 bg-yellow-400/10 font-semibold text-yellow-100' : 'bg-surface-2')}>
                    {a.kind === 'balon_oro' ? <Crown size={16} className="text-yellow-300" aria-hidden /> : <Star size={14} className="text-purple-300" aria-hidden />}
                    {a.label}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Sin premios individuales todavía.</p>
            )}
          </section>
          <section className="card p-4">
            <h2 className="mb-2 flex items-center gap-2 font-display text-xl font-bold uppercase">
              <Trophy size={18} className="text-yellow-300" aria-hidden /> Títulos
            </h2>
            {d.titles.length ? (
              <div className="flex flex-wrap gap-1.5">
                {d.titles.map((t, i) => (
                  <span key={i} className="rounded-full border border-yellow-400/50 bg-yellow-400/10 px-2.5 py-1 text-xs font-medium text-yellow-100">
                    🏆 {t}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">Aún sin títulos.</p>
            )}
          </section>
          {!goalie && (
            <section className="card p-4 text-sm">
              <div className="flex justify-between py-1">
                <span className="text-muted">Hat-tricks</span>
                <b>{k.hat_tricks}</b>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted">Goles del triunfo</span>
                <b>{k.gwg}</b>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted">Valor histórico</span>
                <b>{Math.round(k.value)}</b>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
