-- Los premios de temporada (gala y Balón de Oro) se quedan con el equipo en el
-- que el jugador jugó esa temporada, no con el que tenga después de un fichaje.

create or replace function public.season_team(p_player uuid, p_season uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select s.team_id from player_edition_stats s join editions e on e.id = s.edition_id
  where s.player_id = p_player and e.season_id = p_season
  group by s.team_id order by sum(s.gp) desc limit 1;
$$;
revoke all on function public.season_team(uuid, uuid) from public, anon;
grant execute on function public.season_team(uuid, uuid) to authenticated, service_role;

-- Corrige los que ya se entregaron.
update awards a set team_id = coalesce(public.season_team(a.player_id, a.season_id), a.team_id)
where a.kind in ('gala', 'balon_oro') and a.season_id is not null and a.player_id is not null;

-- Al cerrar una gala, el equipo de la temporada.
create or replace function public.gala_finish(p_gala uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  g gala;
  c jsonb;
  w text;
  n int := 0;
  sn int;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into g from gala where id = p_gala;
  if not found then raise exception 'No existe la gala'; end if;
  select number into sn from seasons where id = g.season_id;
  delete from awards where season_id = g.season_id and kind = 'gala';
  for c in select * from jsonb_array_elements(g.categories) loop
    if c ->> 'key' = 'ideal' then
      for w in select x ->> 'player_id' from jsonb_array_elements(c -> 'nominees') x loop
        insert into awards (season_id, kind, player_id, team_id, label)
        select g.season_id, 'gala', p.id, coalesce(public.season_team(p.id, g.season_id), p.team_id), 'Equipo ideal · Temporada ' || sn from players p where p.id = w::uuid;
        n := n + 1;
      end loop;
    elsif c ->> 'winner' is not null then
      if c ->> 'key' = 'balon_oro' then
        delete from awards where season_id = g.season_id and kind = 'balon_oro';
        insert into awards (season_id, kind, player_id, team_id, label)
        select g.season_id, 'balon_oro', p.id, coalesce(public.season_team(p.id, g.season_id), p.team_id), 'Balón de Oro · Temporada ' || sn from players p where p.id = (c ->> 'winner')::uuid;
      else
        insert into awards (season_id, kind, player_id, team_id, label)
        select g.season_id, 'gala', p.id, coalesce(public.season_team(p.id, g.season_id), p.team_id), (c ->> 'title') || ' · Temporada ' || sn from players p where p.id = (c ->> 'winner')::uuid;
      end if;
      n := n + 1;
    end if;
  end loop;
  update gala set status = 'finished', updated_at = now() where id = p_gala;
  return n;
end $$;
revoke all on function public.gala_finish(uuid) from public, anon;
grant execute on function public.gala_finish(uuid) to authenticated;
