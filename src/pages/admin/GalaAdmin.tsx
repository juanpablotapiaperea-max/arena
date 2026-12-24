// Gala del Balón de Oro (administrador): prepararla, elegir ganadores y
// conducirla en vivo paso a paso. Al cerrarla, los premios quedan entregados.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Crown, Play, RefreshCw, Square } from 'lucide-react';
import { db } from '@/lib/supabase';
import { useTeams } from '@/lib/hooks';
import { galaSteps, useGala, type GalaCategory } from '@/lib/gala';
import { GalaStage } from '@/components/GalaStage';
import { Crest } from '@/components/Crest';
import { Button, ErrorBox, Spinner, cn } from '@/components/ui';

const STEP_LABEL = (s: ReturnType<typeof galaSteps>[number], cats: GalaCategory[]) =>
  s.kind === 'intro'
    ? 'Bienvenida'
    : s.kind === 'outro'
      ? 'Cierre: todos los ganadores'
      : s.kind === 'nominees'
        ? `${cats[s.cat].title}: nominados`
        : s.kind === 'winner'
          ? `${cats[s.cat].title}: ganador`
          : s.kind === 'ideal'
            ? 'Equipo ideal'
            : s.kind === 'podium'
              ? `Balón de Oro: ${s.place}.º lugar`
              : 'Balón de Oro: ganador';

