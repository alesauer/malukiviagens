import React, { useState, useEffect, useMemo } from "react";
import {
  Bell,
  Sparkles,
  Calendar,
  Clock,
  Edit3,
  Send,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Check,
  Loader2,
  Play,
  Users,
  Settings2,
  ChevronRight,
  ShieldCheck,
  Sliders,
  FileDown,
  PlaneTakeoff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { simulateTripAlert, testWebhookConnection } from "@/lib/webhook.functions";
import { formatPhoneDisplay } from "@/lib/phone";
import { runAutomatedAlertsJob } from "@/lib/notification-scheduler";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  mergeNotificationSettings,
  buildPersonalizedWhatsAppMessage,
  type FamilyNotificationSettings,
} from "@/lib/notification-settings";
import type { Family } from "@/lib/family";
import { PushNotificationCard } from "@/components/settings/PushNotificationCard";
import { cn } from "@/lib/utils";

interface NotificationAlertsSettingsProps {
  family?: Family | null | undefined;
  onNavigateToIntegrations?: () => void;
}

const PREFERRED_HOURS = [
  "06:00",
  "06:30",
  "07:00",
  "07:30",
  "08:00",
  "08:30",
  "09:00",
  "09:30",
  "10:00",
  "11:00",
  "12:00",
];

const AVAILABLE_DAYS_IN_ADVANCE = [
  { days: 30, label: "30 dias" },
  { days: 15, label: "15 dias" },
  { days: 10, label: "10 dias" },
  { days: 7, label: "7 dias" },
  { days: 3, label: "3 dias" },
  { days: 1, label: "1 dia (Véspera)" },
];

