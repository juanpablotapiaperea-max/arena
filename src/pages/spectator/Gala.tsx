// Gala del Balón de Oro para los espectadores: en vivo, sincronizada con lo que
// conduce el administrador; al terminar queda la lista de ganadores.
import { useQuery } from '@tanstack/react-query';
import { Crown } from 'lucide-react';
import { db } from '@/lib/supabase';
import { useGala } from '@/lib/gala';
import { GalaStage } from '@/components/GalaStage';
import { Spinner } from '@/components/ui';

export function GalaPage() {
  const gala = useGala();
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
      {gala.data.status === 'live' && (
        <div className="flex items-center gap-2 text-sm font-semibold text-live">
          <span className="h-2 w-2 animate-pulse rounded-full bg-live" aria-hidden /> En vivo
        </div>
      )}
      <GalaStage gala={gala.data} seasonNumber={season.data} />
    </div>
  );
}
