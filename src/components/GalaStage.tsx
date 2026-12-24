// Escenario de la Gala del Balón de Oro: lo que ven todos, paso por paso.
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Crown, Sparkles, Star } from 'lucide-react';
import { useTeams } from '@/lib/hooks';
import { galaSteps, podiumOf, winnerOf, type Gala, type GalaNominee, type GalaStep } from '@/lib/gala';
import { textOn } from '@/lib/theme';
import type { Team } from '@/lib/types';
import { Crest } from './Crest';

const GOLD = '#facc15';
const posLabel = (p: string) => (p === 'G' ? 'Portero' : p === 'D' ? 'Defensa' : 'Delantero');

function goldBurst(big = false) {
  const colors = [GOLD, '#fff7c2', '#ffffff', '#a16207'];
  confetti({ particleCount: big ? 220 : 120, spread: big ? 140 : 90, origin: { y: 0.45 }, colors, scalar: big ? 1.2 : 1 });
  if (big) {
    setTimeout(() => confetti({ particleCount: 120, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors }), 400);
    setTimeout(() => confetti({ particleCount: 120, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors }), 600);
  }
}

/** Fondo dorado con reflectores y polvo de oro. */
function GoldStage() {
  const reduce = useReducedMotion();
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% -10%, #facc1540, transparent 60%), radial-gradient(ellipse at 50% 120%, #a1620730, transparent 60%), #07060a' }} />
      {!reduce &&
        [0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="absolute -top-1/3 h-[160%] w-48 opacity-[0.12] blur-2xl"
            style={{ left: `${15 + i * 32}%`, background: 'linear-gradient(180deg, #fff7c2, transparent 70%)' }}
            animate={{ rotate: [-15 + i * 10, 15 - i * 10, -15 + i * 10] }}
            transition={{ duration: 8 + i * 2, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      {!reduce &&
        Array.from({ length: 24 }).map((_, i) => (
          <motion.span
            key={`d${i}`}
            className="absolute h-1 w-1 rounded-full bg-yellow-200"
            style={{ left: `${(i * 37) % 100}%`, top: '100%' }}
            animate={{ y: [0, -900], opacity: [0, 1, 0] }}
            transition={{ duration: 6 + (i % 5), repeat: Infinity, delay: (i % 7) * 0.8, ease: 'easeOut' }}
          />
        ))}
    </div>
  );
}

function NomineeCard({ n, team, highlight, dim, delay = 0, big = false }: { n: GalaNominee; team?: Team; highlight?: boolean; dim?: boolean; delay?: number; big?: boolean }) {
  const c = team?.primary_color ?? '#334155';
  return (
    <motion.div
      initial={{ y: 40, opacity: 0, rotateY: 70 }}
      animate={{ y: 0, opacity: dim ? 0.3 : 1, rotateY: 0, scale: highlight ? 1.04 : 1 }}
      transition={{ delay, type: 'spring', stiffness: 120, damping: 14 }}
      className="relative overflow-hidden rounded-3xl border p-4 text-left"
      style={{ borderColor: highlight ? GOLD : 'rgba(255,255,255,0.12)', background: `linear-gradient(160deg, ${c}cc, #0b0b0f 70%)`, boxShadow: highlight ? `0 0 60px ${GOLD}66` : undefined }}
    >
      <div className="absolute -right-2 -top-3 font-display text-8xl font-extrabold leading-none text-white/10">#{n.number}</div>
      <div className="flex items-center gap-3">
        {team && <Crest team={team} size={big ? 72 : 48} />}
        <div className="min-w-0">
          <div className={`font-display font-extrabold uppercase leading-tight text-white ${big ? 'text-4xl' : 'text-xl'}`}>{n.name}</div>
          <div className="text-xs text-white/70">
            {team?.name} · {posLabel(n.pos)} · {n.age} años
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {Object.entries(n.stats ?? {}).map(([k, v]) => (
          <span key={k} className="rounded-xl bg-black/35 px-2.5 py-1 text-white">
            <b className="font-display text-lg tabular">{v ?? '—'}</b> <span className="text-[10px] uppercase tracking-wider text-white/70">{k}</span>
          </span>
        ))}
      </div>
      {n.titles?.length ? <div className="mt-2 text-xs text-yellow-200">🏆 {n.titles.join(' · ')}</div> : null}
    </motion.div>
  );
}

function Heading({ kicker, title, subtitle }: { kicker?: string; title: string; subtitle?: string }) {
  return (
    <motion.div initial={{ opacity: 0, letterSpacing: '0.5em' }} animate={{ opacity: 1, letterSpacing: '0.04em' }} transition={{ duration: 0.9 }} className="mb-6 text-center">
      {kicker && <div className="text-xs font-bold uppercase tracking-[0.4em] text-yellow-300/80">{kicker}</div>}
      <h2 className="font-display text-5xl font-extrabold uppercase text-white sm:text-7xl" style={{ textShadow: `0 0 40px ${GOLD}55` }}>
        {title}
      </h2>
      {subtitle && <p className="mt-1 text-white/60">{subtitle}</p>}
    </motion.div>
  );
}

/** "Y el ganador es…": suspenso y luego la revelación. */
function Reveal({ n, team, title, big }: { n: GalaNominee; team?: Team; title: string; big?: boolean }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setOpen(true);
      if (!reduce) goldBurst(big);
    }, big ? 3200 : 2200);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-col items-center">
      <Heading kicker={title} title={open ? (big ? '¡Balón de Oro!' : '¡Ganador!') : 'Y el ganador es…'} />
      <AnimatePresence mode="wait">
        {!open ? (
          <motion.div key="env" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: [1, 1.06, 1], opacity: 1 }} exit={{ scale: 1.6, opacity: 0, transition: { duration: 0.35 } }} transition={{ duration: 1.1, repeat: Infinity }} className="grid h-40 w-64 place-items-center rounded-2xl border-2 border-yellow-300/70 bg-gradient-to-br from-yellow-200 via-yellow-500 to-yellow-800 shadow-[0_0_80px_#facc1566]">
            <Crown size={48} className="text-yellow-950" aria-hidden />
          </motion.div>
        ) : (
          <motion.div key="win" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 120, damping: 12 }} className="w-full max-w-xl">
            {big && (
              <motion.div animate={reduce ? undefined : { rotateY: [0, 360] }} transition={{ duration: 6, repeat: Infinity, ease: 'linear' }} className="mx-auto mb-5 h-32 w-32 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #fff7c2, #facc15 40%, #a16207 75%)', boxShadow: '0 0 90px #facc15aa' }} aria-hidden />
            )}
            <NomineeCard n={n} team={team} highlight big />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Equipo ideal: aparecen uno por uno en su posición. */