export function NotificationAlertsSettings({
  family,
  onNavigateToIntegrations,
}: NotificationAlertsSettingsProps) {
  const qc = useQueryClient();
  const testWebhookFn = useServerFn(testWebhookConnection);
  const simulateAlertFn = useServerFn(simulateTripAlert);
  const runAutoJob = useServerFn(runAutomatedAlertsJob);

  const [settings, setSettings] = useState<FamilyNotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [saving, setSaving] = useState(false);
  const [runningAuto, setRunningAuto] = useState(false);
  const [autoStatusMessage, setAutoStatusMessage] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<
    | "nova_viagem"
    | "programacao_do_dia"
    | "lembrete_viagem"
    | "atualizacao_viagem"
    | "roteiro_pdf_vespera"
    | "alerta_checkin"
  >("nova_viagem");
  const [testingSend, setTestingSend] = useState(false);
  const [openAccordions, setOpenAccordions] = useState<string[]>([]);

  // Estados do Simulador de Envio de Alertas
  const [simTripId, setSimTripId] = useState<string>("");
  const [simEvent, setSimEvent] = useState<
    | "trip_created"
    | "daily_schedule"
    | "trip_reminder"
    | "trip_updated"
    | "trip_pdf_vespera"
    | "checkin_reminder"
  >("trip_created");
  const [simDate, setSimDate] = useState<string>(() => new Date().toISOString().split("T")[0] || "");
  const [simRecipientIds, setSimRecipientIds] = useState<Set<string>>(new Set());
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<{
    ok: boolean;
    message: string;
    previewText?: string;
  } | null>(null);

  const { data: familyTrips = [] } = useQuery({
    queryKey: ["family_trips_for_alerts_sim", family?.id],
    enabled: Boolean(family?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("id, title, main_destination, start_date, end_date")
        .eq("family_id", family!.id)
        .order("start_date", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const { data: familyMembers = [] } = useQuery({
    queryKey: ["family_members_for_alerts_sim", family?.id],
    enabled: Boolean(family?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("family_members")
        .select("user_id, role, profiles(id, full_name, phone)")
        .eq("family_id", family!.id);
      if (error) throw error;
      return (data || []).map((m: any) => ({
        userId: m.user_id as string,
        name: (m.profiles?.full_name as string) || "Membro da Família",
        phone: (m.profiles?.phone as string | null) || null,
      }));
    },
  });

  useEffect(() => {
    if (!simTripId && familyTrips.length > 0) {
      setSimTripId(familyTrips[0].id);
    }
  }, [familyTrips, simTripId]);

  useEffect(() => {
    if (simRecipientIds.size === 0 && familyMembers.length > 0) {
      const withPhone = familyMembers.filter((m) => Boolean(m.phone)).map((m) => m.userId);
      if (withPhone.length > 0) {
        setSimRecipientIds(new Set(withPhone));
      }
    }
  }, [familyMembers]);

  useEffect(() => {
    if (family?.notification_settings) {
      setSettings(mergeNotificationSettings(family.notification_settings));
    }
  }, [family]);

  async function handleSaveSettings() {
    if (!family) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("families")
        .update({
          notification_settings: settings as any,
        })
        .eq("id", family.id);

      if (error) {
        toast.error(`Erro ao salvar: ${error.message}`);
        return;
      }

      await qc.invalidateQueries({ queryKey: ["family"] });
      toast.success("Configurações salvas com sucesso!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido";
      toast.error(`Falha ao salvar: ${msg}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleRunAutoJob() {
    setRunningAuto(true);
    setAutoStatusMessage(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await runAutoJob({
        data: family?.id ? { familyId: family.id } : {},
        headers,
      });

      if (res.ok) {
        setAutoStatusMessage(res.message);
        toast.success(res.message);
      } else {
        setAutoStatusMessage(res.message);
        toast.error(res.message || "Erro ao executar rotina");
      }
    } catch (err: any) {
      toast.error(err.message || "Falha na execução");
    } finally {
      setRunningAuto(false);
    }
  }

  // Amostra dinâmica para prévia do WhatsApp
  const sampleTrip = {
    title: "Férias em Gramado ❄️",
    destination: "Gramado, RS",
    start_date: "2026-11-20",
    end_date: "2026-11-26",
    category: "Férias",
    budget: 4500.0,
    days_count: 7,
  };

  const sampleActivities = [
    {
      title: "Snowland (Parque de Neve)",
      time: "09:30",
      location: "Rodovia RS-235",
      notes: "Levar casacos térmicos",
    },
    {
      title: "Cantina Pastasciutta",
      time: "13:00",
      location: "Borges de Medeiros",
      notes: "Mesa reservada",
    },
    {
      title: "Lago Negro",
      time: "16:00",
      location: "Rua A. J. Renner",
      notes: "Pedalinho",
    },
  ];

  const previewMessage = useMemo(() => {
    return buildPersonalizedWhatsAppMessage({
      event: previewTab,
      settings,
      familyName: family?.name || "Família Sauer",
      trip: sampleTrip,
      activities: sampleActivities,
      date: "2026-11-21",
      daysLeft: 5,
      tripPdfUrl: "https://viagens.gooses.cc/r/exemplo?k=token123",
      checkinItems: [
        {
          title: "Voo GRU -> POA (LA3410)",
          kindLabel: "Voo",
          provider: "LATAM Airlines",
          confirmationCode: "X7K9PQ",
          startsAtFormatted: "20/11/2026 09:30",
          address: "Aeroporto Internacional de Guarulhos - Terminal 2",
          notes: "Bagagem de mão incluída",
        },
      ],
    });
  }, [previewTab, settings, family?.name]);

  const startCountdownDays =
    settings.lembrete_viagem.days_in_advance.length > 0
      ? Math.max(...settings.lembrete_viagem.days_in_advance)
      : 15;

  function selectStartDayInAdvance(day: number) {
    setSettings((prev) => ({
      ...prev,
      lembrete_viagem: {
        ...prev.lembrete_viagem,
        days_in_advance: [day],
      },
    }));
  }

  async function handleSendTestCustomAlert() {
    if (!family?.webhook_url) {
      toast.error("Configure a Evolution API em Integrações antes de testar.");
      onNavigateToIntegrations?.();
      return;
    }

    setTestingSend(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await testWebhookFn({
        data: {
          webhookUrl: family.webhook_url,
          webhookSecret: family.webhook_secret || undefined,
          familyName: family.name,
          familyId: family.id,
        },
        headers,
      });

      if (res.ok) {
        toast.success(res.message || "Mensagem de teste enviada no WhatsApp!");
      } else {
        toast.error(`Falha no teste: ${res.message}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro no envio";
      toast.error(msg);
    } finally {
      setTestingSend(false);
    }
  }

  function toggleSimRecipient(userId: string) {
    setSimRecipientIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  async function handleSimulateAlert() {
    if (!simTripId) {
      toast.error("Selecione uma viagem para simular o alerta.");
      return;
    }
    if (simRecipientIds.size === 0) {
      toast.error("Selecione pelo menos um membro destinatário.");
      return;
    }
    if (!isWebhookReady) {
      toast.error("Configure e ative a Evolution API em Integrações antes de simular.");
      onNavigateToIntegrations?.();
      return;
    }

    setSimulating(true);
    setSimResult(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await simulateAlertFn({
        data: {
          tripId: simTripId,
          event: simEvent,
          recipientUserIds: Array.from(simRecipientIds),
          targetDate: simEvent === "daily_schedule" ? simDate : undefined,
        },
        headers,
      });

      setSimResult({
        ok: res.ok,
        message: res.message,
        previewText: (res as any).previewText,
      });

      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao simular envio";
      setSimResult({ ok: false, message: msg });
      toast.error(msg);
    } finally {
      setSimulating(false);
    }
  }

  const isWebhookReady = Boolean(family?.webhook_url && family?.webhook_enabled);

  return (
    <div className="space-y-6">
      {/* 1. Barra de Status e Ações Rápidas (Compacta e Elegante) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card/60 p-3 sm:px-4 shadow-soft">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {/* Status Webhook */}
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "size-2 rounded-full",
                isWebhookReady ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
              )}
            />
            <span className="font-medium text-foreground">
              {isWebhookReady ? "Evolution API Conectada" : "WhatsApp Pendente"}
            </span>
            {!isWebhookReady && onNavigateToIntegrations && (
              <button
                type="button"
                onClick={onNavigateToIntegrations}
                className="text-primary underline ml-1 hover:text-primary/80 font-medium"
              >
                Conectar
              </button>
            )}
          </div>

          <span className="text-border hidden sm:inline">•</span>

          {/* Status Robô Automático */}
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-full bg-blue-500" />
            <span>Envio Automático Contínuo Ativo</span>
          </div>
        </div>

        {/* Ações Rápidas */}
        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRunAutoJob}
            disabled={runningAuto || !isWebhookReady}
            className="h-8 rounded-xl gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            title="Verifica viagens e envia programações e lembretes do dia imediatamente"
          >
            {runningAuto ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Play className="size-3 text-primary fill-primary" />
            )}
            Executar Agora
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleSaveSettings}
            disabled={saving}
            className="h-8 rounded-xl gap-1.5 text-xs font-semibold shadow-soft"
          >
            {saving ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Check className="size-3.5" />
            )}
            Salvar
          </Button>
        </div>
      </div>

      {autoStatusMessage && (
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="size-3.5 shrink-0" />
          <span>{autoStatusMessage}</span>
        </div>
      )}

      {/* 2. Grid Principal: Configurações Limpas (Esquerda) + Simulador Discreto (Direita) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Coluna Esquerda: Lista de Alertas com Accordion (7 colunas) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Card: Destinatários */}
          <div className="flex items-center justify-between rounded-2xl border border-border/70 bg-card p-4 shadow-soft">
            <div className="space-y-0.5 pr-3">
              <div className="flex items-center gap-1.5">
                <Users className="size-4 text-primary" />
                <Label htmlFor="only-trip-members" className="text-xs sm:text-sm font-semibold cursor-pointer">
                  Apenas membros com acesso à viagem
                </Label>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Respeita as permissões da família. O usuário só recebe alertas das viagens em que está incluído.
              </p>
            </div>
            <Switch
              id="only-trip-members"
              checked={settings.only_trip_members}
              onCheckedChange={(checked) =>
                setSettings((prev) => ({ ...prev, only_trip_members: checked }))
              }
            />
          </div>

          <PushNotificationCard isAdmin />

          {/* Accordion dos Alertas (Progressive Disclosure) */}
          <Card className="rounded-3xl border-border/70 shadow-soft overflow-hidden">
            <Accordion
              type="multiple"
              value={openAccordions}
              onValueChange={setOpenAccordions}
              className="w-full divide-y divide-border/60"
            >
              {/* 1. NOVA VIAGEM */}
              <AccordionItem value="nova_viagem" className="border-0 px-4 sm:px-5">
                <AccordionTrigger
                  onClick={() => setPreviewTab("nova_viagem")}
                  className="py-4 hover:no-underline"
                >
                  <div className="flex items-center justify-between w-full pr-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
                        <Sparkles className="size-4" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs sm:text-sm text-foreground">
                            Nova Viagem Cadastrada
                          </span>
                          <Badge
                            variant="secondary"
                            className={cn(
                              "text-[10px] px-1.5 py-0 h-4.5 font-normal",
                              settings.nova_viagem.enabled ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                            )}
                          >
                            {settings.nova_viagem.enabled ? "Automático" : "Desativado"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-normal">
                          Disparo instantâneo ao criar uma nova viagem.
                        </p>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center pl-2"
                    >
                      <Switch
                        checked={settings.nova_viagem.enabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            nova_viagem: { ...prev.nova_viagem, enabled: checked },
                          }))
                        }
                      />
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="pt-1 pb-5 space-y-3.5 border-t border-border/40">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <label className="flex items-center gap-2 rounded-xl bg-secondary/40 p-2.5 cursor-pointer text-xs transition-colors hover:bg-secondary/70">
                      <Switch
                        checked={settings.nova_viagem.include_category}
                        onCheckedChange={(c) =>
                          setSettings((prev) => ({
                            ...prev,
                            nova_viagem: { ...prev.nova_viagem, include_category: c },
                          }))
                        }
                      />
                      <span>Incluir categoria/tipo</span>
                    </label>

                    <label className="flex items-center gap-2 rounded-xl bg-secondary/40 p-2.5 cursor-pointer text-xs transition-colors hover:bg-secondary/70">
                      <Switch
                        checked={settings.nova_viagem.include_budget}
                        onCheckedChange={(c) =>
                          setSettings((prev) => ({
                            ...prev,
                            nova_viagem: { ...prev.nova_viagem, include_budget: c },
                          }))
                        }
                      />
                      <span>Incluir orçamento previsto</span>
                    </label>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Saudação / Título no WhatsApp
                    </Label>
                    <Input
                      value={settings.nova_viagem.custom_prefix}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          nova_viagem: { ...prev.nova_viagem, custom_prefix: e.target.value },
                        }))
                      }
                      placeholder="✈️ *Nova Viagem Planejada!*"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Mensagem de Encerramento (Rodapé)
                    </Label>
                    <Input
                      value={settings.nova_viagem.custom_suffix}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          nova_viagem: { ...prev.nova_viagem, custom_suffix: e.target.value },
                        }))
                      }
                      placeholder="🌟 Acesse o app para planejar tudo juntos!"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </AccordionContent>
              </AccordionItem>

              {/* 2. PROGRAMAÇÃO DO DIA */}
              <AccordionItem value="programacao_do_dia" className="border-0 px-4 sm:px-5">
                <AccordionTrigger
                  onClick={() => setPreviewTab("programacao_do_dia")}
                  className="py-4 hover:no-underline"
                >
                  <div className="flex items-center justify-between w-full pr-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 shrink-0">
                        <Calendar className="size-4" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs sm:text-sm text-foreground">
                            Programação do Dia
                          </span>
                          <Badge
                            variant="secondary"
                            className="text-[10px] px-1.5 py-0 h-4.5 font-normal"
                          >
                            {settings.programacao_do_dia.preferred_time}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-normal">
                          Roteiro matinal com atividades da viagem em andamento.
                        </p>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center pl-2"
                    >
                      <Switch
                        checked={settings.programacao_do_dia.enabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            programacao_do_dia: { ...prev.programacao_do_dia, enabled: checked },
                          }))
                        }
                      />
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="pt-1 pb-5 space-y-3.5 border-t border-border/40">
                  <div className="flex items-center justify-between rounded-xl bg-secondary/30 p-2.5">
                    <span className="text-xs font-medium">Horário de Envio Matinal</span>
                    <Select
                      value={settings.programacao_do_dia.preferred_time}
                      onValueChange={(val) =>
                        setSettings((prev) => ({
                          ...prev,
                          programacao_do_dia: { ...prev.programacao_do_dia, preferred_time: val },
                        }))
                      }
                    >
                      <SelectTrigger className="w-28 h-8 rounded-lg text-xs">
                        <SelectValue placeholder="08:00" />
                      </SelectTrigger>
                      <SelectContent>
                        {PREFERRED_HOURS.map((hr) => (
                          <SelectItem key={hr} value={hr} className="text-xs">
                            {hr}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 rounded-xl bg-secondary/40 p-2 cursor-pointer text-xs">
                      <Switch
                        checked={settings.programacao_do_dia.include_times}
                        onCheckedChange={(c) =>
                          setSettings((prev) => ({
                            ...prev,
                            programacao_do_dia: { ...prev.programacao_do_dia, include_times: c },
                          }))
                        }
                      />
                      <span>Horários</span>
                    </label>

                    <label className="flex items-center gap-2 rounded-xl bg-secondary/40 p-2 cursor-pointer text-xs">
                      <Switch
                        checked={settings.programacao_do_dia.include_locations}
                        onCheckedChange={(c) =>
                          setSettings((prev) => ({
                            ...prev,
                            programacao_do_dia: { ...prev.programacao_do_dia, include_locations: c },
                          }))
                        }
                      />
                      <span>Locais/Endereços</span>
                    </label>

                    <label className="flex items-center gap-2 rounded-xl bg-secondary/40 p-2 cursor-pointer text-xs">
                      <Switch
                        checked={settings.programacao_do_dia.include_notes}
                        onCheckedChange={(c) =>
                          setSettings((prev) => ({
                            ...prev,
                            programacao_do_dia: { ...prev.programacao_do_dia, include_notes: c },
                          }))
                        }
                      />
                      <span>Dicas/Notas</span>
                    </label>

                    <label className="flex items-center gap-2 rounded-xl bg-secondary/40 p-2 cursor-pointer text-xs">
                      <Switch
                        checked={settings.programacao_do_dia.include_count}
                        onCheckedChange={(c) =>
                          setSettings((prev) => ({
                            ...prev,
                            programacao_do_dia: { ...prev.programacao_do_dia, include_count: c },
                          }))
                        }
                      />
                      <span>Contador total</span>
                    </label>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Saudação Matinal
                    </Label>
                    <Input
                      value={settings.programacao_do_dia.custom_prefix}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          programacao_do_dia: { ...prev.programacao_do_dia, custom_prefix: e.target.value },
                        }))
                      }
                      placeholder="📅 *Bom dia! Confira a programação de hoje:*"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Mensagem de Encerramento
                    </Label>
                    <Input
                      value={settings.programacao_do_dia.custom_suffix}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          programacao_do_dia: { ...prev.programacao_do_dia, custom_suffix: e.target.value },
                        }))
                      }
                      placeholder="🌟 Tenham um excelente dia de viagem!"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </AccordionContent>
              </AccordionItem>

              {/* 3. LEMBRETE DE VIAGEM */}
              <AccordionItem value="lembrete_viagem" className="border-0 px-4 sm:px-5">
                <AccordionTrigger
                  onClick={() => setPreviewTab("lembrete_viagem")}
                  className="py-4 hover:no-underline"
                >
                  <div className="flex items-center justify-between w-full pr-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <Clock className="size-4" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs sm:text-sm text-foreground">
                            Lembrete de Viagem
                          </span>
                          <Badge
                            variant="secondary"
                            className="text-[10px] px-1.5 py-0 h-4.5 font-normal"
                          >
                            Diário ({startCountdownDays}d → 1d)
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-normal">
                          Contagem regressiva diária com dicas da IA a partir dos dias selecionados.
                        </p>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center pl-2"
                    >
                      <Switch
                        checked={settings.lembrete_viagem.enabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            lembrete_viagem: { ...prev.lembrete_viagem, enabled: checked },
                          }))
                        }
                      />
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="pt-1 pb-5 space-y-3.5 border-t border-border/40">
                  <div className="space-y-2">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Iniciar contagem regressiva diária a partir de:
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {AVAILABLE_DAYS_IN_ADVANCE.map(({ days, label }) => {
                        const isSelected = startCountdownDays === days;
                        return (
                          <button
                            key={days}
                            type="button"
                            onClick={() => selectStartDayInAdvance(days)}
                            className={cn(
                              "rounded-lg border px-2.5 py-1 text-xs font-medium transition-all flex items-center gap-1",
                              isSelected
                                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                                : "border-border/70 bg-secondary/40 hover:bg-secondary text-muted-foreground"
                            )}
                          >
                            {isSelected && <Check className="size-3" />}
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Envia 1 mensagem por dia com dicas da IA, de{" "}
                      <strong className="text-foreground">
                        {startCountdownDays} {startCountdownDays === 1 ? "dia" : "dias"}
                      </strong>{" "}
                      até <strong className="text-foreground">1 dia</strong> antes da viagem.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 rounded-xl bg-secondary/40 p-2.5 cursor-pointer text-xs">
                    <Switch
                      checked={settings.lembrete_viagem.include_checklist_warning}
                      onCheckedChange={(c) =>
                        setSettings((prev) => ({
                          ...prev,
                          lembrete_viagem: { ...prev.lembrete_viagem, include_checklist_warning: c },
                        }))
                      }
                    />
                    <span>Incluir aviso para conferir checklist de malas e reservas</span>
                  </label>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Frase de Impacto
                    </Label>
                    <Input
                      value={settings.lembrete_viagem.custom_prefix}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          lembrete_viagem: { ...prev.lembrete_viagem, custom_prefix: e.target.value },
                        }))
                      }
                      placeholder="⏰ *A contagem regressiva começou!*"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Mensagem de Encerramento
                    </Label>
                    <Input
                      value={settings.lembrete_viagem.custom_suffix}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          lembrete_viagem: { ...prev.lembrete_viagem, custom_suffix: e.target.value },
                        }))
                      }
                      placeholder="📋 Não esqueça de conferir as malas!"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </AccordionContent>
              </AccordionItem>

              {/* 4. ATUALIZAÇÃO DE VIAGEM */}
              <AccordionItem value="atualizacao_viagem" className="border-0 px-4 sm:px-5">
                <AccordionTrigger
                  onClick={() => setPreviewTab("atualizacao_viagem")}
                  className="py-4 hover:no-underline"
                >
                  <div className="flex items-center justify-between w-full pr-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 shrink-0">
                        <Edit3 className="size-4" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs sm:text-sm text-foreground">
                            Atualização de Viagem
                          </span>
                          <Badge
                            variant="secondary"
                            className={cn(
                              "text-[10px] px-1.5 py-0 h-4.5 font-normal",
                              settings.atualizacao_viagem.enabled ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                            )}
                          >
                            {settings.atualizacao_viagem.enabled ? "Automático" : "Desativado"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-normal">
                          Disparo automático ao editar datas ou destino.
                        </p>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center pl-2"
                    >
                      <Switch
                        checked={settings.atualizacao_viagem.enabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            atualizacao_viagem: { ...prev.atualizacao_viagem, enabled: checked },
                          }))
                        }
                      />
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="pt-1 pb-5 space-y-3.5 border-t border-border/40">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Mensagem de Aviso
                    </Label>
                    <Input
                      value={settings.atualizacao_viagem.custom_prefix}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          atualizacao_viagem: { ...prev.atualizacao_viagem, custom_prefix: e.target.value },
                        }))
                      }
                      placeholder="✏️ *Atenção: uma viagem foi atualizada!*"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </AccordionContent>
              </AccordionItem>

              {/* 5. PDF DO ROTEIRO (VÉSPERA) */}
              <AccordionItem value="roteiro_pdf_vespera" className="border-0 px-4 sm:px-5">
                <AccordionTrigger
                  onClick={() => setPreviewTab("roteiro_pdf_vespera")}
                  className="py-4 hover:no-underline"
                >
                  <div className="flex items-center justify-between w-full pr-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 shrink-0">
                        <FileDown className="size-4" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs sm:text-sm text-foreground">
                            PDF do Roteiro (Véspera)
                          </span>
                          <Badge
                            variant="secondary"
                            className={cn(
                              "text-[10px] px-1.5 py-0 h-4.5 font-normal",
                              settings.roteiro_pdf_vespera.enabled ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                            )}
                          >
                            {settings.roteiro_pdf_vespera.enabled ? "1 dia antes" : "Desativado"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-normal">
                          Envia link para download do roteiro completo em PDF na véspera da viagem.
                        </p>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center pl-2"
                    >
                      <Switch
                        checked={settings.roteiro_pdf_vespera.enabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            roteiro_pdf_vespera: { ...prev.roteiro_pdf_vespera, enabled: checked },
                          }))
                        }
                      />
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="pt-1 pb-5 space-y-3.5 border-t border-border/40">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-muted-foreground">
                        Título da Mensagem
                      </Label>
                      <Input
                        value={settings.roteiro_pdf_vespera.custom_prefix}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            roteiro_pdf_vespera: { ...prev.roteiro_pdf_vespera, custom_prefix: e.target.value },
                          }))
                        }
                        placeholder="📄 *Seu roteiro em PDF está pronto!*"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-muted-foreground">
                        Rodapé da Mensagem
                      </Label>
                      <Input
                        value={settings.roteiro_pdf_vespera.custom_suffix}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            roteiro_pdf_vespera: { ...prev.roteiro_pdf_vespera, custom_suffix: e.target.value },
                          }))
                        }
                        placeholder="✈️ Boa viagem! Salve o PDF no celular."
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>

              {/* 6. ALERTA DE CHECK-IN (48H ANTES) */}
              <AccordionItem value="alerta_checkin" className="border-0 px-4 sm:px-5">
                <AccordionTrigger
                  onClick={() => setPreviewTab("alerta_checkin")}
                  className="py-4 hover:no-underline"
                >
                  <div className="flex items-center justify-between w-full pr-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 shrink-0">
                        <PlaneTakeoff className="size-4" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs sm:text-sm text-foreground">
                            Alerta de Check-in (48h antes)
                          </span>
                          <Badge
                            variant="secondary"
                            className={cn(
                              "text-[10px] px-1.5 py-0 h-4.5 font-normal",
                              settings.alerta_checkin.enabled ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                            )}
                          >
                            {settings.alerta_checkin.enabled ? "48h antes" : "Desativado"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-normal">
                          Avisa para fazer o check-in enviando localizador, companhia, horário e endereço.
                        </p>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center pl-2"
                    >
                      <Switch
                        checked={settings.alerta_checkin.enabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            alerta_checkin: { ...prev.alerta_checkin, enabled: checked },
                          }))
                        }
                      />
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="pt-1 pb-5 space-y-3.5 border-t border-border/40">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <Checkbox
                        checked={settings.alerta_checkin.include_confirmation_code}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            alerta_checkin: {
                              ...prev.alerta_checkin,
                              include_confirmation_code: Boolean(checked),
                            },
                          }))
                        }
                      />
                      Incluir localizador / código
                    </label>
                    <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <Checkbox
                        checked={settings.alerta_checkin.include_provider}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            alerta_checkin: {
                              ...prev.alerta_checkin,
                              include_provider: Boolean(checked),
                            },
                          }))
                        }
                      />
                      Incluir companhia / hotel
                    </label>
                    <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <Checkbox
                        checked={settings.alerta_checkin.include_address}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            alerta_checkin: {
                              ...prev.alerta_checkin,
                              include_address: Boolean(checked),
                            },
                          }))
                        }
                      />
                      Incluir endereço / aeroporto
                    </label>
                    <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <Checkbox
                        checked={settings.alerta_checkin.include_notes}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => ({
                            ...prev,
                            alerta_checkin: {
                              ...prev.alerta_checkin,
                              include_notes: Boolean(checked),
                            },
                          }))
                        }
                      />
                      Incluir observações
                    </label>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-muted-foreground">
                        Título da Mensagem
                      </Label>
                      <Input
                        value={settings.alerta_checkin.custom_prefix}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            alerta_checkin: { ...prev.alerta_checkin, custom_prefix: e.target.value },
                          }))
                        }
                        placeholder="🛫 *Hora de fazer o Check-in!*"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-muted-foreground">
                        Rodapé da Mensagem
                      </Label>
                      <Input
                        value={settings.alerta_checkin.custom_suffix}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            alerta_checkin: { ...prev.alerta_checkin, custom_suffix: e.target.value },
                          }))
                        }
                        placeholder="🪪 Tenha em mãos os documentos e o localizador."
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </Card>
        </div>

        {/* Coluna Direita: Simulador de Envio (5 colunas) */}
        <div className="lg:col-span-5 space-y-3 sticky top-6">
          {/* Simulador de Envio por Viagem, Tipo e Destinatários */}
          <Card className="rounded-3xl border-border/70 bg-card shadow-soft overflow-hidden">
            <div className="flex items-center justify-between border-b border-border/50 bg-secondary/25 px-4 py-3">
              <div className="flex items-center gap-2">
                <Play className="size-4 text-primary" />
                <span className="text-xs font-semibold text-foreground">
                  Simular Envio de Alerta
                </span>
              </div>
              <Badge variant="secondary" className="text-[10px]">
                Disparo real
              </Badge>
            </div>

            <CardContent className="p-3.5 space-y-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-muted-foreground">
                  Viagem
                </Label>
                <Select value={simTripId} onValueChange={setSimTripId}>
                  <SelectTrigger className="h-9 rounded-xl text-xs">
                    <SelectValue placeholder="Selecione uma viagem..." />
                  </SelectTrigger>
                  <SelectContent>
                    {familyTrips.length === 0 ? (
                      <SelectItem value="__none__" disabled>
                        Nenhuma viagem cadastrada
                      </SelectItem>
                    ) : (
                      familyTrips.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.title} {t.main_destination ? `(${t.main_destination})` : ""}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className={cn("space-y-1", simEvent !== "daily_schedule" && "sm:col-span-2")}>
                  <Label className="text-[11px] font-semibold text-muted-foreground">
                    Tipo de alerta
                  </Label>
                  <Select
                    value={simEvent}
                    onValueChange={(v) =>
                      setSimEvent(
                        v as
                          | "trip_created"
                          | "daily_schedule"
                          | "trip_reminder"
                          | "trip_updated"
                          | "trip_pdf_vespera"
                          | "checkin_reminder"
                      )
                    }
                  >
                    <SelectTrigger className="h-9 rounded-xl text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="trip_created">✈️ Nova viagem cadastrada</SelectItem>
                      <SelectItem value="daily_schedule">📅 Programação do dia</SelectItem>
                      <SelectItem value="trip_reminder">⏰ Lembrete de viagem</SelectItem>
                      <SelectItem value="trip_pdf_vespera">📄 PDF do roteiro (Véspera)</SelectItem>
                      <SelectItem value="checkin_reminder">🛫 Alerta de check-in (48h antes)</SelectItem>
                      <SelectItem value="trip_updated">✏️ Atualização de viagem</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {simEvent === "daily_schedule" && (
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-muted-foreground">
                      Data do roteiro
                    </Label>
                    <Input
                      type="date"
                      value={simDate}
                      onChange={(e) => setSimDate(e.target.value)}
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-[11px] font-semibold text-muted-foreground">
                    Enviar para ({simRecipientIds.size} selecionado(s))
                  </Label>
                  {familyMembers.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSimRecipientIds(
                            new Set(familyMembers.filter((m) => Boolean(m.phone)).map((m) => m.userId))
                          )
                        }
                        className="text-[10px] font-medium text-primary hover:underline"
                      >
                        Todos c/ WhatsApp
                      </button>
                      <span className="text-muted-foreground text-[10px]">•</span>
                      <button
                        type="button"
                        onClick={() => setSimRecipientIds(new Set())}
                        className="text-[10px] font-medium text-muted-foreground hover:underline"
                      >
                        Limpar
                      </button>
                    </div>
                  )}
                </div>

                <div className="max-h-36 overflow-y-auto space-y-1.5 rounded-xl border border-border/60 bg-secondary/20 p-2">
                  {familyMembers.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground px-1 py-1">
                      Nenhum membro encontrado.
                    </p>
                  ) : (
                    familyMembers.map((member) => {
                      const checked = simRecipientIds.has(member.userId);
                      return (
                        <div
                          key={member.userId}
                          onClick={() => toggleSimRecipient(member.userId)}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors text-xs",
                            checked
                              ? "border-primary/50 bg-primary/5"
                              : "border-border/50 bg-background/70 hover:bg-muted/40"
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleSimRecipient(member.userId)}
                            />
                            <span className="font-medium truncate">{member.name}</span>
                          </div>
                          {member.phone ? (
                            <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                              {formatPhoneDisplay(member.phone)}
                            </span>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/30 shrink-0">
                              Sem WhatsApp
                            </Badge>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                onClick={handleSimulateAlert}
                disabled={simulating || !simTripId || simRecipientIds.size === 0 || !isWebhookReady}
                className="w-full h-9 rounded-xl gap-2 text-xs font-semibold"
              >
                {simulating ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                {simulating ? "Simulando envio..." : "Simular Envio Agora"}
              </Button>

              {simResult && (
                <div
                  className={cn(
                    "rounded-xl border p-2.5 text-[11px] space-y-1.5",
                    simResult.ok
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                      : "border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-300"
                  )}
                >
                  <p className="font-semibold flex items-center gap-1.5">
                    {simResult.ok ? (
                      <CheckCircle2 className="size-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="size-3.5 shrink-0" />
                    )}
                    {simResult.message}
                  </p>
                  {simResult.previewText && (
                    <pre className="max-h-32 overflow-y-auto rounded-lg bg-background/80 p-2 font-sans whitespace-pre-wrap text-[11px] text-foreground border border-border/50">
                      {simResult.previewText}
                    </pre>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
