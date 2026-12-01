// Gestión de usuarios del administrador: crear códigos, regenerarlos, cambiar
// rol o club y silenciar en el chat. El código se guarda solo como hash
// (contraseña de Supabase Auth) y se muestra una única vez.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, loginSlug, newAccessCode, requireAdmin, serviceClient, USER_EMAIL_DOMAIN } from '../_shared/admin.ts';

/**
 * Entrada del administrador con su nombre de usuario. Su cuenta usa su correo
 * real, así que el nombre se resuelve aquí, en el servidor: el correo nunca
 * sale hacia el navegador. Devuelve la sesión (falta el segundo factor).
 */
async function adminLogin(body: { name?: string; password?: string }): Promise<Response> {
  const fail = json({ error: 'Usuario o contraseña incorrectos' }, 401);
  const name = String(body.name ?? '').trim();
  const password = String(body.password ?? '').trim();
  if (!name || !password) return fail;
  const db = serviceClient();
  const slug = loginSlug(name);
  const { data: admins } = await db.from('profiles').select('id,login_slug,display_name').eq('role', 'admin');
  const match = (admins ?? []).find((a) => a.login_slug === slug || loginSlug(a.display_name ?? '') === slug);
  if (!match) return fail;
  const { data: u } = await db.auth.admin.getUserById(match.id);
  const email = u?.user?.email;
  if (!email) return fail;
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error || !data.session) return fail;
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
}

/**
 * "Olvidé mi contraseña" del administrador con su nombre de usuario: el enlace
 * llega a su correo; aquí no se revela si el usuario existe ni cuál es el correo.
 */
async function adminRecover(body: { name?: string; redirectTo?: string }): Promise<Response> {
  const ok = json({ ok: true });
  const name = String(body.name ?? '').trim();
  const site = Deno.env.get('SITE_URL') ?? 'https://arena-eight-tan.vercel.app';
  const redirectTo = typeof body.redirectTo === 'string' && body.redirectTo.startsWith(site) ? body.redirectTo : `${site}/admin/login?nueva=1`;
  if (!name) return ok;
  const db = serviceClient();
  const slug = loginSlug(name);
  const { data: admins } = await db.from('profiles').select('id,login_slug,display_name').eq('role', 'admin');
  const match = (admins ?? []).find((a) => a.login_slug === slug || loginSlug(a.display_name ?? '') === slug);
  if (!match) return ok;
  const { data: u } = await db.auth.admin.getUserById(match.id);
  if (!u?.user?.email) return ok;
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
  const { error } = await anon.auth.resetPasswordForEmail(u.user.email, { redirectTo });
  if (error) console.error('recover', error.message);
  return ok;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const pre = await req.clone().json().catch(() => ({}));
  if (pre?.action === 'login') return adminLogin(pre);
  if (pre?.action === 'recover') return adminRecover(pre);
  const admin = await requireAdmin(req);
  if (admin instanceof Response) return admin;
  const db = serviceClient();

  const body = await req.json().catch(() => ({}));
  const log = (action: string, entityId: string, before: unknown, after: unknown) =>
    db.from('admin_log').insert({ actor: admin.userId, action, entity: 'profiles', entity_id: entityId, before, after });

  try {
    switch (body.action) {
      case 'create': {
        const name = String(body.name ?? '').trim();
        const role = body.role === 'owner' ? 'owner' : 'spectator';
        const slug = loginSlug(name);
        if (slug.length < 2) return json({ error: 'Nombre demasiado corto' }, 400);
        if (role === 'owner' && !body.clubTeamId) return json({ error: 'Un dueño necesita un club' }, 400);

        const { data: exists } = await db.from('profiles').select('id').eq('login_slug', slug).maybeSingle();
        if (exists) return json({ error: 'Ya existe un usuario con ese nombre' }, 409);

        const code = newAccessCode();
        const { data: created, error } = await db.auth.admin.createUser({
          email: `${slug}@${USER_EMAIL_DOMAIN}`,
          password: code,
          email_confirm: true,
          user_metadata: { display_name: name },
        });
        if (error) throw error;

        const { data: settings } = await db.from('settings').select('value').eq('key', 'betting').maybeSingle();
        const credits = Number(settings?.value?.initialCredits ?? 1000);
        const profile = {
          id: created.user.id,
          display_name: name,
          login_slug: slug,
          role,
          club_team_id: role === 'owner' ? body.clubTeamId : null,
          credits,
        };
        const { error: pErr } = await db.from('profiles').insert(profile);
        if (pErr) {
          await db.auth.admin.deleteUser(created.user.id);
          throw pErr;
        }
        await log('INSERT', created.user.id, null, profile);
        return json({ code });
      }

      case 'reset_code': {
        const code = newAccessCode();
        const { error } = await db.auth.admin.updateUserById(body.userId, { password: code });
        if (error) throw error;
        await log('custom', body.userId, null, { reset_code: true });
        return json({ code });
      }

      case 'set_role': {
        const { data: before } = await db.from('profiles').select('*').eq('id', body.userId).single();
        const patch = {
          role: body.role === 'owner' ? 'owner' : 'spectator',
          club_team_id: body.role === 'owner' ? body.clubTeamId : null,
        };
        const { error } = await db.from('profiles').update(patch).eq('id', body.userId);
        if (error) throw error;
        await log('UPDATE', body.userId, before, { ...before, ...patch });
        return json({ ok: true });
      }

      case 'mute': {
        const minutes = Math.max(0, Math.min(60 * 24 * 7, Number(body.minutes ?? 60)));
        const until = minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
        const { error } = await db.from('profiles').update({ muted_until: until }).eq('id', body.userId);
        if (error) throw error;
        await log('custom', body.userId, null, { muted_until: until });
        return json({ ok: true });
      }

      default:
        return json({ error: 'Acción desconocida' }, 400);
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
