-- Gala del Balón de Oro: una ceremonia por temporada con muchas categorías.
-- El administrador la prepara (nominados automáticos, él elige ganadores), la
-- conduce paso a paso y todos la ven sincronizada. Al cerrar, los premios
-- quedan en la vitrina de cada jugador.

do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'awards'::regclass and contype = 'c' loop
    execute format('alter table awards drop constraint %I', c);
  end loop;
end $$;
alter table awards add constraint awards_kind_check check (kind in ('top_scorer', 'top_assists', 'mvp', 'best_goalie', 'balon_oro', 'gala'));

create table if not exists gala (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null unique references seasons(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'live', 'finished')),
  step int not null default 0,
  categories jsonb not null default '[]',
  started_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table gala enable row level security;
drop policy if exists gala_read on gala;
create policy gala_read on gala for select to authenticated using (status <> 'draft' or public.is_admin());
drop policy if exists gala_admin on gala;
create policy gala_admin on gala for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on gala to authenticated;
do $$ begin
  alter publication supabase_realtime add table gala;
exception when others then null;
end $$;

/**
 * Candidatos de cada categoría (5 por categoría, el primero es el sugerido).
 * Todo ponderado por la importancia de la competición (Primera = 1, Segunda 0.25),
 * salvo la categoría de Segunda División.
 */
create or replace function public.gala_candidates(p_season uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  sid uuid := coalesce(p_season, (select id from seasons where status = 'active' order by number desc limit 1));
  out jsonb := '[]';
begin
  if not (public.is_admin() or session_user = 'postgres' or coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') = 'service_role') then
    raise exception 'Solo el administrador';
  end if;
  drop table if exists _p;
  drop table if exists _n;

  create temp table _p on commit drop as
  with s as (
    select pes.*, coalesce((e.config ->> 'weight')::numeric, 1) / 2 f, coalesce(e.config ->> 'competitionKey', '') ck
    from player_edition_stats pes join editions e on e.id = pes.edition_id
    where e.season_id = sid
  )
  select s.player_id,
         (array_agg(s.team_id order by s.gp desc))[1] team_id,
         sum(s.gp) gp, sum(s.goals) goals, sum(s.assists) assists, sum(s.mvps) mvps, sum(s.gwg) gwg, sum(s.plus_minus) pm,
         sum(s.goalie_gp) ggp, sum(s.wins) gwins, sum(s.shutouts) so, sum(s.saves) saves, sum(s.goals_against) ga,
         sum(s.f * (s.goals + s.assists + 2 * s.mvps)) value,
         sum(s.f * s.goals) wgoals, sum(s.f * s.assists) wassists,
         sum(s.f * (2 * s.gwg + s.mvps)) clutch,
         sum(s.f * (s.wins + 2 * s.shutouts)) gvalue,
         sum(case when s.ck = 'segunda' then s.goals + s.assists + 2 * s.mvps else 0 end) seg_value,
         sum(case when s.ck = 'segunda' then s.gp else 0 end) seg_gp,
         sum(case when s.ck = 'segunda' then s.goals + s.assists else 0 end) seg_pts
  from s group by s.player_id;

  create temp table _n on commit drop as
  select x.*, p.first_name || ' ' || p.last_name pname, p.number, p.position::text pos, p.age
  from _p x join players p on p.id = x.player_id and not p.retired;

  -- Cada categoría: clave, título, subtítulo, nominados.
  out := jsonb_build_array(
    jsonb_build_object('key', 'revelacion', 'title', 'Revelación del año', 'subtitle', 'El mejor jugador de 22 años o menos',
      'nominees', (select coalesce(jsonb_agg(n order by ord), '[]') from (select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('Goles', goals, 'Asist.', assists, 'PJ', gp)) n, row_number() over (order by value desc) ord from _n where age <= 22 and pos <> 'G' and gp > 0 order by value desc limit 5) z)),
    jsonb_build_object('key', 'portero', 'title', 'Guante de Oro', 'subtitle', 'El mejor portero de la temporada',
      'nominees', (select coalesce(jsonb_agg(n order by ord), '[]') from (select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('Victorias', gwins, 'En cero', so, '% atajadas', round(100 * saves::numeric / nullif(saves + ga, 0), 1))) n, row_number() over (order by gvalue desc) ord from _n where pos = 'G' and ggp >= 5 order by gvalue desc limit 5) z)),
    jsonb_build_object('key', 'defensa', 'title', 'Muro del año', 'subtitle', 'El mejor defensa',
      'nominees', (select coalesce(jsonb_agg(n order by ord), '[]') from (select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('Puntos', goals + assists, '+/-', pm, 'PJ', gp)) n, row_number() over (order by value + 0.3 * pm desc) ord from _n where pos = 'D' and gp > 0 order by value + 0.3 * pm desc limit 5) z)),
    jsonb_build_object('key', 'asistidor', 'title', 'Rey de las asistencias', 'subtitle', 'El que pone los pases de gol',
      'nominees', (select coalesce(jsonb_agg(n order by ord), '[]') from (select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('Asist.', assists, 'Goles', goals, 'PJ', gp)) n, row_number() over (order by wassists desc) ord from _n where gp > 0 order by wassists desc limit 5) z)),
    jsonb_build_object('key', 'goleador', 'title', 'Bota de Oro', 'subtitle', 'El máximo goleador (los goles de Primera, OHL y CHAMPIONS pesan más)',
      'nominees', (select coalesce(jsonb_agg(n order by ord), '[]') from (select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('Goles', goals, 'Asist.', assists, 'PJ', gp)) n, row_number() over (order by wgoals desc) ord from _n where gp > 0 order by wgoals desc limit 5) z)),
    jsonb_build_object('key', 'decisivo', 'title', 'Jugador decisivo', 'subtitle', 'Goles del triunfo y MVP de partido',
      'nominees', (select coalesce(jsonb_agg(n order by ord), '[]') from (select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('Goles del triunfo', gwg, 'MVP', mvps, 'PJ', gp)) n, row_number() over (order by clutch desc) ord from _n where gp > 0 order by clutch desc limit 5) z)),
    jsonb_build_object('key', 'segunda', 'title', 'Estrella de Segunda División', 'subtitle', 'El mejor de la categoría de plata',
      'nominees', (select coalesce(jsonb_agg(n order by ord), '[]') from (select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('Puntos', seg_pts, 'PJ', seg_gp)) n, row_number() over (order by seg_value desc) ord from _n where seg_gp > 0 and pos <> 'G' order by seg_value desc limit 5) z)),
    jsonb_build_object('key', 'ideal', 'title', 'Equipo ideal', 'subtitle', 'Un portero, dos defensas y tres delanteros',
      'nominees', (
        select coalesce(jsonb_agg(n order by ord), '[]') from (
          select jsonb_build_object('player_id', player_id, 'team_id', team_id, 'name', pname, 'number', number, 'pos', pos, 'age', age, 'stats', jsonb_build_object('PJ', gp)) n, ord from (
            (select *, 1 ord from _n where pos = 'G' and ggp >= 5 order by gvalue desc limit 1)
            union all (select *, 2 from _n where pos = 'D' and gp > 0 order by value desc limit 2)
            union all (select *, 3 from _n where pos = 'F' and gp > 0 order by value desc limit 3)
          ) q
        ) z)),
    jsonb_build_object('key', 'balon_oro', 'title', 'Balón de Oro', 'subtitle', 'El mejor jugador de la temporada',
      'nominees', (
        select coalesce(jsonb_agg(jsonb_build_object('player_id', c.player_id, 'team_id', c.team_id, 'name', p.first_name || ' ' || p.last_name, 'number', p.number, 'pos', p.position, 'age', p.age,
               'stats', jsonb_build_object('Goles', c.goals, 'Asist.', c.assists, 'MVP', c.mvps, 'PJ', c.gp), 'titles', c.titles) order by c.score desc), '[]')
        from public._balon_oro_core(sid, 10) c join players p on p.id = c.player_id))
  );
  return out;
