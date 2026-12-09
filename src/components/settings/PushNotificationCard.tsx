import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Bell, BellOff, BellRing, CheckCircle2, Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  getPushStatus,
  subscribePushDevice,
  testPushNotification,
  toggleFamilyPushEnabled,
  unsubscribePushDevice,
} from "@/lib/push.functions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationCard({ isAdmin = true }: { isAdmin?: boolean }) {
  const getStatusFn = useServerFn(getPushStatus);
  const subscribeFn = useServerFn(subscribePushDevice);
  const unsubscribeFn = useServerFn(unsubscribePushDevice);
  const toggleFamilyFn = useServerFn(toggleFamilyPushEnabled);
  const testPushFn = useServerFn(testPushNotification);

  const [supported, setSupported] = useState(false);
  const [isIosDevice, setIsIosDevice] = useState(false);
  const [isStandaloneMode, setIsStandaloneMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const [configured, setConfigured] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [familyEnabled, setFamilyEnabled] = useState(true);
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);

  async function authHeaders(): Promise<Record<string, string>> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function refreshStatus() {
    const hasWindow = typeof window !== "undefined";
    const ua = hasWindow ? navigator.userAgent : "";
    const ios = /iPad|iPhone|iPod/.test(ua) || (hasWindow && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone =
      hasWindow &&
      (window.matchMedia?.("(display-mode: standalone)").matches ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone));
    setIsIosDevice(ios);
    setIsStandaloneMode(standalone);

    const hasSW = hasWindow && "serviceWorker" in navigator;
    const hasPush =
      hasWindow &&
      ("PushManager" in window ||
        (typeof ServiceWorkerRegistration !== "undefined" && "pushManager" in ServiceWorkerRegistration.prototype));
    const hasNotif = hasWindow && "Notification" in window;
    const isBrowserSupported = hasSW && hasPush && hasNotif;
    setSupported(isBrowserSupported);

    try {
      const headers = await authHeaders();
      const status = await getStatusFn({ headers });
      setConfigured(status.configured);
      setPublicKey(status.publicKey);
      setFamilyEnabled(status.enabled);
      setSubscriptionCount(status.subscriptionCount);

      if (isBrowserSupported) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        const endpoint = sub?.endpoint || null;
        setCurrentEndpoint(endpoint);
        setDeviceSubscribed(Boolean(endpoint && status.userEndpoints.includes(endpoint)));
      }
    } catch (err) {
      console.warn("Aviso ao consultar status Push:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshStatus();
  }, []);

  async function handleEnableThisDevice() {
    if (!supported || !publicKey) return;
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        toast.error("Permissão de notificação negada no navegador.");
        setBusy(false);
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.["p256dh"] || !json.keys?.["auth"]) {
        throw new Error("Assinatura Push incompleta retornada pelo navegador.");
      }
      const headers = await authHeaders();
      const res = await subscribeFn({
        data: {
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys["p256dh"],
            auth: json.keys["auth"],
          },
          deviceLabel: navigator.userAgent.slice(0, 100),
        },
        headers,
      });
      setCurrentEndpoint(json.endpoint);
      setDeviceSubscribed(true);
      setSubscriptionCount(res.subscriptionCount);
      toast.success("Notificações Push ativadas neste dispositivo!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível ativar Push neste dispositivo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableThisDevice() {
    if (!supported) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const endpoint = sub?.endpoint || currentEndpoint;
      if (sub) {
        await sub.unsubscribe();
      }
      if (endpoint) {
        const headers = await authHeaders();
        const res = await unsubscribeFn({ data: { endpoint }, headers });
        setSubscriptionCount(res.subscriptionCount);
      }
      setDeviceSubscribed(false);
      setCurrentEndpoint(null);
      toast.success("Notificações Push desativadas neste dispositivo.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao desativar Push.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFamily(next: boolean) {
    setFamilyEnabled(next);
    try {
      const headers = await authHeaders();
      await toggleFamilyFn({ data: { enabled: next }, headers });
      toast.success(next ? "Push da família ativado!" : "Push da família desativado.");
    } catch (err: unknown) {
      setFamilyEnabled(!next);
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar configuração Push.");
    }
  }

  async function handleTestPush() {
    setTesting(true);
    try {
      const headers = await authHeaders();
      const res = await testPushFn({ headers });
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.warning(res.message);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao testar Push.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-soft space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <BellRing className="size-4 text-primary" />
            <Label htmlFor="family-push-enabled" className="text-xs sm:text-sm font-semibold cursor-pointer">
              Push Notifications no App (PWA)
            </Label>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {subscriptionCount} {subscriptionCount === 1 ? "dispositivo" : "dispositivos"}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Dispara alertas nativos no celular/computador nos mesmos eventos configurados para o WhatsApp.
          </p>
        </div>

        {isAdmin && (
          <Switch
            id="family-push-enabled"
            checked={familyEnabled}
            disabled={loading}
            onCheckedChange={handleToggleFamily}
          />
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Verificando suporte a Push…
        </div>
      ) : !configured ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          Configure as variáveis <code className="font-mono">VAPID_PUBLIC_KEY</code>,{" "}
          <code className="font-mono">VAPID_PRIVATE_KEY</code> e{" "}
          <code className="font-mono">VAPID_SUBJECT</code> no servidor (Dokploy) para habilitar os envios Push.
        </div>
      ) : !supported ? (
        <div className="rounded-xl border border-border/70 bg-secondary/40 p-3 text-xs text-muted-foreground space-y-1.5">
          {isIosDevice && !isStandaloneMode ? (
            <>
              <p className="font-semibold text-foreground">No iPhone, é necessário abrir pela Tela de Início:</p>
              <ol className="list-decimal pl-4 space-y-0.5">
                <li>Abra <strong>https://viagens.gooses.cc</strong> no <strong>Safari</strong> (não no Chrome).</li>
                <li>Toque em <strong>Compartilhar (⬆️)</strong> → <strong>Adicionar à Tela de Início</strong>.</li>
                <li>Feche o Safari e <strong>abra o Maluki pelo ícone da Tela de Início</strong>.</li>
              </ol>
            </>
          ) : isIosDevice ? (
            <p>
              Este modo no iPhone ainda não liberou Web Push. Certifique-se de ter adicionado à Tela de Início pelo{" "}
              <strong>Safari</strong> (fora da navegação privada) e atualizado o app.
            </p>
          ) : (
            <p>
              Este navegador não suporta Web Push neste contexto (verifique se está em HTTPS e fora do modo anônimo).
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {deviceSubscribed ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-3.5" />
                Ativo neste dispositivo
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={handleDisableThisDevice}
                className="h-8 rounded-full gap-1.5 text-xs"
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <BellOff className="size-3.5" />}
                Desativar aqui
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={testing || !familyEnabled}
                onClick={handleTestPush}
                className="h-8 rounded-full gap-1.5 text-xs"
              >
                {testing ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />}
                Testar Push
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={busy || !familyEnabled}
              onClick={handleEnableThisDevice}
              className="h-8 rounded-full gap-1.5 text-xs"
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Smartphone className="size-3.5" />}
              Ativar notificações neste dispositivo
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