export function GalaAdmin() {
  const qc = useQueryClient();
  const { byId } = useTeams();
  const seasons = useQuery({ queryKey: ['seasons-all'], queryFn: async () => ((await db().from('seasons').select('id,number,status').order('number', { ascending: false })).data ?? []) as { id: string; number: number; status: string }[] });
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const sid = seasonId ?? seasons.data?.find((s) => s.status === 'closed')?.id ?? seasons.data?.[0]?.id;
  const season = seasons.data?.find((s) => s.id === sid);
  const gala = useGala(sid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [preview, setPreview] = useState(false);
  const steps = useMemo(() => galaSteps(gala.data?.categories ?? []), [gala.data]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['gala'] });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const ok = <T,>(r: { error: { message: string } | null; data?: unknown }) => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };

  const prepare = () =>
    act(async () => {
      const cats = ok<GalaCategory[]>(await db().rpc('gala_candidates', { p_season: sid }));
      const prev = gala.data?.categories ?? [];
      const merged = cats.map((c) => ({ ...c, winner: prev.find((p) => p.key === c.key)?.winner ?? c.nominees[0]?.player_id ?? null }));
      if (gala.data) ok(await db().from('gala').update({ categories: merged, updated_at: new Date().toISOString() }).eq('id', gala.data.id));
      else ok(await db().from('gala').insert({ season_id: sid, categories: merged }));
    });
  const setWinner = (key: string, playerId: string) =>
    act(async () => {
      const cats = (gala.data!.categories ?? []).map((c) => (c.key === key ? { ...c, winner: playerId } : c));
      ok(await db().from('gala').update({ categories: cats, updated_at: new Date().toISOString() }).eq('id', gala.data!.id));
    });
  const goLive = () => act(async () => ok(await db().from('gala').update({ status: 'live', step: 0, started_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', gala.data!.id)));
  const move = (d: number) =>
    act(async () => ok(await db().from('gala').update({ step: Math.max(0, Math.min(steps.length - 1, gala.data!.step + d)), updated_at: new Date().toISOString() }).eq('id', gala.data!.id)));
  const finish = () =>
    act(async () => {
      ok(await db().from('gala').update({ step: steps.length - 1 }).eq('id', gala.data!.id));
      ok(await db().rpc('gala_finish', { p_gala: gala.data!.id }));
      await qc.invalidateQueries({ queryKey: ['balon-oro-winners'] });
    });

  return (
    <div className="space-y-5">
      <header className="relative overflow-hidden rounded-3xl p-6" style={{ background: 'radial-gradient(ellipse at 20% 0%, #facc1555, transparent 60%), linear-gradient(135deg, #1f1606, #0b0905)' }}>
        <div className="flex flex-wrap items-center gap-3">
          <Crown size={36} className="text-yellow-300" aria-hidden />
          <div className="mr-auto">
            <div className="text-xs font-bold uppercase tracking-[0.3em] text-yellow-300/80">Tú conduces</div>
            <h1 className="font-display text-4xl font-extrabold uppercase leading-none text-yellow-50">Gala del Balón de Oro</h1>
          </div>
          <select value={sid ?? ''} onChange={(e) => setSeasonId(e.target.value)} className="focus-ring min-h-10 rounded-xl border border-yellow-300/30 bg-black/40 px-3 text-sm text-yellow-50" aria-label="Temporada">
            {(seasons.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                Temporada {s.number} {s.status === 'active' ? '(en curso)' : ''}
              </option>
            ))}
          </select>
        </div>
      </header>

      {error ? <ErrorBox error={error} /> : null}
      {gala.isLoading ? (
        <Spinner />
      ) : !gala.data ? (
        <div className="card space-y-3 p-5">
          <p className="text-sm text-muted">Prepara la gala de la Temporada {season?.number}: armo los nominados de cada categoría con los números de la temporada y tú eliges a los ganadores.</p>
          <Button onClick={prepare} disabled={busy}>
            <Crown size={16} aria-hidden /> Preparar gala
          </Button>
        </div>
      ) : (
        <>
          {/* Control en vivo */}
          <section className="card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('rounded-full px-3 py-1 text-xs font-bold uppercase', gala.data.status === 'live' ? 'bg-live text-white' : gala.data.status === 'finished' ? 'bg-yellow-400/20 text-yellow-200' : 'bg-surface-2 text-muted')}>
                {gala.data.status === 'live' ? 'En vivo' : gala.data.status === 'finished' ? 'Terminada' : 'En preparación'}
              </span>
              {gala.data.status === 'live' && (
                <span className="text-sm">
                  Paso {gala.data.step + 1} de {steps.length}: <b>{STEP_LABEL(steps[gala.data.step], gala.data.categories)}</b>
                </span>
              )}
              <span className="ml-auto flex flex-wrap gap-2">
                <Link to="/gala" target="_blank" className="focus-ring rounded-xl bg-surface-2 px-3 py-2 text-sm font-semibold">
                  Ver como espectador
                </Link>
                {gala.data.status === 'draft' && (
                  <>
                    <Button variant="outline" onClick={prepare} disabled={busy}>
                      <RefreshCw size={15} aria-hidden /> Actualizar nominados
                    </Button>
                    <Button variant="outline" onClick={() => setPreview((p) => !p)}>
                      {preview ? 'Ocultar vista previa' : 'Vista previa'}
                    </Button>
                    <Button onClick={goLive} disabled={busy}>
                      <Play size={15} aria-hidden /> Empezar gala en vivo
                    </Button>
                  </>
                )}
              </span>
            </div>
            {gala.data.status === 'live' && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => move(-1)} disabled={busy || gala.data.step === 0}>
                  <ChevronLeft size={16} aria-hidden /> Anterior
                </Button>
                {gala.data.step < steps.length - 1 ? (
                  <Button onClick={() => move(1)} disabled={busy} className="min-w-48">
                    Siguiente: {STEP_LABEL(steps[gala.data.step + 1], gala.data.categories)} <ChevronRight size={16} aria-hidden />
                  </Button>
                ) : (
                  <Button onClick={finish} disabled={busy}>
                    <Square size={15} aria-hidden /> Cerrar gala y entregar premios
                  </Button>
                )}
              </div>
            )}
            {gala.data.status === 'finished' && <p className="text-sm text-muted">Los premios ya están en la vitrina de cada jugador y el Balón de Oro quedó entregado.</p>}
          </section>

          {(gala.data.status === 'live' || preview) && <GalaStage gala={gala.data} seasonNumber={season?.number} step={preview && gala.data.status !== 'live' ? undefined : gala.data.step} />}

          {/* Ganadores por categoría */}
          {gala.data.status === 'draft' && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-muted">Elige a los ganadores</h2>
              {gala.data.categories.map((c) => (
                <div key={c.key} className="card p-4">
                  <div className="mb-2">
                    <div className="font-display text-2xl font-bold uppercase">{c.title}</div>
                    <div className="text-xs text-muted">{c.subtitle}</div>
                  </div>
                  {c.key === 'ideal' ? (
                    <div className="flex flex-wrap gap-2 text-sm">
                      {c.nominees.map((n) => (
                        <span key={n.player_id} className="flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1">
                          {byId.get(n.team_id) && <Crest team={byId.get(n.team_id)!} size={18} />} {n.name} <span className="text-muted">({n.pos})</span>
                        </span>
                      ))}
                    </div>
                  ) : c.nominees.length === 0 ? (
                    <p className="text-sm text-muted">Sin candidatos esta temporada (no aparecerá en la gala).</p>
                  ) : (
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {c.nominees.map((n) => {
                        const t = byId.get(n.team_id);
                        const on = (c.winner ?? c.nominees[0]?.player_id) === n.player_id;
                        return (
                          <li key={n.player_id}>
                            <button onClick={() => setWinner(c.key, n.player_id)} disabled={busy} aria-pressed={on} className={cn('focus-ring flex w-full items-center gap-2 rounded-xl border p-2.5 text-left', on ? 'border-yellow-400 bg-yellow-400/10' : 'border-line hover:bg-surface-2')}>
                              {t && <Crest team={t} size={30} />}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold">{n.name}</span>
                                <span className="block truncate text-xs text-muted">{Object.entries(n.stats ?? {}).map(([k, v]) => `${v ?? '—'} ${k}`).join(' · ')}</span>
                              </span>
                              {on && <Crown size={16} className="text-yellow-300" aria-hidden />}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
