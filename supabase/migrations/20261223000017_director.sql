-- Modo director: el administrador elige qué se juega y cuándo. Los partidos
-- destacados se apartan como eventos en vivo y algunos se viven en "modo experiencia".
alter table matches add column if not exists experience boolean not null default false;
alter table matches add column if not exists featured_checked boolean not null default false;

-- Ya no hay días automáticos: nada arranca solo.
update settings set value = jsonb_set(value, '{autoStart}', 'false'::jsonb) where key = 'calendar';
