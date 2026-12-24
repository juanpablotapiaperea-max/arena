// Modo director: eliges el torneo, ves su calendario y decides qué se juega —un
// partido, una jornada o varias— viendo caer los resultados uno a uno. Los
// destacados quedan como eventos en vivo pendientes; los grandes, en modo experiencia.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Clapperboard, FastForward, Pause, Play, Radio, Sparkles, Star, Trophy, Zap } from 'lucide-react';
import { db } from '@/lib/supabase';
import { engine, getEditions, getMatches, getStandings, type Edition, type Match } from '@/lib/engine';
import { useCompetitions, useTeams } from '@/lib/hooks';
import type { Team } from '@/lib/types';
import { Crest } from '@/components/Crest';
import { StandingsTable } from '@/components/game';
import { Button, ErrorBox, Spinner, cn } from '@/components/ui';

interface StepResult {
  played: { id: string; unit: number; home: string; away: string; hs: number; as: number; ot: boolean }[];
  featured: string[];
  unit: number | null;
  done: boolean;
  blocked: null | 'lives' | 'nothing';
}

type DMatch = Match & { experience?: boolean };
type Speed = 'drama' | 'normal' | 'fast';
const SPEED: Record<Speed, { label: string; perResult: number; batch: number }> = {
  drama: { label: 'Con drama', perResult: 1800, batch: 2 },
  normal: { label: 'Normal', perResult: 600, batch: 4 },
  fast: { label: 'Rápido', perResult: 40, batch: 14 },
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useSeason() {
  return useQuery({
    queryKey: ['active-season'],
    queryFn: async () => (await db().from('seasons').select('id,number').eq('status', 'active').single()).data as { id: string; number: number },
  });
}

export function Director() {
  const season = useSeason();
  const editions = useQuery({ queryKey: ['editions'], queryFn: getEditions });
  const comps = useCompetitions();
  const qc = useQueryClient();
  const seasonEds = useMemo(() => (editions.data ?? []).filter((e) => e.season_id === season.data?.id), [editions.data, season.data]);
  const [selected, setSelected] = useState<string | null>(null);
  const current = seasonEds.find((e) => e.id === selected) ?? seasonEds.find((e) => e.status !== 'finished') ?? seasonEds[0];
  const [startBusy, setStartBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const notStarted = (comps.data ?? []).filter((c) => !seasonEds.some((e) => e.competition_id === c.id));

  const start = async (key: string) => {
    setStartBusy(key);
    setError(null);
    try {
      const e = await engine<Edition>('season.createEdition', { competitionKey: key });
      await qc.invalidateQueries({ queryKey: ['editions'] });
      setSelected(e.id);
    } catch (err) {
      setError(err);
    } finally {
      setStartBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <header className="relative overflow-hidden rounded-3xl p-6" style={{ background: 'radial-gradient(ellipse at 10% 0%, rgb(var(--team-primary) / 0.35), transparent 60%), linear-gradient(135deg, rgb(var(--surface-2)), rgb(var(--bg)))' }}>
        <div className="text-xs font-bold uppercase tracking-[0.3em] text-muted">Temporada {season.data?.number ?? '…'}</div>
        <h1 className="font-display text-4xl font-extrabold uppercase leading-none sm:text-5xl">Modo director</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Tú decides qué se juega. Elige el torneo y juega un partido, una jornada o varias: los resultados van saliendo uno a uno. Los partidos destacados se apartan como eventos en vivo y las semifinales y finales se viven en modo experiencia.
        </p>
      </header>

      {error ? <ErrorBox error={error} /> : null}

      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-muted">Torneos de la temporada</h2>
        {editions.isLoading ? (
          <Spinner />
        ) : (
          <div className="flex flex-wrap gap-2">
            {seasonEds.map((e) => (
              <EditionChip key={e.id} e={e} active={current?.id === e.id} onClick={() => setSelected(e.id)} />
            ))}
            {notStarted.length > 0 && (
              <details className="relative">
                <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl border border-dashed border-line px-4 text-sm font-semibold text-muted hover:text-fg">
                  <Play size={15} aria-hidden /> Arrancar un torneo
                </summary>
                <div className="absolute z-20 mt-2 w-72 space-y-1 rounded-2xl border border-line bg-surface p-2 shadow-xl">
                  {notStarted.map((c) =>
                    c.participant_rule?.type === 'invite' ? (
                      <Link key={c.id} to="/admin/competiciones" className="block rounded-xl px-3 py-2 text-sm hover:bg-surface-2">
                        {c.name} <span className="text-xs text-muted">· elegir invitados</span>
                      </Link>
                    ) : (
                      <button key={c.id} disabled={!!startBusy} onClick={() => start(c.key)} className="focus-ring block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-surface-2">
                        {startBusy === c.key ? 'Creando…' : c.name}
                      </button>
                    ),
                  )}
                </div>
              </details>
            )}
          </div>
        )}
        {!editions.isLoading && !seasonEds.length && <p className="text-sm text-muted">Aún no hay torneos esta temporada. Arranca el primero (por ejemplo Primera y Segunda División).</p>}
      </section>

      <PendingLives editionIds={seasonEds.map((e) => e.id)} />

      {current && <EditionDirector key={current.id} edition={current} />}
    </div>
  );
}

function EditionChip({ e, active, onClick }: { e: Edition; active: boolean; onClick: () => void }) {
  const progress = useQuery({
    queryKey: ['ed-progress', e.id],
    queryFn: async () => {
      const [{ count: total }, { count: done }] = await Promise.all([
        db().from('matches').select('id', { count: 'exact', head: true }).eq('edition_id', e.id),
        db().from('matches').select('id', { count: 'exact', head: true }).eq('edition_id', e.id).eq('status', 'finished'),
      ]);
      return { total: total ?? 0, done: done ?? 0 };
    },
    refetchInterval: 20_000,
  });
  const p = progress.data;
  return (
    <button onClick={onClick} aria-pressed={active} className={cn('focus-ring min-h-11 min-w-44 rounded-2xl border px-4 py-2 text-left transition', active ? 'border-primary bg-primary/15' : 'border-line bg-surface hover:bg-surface-2')}>
      <div className="flex items-center gap-2 text-sm font-semibold">
        {e.status === 'finished' ? <Trophy size={14} className="text-yellow-300" aria-hidden /> : null}
        {e.name.split(' · ')[0]}
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-primary" style={{ width: `${p && p.total ? (p.done / p.total) * 100 : 0}%` }} />
      </div>
      <div className="mt-0.5 text-[10px] text-muted">{e.status === 'finished' ? 'Terminado' : e.status === 'playoffs' ? 'Eliminatorias' : 'En curso'} · {p ? `${p.done}/${p.total}` : '…'}</div>
    </button>
  );
}

/** Eventos en vivo: los destacados pendientes de toda la temporada y los que se están jugando. */
function PendingLives({ editionIds }: { editionIds: string[] }) {
  const { byId } = useTeams();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const list = useQuery({
    queryKey: ['director-lives', editionIds.join(',')],
    enabled: editionIds.length > 0,
    queryFn: async () =>
      ((await db().from('matches').select('*').in('edition_id', editionIds).eq('is_main_event', true).in('status', ['scheduled', 'live']).order('unit_index').order('bracket_slot').limit(60)).data ?? []) as DMatch[],
    refetchInterval: 8000,
  });
  const live = (list.data ?? []).filter((m) => m.status === 'live');
  const pending = (list.data ?? []).filter((m) => m.status === 'scheduled');
  if (!live.length && !pending.length) return null;

  const go = async (m: DMatch, experience: boolean) => {
    setBusy(m.id);
    setError(null);
    try {
      await engine('director.live', { matchId: m.id, experience });
      await qc.invalidateQueries({ queryKey: ['director-lives'] });
      await qc.invalidateQueries({ queryKey: ['matches', m.edition_id] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card space-y-3 p-4">
      <h2 className="flex items-center gap-2 font-display text-2xl font-bold uppercase">
        <Radio size={20} className="text-live" aria-hidden /> Eventos en vivo
      </h2>
      {error ? <ErrorBox error={error} /> : null}
      {live.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2">
          {live.map((m) => (
            <li key={m.id} className="flex items-center gap-3 rounded-2xl border border-live/40 bg-live/10 p-3">
              <span className="h-2 w-2 animate-pulse rounded-full bg-live" aria-hidden />
              <Pair home={byId.get(m.home_team_id)} away={byId.get(m.away_team_id)} />
              <Link to={`/en-vivo/${m.id}`} className="ml-auto rounded-xl bg-live px-3 py-1.5 text-xs font-bold text-white">
                Ver
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2">
          {pending.map((m) => (
            <li key={m.id} className="rounded-2xl border border-line bg-surface-2/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted">
                <span className="truncate">{m.event_name ?? 'Partido destacado'}</span>
                {m.experience ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-yellow-400/15 px-2 py-0.5 font-semibold text-yellow-200">
                    <Clapperboard size={12} aria-hidden /> Experiencia
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Pair home={byId.get(m.home_team_id)} away={byId.get(m.away_team_id)} />
                <div className="ml-auto flex gap-1.5">
                  <Button size="sm" disabled={!!busy} onClick={() => go(m, false)}>
                    <Radio size={14} aria-hidden /> En vivo
                  </Button>
                  <Button size="sm" variant="outline" disabled={!!busy} onClick={() => go(m, true)} title="Con intro, celebraciones y ceremonia">
                    <Clapperboard size={14} aria-hidden /> Experiencia
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Pair({ home, away, hs, as }: { home?: Team; away?: Team; hs?: number | null; as?: number | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
      {home && <Crest team={home} size={26} />}
      <span className="truncate">{home?.short_name ?? home?.name ?? '—'}</span>
      <span className="font-display text-lg tabular text-muted">{hs != null && as != null ? `${hs}–${as}` : 'vs'}</span>
      <span className="truncate">{away?.short_name ?? away?.name ?? '—'}</span>
      {away && <Crest team={away} size={26} />}
    </span>
  );
}

function EditionDirector({ edition }: { edition: Edition }) {
  const reduce = useReducedMotion();
  const { byId } = useTeams();
  const qc = useQueryClient();
  const matches = useQuery({ queryKey: ['matches', edition.id], queryFn: () => getMatches(edition.id) as Promise<DMatch[]>, refetchInterval: 15_000 });
  const standings = useQuery({ queryKey: ['standings', edition.id], queryFn: () => getStandings(edition.id) });
  const units = edition.state.units ?? [];
  const byUnit = useMemo(() => {
    const m = new Map<number, DMatch[]>();
    for (const x of matches.data ?? []) {
      if (!m.has(x.unit_index)) m.set(x.unit_index, []);
      m.get(x.unit_index)!.push(x);
    }
    return m;
  }, [matches.data]);
  const nextUnit = units.find((u) => (byUnit.get(u.index) ?? []).some((m) => m.status !== 'finished') || !byUnit.has(u.index))?.index ?? null;
  const [toUnit, setToUnit] = useState<number | null>(null);
  const target = toUnit ?? nextUnit;
  const [speed, setSpeed] = useState<Speed>('normal');
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const [feed, setFeed] = useState<StepResult['played']>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [openUnit, setOpenUnit] = useState<number | null>(null);
  useEffect(() => setOpenUnit(nextUnit), [nextUnit]);

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['matches', edition.id] }),
      qc.invalidateQueries({ queryKey: ['standings', edition.id] }),
      qc.invalidateQueries({ queryKey: ['director-lives'] }),
      qc.invalidateQueries({ queryKey: ['ed-progress', edition.id] }),
      qc.invalidateQueries({ queryKey: ['editions'] }),
    ]);
  };

  const run = async (upTo: number, matchIds?: string[]) => {
    setRunning(true);
    stop.current = false;
    setError(null);
    setNote(null);
    const sp = SPEED[speed];
    try {
      for (let guard = 0; guard < 400 && !stop.current; guard++) {
        const r = await engine<StepResult>('director.step', { editionId: edition.id, toUnit: upTo, limit: matchIds ? 14 : sp.batch, matchIds });
        for (const p of r.played) {
          if (stop.current) break;
          setFeed((f) => [p, ...f].slice(0, 40));
          await sleep(sp.perResult);
        }
        if (matchIds) break;
        if (!r.played.length) {
          setNote(
            r.done
              ? 'Listo: no queda nada por jugar hasta ahí.'
              : r.blocked === 'lives'
                ? 'Faltan los eventos en vivo de esta jornada o ronda para seguir. Lánzalos arriba.'
                : 'No hay más partidos por jugar.',
          );
          break;
        }
        await refresh();
      }
    } catch (err) {
      setError(err);
    } finally {
      setRunning(false);
      await refresh();
    }
  };

  const flag = async (m: DMatch, patch: { featured?: boolean; experience?: boolean }) => {
    try {
      await engine('director.flag', { matchId: m.id, ...patch });
      await refresh();
    } catch (err) {
      setError(err);
    }
  };
  const live = async (m: DMatch, experience: boolean) => {
    try {
      await engine('director.live', { matchId: m.id, experience });
      await refresh();
    } catch (err) {
      setError(err);
    }
  };

  const groups = edition.config.format === 'groups_knockout';
  const zones = { top: Number(edition.config.playoffTeams ?? 0) || undefined, bottom: Number(edition.config.relegated ?? 0) || undefined, promote: Number(edition.config.promoted ?? 0) || undefined };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        {/* Controles */}
        <section className="card space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-display text-3xl font-extrabold uppercase leading-none">{edition.name.split(' · ')[0]}</h2>
            <div className="flex gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Velocidad">
              {(Object.keys(SPEED) as Speed[]).map((k) => (
                <button key={k} role="radio" aria-checked={speed === k} onClick={() => setSpeed(k)} className={cn('focus-ring rounded-lg px-2.5 py-1 text-xs font-semibold', speed === k ? 'bg-primary text-bg' : 'text-muted')}>
                  {SPEED[k].label}
                </button>
              ))}
            </div>
          </div>
          {edition.status === 'finished' ? (
            <p className="text-sm text-yellow-200">🏆 Torneo terminado.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {running ? (
                <Button onClick={() => (stop.current = true)} variant="outline">
                  <Pause size={16} aria-hidden /> Pausar
                </Button>
              ) : (
                <>
                  <Button disabled={nextUnit === null} onClick={() => nextUnit !== null && run(nextUnit)}>
                    <Play size={16} aria-hidden /> Jugar {nextUnit !== null ? units[nextUnit]?.label ?? 'siguiente' : 'siguiente'}
                  </Button>
                  <span className="text-sm text-muted">o hasta</span>
                  <select
                    value={target ?? ''}
                    onChange={(e) => setToUnit(Number(e.target.value))}
                    className="focus-ring min-h-10 rounded-xl border border-line bg-surface px-3 text-sm"
                    aria-label="Jugar hasta"
                  >
                    {units
                      .filter((u) => nextUnit === null || u.index >= nextUnit)
                      .map((u) => (
                        <option key={u.index} value={u.index}>
                          {u.label}
                        </option>
                      ))}
                  </select>
                  <Button variant="outline" disabled={target === null} onClick={() => target !== null && run(target)}>
                    <FastForward size={16} aria-hidden /> Jugar varias
                  </Button>
                </>
              )}
            </div>
          )}
          {note && <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">{note}</p>}
          {error ? <ErrorBox error={error} /> : null}

          {/* Resultados que van cayendo */}
          <AnimatePresence initial={false}>
            {feed.length > 0 && (
              <motion.ul layout className="grid gap-2 sm:grid-cols-2">
                {feed.slice(0, 12).map((p, i) => {
                  const h = byId.get(p.home);
                  const a = byId.get(p.away);
                  const hw = p.hs > p.as;
                  return (
                    <motion.li
                      key={p.id}
                      layout
                      initial={reduce ? false : { opacity: 0, scale: 0.85, y: -12 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                      className={cn('flex items-center gap-2 rounded-2xl border p-2.5', i === 0 ? 'border-primary/60 bg-primary/10' : 'border-line bg-surface-2/40')}
                    >
                      {h && <Crest team={h} size={30} />}
                      <span className={cn('min-w-0 flex-1 truncate text-sm', hw ? 'font-bold' : 'text-muted')}>{h?.name}</span>
                      <span className="font-display text-2xl font-extrabold tabular">
                        {p.hs}
                        <span className="px-1 text-muted">–</span>
                        {p.as}
                      </span>
                      <span className={cn('min-w-0 flex-1 truncate text-right text-sm', !hw ? 'font-bold' : 'text-muted')}>{a?.name}</span>
                      {a && <Crest team={a} size={30} />}
                      {p.ot && <span className="text-[10px] font-bold text-secondary">TE</span>}
                    </motion.li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>
        </section>

        {/* Calendario */}
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-muted">Calendario</h2>
          {matches.isLoading ? (
            <Spinner />
          ) : (
            units.map((u) => {
              const ms = byUnit.get(u.index) ?? [];
              const fin = ms.filter((m) => m.status === 'finished').length;
              const open = openUnit === u.index;
              return (
                <div key={u.index} className={cn('card overflow-hidden', u.index === nextUnit && 'ring-1 ring-primary/50')}>
                  <button onClick={() => setOpenUnit(open ? null : u.index)} aria-expanded={open} className="focus-ring flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span className="font-semibold">{u.label}</span>
                    {u.stage === 'playoff' && <span className="rounded-full bg-yellow-400/15 px-2 py-0.5 text-[10px] font-bold uppercase text-yellow-200">Eliminatoria</span>}
                    <span className="ml-auto text-xs text-muted">{ms.length ? `${fin}/${ms.length}` : 'Por definir'}</span>
                  </button>
                  {open && (
                    <ul className="divide-y divide-line border-t border-line">
                      {ms.length === 0 && <li className="px-4 py-3 text-sm text-muted">Los cruces salen cuando termine la ronda anterior.</li>}
                      {ms.map((m) => (
                        <FixtureRow key={m.id} m={m} teams={byId} running={running} onSim={() => run(m.unit_index, [m.id])} onLive={(x) => live(m, x)} onFlag={(p) => flag(m, p)} />
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>

      <aside className="space-y-3">
        {(standings.data ?? []).length > 0 && (
          <>
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-muted">Tabla en vivo</h2>
            {groups ? (
              [...new Set(standings.data!.map((s) => s.group_label))].map((g) => (
                <div key={g}>
                  <div className="mb-1 text-xs font-semibold text-muted">Grupo {g}</div>
                  <StandingsTable rows={standings.data!.filter((s) => s.group_label === g)} teams={byId} compact />
                </div>
              ))
            ) : (
              <StandingsTable rows={standings.data!} teams={byId} zones={zones} compact />
            )}
          </>
        )}
      </aside>
    </div>
  );
}

function FixtureRow({
  m,
  teams,
  running,
  onSim,
  onLive,
  onFlag,
}: {
  m: DMatch;
  teams: Map<string, Team>;
  running: boolean;
  onSim: () => void;
  onLive: (experience: boolean) => void;
  onFlag: (p: { featured?: boolean; experience?: boolean }) => void;
}) {
  const h = teams.get(m.home_team_id);
  const a = teams.get(m.away_team_id);
  const done = m.status === 'finished';
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <Pair home={h} away={a} hs={done ? m.home_score : null} as={done ? m.away_score : null} />
      </span>
      {m.status === 'live' && (
        <Link to={`/en-vivo/${m.id}`} className="rounded-full bg-live px-2 py-0.5 text-[10px] font-bold uppercase text-white">
          En vivo
        </Link>
      )}
      {m.status === 'scheduled' && (
        <span className="flex items-center gap-1">
          <button
            onClick={() => onFlag({ featured: !m.is_main_event })}
            aria-pressed={m.is_main_event}
            title={m.is_main_event ? 'Quitar de destacados' : 'Marcar como destacado (evento en vivo)'}
            className={cn('focus-ring grid h-9 w-9 place-items-center rounded-lg', m.is_main_event ? 'bg-yellow-400/20 text-yellow-300' : 'text-muted hover:bg-surface-2')}
          >
            <Star size={16} aria-hidden fill={m.is_main_event ? 'currentColor' : 'none'} />
          </button>
          <button
            onClick={() => onFlag({ experience: !m.experience })}
            aria-pressed={!!m.experience}
            title={m.experience ? 'Quitar modo experiencia' : 'Vivir en modo experiencia'}
            className={cn('focus-ring grid h-9 w-9 place-items-center rounded-lg', m.experience ? 'bg-purple-400/20 text-purple-200' : 'text-muted hover:bg-surface-2')}
          >
            <Sparkles size={16} aria-hidden />
          </button>
          <button onClick={() => onLive(!!m.experience)} disabled={running} title="Jugar en vivo ahora" className="focus-ring grid h-9 w-9 place-items-center rounded-lg text-live hover:bg-live/10">
            <Radio size={16} aria-hidden />
          </button>
          <button onClick={onSim} disabled={running} title="Simular ya" className="focus-ring grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg">
            <Zap size={16} aria-hidden />
          </button>
        </span>
      )}
    </li>
  );
}
