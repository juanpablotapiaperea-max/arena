// Gala del Balón de Oro para los espectadores: en vivo, sincronizada con lo que
// conduce el administrador; al terminar queda la lista de ganadores.
import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Crown, Maximize } from 'lucide-react';
import { db } from '@/lib/supabase';
import { useGala } from '@/lib/gala';
import { GalaStage } from '@/components/GalaStage';
import { Spinner } from '@/components/ui';

export function GalaPage() {
  const gala = useGala();
  const stage = useRef<HTMLDivElement>(null);
  const full = () => {
    const el = stage.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    if (!el) return;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => undefined);
    else el.webkitRequestFullscreen?.();
  };
  const season = useQuery({
    queryKey: ['season-number', gala.data?.season_id],
    enabled: !!gala.data,
    queryFn: async () => (await db().from('seasons').select('number').eq('id', gala.data!.season_id).single()).data?.number as number,
  });
  if (gala.isLoading) return <Spinner />;
  if (!gala.data)
    return (
      <div className="relative overflow-hidden rounded-[2rem] p-10 text-center" style={{ background: 'radial-gradient(ellipse at 50% 0%, #facc1533, transparent 60%), #07060a' }}>
        <Crown size={48} className="mx-auto text-yellow-300" aria-hidden />
        <h1 className="mt-3 font-display text-5xl font-extrabold uppercase text-white">Gala del Balón de Oro</h1>
        <p className="mx-auto mt-2 max-w-md text-white/60">Al terminar la temporada se celebra la gala: Bota de Oro, Guante de Oro, Revelación, Equipo ideal y el Balón de Oro. Aquí la verás en vivo.</p>
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {gala.data.status === 'live' && (
          <span className="flex items-center gap-2 text-sm font-semibold text-live">
            <span className="h-2 w-2 animate-pulse rounded-full bg-live" aria-hidden /> En vivo
          </span>
        )}
        <button onClick={full} className="focus-ring ml-auto inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-sm font-semibold">
          <Maximize size={15} aria-hidden /> Pantalla completa
        </button>
      </div>
      <div ref={stage} className="overflow-y-auto bg-[#07060a]">
        <GalaStage gala={gala.data} seasonNumber={season.data} />
      </div>
    </div>
  );
}
