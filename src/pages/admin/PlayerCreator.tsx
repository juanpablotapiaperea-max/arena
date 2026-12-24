// Creador de jugador (administrador): nombre, posición, número, edad, media,
// potencial, forma, moral, contrato y sueldo; lo mete al equipo que elijas.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { salaryFor } from '@shared/data/generate';
import { db } from '@/lib/supabase';
import { usePlayers, useTeams } from '@/lib/hooks';
import { textOn } from '@/lib/theme';
import type { Position } from '@/lib/types';
import { Crest } from '@/components/Crest';
import { Button, ErrorBox, Input, Label, cn, money } from '@/components/ui';

const POS: { k: Position; label: string }[] = [
  { k: 'F', label: 'Delantero' },
  { k: 'D', label: 'Defensa' },
  { k: 'G', label: 'Portero' },
];

function Slider({ id, label, value, min, max, onChange, hint }: { id: string; label: string; value: number; min: number; max: number; onChange: (v: number) => void; hint?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className="font-display text-2xl font-bold tabular">{value}</span>
      </div>
      <input id={id} type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[rgb(var(--team-primary))]" />
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function PlayerCreator() {
  const { teams, byId } = useTeams();
  const sorted = useMemo(() => teams.slice().sort((a, b) => a.name.localeCompare(b.name, 'es')), [teams]);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [teamId, setTeamId] = useState<string>('');
  const [pos, setPos] = useState<Position>('F');
  const [number, setNumber] = useState<number | ''>('');
  const [age, setAge] = useState(24);
  const [rating, setRating] = useState(85);
  const [potential, setPotential] = useState(90);
  const [form, setForm] = useState(60);
  const [morale, setMorale] = useState(60);
  const [contract, setContract] = useState(3);
  const [salary, setSalary] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const team = teamId ? byId.get(teamId) : undefined;
  const roster = usePlayers(teamId || undefined);
  const taken = new Set((roster.data ?? []).filter((p) => !p.retired).map((p) => p.number));
  const freeNumbers = Array.from({ length: 99 }, (_, i) => i + 1).filter((n) => !taken.has(n));
  const num = number === '' ? freeNumbers[0] ?? 99 : number;
  const autoSalary = salaryFor(rating, age);
  const pay = salary === '' ? autoSalary : salary;
  const pot = Math.max(potential, rating);
  const c = team?.primary_color ?? '#334155';

  const create = async () => {
    setError(null);
    if (!first.trim() || !last.trim()) return setError(new Error('Escribe nombre y apellido'));
    if (!teamId) return setError(new Error('Elige el equipo'));
    if (taken.has(num)) return setError(new Error(`El número ${num} ya lo usa alguien en ${team?.name}`));
    setBusy(true);
    try {
      const { data, error: err } = await db()
        .from('players')
        .insert({
          first_name: first.trim(),
          last_name: last.trim(),
          team_id: teamId,
          position: pos,
          number: num,
          age,
          rating,
          potential: pot,
          form,
          morale,
          salary: pay,
          contract_years: contract,
        })
        .select('id')
        .single();
      if (err) throw new Error(err.message);
      await qc.invalidateQueries({ queryKey: ['players'] });
      await qc.invalidateQueries({ queryKey: ['teams'] });
      navigate(`/jugadores/${data.id}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-4xl font-extrabold uppercase leading-none">Creador de jugador</h1>
        <p className="mt-1 text-sm text-muted">Configúralo y mételo al equipo que quieras. Juega desde el siguiente partido de su equipo.</p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="card space-y-5 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="pc-first">Nombre</Label>
              <Input id="pc-first" value={first} onChange={(e) => setFirst(e.target.value)} placeholder="Ej. Juan Pablo" />
            </div>
            <div>
              <Label htmlFor="pc-last">Apellido</Label>
              <Input id="pc-last" value={last} onChange={(e) => setLast(e.target.value)} placeholder="Ej. Tapia" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="pc-team">Equipo</Label>
              <select id="pc-team" value={teamId} onChange={(e) => setTeamId(e.target.value)} className="focus-ring min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm">
                <option value="">Elige un equipo…</option>
                {sorted.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.division ? `· ${t.division === 1 ? 'Primera' : 'Segunda'}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="pc-num">Número</Label>
              <Input id="pc-num" type="number" min={0} max={99} value={number} placeholder={`${num} (libre)`} onChange={(e) => setNumber(e.target.value === '' ? '' : Math.max(0, Math.min(99, Number(e.target.value))))} />
              {teamId && number !== '' && taken.has(number) && <p className="text-xs text-loss">Ese número ya está ocupado en {team?.name}.</p>}
            </div>
          </div>

          <div>
            <Label>Posición</Label>
            <div className="flex gap-2">
              {POS.map((p) => (
                <button key={p.k} onClick={() => setPos(p.k)} aria-pressed={pos === p.k} className={cn('focus-ring min-h-11 flex-1 rounded-xl border text-sm font-semibold', pos === p.k ? 'border-primary bg-primary/15' : 'border-line text-muted')}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Slider id="pc-rating" label="Media" value={rating} min={40} max={100} onChange={(v) => { setRating(v); if (potential < v) setPotential(v); }} hint="Su calidad actual: decide sus líneas y su rendimiento." />
            <Slider id="pc-pot" label="Potencial" value={pot} min={rating} max={100} onChange={setPotential} hint="Hasta dónde puede crecer con los años." />
            <Slider id="pc-age" label="Edad" value={age} min={16} max={40} onChange={setAge} />
            <Slider id="pc-contract" label="Contrato (años)" value={contract} min={1} max={5} onChange={setContract} />
            <Slider id="pc-form" label="Forma" value={form} min={0} max={100} onChange={setForm} hint="Cómo llega: sube o baja un poco su rendimiento." />
            <Slider id="pc-morale" label="Moral" value={morale} min={0} max={100} onChange={setMorale} />
          </div>

          <div>
            <Label htmlFor="pc-salary">Sueldo por temporada</Label>
            <Input id="pc-salary" type="number" min={0} step={10000} value={salary} placeholder={`${money(autoSalary)} (sugerido)`} onChange={(e) => setSalary(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))} />
            <p className="text-xs text-muted">Déjalo vacío para usar el sugerido según su media y edad.</p>
          </div>

          {error ? <ErrorBox error={error} /> : null}
          <Button onClick={create} disabled={busy} className="w-full sm:w-auto">
            <UserPlus size={16} aria-hidden /> {busy ? 'Creando…' : 'Crear jugador'}
          </Button>
        </section>

        {/* Vista previa */}
        <aside>
          <div className="sticky top-20 overflow-hidden rounded-[2rem] border border-white/10 p-6 text-white" style={{ background: `radial-gradient(ellipse at 85% 0%, ${team?.secondary_color ?? c}55, transparent 55%), linear-gradient(135deg, ${c}, #0a0a10 75%)` }}>
            <div className="pointer-events-none absolute -right-4 -top-8 select-none font-display text-[10rem] font-extrabold leading-none text-white/10" aria-hidden>
              {num}
            </div>
            <div className="relative">
              {team && <Crest team={team} size={64} />}
              <div className="mt-3 text-xs font-bold uppercase tracking-[0.3em] text-white/70">
                {POS.find((p) => p.k === pos)?.label} · #{num} · {age} años
              </div>
              <div className="font-display text-5xl font-extrabold uppercase leading-[0.9]">
                {first || 'Nombre'}
                <br />
                {last || 'Apellido'}
              </div>
              {team && (
                <span className="mt-2 inline-block rounded-lg px-2 py-0.5 text-sm font-bold" style={{ background: team.secondary_color, color: textOn(team.secondary_color) }}>
                  {team.name}
                </span>
              )}
              <div className="mt-5 grid grid-cols-3 gap-2">
                {[
                  ['Media', rating],
                  ['Potencial', pot],
                  ['Forma', form],
                ].map(([l, v]) => (
                  <div key={l} className="rounded-2xl bg-black/30 px-2 py-2 text-center">
                    <div className="font-display text-3xl font-extrabold tabular">{v}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70">{l}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 text-sm text-white/70">
                {money(pay)} por temporada · contrato de {contract} {contract === 1 ? 'año' : 'años'}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
