// Modo experiencia: para finales, semifinales y los partidos que el director
// elija. Presentación con los equipos y sus figuras, goles a pantalla completa,
// cortes de periodo y ceremonia final con trofeo, confeti y MVP.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import confetti from "canvas-confetti";
import { Clapperboard, Crown, Star, Trophy, X } from "lucide-react";
import { db } from "@/lib/supabase";
import { playCue, useA11y } from "@/lib/a11y";
import { textOn } from "@/lib/theme";
import type { Match, TimelineEvent } from "@/lib/engine";
import type { Team } from "@/lib/types";
import { Crest } from "./Crest";

/** Las capas a pantalla completa van directo al documento, encima de todo. */
function Overlay({ children }: { children: ReactNode }) {
  return typeof document === "undefined"
    ? null
    : createPortal(children, document.body);
}

const ROUND_TITLE: Record<string, string> = {
  final: "La gran final",
  semifinal: "Semifinal",
  cuartos: "Cuartos de final",
  octavos: "Octavos de final",
};

interface Star {
  player_id: string;
  team_id: string;
  goals: number;
  assists: number;
  name: string;
  number: number;
  position: string;
}

/** Las dos figuras de cada equipo en este torneo (goles + asistencias). */
function useStars(m: Match) {
  return useQuery({
    queryKey: ["exp-stars", m.id],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data } = await db()
        .from("player_edition_stats")
        .select("player_id,team_id,goals,assists")
        .eq("edition_id", m.edition_id)
        .in("team_id", [m.home_team_id, m.away_team_id])
        .order("goals", { ascending: false })
        .limit(60);
      const rows = (data ?? []) as Omit<Star, "name" | "number" | "position">[];
      const top = (team: string) =>
        rows
          .filter((r) => r.team_id === team)
          .sort((a, b) => b.goals + b.assists - (a.goals + a.assists))
          .slice(0, 2);
      const pick = [...top(m.home_team_id), ...top(m.away_team_id)];
      if (!pick.length) return [] as Star[];
      const { data: ps } = await db()
        .from("players")
        .select("id,first_name,last_name,number,position")
        .in(
          "id",
          pick.map((p) => p.player_id),
        );
      const by = new Map(
        (ps ?? []).map(
          (p: {
            id: string;
            first_name: string;
            last_name: string;
            number: number;
            position: string;
          }) => [p.id, p],
        ),
      );
      return pick.map((p) => ({
        ...p,
        name: by.get(p.player_id)
          ? `${by.get(p.player_id)!.first_name} ${by.get(p.player_id)!.last_name}`
          : "Jugador",
        number: by.get(p.player_id)?.number ?? 0,
        position: by.get(p.player_id)?.position ?? "F",
      }));
    },
  });
}

function useMvp(id: string | null) {
  return useQuery({
    queryKey: ["exp-mvp", id],
    enabled: !!id,
    queryFn: async () =>
      (
        await db()
          .from("players")
          .select("id,first_name,last_name,number,position,team_id")
          .eq("id", id!)
          .single()
      ).data as {
        first_name: string;
        last_name: string;
        number: number;
        position: string;
        team_id: string;
      },
  });
}

/** Fondo de estadio: los colores de los dos equipos y luces que barren. */
export function ExperienceBackdrop({ home, away }: { home: Team; away: Team }) {
  const reduce = useReducedMotion();
  return (
    <div
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      aria-hidden
    >
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 15% 20%, ${home.primary_color}55, transparent 55%), radial-gradient(ellipse at 85% 20%, ${away.primary_color}55, transparent 55%), #05060a`,
        }}
      />
      {!reduce &&
        [0, 1].map((i) => (
          <motion.div
            key={i}
            className="absolute -top-1/2 h-[200%] w-40 opacity-20 blur-2xl"
            style={{
              left: i ? "70%" : "20%",
              background: "linear-gradient(180deg, white, transparent 70%)",
            }}
            animate={{ rotate: i ? [18, -18, 18] : [-18, 18, -18] }}
            transition={{
              duration: 9 + i * 2,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          />
        ))}
    </div>
  );
}