function IdealTeam({ ns, teams }: { ns: GalaNominee[]; teams: Map<string, Team> }) {
  const rows = [ns.filter((n) => n.pos === 'F'), ns.filter((n) => n.pos === 'D'), ns.filter((n) => n.pos === 'G')];
  let i = 0;
  return (
    <div className="mx-auto w-full max-w-4xl">
      <Heading kicker="Temporada" title="Equipo ideal" subtitle="Un portero, dos defensas y tres delanteros" />
      <div className="relative space-y-5 rounded-[2.5rem] border border-white/10 p-6" style={{ background: 'linear-gradient(180deg, #0e3a5a55, #081c2b88)' }}>
        {rows.map((r, ri) => (
          <div key={ri} className="flex flex-wrap justify-center gap-4">
            {r.map((n) => {
              const t = teams.get(n.team_id);
              const d = (i++) * 0.9 + 0.4;
              return (
                <motion.div key={n.player_id} initial={{ scale: 0, opacity: 0, y: -40 }} animate={{ scale: 1, opacity: 1, y: 0 }} transition={{ delay: d, type: 'spring', stiffness: 160, damping: 13 }} className="flex w-36 flex-col items-center rounded-2xl p-3 text-center" style={{ background: `linear-gradient(160deg, ${t?.primary_color ?? '#334155'}dd, #0b0b0f)` }}>
                  {t && <Crest team={t} size={44} />}
                  <div className="mt-1 font-display text-lg font-bold uppercase leading-tight text-white">{n.name}</div>
                  <div className="text-[10px] uppercase tracking-wider text-white/70">
                    {posLabel(n.pos)} · {t?.short_name}
                  </div>
                </motion.div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function GalaStage({ gala, seasonNumber, step: forced }: { gala: Gala; seasonNumber?: number; step?: number }) {
  const { byId } = useTeams();
  const steps = galaSteps(gala.categories);
  const idx = Math.max(0, Math.min(steps.length - 1, forced ?? gala.step));
  const st: GalaStep = gala.status === 'finished' && forced === undefined ? { kind: 'outro' } : steps[idx];

  return (
    <div className="relative min-h-[80vh] overflow-hidden rounded-[2rem] px-4 py-10 sm:px-8">
      <GoldStage />
      <div className="relative">
        <AnimatePresence mode="wait">
          <motion.div key={`${st.kind}-${'cat' in st ? st.cat : ''}-${'place' in st ? st.place : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.5 }}>
            {st.kind === 'intro' && (
              <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
                <motion.div initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 80, damping: 10 }} className="mb-6 h-28 w-28 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #fff7c2, #facc15 40%, #a16207 75%)', boxShadow: '0 0 90px #facc15aa' }} aria-hidden />
                <Heading kicker={`ARENA · Temporada ${seasonNumber ?? ''}`} title="Gala del Balón de Oro" subtitle="Esta noche se premia a los mejores de la temporada" />
                <div className="flex flex-wrap justify-center gap-2">
                  {gala.categories.map((c, i) => (
                    <motion.span key={c.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1 + i * 0.12 }} className="rounded-full border border-yellow-300/30 px-3 py-1 text-xs text-yellow-100/80">
                      {c.title}
                    </motion.span>
                  ))}
                </div>
              </div>
            )}

            {st.kind === 'nominees' && (
              <div>
                <Heading kicker="Nominados" title={gala.categories[st.cat].title} subtitle={gala.categories[st.cat].subtitle} />
                <div className="mx-auto grid max-w-5xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {gala.categories[st.cat].nominees.map((n, i) => (
                    <NomineeCard key={n.player_id} n={n} team={byId.get(n.team_id)} delay={0.4 + i * 0.35} />
                  ))}
                </div>
              </div>
            )}

            {st.kind === 'winner' && (() => {
              const c = gala.categories[st.cat];
              const w = winnerOf(c)!;
              return <Reveal n={w} team={byId.get(w.team_id)} title={c.title} />;
            })()}

            {st.kind === 'ideal' && <IdealTeam ns={gala.categories[st.cat].nominees} teams={byId} />}

            {st.kind === 'podium' && (() => {
              const order = podiumOf(gala.categories[st.cat]);
              const n = order[st.place - 1];
              return (
                <div className="flex flex-col items-center">
                  <Heading kicker="Balón de Oro" title={st.place === 3 ? 'Tercer lugar' : 'Segundo lugar'} />
                  <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.8, type: 'spring' }} className="w-full max-w-xl">
                    <div className="mb-2 text-center font-display text-7xl font-extrabold" style={{ color: st.place === 2 ? '#cbd5e1' : '#d97706' }}>
                      {st.place}.º
                    </div>
                    {n && <NomineeCard n={n} team={byId.get(n.team_id)} big />}
                  </motion.div>
                </div>
              );
            })()}

            {st.kind === 'ballon' && (() => {
              const c = gala.categories[st.cat];
              const w = winnerOf(c)!;
              return <Reveal n={w} team={byId.get(w.team_id)} title="Balón de Oro" big />;
            })()}

            {st.kind === 'outro' && (
              <div>
                <Heading kicker={`Temporada ${seasonNumber ?? ''}`} title="Los ganadores" subtitle="Gracias por acompañarnos en la gala" />
                <div className="mx-auto grid max-w-5xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {gala.categories
                    .filter((c) => c.key !== 'ideal' && c.nominees.length)
                    .map((c, i) => {
                      const w = winnerOf(c)!;
                      const t = byId.get(w.team_id);
                      return (
                        <motion.div key={c.key} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }} className="flex items-center gap-3 rounded-2xl border p-3" style={{ borderColor: c.key === 'balon_oro' ? GOLD : 'rgba(255,255,255,0.12)', background: c.key === 'balon_oro' ? '#facc1515' : 'rgba(255,255,255,0.04)' }}>
                          {c.key === 'balon_oro' ? <Crown className="text-yellow-300" aria-hidden /> : <Star className="text-yellow-200/70" size={18} aria-hidden />}
                          {t && <Crest team={t} size={36} />}
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-yellow-300/80">{c.title}</div>
                            <div className="truncate font-display text-xl font-bold uppercase text-white">{w.name}</div>
                          </div>
                        </motion.div>
                      );
                    })}
                </div>
                {gala.categories.find((c) => c.key === 'ideal')?.nominees.length ? (
                  <div className="mx-auto mt-6 max-w-5xl rounded-2xl border border-white/10 p-4 text-white">
                    <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-yellow-300/80">
                      <Sparkles size={14} aria-hidden /> Equipo ideal
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {gala.categories.find((c) => c.key === 'ideal')!.nominees.map((n) => {
                        const t = byId.get(n.team_id);
                        return (
                          <span key={n.player_id} className="rounded-full px-3 py-1 text-sm font-semibold" style={{ background: t?.primary_color ?? '#334155', color: textOn(t?.primary_color ?? '#334155') }}>
                            {n.name}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
