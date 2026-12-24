import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from './ui';

/** Nombre de jugador que lleva a su ficha. */
export function PlayerLink({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <Link to={`/jugadores/${id}`} className={cn('focus-ring rounded hover:underline hover:underline-offset-2', className)}>
      {children}
    </Link>
  );
}