/** Presentación antes del inicio: el torneo, los equipos, el "VS" y sus figuras. */
export function Intro({
  m,
  home,
  away,
  title,
  onDone,
}: {
  m: Match;
  home: Team;
  away: Team;
  title: string;
  onDone: () => void;
}) {
  const stars = useStars(m);
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const ts = [
      setTimeout(() => setStage(1), 1600),
      setTimeout(() => setStage(2), 4200),
      setTimeout(() => setStage(3), 8200),
      setTimeout(onDone, 10_500),
    ];
    return () => ts.forEach(clearTimeout);
  }, [onDone]);
  const side = (team: Team, dir: 1 | -1) => (
    <motion.div
      initial={{ x: 300 * -dir, opacity: 0, scale: 0.6 }}
      animate={{ x: 0, opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 120, damping: 14 }}
      className="flex flex-col items-center gap-3"
    >
      <div
        className="rounded-full p-3"
        style={{ boxShadow: `0 0 80px ${team.primary_color}` }}
      >
        <Crest team={team} size={140} />
      </div>
      <div
        className="rounded-xl px-4 py-1 font-display text-3xl font-extrabold uppercase sm:text-4xl"
        style={{
          background: team.primary_color,
          color: textOn(team.primary_color),
        }}
      >
        {team.name}
      </div>
    </motion.div>
  );
  return (
    <Overlay>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden bg-black/95 px-4 text-white"
      >
        <button
          onClick={onDone}
          className="focus-ring absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-sm"
        >
          Saltar <X size={14} aria-hidden />
        </button>
        <ExperienceBackdrop home={home} away={away} />
        <AnimatePresence mode="wait">
          {stage === 0 && (
            <motion.div
              key="t"
              initial={{ scale: 2.4, opacity: 0, letterSpacing: "0.6em" }}
              animate={{ scale: 1, opacity: 1, letterSpacing: "0.12em" }}
              exit={{ opacity: 0, y: -40 }}
              transition={{ duration: 1 }}
              className="text-center"
            >
              <div className="text-sm font-bold uppercase tracking-[0.5em] text-yellow-300/90">
                {m.event_name?.split(" · ")[0] ?? "ARENA"}
              </div>
              <div className="mt-2 font-display text-6xl font-extrabold uppercase sm:text-8xl">
                {title}
              </div>
            </motion.div>
          )}
          {stage === 1 && (
            <motion.div
              key="vs"
              exit={{ opacity: 0, scale: 0.9 }}
              className="flex w-full max-w-4xl items-center justify-between gap-4"
            >
              {side(home, 1)}
              <motion.div
                initial={{ scale: 3, opacity: 0, rotate: -20 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                transition={{
                  delay: 0.6,
                  type: "spring",
                  stiffness: 200,
                  damping: 12,
                }}
                className="font-display text-7xl font-extrabold text-yellow-300 drop-shadow-[0_0_30px_rgba(250,204,21,0.8)] sm:text-9xl"
              >
                VS
              </motion.div>
              {side(away, -1)}
            </motion.div>
          )}
          {stage === 2 && (
            <motion.div
              key="stars"
              exit={{ opacity: 0 }}
              className="w-full max-w-4xl text-center"
            >
              <div className="mb-4 text-xs font-bold uppercase tracking-[0.4em] text-yellow-300">
                Figuras del partido
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(stars.data ?? []).map((s, i) => {
                  const t = s.team_id === home.id ? home : away;
                  return (
                    <motion.div
                      key={s.player_id}
                      initial={{ y: 60, opacity: 0, rotateY: 90 }}
                      animate={{ y: 0, opacity: 1, rotateY: 0 }}
                      transition={{
                        delay: i * 0.35,
                        type: "spring",
                        stiffness: 140,
                        damping: 14,
                      }}
                      className="relative overflow-hidden rounded-2xl border border-white/15 p-3 text-left"
                      style={{
                        background: `linear-gradient(160deg, ${t.primary_color}cc, #0b0b0f 75%)`,
                      }}
                    >
                      <div className="font-display text-5xl font-extrabold leading-none text-white/25">
                        #{s.number}
                      </div>
                      <div className="mt-1 font-display text-lg font-bold uppercase leading-tight">
                        {s.name}
                      </div>
                      <div className="text-xs text-white/70">
                        {t.short_name}
                      </div>
                      <div className="mt-2 flex gap-3 text-sm">
                        <span>
                          <b className="font-display text-xl">{s.goals}</b> G
                        </span>
                        <span>
                          <b className="font-display text-xl">{s.assists}</b> A
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
              {!stars.data?.length && (
                <p className="text-white/60">Todo por escribirse.</p>
              )}
            </motion.div>
          )}
          {stage === 3 && (
            <motion.div
              key="go"
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-center"
            >
              <div className="font-display text-8xl font-extrabold uppercase sm:text-9xl">
                ¡A jugar!
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </Overlay>
  );
}

/** Gol a pantalla completa con los colores del equipo. */
export function GoalTakeover({
  team,
  scorer,
  number,
  assists,
  score,
  onDone,
}: {
  team: Team;
  scorer?: string;
  number?: number;
  assists?: string[];
  score?: number[];
  onDone: () => void;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    const t = setTimeout(onDone, 4200);
    if (!reduce) {
      const colors = [team.primary_color, team.secondary_color, "#ffffff"];
      confetti({
        particleCount: 140,
        spread: 90,
        origin: { x: 0.2, y: 0.6 },
        colors,
      });
      confetti({
        particleCount: 140,
        spread: 90,
        origin: { x: 0.8, y: 0.6 },
        colors,
      });
    }
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Overlay>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden px-4 text-center"
        style={{
          background: `radial-gradient(circle at 50% 45%, ${team.primary_color}, #000 75%)`,
          color: textOn(team.primary_color),
        }}
      >
        <motion.div
          initial={{ scale: 0.2, rotate: -12 }}
          animate={{
            scale: [0.2, 1.25, 1],
            rotate: [-12, 4, 0],
            x: reduce ? 0 : [0, -10, 10, -6, 6, 0],
          }}
          transition={{ duration: 0.9 }}
          className="font-display text-[22vw] font-extrabold uppercase leading-none tracking-tight drop-shadow-[0_10px_40px_rgba(0,0,0,0.6)] sm:text-[16vw]"
        >
          ¡GOL!
        </motion.div>
        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="mt-2 flex items-center gap-3"
        >
          <Crest team={team} size={56} />
          <div className="text-left">
            <div className="font-display text-3xl font-bold uppercase leading-tight sm:text-4xl">
              {number ? <span className="opacity-60">#{number} </span> : null}
              {scorer ?? team.name}
            </div>
            <div className="text-sm opacity-80">
              {assists?.length
                ? `Asistencias: ${assists.join(", ")}`
                : team.name}
            </div>
          </div>
        </motion.div>
        {score && (
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.9, type: "spring" }}
            className="mt-5 rounded-2xl bg-black/40 px-6 py-2 font-display text-5xl font-extrabold tabular text-white"
          >
            {score[0]} – {score[1]}
          </motion.div>
        )}
      </motion.div>
    </Overlay>
  );
}

/** Ceremonia final: el ganador, el trofeo (si es final) y el MVP. */
export function Ceremony({
  m,
  home,
  away,
  onDone,
}: {
  m: Match;
  home: Team;
  away: Team;
  onDone: () => void;
}) {
  const reduce = useReducedMotion();
  const mvp = useMvp(m.mvp_player_id);
  const hs = m.home_score ?? 0;
  const as = m.away_score ?? 0;
  const winner = hs > as ? home : away;
  const champion = m.is_final;
  useEffect(() => {
    if (reduce) return;
    const colors = [
      winner.primary_color,
      winner.secondary_color,
      "#ffd700",
      "#ffffff",
    ];
    const end = Date.now() + (champion ? 6000 : 2500);
    const id = setInterval(() => {
      if (Date.now() > end) return clearInterval(id);
      confetti({
        particleCount: 40,
        angle: 60,
        spread: 60,
        origin: { x: 0, y: 0.7 },
        colors,
      });
      confetti({
        particleCount: 40,
        angle: 120,
        spread: 60,
        origin: { x: 1, y: 0.7 },
        colors,
      });
    }, 280);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mvpTeam = mvp.data
    ? mvp.data.team_id === home.id
      ? home
      : mvp.data.team_id === away.id
        ? away
        : winner
    : winner;
  return (
    <Overlay>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-y-auto bg-black/95 px-4 py-10 text-center text-white"
      >
        <ExperienceBackdrop home={winner} away={winner} />
        <button
          onClick={onDone}
          className="focus-ring absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-sm"
        >
          Cerrar <X size={14} aria-hidden />
        </button>
        {champion && (
          <motion.div
            initial={{ y: 120, opacity: 0, scale: 0.4 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 90, damping: 12 }}
            className="mb-2"
          >
            <motion.div
              animate={
                reduce ? undefined : { rotate: [0, -4, 4, 0], y: [0, -8, 0] }
              }
              transition={{ duration: 3, repeat: Infinity }}
            >
              <Trophy
                size={120}
                className="text-yellow-300 drop-shadow-[0_0_40px_rgba(250,204,21,0.9)]"
                aria-hidden
              />
            </motion.div>
          </motion.div>
        )}
        <motion.div
          initial={{ letterSpacing: "0.8em", opacity: 0 }}
          animate={{ letterSpacing: "0.3em", opacity: 1 }}
          transition={{ delay: 0.4, duration: 1 }}
          className="text-sm font-bold uppercase text-yellow-300"
        >
          {champion
            ? `${m.event_name?.split(" · ")[0] ?? ""} · Campeón`
            : "Ganador"}
        </motion.div>
        <motion.div
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.8, type: "spring" }}
          className="mt-3 flex flex-col items-center gap-3"
        >
          <div
            className="rounded-full p-4"
            style={{ boxShadow: `0 0 100px ${winner.primary_color}` }}
          >
            <Crest team={winner} size={150} />
          </div>
          <div className="font-display text-5xl font-extrabold uppercase sm:text-7xl">
            {champion ? `¡${winner.name} campeón!` : winner.name}
          </div>
          <div className="font-display text-3xl tabular text-white/70">
            {home.short_name} {hs} – {as} {away.short_name}
            {m.overtime ? " · TE" : ""}
          </div>
        </motion.div>
        {mvp.data && (
          <motion.div
            initial={{ y: 40, opacity: 0, rotateX: 60 }}
            animate={{ y: 0, opacity: 1, rotateX: 0 }}
            transition={{ delay: 2.2, type: "spring" }}
            className="mt-8 flex items-center gap-4 rounded-3xl border border-yellow-300/40 px-5 py-4 text-left"
            style={{
              background: `linear-gradient(135deg, ${mvpTeam.primary_color}aa, #0b0b0f)`,
            }}
          >
            <Star
              size={36}
              className="text-yellow-300"
              fill="currentColor"
              aria-hidden
            />
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.3em] text-yellow-300">
                MVP del partido
              </div>
              <div className="font-display text-3xl font-bold uppercase leading-tight">
                <span className="opacity-60">#{mvp.data.number} </span>
                {mvp.data.first_name} {mvp.data.last_name}
              </div>
              <div className="text-sm text-white/70">{mvpTeam.name}</div>
            </div>
          </motion.div>
        )}
      </motion.div>
    </Overlay>
  );
}

/**
 * Capa de experiencia sobre la transmisión: decide cuándo mostrar la
 * presentación, los goles, los cortes de periodo y la ceremonia.
 */
export function ExperienceLayer({
  m,
  home,
  away,
  elapsed,
  finished,
  goals,
  events,
}: {
  m: Match;
  home: Team;
  away: Team;
  elapsed: number;
  finished: boolean;
  goals: TimelineEvent[];
  events: TimelineEvent[];
}) {
  const { prefs } = useA11y();
  const title =
    ROUND_TITLE[m.round ?? ""] ??
    m.event_name?.split(" · ").slice(-1)[0] ??
    "Partido estelar";
  const [intro, setIntro] = useState(() => !finished && elapsed < 12);
  const [goal, setGoal] = useState<TimelineEvent | null>(null);
  const [ceremony, setCeremony] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const seen = useRef(goals.length);
  const seenPeriod = useRef(
    events.filter(
      (e) => e.type === "period_start" || e.type === "overtime_start",
    ).length,
  );
  const wasFinished = useRef(finished);

  useEffect(() => {
    if (goals.length > seen.current) {
      seen.current = goals.length;
      if (!intro) {
        setGoal(goals[goals.length - 1]);
        if (prefs.sound) playCue("goal");
      }
    }
  }, [goals.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const periods = useMemo(
    () =>
      events.filter(
        (e) => e.type === "period_start" || e.type === "overtime_start",
      ),
    [events],
  );
  useEffect(() => {
    if (periods.length > seenPeriod.current) {
      seenPeriod.current = periods.length;
      const p = periods[periods.length - 1];
      if (p.type === "overtime_start") setBanner("Tiempo extra · gol de oro");
      else if ((p.period ?? 1) > 1)
        setBanner(`Fin del ${(p.period ?? 2) - 1}.º periodo`);
      if (prefs.sound) playCue("whistle");
      setTimeout(() => setBanner(null), 3500);
    }
  }, [periods.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (finished && !wasFinished.current) {
      wasFinished.current = true;
      setTimeout(() => setCeremony(true), 1500);
      if (prefs.sound) playCue("win");
    }
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = goal ? (goal.side === "home" ? home : away) : null;
  return (
    <>
      <Overlay>
        <ExperienceBackdrop home={home} away={away} />
      </Overlay>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-yellow-300/50 bg-yellow-300/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-yellow-200">
          <Clapperboard size={13} aria-hidden /> Modo experiencia · {title}
        </span>
        <button
          onClick={() => setIntro(true)}
          className="focus-ring rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted hover:text-fg"
        >
          Ver presentación
        </button>
        {finished && (
          <button
            onClick={() => setCeremony(true)}
            className="focus-ring inline-flex items-center gap-1 rounded-full bg-yellow-300/15 px-3 py-1 text-xs font-semibold text-yellow-200"
          >
            <Crown size={12} aria-hidden />{" "}
            {m.is_final ? "Ver ceremonia" : "Ver resumen"}
          </button>
        )}
      </div>
      <Overlay>
        <AnimatePresence>
          {banner && (
            <motion.div
              initial={{ y: -80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -80, opacity: 0 }}
              className="fixed inset-x-0 top-20 z-40 mx-auto w-fit rounded-2xl border border-white/20 bg-black/80 px-6 py-3 font-display text-2xl font-bold uppercase tracking-widest text-white shadow-2xl"
            >
              {banner}
            </motion.div>
          )}
        </AnimatePresence>
      </Overlay>
      <AnimatePresence>
        {intro && (
          <Intro
            m={m}
            home={home}
            away={away}
            title={title}
            onDone={() => setIntro(false)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {goal && t && (
          <GoalTakeover
            key={`${goal.second}`}
            team={t}
            scorer={goal.player?.name}
            number={goal.player?.number}
            assists={goal.assists}
            score={goal.data?.score}
            onDone={() => setGoal(null)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {ceremony && m.status === "finished" && (
          <Ceremony
            m={m}
            home={home}
            away={away}
            onDone={() => setCeremony(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
