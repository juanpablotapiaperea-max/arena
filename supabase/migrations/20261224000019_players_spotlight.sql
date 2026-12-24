-- Jugadores visibles: ficha de cada jugador y las figuras del momento.

/** Ficha pública de un jugador: carrera, temporadas, premios, títulos y últimos partidos. */
create or replace function public.player_profile(p_player uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with p as (select id, first_name, last_name, number, position::text pos, age, team_id, retired from players where id = p_player),
  s as (
    select pes.*, e.name ename, e.status estatus, e.champion_team_id, se.number season, split_part(e.name, ' · ', 1) comp,
           coalesce((e.config ->> 'weight')::numeric, 1) / 2 f
    from player_edition_stats pes join editions e on e.id = pes.edition_id join seasons se on se.id = e.season_id
    where pes.player_id = p_player
  ),
  recent as (
    select m.id, m.finished_at, m.home_team_id, m.away_team_id, m.home_score, m.away_score, m.edition_id, x
    from matches m join match_boxes b on b.match_id = m.id, jsonb_array_elements(b.players) x
    where m.status = 'finished' and x ->> 'playerId' = p_player::text
    order by m.finished_at desc nulls last limit 10
  )
  select jsonb_build_object(
    'player', (select to_jsonb(p) from p),
    'career', (select jsonb_build_object('gp', coalesce(sum(gp), 0), 'goals', coalesce(sum(goals), 0), 'assists', coalesce(sum(assists), 0), 'mvps', coalesce(sum(mvps), 0),
                 'hat_tricks', coalesce(sum(hat_tricks), 0), 'gwg', coalesce(sum(gwg), 0), 'goalie_gp', coalesce(sum(goalie_gp), 0), 'wins', coalesce(sum(wins), 0),
                 'shutouts', coalesce(sum(shutouts), 0), 'saves', coalesce(sum(saves), 0), 'goals_against', coalesce(sum(goals_against), 0),
                 'value', round(coalesce(sum(f * (goals + assists + 2 * mvps)), 0), 1)) from s),
    'seasons', (select coalesce(jsonb_agg(jsonb_build_object('season', season, 'comp', comp, 'team_id', team_id, 'gp', gp, 'goals', goals, 'assists', assists, 'mvps', mvps,
                 'goalie_gp', goalie_gp, 'wins', wins, 'shutouts', shutouts, 'saves', saves, 'goals_against', goals_against, 'champion', estatus = 'finished' and team_id = champion_team_id)
                 order by season desc, f desc), '[]') from s),
    'titles', (select coalesce(jsonb_agg(ename order by season desc), '[]') from s where estatus = 'finished' and team_id = champion_team_id),
    'awards', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'label', label) order by created_at desc), '[]') from awards where player_id = p_player),
    'recent', (select coalesce(jsonb_agg(jsonb_build_object('match_id', id, 'date', finished_at, 'home', home_team_id, 'away', away_team_id, 'hs', home_score, 'as', away_score,
                 'side', x ->> 'side', 'goals', (x ->> 'goals')::int, 'assists', (x ->> 'assists')::int, 'mvp', coalesce((x ->> 'isMvp')::boolean, false),
                 'saves', (x ->> 'saves')::int, 'goalie', coalesce((x ->> 'isGoalie')::boolean, false)) order by finished_at desc), '[]') from recent)
  );
$$;
revoke all on function public.player_profile(uuid) from public, anon;
grant execute on function public.player_profile(uuid) to authenticated;

/**
 * Figuras del momento: lo mejor de los últimos partidos jugados (los 60 más
 * recientes), con más peso en las competiciones grandes.
 */
create or replace function public.hot_players(p_limit int default 8)
returns table (player_id uuid, team_id uuid, name text, number int, pos text, gp bigint, goals bigint, assists bigint, mvps bigint, score numeric)
language sql stable security definer set search_path = public as $$
  with m as (
    select m.id, coalesce((e.config ->> 'weight')::numeric, 1) / 2 f
    from matches m join editions e on e.id = m.edition_id
    where m.status = 'finished' order by m.finished_at desc nulls last limit 60
  ), x as (
    select (p ->> 'playerId')::uuid pid, m.f, (p ->> 'goals')::int g, (p ->> 'assists')::int a, coalesce((p ->> 'isMvp')::boolean, false) mvp
    from m join match_boxes b on b.match_id = m.id, jsonb_array_elements(b.players) p
    where (p ->> 'playerId') ~ '^[0-9a-f]{8}-'
  )
  select pl.id, pl.team_id, pl.first_name || ' ' || pl.last_name, pl.number::int, pl.position::text,
         count(*), sum(x.g), sum(x.a), sum(case when x.mvp then 1 else 0 end),
         round(sum(x.f * (x.g + x.a + case when x.mvp then 2 else 0 end)), 1) score
  from x join players pl on pl.id = x.pid and not pl.retired
  group by pl.id
  order by score desc, sum(x.g) desc
  limit greatest(1, least(p_limit, 30));
$$;
revoke all on function public.hot_players(int) from public, anon;
grant execute on function public.hot_players(int) to authenticated;
