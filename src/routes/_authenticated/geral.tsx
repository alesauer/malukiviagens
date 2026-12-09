import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { z } from "zod";
import {
  Sparkles,
  Settings,
  KeyRound,
  ExternalLink,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Cpu,
  ShieldCheck,
  Webhook,
  Send,
  Copy,
  Check,
  Smartphone,
  MessageSquareCode,
  Radio,
  Info,
  BellRing,
  Images,
} from "lucide-react";
import { MuralAdminSection } from "@/components/mural/MuralAdminSection";
import { supabase } from "@/integrations/supabase/client";
import { useFamily } from "@/lib/family";
import { testAiConnection } from "@/lib/ai.functions";
import { buildEvolutionSendTextUrl, formatEvolutionNumber, parseEvolutionEndpoint } from "@/lib/evolution";
import { testWebhookConnection } from "@/lib/webhook.functions";
import { NotificationAlertsSettings } from "@/components/settings/NotificationAlertsSettings";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";

export const Route = createFileRoute("/_authenticated/geral")({
  validateSearch: z.object({
    tab: z.enum(["ia", "alertas", "integracoes", "mural"]).optional(),
  }),
  head: () => ({
    meta: [
      { title: "Configurações Gerais — Maluki Viagens" },
      { name: "description", content: "Gerencie as configurações gerais, chaves de IA, alertas personalizados e integrações da família." },
    ],
  }),
  component: GeralPage,
});

function GeralPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [activeTab, setActiveTab] = useState<"ia" | "alertas" | "integracoes" | "mural">(
    search.tab || "ia"
  );
  const { data: family, isLoading: familyLoading } = useFamily();

  useEffect(() => {
    if (family && family.role !== "admin") {
      navigate({ to: "/viagens", replace: true });
    }
  }, [family, navigate]);

  if (family && family.role !== "admin") return null;
  const qc = useQueryClient();
  const testConn = useServerFn(testAiConnection);
  const testWebhookFn = useServerFn(testWebhookConnection);

  useEffect(() => {
    if (search.tab) {
      setActiveTab(search.tab);
    }
  }, [search.tab]);

  // Estados de IA
  const [geminiKey, setGeminiKey] = useState("");
  const [deepseekKey, setDeepseekKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [aiProvider, setAiProvider] = useState("deepseek");
  const [showGemini, setShowGemini] = useState(false);
  const [showDeepseek, setShowDeepseek] = useState(false);
  const [showOpenai, setShowOpenai] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [testingDeepseek, setTestingDeepseek] = useState(false);
  const [testingOpenai, setTestingOpenai] = useState(false);

  // Estados de Integração Evolution API (WhatsApp Direto)
  const [evoBaseUrl, setEvoBaseUrl] = useState("");
  const [evoInstance, setEvoInstance] = useState("");
  const [webhookEnabled, setWebhookEnabled] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState("");
  const [webhookEvents, setWebhookEvents] = useState<string[]>(["trip_created"]);
  const [testPhone, setTestPhone] = useState("");
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; durationMs?: number } | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  // Carrega chaves salvas da família quando os dados estiverem disponíveis
  useEffect(() => {
    if (family) {
      const notif = (family.notification_settings as Record<string, unknown> | null) ?? {};
      setGeminiKey(typeof notif["gemini_api_key"] === "string" ? notif["gemini_api_key"] : "");
      setDeepseekKey(family.deepseek_api_key || "");
      setOpenaiKey(family.openai_api_key || "");
      setAiProvider(family.ai_provider || "deepseek");

      const parsed = parseEvolutionEndpoint(family.webhook_url);
      setEvoBaseUrl(parsed.baseUrl || "");
      setEvoInstance(parsed.instance || "");
      setWebhookEnabled(Boolean(family.webhook_enabled));
      setWebhookSecret(family.webhook_secret || "");
      setWebhookEvents(family.webhook_events || ["trip_created"]);
      if (family.userPhone) {
        setTestPhone((prev) => prev || family.userPhone || "");
      }
    }
  }, [family]);

  async function handleSaveAi(e: React.FormEvent) {
    e.preventDefault();
    if (!family) return;
    setSavingAi(true);
    try {
      const existingNotif = (family.notification_settings as Record<string, unknown> | null) ?? {};
      const nextNotif = { ...existingNotif, gemini_api_key: geminiKey.trim() || null };
      const { error } = await supabase
        .from("families")
        .update({
          deepseek_api_key: deepseekKey.trim() || null,
          openai_api_key: openaiKey.trim() || null,
          ai_provider: aiProvider,
          notification_settings: nextNotif as never,
        })
        .eq("id", family.id);

      if (error) {
        toast.error(`Erro ao salvar: ${error.message}`);
        return;
      }

      await qc.invalidateQueries({ queryKey: ["family"] });
      toast.success("Configurações de IA salvas com sucesso!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido";
      toast.error(`Falha ao salvar configurações: ${msg}`);
    } finally {
      setSavingAi(false);
    }
  }

  async function handleTestAiKey(provider: "deepseek" | "openai" | "gemini") {
    const key =
      provider === "gemini"
        ? geminiKey.trim()
        : provider === "deepseek"
          ? deepseekKey.trim()
          : openaiKey.trim();
    const label = provider === "gemini" ? "Google Gemini" : provider === "deepseek" ? "DeepSeek" : "OpenAI";
    if (!key) {
      toast.error(`Informe a chave da ${label} antes de testar.`);
      return;
    }

    const setTesting =
      provider === "gemini" ? setTestingGemini : provider === "deepseek" ? setTestingDeepseek : setTestingOpenai;
    setTesting(true);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const result = await testConn({
        data: { provider, apiKey: key },
        headers,
      });

      if (result.ok) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Não foi possível testar";
      toast.error(`Falha no teste: ${msg}`);
    } finally {
      setTesting(false);
    }
  }

  const resolvedEvolutionUrl = buildEvolutionSendTextUrl(evoBaseUrl, evoInstance);

  async function handleSaveWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!family) return;

    if ((evoBaseUrl.trim() || evoInstance.trim() || webhookEnabled) && !resolvedEvolutionUrl) {
      toast.error("Informe a URL base da Evolution API e o nome da instância.");
      return;
    }

    setSavingWebhook(true);
    try {
      const { error } = await supabase
        .from("families")
        .update({
          webhook_url: resolvedEvolutionUrl || null,
          webhook_enabled: webhookEnabled,
          webhook_secret: webhookSecret.trim() || null,
          webhook_events: webhookEvents,
        })
        .eq("id", family.id);

      if (error) {
        toast.error(`Erro ao salvar integração: ${error.message}`);
        return;
      }

      await qc.invalidateQueries({ queryKey: ["family"] });
      toast.success("Configurações da Evolution API salvas com sucesso!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido";
      toast.error(`Falha ao salvar integração: ${msg}`);
    } finally {
      setSavingWebhook(false);
    }
  }

  async function handleTestWebhook() {
    if (!resolvedEvolutionUrl) {
      toast.error("Informe a URL base da Evolution API e a instância antes de testar.");
      return;
    }
    setTestingWebhook(true);
    setTestResult(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const result = await testWebhookFn({
        data: {
          webhookUrl: resolvedEvolutionUrl,
          webhookSecret: webhookSecret.trim() || undefined,
          familyName: family?.name,
          familyId: family?.id,
          testPhone: testPhone.trim() || undefined,
        },
        headers,
      });

      setTestResult(result);
      if (result.ok) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Falha ao enviar mensagem de teste";
      setTestResult({ ok: false, message: msg });
      toast.error(msg);
    } finally {
      setTestingWebhook(false);
    }
  }

  function toggleEvent(evt: string) {
    setWebhookEvents((prev) =>
      prev.includes(evt) ? prev.filter((e) => e !== evt) : [...prev, evt]
    );
  }

  const sampleJson = {
    number: formatEvolutionNumber(testPhone || family?.userPhone) || "5531999998888",
    text:
      `✈️ *Nova Viagem Planejada — ${family?.name || "Família Maluki"}*\n\n` +
      `Uma nova viagem foi cadastrada para a família!\n\n` +
      `🧳 *Férias em Gramado ❄️*\n` +
      `📍 *Destino:* Gramado, RS\n` +
      `📅 *Período:* 20/11/2026 até 25/11/2026 (6 dias)\n` +
      `🏷️ *Tipo:* Férias\n` +
      `💰 *Orçamento:* R$ 3500.00\n\n` +
      `🌟 Acesse o Maluki Viagens para planejar o roteiro e o checklist juntos!\n` +
      `🔗 Acesse: https://viagens.gooses.cc`,
  };

  function handleCopyPayload() {
    navigator.clipboard.writeText(JSON.stringify(sampleJson, null, 2));
    setCopiedPayload(true);
    toast.success("JSON de exemplo copiado para a área de transferência!");
    setTimeout(() => setCopiedPayload(false), 2000);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Cabeçalho da Seção */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-3xl font-bold tracking-tight text-foreground md:text-4xl">
            <Settings className="size-8 text-primary" />
            Geral
          </h1>
          <p className="mt-1 text-sm text-muted-foreground md:text-base">
            Configurações gerais do sistema, chaves de inteligência artificial e integrações externas.
          </p>
        </div>
      </div>

      {/* Sistema de Abas (Zero scroll no mobile com grid equilibrado) */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "ia" | "alertas" | "integracoes" | "mural")}
        className="w-full"
      >
        <TabsList className="grid grid-cols-4 h-11 w-full rounded-2xl bg-secondary/80 p-1 md:inline-flex md:w-auto md:gap-2">
          <TabsTrigger value="ia" className="rounded-xl px-2 sm:px-4 text-xs sm:text-sm data-[state=active]:bg-card data-[state=active]:shadow-soft">
            <Sparkles className="mr-1.5 sm:mr-2 size-3.5 sm:size-4 text-accent shrink-0" />
            <span className="truncate">IA</span>
          </TabsTrigger>
          <TabsTrigger value="alertas" className="rounded-xl px-2 sm:px-4 text-xs sm:text-sm data-[state=active]:bg-card data-[state=active]:shadow-soft">
            <BellRing className="mr-1.5 sm:mr-2 size-3.5 sm:size-4 text-amber-500 shrink-0" />
            <span className="truncate">Alertas</span>
          </TabsTrigger>
          <TabsTrigger value="integracoes" className="rounded-xl px-2 sm:px-4 text-xs sm:text-sm data-[state=active]:bg-card data-[state=active]:shadow-soft">
            <Webhook className="mr-1.5 sm:mr-2 size-3.5 sm:size-4 text-primary shrink-0" />
            <span className="truncate">Integrações</span>
          </TabsTrigger>
          <TabsTrigger value="mural" className="rounded-xl px-2 sm:px-4 text-xs sm:text-sm data-[state=active]:bg-card data-[state=active]:shadow-soft">
            <Images className="mr-1.5 sm:mr-2 size-3.5 sm:size-4 text-emerald-600 shrink-0" />
            <span className="truncate">Mural</span>
          </TabsTrigger>
        </TabsList>

        {/* 1. ABA: IA */}
        <TabsContent value="ia" className="mt-6 space-y-6">
          <form onSubmit={handleSaveAi} className="space-y-6">
            <Card className="rounded-3xl border-border/70 shadow-soft">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
                      <Cpu className="size-5" />
                    </div>
                    <div>
                      <CardTitle className="text-xl">Provedor e Chaves de IA</CardTitle>
                      <CardDescription>
                        Configure as credenciais para ativar o Assistente de Viagens e a geração de ideias.
                      </CardDescription>
                    </div>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-6">
                {/* Provedor Principal */}
                <div className="space-y-2">
                  <Label htmlFor="ai-provider" className="text-sm font-semibold">
                    Provedor Principal Ativo
                  </Label>
                  <Select value={aiProvider} onValueChange={setAiProvider}>
                    <SelectTrigger id="ai-provider" className="h-11 rounded-xl">
                      <SelectValue placeholder="Selecione o provedor" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="gemini">
                        Google Gemini (Gratuito — Lê PDFs com imagens e fotos na nuvem)
                      </SelectItem>
                      <SelectItem value="deepseek">
                        DeepSeek (Excelente custo-benefício para texto e roteiros)
                      </SelectItem>
                      <SelectItem value="openai">
                        OpenAI (GPT-4o Mini — Alta qualidade e precisão)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    O provedor selecionado será usado prioritariamente nas conversas do assistente e roteiros automáticos.
                  </p>
                </div>

                {/* Google Gemini API Key (Gratuito) */}
                <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="gemini-key" className="text-base font-semibold">
                        Chave de API Google Gemini (Gratuito)
                      </Label>
                      {geminiKey.trim() ? (
                        <Badge variant="outline" className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="size-3" /> Configurada
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 border-muted text-muted-foreground">
                          <AlertCircle className="size-3" /> Não configurada
                        </Badge>
                      )}
                    </div>
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      Obter chave gratuita no Google AI Studio <ExternalLink className="size-3" />
                    </a>
                  </div>

                  <div className="relative">
                    <Input
                      id="gemini-key"
                      type={showGemini ? "text" : "password"}
                      placeholder="AIza..."
                      value={geminiKey}
                      onChange={(e) => setGeminiKey(e.target.value)}
                      className="h-11 pr-24 rounded-xl font-mono text-sm"
                    />
                    <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowGemini(!showGemini)}
                        title={showGemini ? "Ocultar chave" : "Mostrar chave"}
                      >
                        {showGemini ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-8 rounded-lg text-xs"
                        disabled={testingGemini || !geminiKey.trim()}
                        onClick={() => handleTestAiKey("gemini")}
                      >
                        {testingGemini ? <Loader2 className="size-3.5 animate-spin" /> : "Testar"}
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Modelo utilizado: <code>gemini-2.5-flash</code> (tier gratuito sem cartão; lê PDFs com imagens e fotos direto na nuvem).
                  </p>
                </div>

                {/* DeepSeek API Key */}
                <div className="space-y-3 rounded-2xl border border-border/60 bg-card/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="deepseek-key" className="text-base font-semibold">
                        Chave de API DeepSeek
                      </Label>
                      {deepseekKey.trim() ? (
                        <Badge variant="outline" className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="size-3" /> Configurada
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 border-muted text-muted-foreground">
                          <AlertCircle className="size-3" /> Não configurada
                        </Badge>
                      )}
                    </div>
                    <a
                      href="https://platform.deepseek.com/api_keys"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      Obter chave no DeepSeek <ExternalLink className="size-3" />
                    </a>
                  </div>

                  <div className="relative">
                    <Input
                      id="deepseek-key"
                      type={showDeepseek ? "text" : "password"}
                      placeholder="sk-..."
                      value={deepseekKey}
                      onChange={(e) => setDeepseekKey(e.target.value)}
                      className="h-11 pr-24 rounded-xl font-mono text-sm"
                    />
                    <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowDeepseek(!showDeepseek)}
                        title={showDeepseek ? "Ocultar chave" : "Mostrar chave"}
                      >
                        {showDeepseek ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-8 rounded-lg text-xs"
                        disabled={testingDeepseek || !deepseekKey.trim()}
                        onClick={() => handleTestAiKey("deepseek")}
                      >
                        {testingDeepseek ? <Loader2 className="size-3.5 animate-spin" /> : "Testar"}
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Modelo padrão utilizado: <code>deepseek-chat</code>.
                  </p>
                </div>

                {/* OpenAI API Key */}
                <div className="space-y-3 rounded-2xl border border-border/60 bg-card/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="openai-key" className="text-base font-semibold">
                        Chave de API OpenAI
                      </Label>
                      {openaiKey.trim() ? (
                        <Badge variant="outline" className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="size-3" /> Configurada
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 border-muted text-muted-foreground">
                          <AlertCircle className="size-3" /> Não configurada
                        </Badge>
                      )}
                    </div>
                    <a
                      href="https://platform.openai.com/api-keys"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      Obter chave na OpenAI <ExternalLink className="size-3" />
                    </a>
                  </div>

                  <div className="relative">
                    <Input
                      id="openai-key"
                      type={showOpenai ? "text" : "password"}
                      placeholder="sk-proj-..."
                      value={openaiKey}
                      onChange={(e) => setOpenaiKey(e.target.value)}
                      className="h-11 pr-24 rounded-xl font-mono text-sm"
                    />
                    <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowOpenai(!showOpenai)}
                        title={showOpenai ? "Ocultar chave" : "Mostrar chave"}
                      >
                        {showOpenai ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-8 rounded-lg text-xs"
                        disabled={testingOpenai || !openaiKey.trim()}
                        onClick={() => handleTestAiKey("openai")}
                      >
                        {testingOpenai ? <Loader2 className="size-3.5 animate-spin" /> : "Testar"}
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Modelo padrão utilizado: <code>gpt-4o-mini</code>.
                  </p>
                </div>

                {/* Informações de Segurança */}
                <div className="flex items-start gap-3 rounded-2xl bg-primary/5 p-4 text-xs text-muted-foreground border border-primary/10">
                  <ShieldCheck className="size-5 shrink-0 text-primary mt-0.5" />
                  <p className="leading-relaxed">
                    Suas chaves são salvas com segurança no banco de dados da sua família e são lidas exclusivamente pelo servidor do Maluki Viagens ao realizar chamadas de inteligência artificial. Nenhuma credencial fica visível publicamente.
                  </p>
                </div>

                {/* Botão de Salvar */}
                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    className="h-11 rounded-full px-8 text-base font-semibold shadow-soft"
                    disabled={savingAi || familyLoading}
                  >
                    {savingAi ? (
                      <>
                        <Loader2 className="mr-2 size-4 animate-spin" />
                        Salvando…
                      </>
                    ) : (
                      <>
                        <KeyRound className="mr-2 size-4" />
                        Salvar configurações de IA
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>
        </TabsContent>

        {/* 2. ABA: ALERTAS & NOTIFICAÇÕES PERSONALIZADAS */}
        <TabsContent value="alertas" className="mt-6">
          <NotificationAlertsSettings
            family={family}
            onNavigateToIntegrations={() => setActiveTab("integracoes")}
          />
        </TabsContent>

        {/* 3. ABA: INTEGRAÇÕES & WEBHOOK (N8N / WHATSAPP) */}
        <TabsContent value="integracoes" className="mt-6 space-y-6">
          <form onSubmit={handleSaveWebhook} className="space-y-6">
            <Card className="rounded-3xl border-border/70 shadow-soft">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
                      <Webhook className="size-5" />
                    </div>
                    <div>
                      <CardTitle className="text-xl">WhatsApp Direto (Evolution API)</CardTitle>
                      <CardDescription>
                        Envie eventos de viagens e avisos da família diretamente para o WhatsApp via Evolution API, sem precisar do n8n.
                      </CardDescription>
                    </div>
                  </div>

                  {/* Toggle Geral de Ativação */}
                  <div className="flex items-center justify-between sm:justify-start gap-3 rounded-2xl border border-border/70 bg-card/70 px-4 py-2 w-full sm:w-auto">
                    <Label htmlFor="webhook-switch" className="cursor-pointer text-xs sm:text-sm font-semibold">
                      {webhookEnabled ? (
                        <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                          <Radio className="size-3.5 animate-pulse text-emerald-500" />
                          Integração Ativa
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Integração Pausada</span>
                      )}
                    </Label>
                    <Switch
                      id="webhook-switch"
                      checked={webhookEnabled}
                      onCheckedChange={setWebhookEnabled}
                    />
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-6">
                {/* URL da Evolution API + Instância */}
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-2 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="evo-base-url" className="text-sm font-semibold">
                        URL da Evolution API
                      </Label>
                      {resolvedEvolutionUrl ? (
                        <Badge variant="outline" className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs">
                          <CheckCircle2 className="size-3" /> Configurada
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 border-muted text-muted-foreground text-xs">
                          <AlertCircle className="size-3" /> Não configurada
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="evo-base-url"
                      type="url"
                      placeholder="https://evo.seudominio.com"
                      value={evoBaseUrl}
                      onChange={(e) => {
                        const val = e.target.value;
                        const parsed = parseEvolutionEndpoint(val);
                        if (parsed.isEvolution) {
                          setEvoBaseUrl(parsed.baseUrl);
                          if (!evoInstance.trim()) {
                            setEvoInstance(parsed.instance);
                          }
                        } else {
                          setEvoBaseUrl(val);
                        }
                      }}
                      className="h-11 rounded-xl font-mono text-sm"
                    />
                    <p className="text-xs text-muted-foreground">
                      Informe a URL base do seu servidor Evolution API (sem barra no final).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="evo-instance" className="text-sm font-semibold">
                      Nome da Instância
                    </Label>
                    <Input
                      id="evo-instance"
                      type="text"
                      placeholder="maluki"
                      value={evoInstance}
                      onChange={(e) => setEvoInstance(e.target.value)}
                      className="h-11 rounded-xl font-mono text-sm"
                    />
                    <p className="text-xs text-muted-foreground">
                      Instância conectada ao WhatsApp.
                    </p>
                  </div>
                </div>

                {resolvedEvolutionUrl && (
                  <p className="rounded-xl border border-border/60 bg-muted/40 px-3 py-2 font-mono text-[11px] text-muted-foreground break-all">
                    Endpoint de envio: <span className="text-foreground">{resolvedEvolutionUrl}</span>
                  </p>
                )}

                {/* API Key da Evolution */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="webhook-secret" className="text-sm font-semibold">
                      API Key da Evolution
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      Header: <code>apikey</code>
                    </span>
                  </div>
                  <div className="relative">
                    <Input
                      id="webhook-secret"
                      type={showWebhookSecret ? "text" : "password"}
                      placeholder="Cole aqui a global API Key ou token da instância..."
                      value={webhookSecret}
                      onChange={(e) => setWebhookSecret(e.target.value)}
                      className="h-11 pr-10 rounded-xl font-mono text-sm"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                    >
                      {showWebhookSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Enviada automaticamente no header <code>apikey</code> das requisições para a Evolution API.
                  </p>
                </div>

                {/* Eventos Selecionados */}
                <div className="space-y-3 rounded-2xl border border-border/60 bg-card/60 p-4">
                  <Label className="text-sm font-semibold">
                    Eventos para Disparo Automático
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Selecione quais ações da família devem acionar o webhook:
                  </p>

                  <div className="grid gap-3 pt-1 sm:grid-cols-2">
                    <div
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        webhookEvents.includes("trip_created")
                          ? "border-primary/50 bg-primary/5"
                          : "border-border/60 hover:bg-muted/40"
                      }`}
                      onClick={() => toggleEvent("trip_created")}
                    >
                      <Checkbox
                        id="evt-created"
                        checked={webhookEvents.includes("trip_created")}
                        onCheckedChange={() => toggleEvent("trip_created")}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <Label htmlFor="evt-created" className="cursor-pointer font-medium text-xs sm:text-sm text-foreground">
                          ✈️ Nova viagem cadastrada
                        </Label>
                        <p className="text-[11px] text-muted-foreground leading-tight">
                          Dispara assim que qualquer membro salvar uma nova viagem.
                        </p>
                      </div>
                    </div>

                    <div
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        webhookEvents.includes("trip_updated")
                          ? "border-primary/50 bg-primary/5"
                          : "border-border/60 hover:bg-muted/40"
                      }`}
                      onClick={() => toggleEvent("trip_updated")}
                    >
                      <Checkbox
                        id="evt-updated"
                        checked={webhookEvents.includes("trip_updated")}
                        onCheckedChange={() => toggleEvent("trip_updated")}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <Label htmlFor="evt-updated" className="cursor-pointer font-medium text-xs sm:text-sm text-foreground">
                          ✏️ Viagem alterada
                        </Label>
                        <p className="text-[11px] text-muted-foreground leading-tight">
                          Dispara ao alterar datas, destino ou detalhes da viagem.
                        </p>
                      </div>
                    </div>

                    <div
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        webhookEvents.includes("trip_reminder")
                          ? "border-primary/50 bg-primary/5"
                          : "border-border/60 hover:bg-muted/40"
                      }`}
                      onClick={() => toggleEvent("trip_reminder")}
                    >
                      <Checkbox
                        id="evt-reminder"
                        checked={webhookEvents.includes("trip_reminder")}
                        onCheckedChange={() => toggleEvent("trip_reminder")}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <Label htmlFor="evt-reminder" className="cursor-pointer font-medium text-xs sm:text-sm text-foreground">
                          ⏰ Lembretes de contagem regressiva
                        </Label>
                        <p className="text-[11px] text-muted-foreground leading-tight">
                          Dispara avisos quando a data da viagem estiver se aproximando.
                        </p>
                      </div>
                    </div>

                    <div
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        webhookEvents.includes("daily_schedule")
                          ? "border-primary/50 bg-primary/5"
                          : "border-border/60 hover:bg-muted/40"
                      }`}
                      onClick={() => toggleEvent("daily_schedule")}
                    >
                      <Checkbox
                        id="evt-daily-schedule"
                        checked={webhookEvents.includes("daily_schedule")}
                        onCheckedChange={() => toggleEvent("daily_schedule")}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <Label htmlFor="evt-daily-schedule" className="cursor-pointer font-medium text-xs sm:text-sm text-foreground">
                          📅 Programação do dia
                        </Label>
                        <p className="text-[11px] text-muted-foreground leading-tight">
                          Dispara a lista de atividades e passeios do dia para os participantes.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Painel de Teste de Disparo Imediato */}
                <div className="rounded-2xl border border-sky-200/80 bg-sky-50/40 dark:border-sky-900/50 dark:bg-sky-950/20 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <div className="flex size-7 items-center justify-center rounded-lg bg-sky-100 dark:bg-sky-900 text-sky-600 dark:text-sky-300">
                        <Send className="size-4" />
                      </div>
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">Testar Envio no WhatsApp</h4>
                        <p className="text-xs text-muted-foreground">
                          Envia uma mensagem real de teste diretamente pela sua instância da Evolution API.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <Input
                        type="tel"
                        placeholder="WhatsApp (ex: 31999998888)"
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        className="h-9 w-full sm:w-48 rounded-xl font-mono text-xs bg-background"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={testingWebhook || !resolvedEvolutionUrl}
                        onClick={handleTestWebhook}
                        className="rounded-xl border-sky-300 bg-white hover:bg-sky-50 dark:bg-card dark:border-sky-800"
                      >
                        {testingWebhook ? (
                          <>
                            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                            Enviando teste...
                          </>
                        ) : (
                          <>
                            <Send className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
                            Enviar teste agora
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {testResult && (
                    <div
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                        testResult.ok
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                          : "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                      }`}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
                      ) : (
                        <AlertCircle className="size-4 shrink-0 text-red-600 dark:text-red-400 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold">{testResult.ok ? "Sucesso!" : "Falha na resposta"}</p>
                        <p className="mt-0.5 leading-relaxed">{testResult.message}</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Prévia do Payload JSON */}
                <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquareCode className="size-4 text-primary" />
                      <span className="text-xs font-semibold text-foreground">
                        Estrutura do JSON Enviado à Evolution API
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleCopyPayload}
                      className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      {copiedPayload ? (
                        <>
                          <Check className="size-3 text-emerald-600" /> Copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" /> Copiar JSON
                        </>
                      )}
                    </Button>
                  </div>

                  <p className="text-[11px] text-muted-foreground">
                    Para cada membro da família com WhatsApp cadastrado, o Maluki Viagens envia um <code>POST</code> direto para <code>/message/sendText/{`{instancia}`}</code> com o header <code>apikey</code>:
                  </p>

                  <pre className="max-h-56 overflow-y-auto rounded-xl bg-slate-950 p-3 text-[11px] text-slate-200 font-mono leading-relaxed border border-slate-800">
                    {JSON.stringify(sampleJson, null, 2)}
                  </pre>
                </div>

                {/* Dica de Configuração da Evolution API */}
                <div className="flex items-start gap-3 rounded-2xl bg-primary/5 p-4 text-xs text-muted-foreground border border-primary/10">
                  <Smartphone className="size-5 shrink-0 text-primary mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">Como configurar com a Evolution API:</p>
                    <ol className="list-decimal list-inside space-y-0.5 leading-relaxed">
                      <li>Informe a <strong>URL da Evolution API</strong> (ex: <code>https://evo.seudominio.com</code>) e o <strong>Nome da Instância</strong> conectada ao WhatsApp.</li>
                      <li>Cole a <strong>API Key</strong> da Evolution para autenticar as requisições no header <code>apikey</code>.</li>
                      <li>Garanta que os membros da família tenham o número de WhatsApp preenchido em <strong>Família</strong>.</li>
                    </ol>
                  </div>
                </div>

                {/* Botão de Salvar Configurações */}
                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    className="h-11 rounded-full px-8 text-base font-semibold shadow-soft"
                    disabled={savingWebhook || familyLoading}
                  >
                    {savingWebhook ? (
                      <>
                        <Loader2 className="mr-2 size-4 animate-spin" />
                        Salvando…
                      </>
                    ) : (
                      <>
                        <Webhook className="mr-2 size-4" />
                        Salvar integração Evolution API
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>
        </TabsContent>

        {/* 4. ABA: MURAL DE FOTOGRAFIAS */}
        <TabsContent value="mural" className="mt-6">
          {family && (
            <MuralAdminSection
              familyId={family.id}
              rawNotificationSettings={(family.notification_settings as Record<string, unknown> | null) ?? null}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
