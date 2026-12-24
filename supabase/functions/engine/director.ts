// Modo director: el administrador elige el torneo y decide qué se juega —un
// partido, una jornada o varias— y los resultados van saliendo poco a poco.
// Los partidos destacados no se simulan de golpe: quedan como eventos en vivo
// pendientes, y las semifinales y finales se viven en modo experiencia.
import { AppError, all, getSetting, q, type DB } from './db.ts';
import { closeUnits, commitResults, editionMatches, loadContext, simulate, updateStandings, type SimContext } from './run.ts';
import { derbyScores, enrichTimeline } from './day.ts';
import { newsLiveEvent } from './news.ts';
import { DEFAULT_CALENDAR, type CalendarSettings } from './plan.ts';
import { MATCH_COLS, type EditionRow, type MatchDb } from './types.ts';

const COLS = `${MATCH_COLS},experience,featured_checked`;
type DM = MatchDb & { experience: boolean; featured_checked: boolean };

/** Cansancio: partidos terminados en las últimas 2 horas por cada equipo. */
async function recentGames(ctx: SimContext, teamIds: string[]) {
  const ids = [...new Set(teamIds)];
  if (!ids.length) return;
  const since = new Date(Date.now() - 2 * 3600_000).toISOString();
  const list = ids.join(',');
  const ms = await all<{ home_team_id: string; away_team_id: string }>(() =>
    ctx.db.from('matches').select('home_team_id,away_team_id').eq('status', 'finished').gte('finished_at', since).or(`home_team_id.in.(${list}),away_team_id.in.(${list})`),
  );
  const want = new Set(ids);
  for (const m of ms) for (const t of [m.home_team_id, m.away_team_id]) if (want.has(t)) ctx.gamesToday.set(t, (ctx.gamesToday.get(t) ?? 0) + 1);
}

/** Partidos de una jornada o ronda; si es una ronda aún no creada, se arma cuando la anterior terminó. */
async function unitMatches(db: DB, editionId: string, unit: number): Promise<DM[]> {
  const get = () => all<DM>(() => db.from('matches').select(COLS).eq('edition_id', editionId).eq('unit_index', unit).order('bracket_slot').order('id'));
  let ms = await get();
  if (ms.length || unit === 0) return ms;
  const missing = await q<{ id: string }[]>(db.from('matches').select('id').eq('edition_id', editionId).lt('unit_index', unit).neq('status', 'finished').limit(1));
  if (missing.length) return [];
  await closeUnits(db, editionId, [unit - 1]);
  ms = await get();
  return ms;
}

/**
 * Marca los destacados de una jornada (una sola vez): eliminatorias desde
 * cuartos y los mejores clásicos/duelos de la jornada (máximo 2 por jornada de liga).
 * Semifinales y finales se viven en modo experiencia.
 */
async function classify(db: DB, e: EditionRow, ms: DM[]) {
  const fresh = ms.filter((m) => !m.featured_checked && m.status === 'scheduled');
  if (!fresh.length) return;
  const cal = { ...DEFAULT_CALENDAR, ...(await getSetting<Partial<CalendarSettings>>(db, 'calendar', {})) };
  const scores = await derbyScores(db, fresh, new Map([[e.id, e]]));
  const playoffBig = (m: DM) => m.stage === 'playoff' && ['cuartos', 'semifinal', 'final'].includes(m.round ?? '');
  const experience = (m: DM) => m.stage === 'playoff' && ['semifinal', 'final'].includes(m.round ?? '');
  const derbies = fresh
    .filter((m) => !playoffBig(m))
    .map((m) => ({ m, s: scores.get(m.id) }))
    .filter((x) => (x.s?.score ?? 0) >= cal.derbyThreshold)
    .sort((a, b) => (b.s?.score ?? 0) - (a.s?.score ?? 0))
    .slice(0, 2);
  const featured = new Map<string, string | null>();
  for (const m of fresh) if (playoffBig(m)) featured.set(m.id, null);
  for (const d of derbies) featured.set(d.m.id, d.s?.name ?? null);
  for (const m of fresh) {
    const on = featured.has(m.id);
    await q(
      db
        .from('matches')
        .update({
          featured_checked: true,
          ...(on ? { is_main_event: true, event_name: m.event_name ?? featured.get(m.id) ?? null, derby_score: scores.get(m.id)?.score ?? null } : {}),
          ...(experience(m) ? { experience: true } : {}),
        })
        .eq('id', m.id),
    );
    m.featured_checked = true;
    if (on) m.is_main_event = true;
  }
}