end $$;
revoke all on function public.gala_candidates(uuid) from public, anon;
grant execute on function public.gala_candidates(uuid) to authenticated, service_role;

/** Cierra la gala: los ganadores quedan como premios (y el Balón de Oro como tal). */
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
        select g.season_id, 'gala', p.id, p.team_id, 'Equipo ideal · Temporada ' || sn from players p where p.id = w::uuid;
        n := n + 1;
      end loop;
    elsif c ->> 'winner' is not null then
      if c ->> 'key' = 'balon_oro' then
        delete from awards where season_id = g.season_id and kind = 'balon_oro';
        insert into awards (season_id, kind, player_id, team_id, label)
        select g.season_id, 'balon_oro', p.id, p.team_id, 'Balón de Oro · Temporada ' || sn from players p where p.id = (c ->> 'winner')::uuid;
      else
        insert into awards (season_id, kind, player_id, team_id, label)
        select g.season_id, 'gala', p.id, p.team_id, (c ->> 'title') || ' · Temporada ' || sn from players p where p.id = (c ->> 'winner')::uuid;
      end if;
      n := n + 1;
    end if;
  end loop;
  update gala set status = 'finished', updated_at = now() where id = p_gala;
  return n;
end $$;
revoke all on function public.gala_finish(uuid) from public, anon;
grant execute on function public.gala_finish(uuid) to authenticated;
