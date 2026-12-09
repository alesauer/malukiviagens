import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import hero from "@/assets/hero-family-travel.jpg";
import { normalizeInviteCode, signupMetadata } from "@/lib/family-invite";
import { applyPendingInvitePermissions } from "@/lib/family.functions";
import { pickNextUpcomingTripId } from "@/lib/family-contacts";
import { getPublicMural } from "@/lib/mural.functions";
import { MuralGallery } from "@/components/mural/MuralGallery";

export const Route = createFileRoute("/auth")({
  validateSearch: z.object({
    convite: z.string().optional(),
    invite: z.string().optional(),
  }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Entrar — Maluki Viagens" },
      { name: "description", content: "Entre ou crie sua conta para planejar as viagens da família." },
      { property: "og:title", content: "Entrar — Maluki Viagens" },
      { property: "og:description", content: "Entre ou crie sua conta para planejar as viagens da família." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const urlInviteCode = normalizeInviteCode(search.convite || search.invite || "");
  const [mode, setMode] = useState<"in" | "up" | "reset">(urlInviteCode ? "up" : "in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviteCode, setInviteCode] = useState(urlInviteCode);

  const { data: mural } = useQuery({
    queryKey: ["public-mural"],
    queryFn: () => getPublicMural(),
    staleTime: 1000 * 60 * 5,
    retry: false,
  });

  async function goToNextTripTimeline() {
    const { data: u } = await supabase.auth.getUser();
    if (u.user) {
      const { data: memberships } = await supabase
        .from("family_members")
        .select("family_id")
        .eq("user_id", u.user.id)
        .order("joined_at", { ascending: false })
        .limit(1);
      const familyId = memberships?.[0]?.family_id;
      if (familyId) {
        await applyPendingInvitePermissions({ data: { familyId } }).catch(() => null);
      }
    }

    const { data: trips } = await supabase
      .from("trips")
      .select("id, start_date, end_date")
      .order("start_date", { ascending: true });

    const nextTripId = pickNextUpcomingTripId(trips ?? []);
    if (nextTripId) {
      navigate({ to: "/viagens/$id", params: { id: nextTripId }, search: { tab: "roteiro" } });
      return;
    }
    navigate({ to: "/viagens" });
  }

  async function completeGoogleInvite(explicitCode?: string) {
    const code = explicitCode || window.localStorage.getItem("maluki:pending-family-invite");
    if (!code) { navigate({ to: "/meu-mundo" }); return; }
    const { error } = await supabase.rpc("join_family", { _code: code });
    if (error) {
      setMode("up");
      setInviteCode(code);
      toast.error("Não foi possível entrar na família. Confira o código de convite.");
      return;
    }
    window.localStorage.removeItem("maluki:pending-family-invite");
    toast.success("Convite aceito! Você já está na família.");
    await goToNextTripTimeline();
  }

  useEffect(() => {
    if (urlInviteCode) {
      setInviteCode(urlInviteCode);
      setMode((prev) => (prev === "reset" ? prev : "up"));
    }
  }, [urlInviteCode]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active && data.user) void completeGoogleInvite(urlInviteCode || undefined);
    });
    return () => { active = false; };
  }, [urlInviteCode]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const normalized = normalizeInviteCode(inviteCode);
        if (normalized) {
          const { error: joinErr } = await supabase.rpc("join_family", { _code: normalized });
          if (!joinErr) {
            toast.success("Convite aceito! Você já está acompanhando a viagem.");
            await goToNextTripTimeline();
            return;
          }
        }
        navigate({ to: "/meu-mundo" });
      } else if (mode === "up") {
        const { data: signUpData, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin + "/meu-mundo", data: signupMetadata(name, inviteCode) },
        });
        if (error) throw error;
        if (signUpData.session && inviteCode.trim()) {
          toast.success("Conta criada! Abrindo a timeline da próxima viagem.");
          await goToNextTripTimeline();
          return;
        }
        toast.success(inviteCode.trim() ? "Conta criada na família convidada! Confirme seu e-mail para acessar as viagens." : "Conta criada! Confirme pelo link que enviamos para seu e-mail.");
        setMode("in");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error) throw error;
        toast.success("Se o e-mail existir, você receberá um link para criar nova senha.");
        setMode("in");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Algo deu errado";
      toast.error(msg === "Invalid login credentials" ? "E-mail ou senha incorretos" : mode === "up" && inviteCode.trim() && msg.includes("Database error saving new user") ? "Não foi possível criar a conta. Confira o código de convite e tente novamente." : msg);
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    const code = normalizeInviteCode(inviteCode);
    if (code) window.localStorage.setItem("maluki:pending-family-invite", code);
    else window.localStorage.removeItem("maluki:pending-family-invite");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + "/auth" },
    });
    if (error) toast.error("Não foi possível entrar com Google: " + error.message);
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <MuralGallery mural={mural} fallbackSrc={hero} />
      </div>
      <div className="flex flex-col items-center justify-center px-6 py-10">
        {mural?.enabled && mural.images.length > 0 && (
          <div className="mb-6 h-40 w-full max-w-sm overflow-hidden rounded-2xl shadow-soft lg:hidden">
            <MuralGallery mural={mural} fallbackSrc={hero} compact />
          </div>
        )}
        <div className="w-full max-w-sm">
          <Link to="/" className="font-display text-2xl font-semibold text-primary">
            Maluki<span className="text-accent">.</span>
          </Link>
          <h1 className="mt-8 text-3xl font-semibold">
            {urlInviteCode && mode !== "reset"
              ? "Aceitar convite"
              : mode === "in"
                ? "Bem-vindo de volta"
                : mode === "up"
                  ? "Criar sua conta"
                  : "Recuperar senha"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {mode === "reset"
              ? "Enviaremos um link para seu e-mail."
              : urlInviteCode
                ? "Entre com sua conta Google ou crie seu acesso abaixo para acompanhar a viagem."
                : "Planeje, organize e reviva suas viagens."}
          </p>

          {urlInviteCode && mode !== "reset" && (
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              <Sparkles className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                Convite detectado automaticamente (<strong className="font-semibold">{urlInviteCode}</strong>). Não precisa digitar o código.
              </span>
            </div>
          )}

          {mode !== "reset" && (
            <>
              {mode === "up" && !urlInviteCode && (
                <div className="mt-6 space-y-1.5">
                  <Label htmlFor="invite-code">Código de convite da família (opcional)</Label>
                  <Input id="invite-code" autoComplete="off" placeholder="Código recebido" value={inviteCode} onChange={(e) => setInviteCode(normalizeInviteCode(e.target.value))} />
                </div>
              )}
              <button
                type="button"
                onClick={google}
                className="mt-8 flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[#747775] bg-[#FFFFFF] px-3 text-sm font-medium text-[#1F1F1F]"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" /><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" /><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" /><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" /></svg>
                Continuar com o Google
              </button>
              <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-border" /> ou com e-mail <div className="h-px flex-1 bg-border" />
              </div>
            </>
          )}

          <form onSubmit={submit} className={mode === "reset" ? "mt-8 space-y-4" : "space-y-4"}>
            {mode === "up" && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Seu nome</Label>
                <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {mode !== "reset" && (
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <Label htmlFor="password">Senha</Label>
                  {mode === "in" && (
                    <button type="button" onClick={() => setMode("reset")} className="text-xs text-primary hover:underline">
                      Esqueci a senha
                    </button>
                  )}
                </div>
                <Input id="password" type="password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
            )}
            <Button type="submit" className="h-11 w-full rounded-full" disabled={busy}>
              {busy ? "Aguarde…" : mode === "in" ? "Entrar" : mode === "up" ? "Criar conta" : "Enviar link"}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "in" ? (
              <>Ainda não tem conta? <button onClick={() => setMode("up")} className="font-medium text-primary hover:underline">Criar conta</button></>
            ) : (
              <button onClick={() => setMode("in")} className="font-medium text-primary hover:underline">Voltar para entrar</button>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