export interface DirectorStep {
  played: { id: string; unit: number; home: string; away: string; hs: number; as: number; ot: boolean }[];
  featured: string[];
  unit: number | null;
  done: boolean;
  blocked: null | 'lives' | 'nothing';
}

/**
 * Juega el siguiente puñado de partidos (hasta `limit`) de la jornada más baja
 * pendiente, sin pasar de `toUnit`. El navegador lo llama en bucle para que los
 * resultados vayan saliendo uno a uno; los destacados quedan pendientes en vivo.
 */
export async function directorStep(db: DB, editionId: string, toUnit: number, limit = 3, matchIds?: string[]): Promise<DirectorStep> {
  const e = await q<EditionRow>(db.from('editions').select('*').eq('id', editionId).single());
  const out: DirectorStep = { played: [], featured: [], unit: null, done: false, blocked: null };
  if (e.status === 'finished') return { ...out, done: true };
  const units = (e.state.units ?? []).map((u) => u.index).filter((u) => u <= toUnit).sort((a, b) => a - b);

  let batch: DM[] = [];
  if (matchIds?.length) {
    batch = (await all<DM>(() => db.from('matches').select(COLS).in('id', matchIds))).filter((m) => m.status === 'scheduled' && m.edition_id === editionId);
  } else {
    for (const u of units) {
      const ms = await unitMatches(db, editionId, u);
      if (!ms.length) {
        // La ronda depende de partidos que siguen pendientes (en vivo).
        const pendingLive = await q<{ id: string }[]>(db.from('matches').select('id').eq('edition_id', editionId).lt('unit_index', u).neq('status', 'finished').limit(1));
        if (pendingLive.length) out.blocked = 'lives';
        break;
      }
      await classify(db, e, ms);
      out.featured.push(...ms.filter((m) => m.is_main_event && m.status === 'scheduled').map((m) => m.id));
      const todo = ms.filter((m) => m.status === 'scheduled' && !m.is_main_event);
      if (todo.length) {
        out.unit = u;
        batch = todo.slice(0, limit);
        break;
      }
      // Una ronda de eliminación espera a sus partidos en vivo antes de seguir.
      if (ms.some((m) => m.status !== 'finished') && ms.some((m) => m.stage === 'playoff')) {
        out.blocked = 'lives';
        break;
      }
    }
  }
  if (!batch.length) {
    if (!out.blocked) {
      const left = await q<{ id: string }[]>(db.from('matches').select('id').eq('edition_id', editionId).neq('status', 'finished').lte('unit_index', toUnit).limit(1));
      out.done = !left.length;
      out.blocked = left.length ? 'lives' : null;
    }
    return out;
  }

  const ctx = await loadContext(db, batch.flatMap((m) => [m.home_team_id, m.away_team_id]));
  await recentGames(ctx, batch.flatMap((m) => [m.home_team_id, m.away_team_id]));
  const payloads = [];
  for (const m of batch) {
    const { payload } = await simulate(ctx, m, e, false);
    payloads.push(payload);
    out.played.push({ id: m.id, unit: m.unit_index, home: m.home_team_id, away: m.away_team_id, hs: payload.homeScore, as: payload.awayScore, ot: payload.overtime });
  }
  await commitResults(db, payloads);
  await refreshTable(db, editionId);
  return out;
}

/** La tabla se recalcula después de cada partido, no solo al cerrar la jornada. */
async function refreshTable(db: DB, editionId: string) {
  const e = await q<EditionRow>(db.from('editions').select('*').eq('id', editionId).single());
  if (e.status === 'finished') return;
  await updateStandings(db, e, await editionMatches(db, editionId));
}

