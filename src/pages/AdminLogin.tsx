import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { Button, ErrorBox, Input, Label } from "@/components/ui";
import { Brand } from "./Login";

/**
 * Acceso del administrador: correo y contraseña, más un segundo factor
 * (código de una app autenticadora). La primera vez se registra el factor.
 */
export function AdminLoginPage() {
  const { session, profile, aal, signInAdmin, refresh, signOut } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [enroll, setEnroll] = useState<{
    factorId: string;
    qr: string;
    secret: string;
  } | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);

  const navigate = useNavigate();
  // Llegó desde el enlace de "Olvidé mi contraseña": tras su código elige una nueva.
  const [recovering] = useState(
    () =>
      new URLSearchParams(window.location.search).has("nueva") ||
      window.location.hash.includes("type=recovery"),
  );
  const [mode, setMode] = useState<"login" | "forgot" | "sent">("login");
  const [newPass, setNewPass] = useState("");
  const [newPass2, setNewPass2] = useState("");
  const needsMfa = !!session && profile?.role === "admin" && aal !== "aal2";

  useEffect(() => {
    if (!needsMfa || !supabase) return;
    (async () => {
      const { data } = await supabase.auth.mfa.listFactors();
      const verified = data?.totp?.find((f) => f.status === "verified");
      if (verified) {
        setFactorId(verified.id);
      } else {
        const { data: e, error: err } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: "ARENA admin",
        });
        if (err) setError(err);
        else if (e)
          setEnroll({
            factorId: e.id,
            qr: e.totp.qr_code,
            secret: e.totp.secret,
          });
      }
    })();
  }, [needsMfa]);

  if (profile?.role === "admin" && aal === "aal2" && !recovering)
    return <Navigate to="/admin" replace />;

  const sendRecovery = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    try {
      const login = email.trim();
      const redirectTo = `${window.location.origin}/admin/login?nueva=1`;
      if (login.includes("@"))
        await supabase.auth.resetPasswordForEmail(login, { redirectTo });
      else
        await supabase.functions.invoke("admin-users", {
          body: { action: "recover", name: login, redirectTo },
        });
      setMode("sent");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const saveNewPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    if (newPass.length < 8)
      return setError(new Error("Usa al menos 8 caracteres"));
    if (newPass !== newPass2)
      return setError(new Error("Las contraseñas no coinciden"));
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.updateUser({
        password: newPass,
      });
      if (err) throw new Error(`No se pudo cambiar: ${err.message}`);
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  if (profile && profile.role !== "admin") return <Navigate to="/" replace />;

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInAdmin(email, password);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitTotp = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    try {
      const id = enroll?.factorId ?? factorId;
      if (!id) throw new Error("No hay factor registrado");
      const { error: err } = await supabase.auth.mfa.challengeAndVerify({
        factorId: id,
        code: totp.trim(),
      });
      if (err) throw new Error("Código incorrecto");
      await refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4 py-10">
      <Brand />
      <p className="mt-2 text-sm text-muted">Panel de administración</p>

      {session && profile?.role === "admin" && aal === "aal2" && recovering ? (
        <form onSubmit={saveNewPassword} className="card mt-10 space-y-4 p-5">
          <p className="text-sm text-muted">
            Elige tu nueva contraseña. La usarás junto con tu código de 6
            dígitos.
          </p>
          <div>
            <Label htmlFor="np1">Nueva contraseña</Label>
            <Input
              id="np1"
              type="password"
              autoComplete="new-password"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="np2">Repítela</Label>
            <Input
              id="np2"
              type="password"
              autoComplete="new-password"
              value={newPass2}
              onChange={(e) => setNewPass2(e.target.value)}
              required
            />
          </div>
          {error ? <ErrorBox error={error} /> : null}
          <Button className="w-full" disabled={busy}>
            Guardar y entrar
          </Button>
        </form>
      ) : !session && mode === "sent" ? (
        <div className="card mt-10 space-y-4 p-5">
          <p className="text-sm">
            Si la cuenta existe, te llegó un correo con un enlace para crear una
            contraseña nueva. Revisa también la carpeta de spam.
          </p>
          <p className="text-sm text-muted">
            Ábrelo en este mismo dispositivo. Después te pedirá tu código de 6
            dígitos y tu nueva contraseña.
          </p>
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => setMode("login")}
          >
            Volver
          </Button>
        </div>
      ) : !session && mode === "forgot" ? (
        <form onSubmit={sendRecovery} className="card mt-10 space-y-4 p-5">
          <p className="text-sm text-muted">
            Te mandamos un enlace a tu correo para crear una contraseña nueva.
          </p>
          <div>
            <Label htmlFor="email">Usuario o correo</Label>
            <Input
              id="email"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="admin o tu correo"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {error ? <ErrorBox error={error} /> : null}
          <Button className="w-full" disabled={busy}>
            Enviar enlace
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => setMode("login")}
          >
            Volver
          </Button>
        </form>
      ) : !session ? (
        <form onSubmit={submitPassword} className="card mt-10 space-y-4 p-5">
          <div>
            <Label htmlFor="email">Usuario o correo</Label>
            <Input
              id="email"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Usuario (admin) o tu correo"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error ? <ErrorBox error={error} /> : null}
          <Button className="w-full" disabled={busy}>
            Continuar
          </Button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setMode("forgot");
            }}
            className="focus-ring w-full rounded-lg py-2 text-sm text-muted underline-offset-4 hover:text-fg hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </button>
        </form>
      ) : (
        <form onSubmit={submitTotp} className="card mt-10 space-y-4 p-5">
          {enroll ? (
            <>
              <p className="text-sm text-muted">
                Primera vez: escanea este código con tu app autenticadora
                (Google Authenticator, 1Password, Authy…).
              </p>
              <img
                src={enroll.qr}
                alt="Código QR para la app autenticadora"
                className="mx-auto h-44 w-44 rounded-lg bg-white p-2"
              />
              <p className="break-all text-center font-mono text-xs text-muted">
                {enroll.secret}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">
              Escribe el código de 6 dígitos de tu app autenticadora
              {recovering ? "; después eliges tu nueva contraseña" : ""}.
            </p>
          )}
          <div>
            <Label htmlFor="totp">Código de verificación</Label>
            <Input
              id="totp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ""))}
              required
            />
          </div>
          {error ? <ErrorBox error={error} /> : null}
          <Button className="w-full" disabled={busy || totp.length !== 6}>
            Verificar
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => signOut()}
          >
            Salir
          </Button>
        </form>
      )}
    </main>
  );
}