/** Arranca un partido en vivo ahora (destacado o elegido por el administrador). */
export async function directorGoLive(db: DB, matchId: string, experience?: boolean) {
  const m = await q<DM>(db.from('matches').select(COLS).eq('id', matchId).single());
  if (m.status !== 'scheduled') throw new AppError('Ese partido ya se jugó o está en vivo');
  const busy = await q<{ id: string }[]>(
    db.from('matches').select('id').eq('status', 'live').or(`home_team_id.in.(${m.home_team_id},${m.away_team_id}),away_team_id.in.(${m.home_team_id},${m.away_team_id})`).limit(1),
  );
  if (busy.length) throw new AppError('Uno de los equipos ya está jugando en vivo');
  if (m.stage === 'playoff' && m.leg === 2 && m.tie_key) {
    const first = await q<{ status: string } | null>(db.from('matches').select('status').eq('edition_id', m.edition_id).eq('tie_key', m.tie_key).eq('leg', 1).maybeSingle());
    if (first && first.status !== 'finished') throw new AppError('Primero se juega la ida');
  }
  const e = await q<EditionRow>(db.from('editions').select('*').eq('id', m.edition_id).single());
  const ctx = await loadContext(db, [m.home_team_id, m.away_team_id]);
  await recentGames(ctx, [m.home_team_id, m.away_team_id]);
  const { payload, result } = await simulate(ctx, m, e, true);
  await q(db.from('match_timelines').upsert({ match_id: m.id, events: enrichTimeline(result.timeline ?? [], payload), duration_seconds: result.durationSeconds }));
  await q(db.from('match_secrets').upsert({ match_id: m.id, seed: payload.seed, home_bias: payload.homeBias, away_bias: payload.awayBias, pending_result: payload }));
  const now = new Date().toISOString();
  const label = m.event_name ?? `${e.name.split(' · ')[0]}${m.round ? '' : ` · Jornada ${m.unit_index + 1}`}`;
  await q(
    db
      .from('matches')
      .update({ status: 'live', started_at: now, scheduled_at: now, is_main_event: true, event_name: label, ...(experience !== undefined ? { experience } : {}) })
      .eq('id', m.id),
  );
  await q(db.from('odds_offers').update({ active: false }).eq('match_id', m.id));
  return { ok: true, matchId: m.id, durationSeconds: result.durationSeconds };
}

/** Cierra los vivos del modo director que ya terminaron (lo llama la tarea programada). */
export async function finishDirectorLives(db: DB): Promise<number> {
  const live = await q<{ id: string; started_at: string | null }[]>(db.from('matches').select('id,started_at').eq('status', 'live'));
  if (!live.length) return 0;
  // Los vivos de los días antiguos tienen su propia agenda; aquí solo los que no la tienen.
  const owned = await q<{ match_id: string }[]>(db.from('schedule_items').select('match_id').in('match_id', live.map((l) => l.id)).in('status', ['running', 'pending']));
  const skip = new Set(owned.map((o) => o.match_id));
  let n = 0;
  for (const l of live) {
    if (skip.has(l.id) || !l.started_at) continue;
    const tl = await q<{ duration_seconds: number } | null>(db.from('match_timelines').select('duration_seconds').eq('match_id', l.id).maybeSingle());
    if (!tl || Date.now() < Date.parse(l.started_at) + tl.duration_seconds * 1000 + 3000) continue;
    const secret = await q<{ pending_result: Parameters<typeof commitResults>[1][number] | null } | null>(db.from('match_secrets').select('pending_result').eq('match_id', l.id).maybeSingle());
    if (!secret?.pending_result) {
      await q(db.from('matches').update({ status: 'scheduled', started_at: null }).eq('id', l.id));
      continue;
    }
    const payload = secret.pending_result;
    await commitResults(db, [payload]);
    await refreshTable(db, payload.editionId).catch(() => undefined);
    const m = await q<MatchDb>(db.from('matches').select(MATCH_COLS).eq('id', l.id).single());
    const e = await q<EditionRow>(db.from('editions').select('*').eq('id', m.edition_id).single());
    const names = new Map(payload.players.map((p) => [p.playerId, p.name ?? '']));
    await newsLiveEvent(db, m, e, payload.goals.map((g) => names.get(g.scorerId) ?? ''), payload.mvpId ? names.get(payload.mvpId) ?? null : null).catch(() => undefined);
    n++;
  }
  return n;
}

/** Marca o desmarca un partido como destacado (evento en vivo) o como experiencia. */
export async function directorFlag(db: DB, matchId: string, patch: { featured?: boolean; experience?: boolean }) {
  const m = await q<DM>(db.from('matches').select(COLS).eq('id', matchId).single());
  if (m.status !== 'scheduled') throw new AppError('Solo se puede cambiar un partido que no se ha jugado');
  const upd: Record<string, unknown> = { featured_checked: true };
  if (patch.featured !== undefined) upd.is_main_event = patch.featured;
  if (patch.experience !== undefined) {
    upd.experience = patch.experience;
    if (patch.experience) upd.is_main_event = true;
  }
  if (upd.is_main_event === false) upd.experience = false;
  await q(db.from('matches').update(upd).eq('id', matchId));
  return { ok: true };
}
