import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Copy, Crown, Plane, CheckCircle2, Loader2, MessageSquare, Mail, Phone, Pencil, Send, UserPlus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useFamily } from "@/lib/family";
import { removeFamilyMember, sendFamilyInvite } from "@/lib/family.functions";
import { findContactByPhone, normalizeFamilyContacts, type FamilyContact } from "@/lib/family-contacts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { MemberTripAccessModal, type MemberAccessData } from "@/components/family/MemberTripAccessModal";
import { EditMemberContactModal, type MemberContactData } from "@/components/family/EditMemberContactModal";
import { AddFamilyMemberModal } from "@/components/family/AddFamilyMemberModal";
import { FamilyContactsSection } from "@/components/family/FamilyContactsSection";
import { formatPhoneDisplay } from "@/lib/phone";

export const Route = createFileRoute("/_authenticated/familia")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Família — Maluki Viagens" },
      { name: "description", content: "Quem participa das viagens e como convidar mais gente." },
      { property: "og:title", content: "Família — Maluki Viagens" },
      { property: "og:description", content: "Quem participa das viagens e como convidar mais gente." },
    ],
  }),
  component: FamilyPage,
});

function FamilyPage() {
  const { data: family } = useFamily();
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [selectedMember, setSelectedMember] = useState<MemberAccessData | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<MemberContactData | null>(null);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [initialMemberContact, setInitialMemberContact] = useState<{
    name?: string;
    email?: string;
    phone?: string;
  } | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<{ userId: string; name: string; isSelf: boolean } | null>(null);
  const [removing, setRemoving] = useState(false);
  const runRemoveMember = useServerFn(removeFamilyMember);
  const runSendInvite = useServerFn(sendFamilyInvite);

  // Estados do formulário "Enviar convite"
  const inviteSectionRef = useRef<HTMLElement | null>(null);
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteAllTrips, setInviteAllTrips] = useState(true);
  const [inviteTripIds, setInviteTripIds] = useState<string[]>([]);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [lastInviteResult, setLastInviteResult] = useState<{
    resolvedEmail: string;
    emailSent: boolean;
    whatsappSent: boolean;
    mailtoUrl: string;
    whatsappShareUrl: string;
  } | null>(null);

  const { data: members = [] } = useQuery({
    queryKey: ["members", family?.id],
    enabled: !!family,
    queryFn: async () => {
      const { data: ms, error } = await supabase
        .from("family_members")
        .select("user_id, role, all_trips_access, allowed_trip_ids")
        .eq("family_id", family!.id);
      if (error) throw error;
      const { data: ps } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone")
        .in("id", ms.map((m) => m.user_id));
      return ms.map((m) => {
        const prof = ps?.find((p) => p.id === m.user_id);
        return {
          ...m,
          name: prof?.full_name ?? "Membro",
          email: prof?.email ?? null,
          phone: prof?.phone ?? null,
          all_trips_access: m.all_trips_access !== false,
          allowed_trip_ids: m.allowed_trip_ids || [],
        };
      });
    },
  });

  const { data: familyTrips = [] } = useQuery({
    queryKey: ["family_trips_for_invite", family?.id],
    enabled: !!family,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("id, title, main_destination")
        .eq("family_id", family!.id)
        .order("start_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const contacts = useMemo(() => {
    const ns = (family?.notification_settings as Record<string, unknown> | null) ?? null;
    return normalizeFamilyContacts(ns?.["contacts"]);
  }, [family]);

  const memberEmails = useMemo(
    () =>
      new Set(
        members
          .map((m) => m.email?.toLowerCase())
          .filter((e): e is string => Boolean(e)),
      ),
    [members],
  );

  if (!family) return null;

  function handleInvitePhoneChange(raw: string) {
    const digits = raw.replace(/\D/g, "");
    let formatted = raw;
    if (digits.length <= 11 && !raw.startsWith("+")) {
      if (digits.length > 6) {
        formatted = `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
      } else if (digits.length > 2) {
        formatted = `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
      } else if (digits.length > 0) {
        formatted = `(${digits}`;
      }
    }
    setInvitePhone(formatted);

    const matched = findContactByPhone(contacts, formatted);
    if (matched) {
      if (matched.email && !inviteEmail.trim()) setInviteEmail(matched.email);
      if (matched.name && !inviteName.trim()) setInviteName(matched.name);
    }
  }

  async function handleSendInvite(e: React.FormEvent) {
    e.preventDefault();
    setSendingInvite(true);
    setLastInviteResult(null);
    try {
      const res = await runSendInvite({
        data: {
          familyId: family!.id,
          phone: invitePhone,
          email: inviteEmail,
          name: inviteName,
          allTripsAccess: inviteAllTrips,
          allowedTripIds: inviteAllTrips ? [] : inviteTripIds,
        },
      });
      setLastInviteResult(res);
      if (res.whatsappSent && res.emailSent) {
        toast.success(`Convite enviado no WhatsApp e para ${res.resolvedEmail} com o código!`);
      } else if (res.whatsappSent) {
        toast.success("Convite enviado pelo WhatsApp com o código!");
      } else if (res.emailSent) {
        toast.success(`Convite enviado para ${res.resolvedEmail} com o código!`);
      } else {
        toast.info("Use o botão abaixo para enviar o convite pelo WhatsApp.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar convite.");
    } finally {
      setSendingInvite(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="text-4xl font-semibold font-display tracking-tight text-foreground">
          {family.name}
        </h1>
        <p className="mt-1 text-muted-foreground">
          Gerencie os membros da família e defina a quais viagens cada um tem acesso.
        </p>
      </div>

      {family.role === "admin" && (
        <form
          className="flex flex-col sm:flex-row gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await supabase.from("families").update({ name }).eq("id", family.id);
            if (error) {
              toast.error(error.message);
              return;
            }
            qc.invalidateQueries({ queryKey: ["family"] });
            setName("");
            toast.success("Nome atualizado");
          }}
        >
          <Input placeholder="Renomear família" value={name} onChange={(e) => setName(e.target.value)} required className="rounded-xl" />
          <Button type="submit" variant="outline" className="rounded-xl">Salvar</Button>
        </form>
      )}

      {/* Convidar Alguém */}
      <section ref={inviteSectionRef} className="rounded-2xl border bg-card p-4 sm:p-6 shadow-soft space-y-5">
        <div>
          <h2 className="text-xl font-semibold">Convidar alguém</h2>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Copie o código ou envie o convite diretamente: informe o celular da pessoa (puxa o e-mail da agenda automaticamente se salvo) e o e-mail de destino.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="max-w-full break-all rounded-xl bg-secondary px-4 py-2.5 sm:py-3 font-display text-xl sm:text-3xl font-semibold">
              {family.invite_code}
            </span>
            <Button
              variant="outline"
              className="rounded-xl"
              onClick={() => {
                navigator.clipboard.writeText(family.invite_code);
                toast.success("Código copiado");
              }}
            >
              <Copy className="size-4 mr-1.5" /> Copiar
            </Button>
          </div>
        </div>

        <form onSubmit={handleSendInvite} className="space-y-3 border-t border-border/60 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Enviar convite</h3>
            {findContactByPhone(contacts, invitePhone) && (
              <Badge variant="secondary" className="text-[11px]">
                Contato encontrado na agenda
              </Badge>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="invite-phone" className="text-xs">Celular / WhatsApp *</Label>
              <Input
                id="invite-phone"
                value={invitePhone}
                onChange={(e) => handleInvitePhoneChange(e.target.value)}
                placeholder="(11) 99999-9999"
                required
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="invite-email" className="text-xs">E-mail (opcional)</Label>
              <Input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="pessoa@exemplo.com"
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="invite-name" className="text-xs">Nome (opcional)</Label>
              <Input
                id="invite-name"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Ex: João"
                className="rounded-xl"
              />
            </div>
          </div>

          {/* Acesso às viagens para o convidado */}
          <div className="space-y-2.5 rounded-xl border border-border/60 bg-secondary/25 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label htmlFor="invite-all-trips" className="text-xs font-semibold">
                  Acesso a todas as viagens
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  {inviteAllTrips
                    ? "O convidado poderá visualizar todas as viagens da família."
                    : "Escolha abaixo apenas as viagens específicas que o convidado poderá acessar."}
                </p>
              </div>
              <Switch
                id="invite-all-trips"
                checked={inviteAllTrips}
                onCheckedChange={setInviteAllTrips}
              />
            </div>

            {!inviteAllTrips && (
              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-border/60 bg-background p-2.5">
                {familyTrips.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma viagem cadastrada ainda.</p>
                ) : (
                  familyTrips.map((t) => {
                    const checked = inviteTripIds.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-secondary/50"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(val) => {
                            setInviteTripIds((prev) =>
                              val ? [...prev, t.id] : prev.filter((id) => id !== t.id),
                            );
                          }}
                        />
                        <span className="truncate font-medium">
                          {t.main_destination ? `${t.title} — ${t.main_destination}` : t.title}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="submit" disabled={sendingInvite} className="rounded-xl gap-1.5">
              {sendingInvite ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {sendingInvite ? "Enviando convite..." : "Enviar convite"}
            </Button>

            {lastInviteResult && !lastInviteResult.whatsappSent && (
              <>
                <Button asChild type="button" variant="outline" className="rounded-xl gap-1.5">
                  <a href={lastInviteResult.whatsappShareUrl} target="_blank" rel="noreferrer">
                    <MessageSquare className="size-4 text-emerald-600" />
                    Enviar no WhatsApp
                  </a>
                </Button>
                {lastInviteResult.resolvedEmail && !lastInviteResult.emailSent && (
                  <Button asChild type="button" variant="outline" className="rounded-xl gap-1.5">
                    <a href={lastInviteResult.mailtoUrl}>
                      <Mail className="size-4 text-primary" />
                      Abrir no app de E-mail
                    </a>
                  </Button>
                )}
              </>
            )}
          </div>
        </form>
      </section>

      {/* Agenda de Contatos (CRUD + Adicionar à Família) */}
      <FamilyContactsSection
        familyId={family.id}
        contacts={contacts}
        memberEmails={memberEmails}
        isAdmin={family.role === "admin"}
        onAddAsMember={(contact: FamilyContact) => {
          setInitialMemberContact({
            name: contact.name,
            email: contact.email,
            phone: contact.phone,
          });
          setAddMemberOpen(true);
        }}
        onPrefillInvite={(contact: FamilyContact) => {
          setInvitePhone(contact.phone);
          setInviteEmail(contact.email);
          setInviteName(contact.name);
          setLastInviteResult(null);
          inviteSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      />

      {/* Card de Destaque: Notificações de Viagens por WhatsApp */}
      <section className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <MessageSquare className="size-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-foreground">
                Notificações por WhatsApp e E-mail
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Cadastre o WhatsApp e E-mail dos membros para envio de lembretes e alertas automáticos das viagens vinculadas via n8n.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="rounded-xl text-xs h-9 gap-1.5 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
            onClick={() => {
              const myProfile = members.find((m) => m.user_id === family.userId);
              setSelectedContact({
                userId: family.userId,
                name: myProfile?.name || family.userName,
                email: myProfile?.email || family.userEmail,
                phone: myProfile?.phone || family.userPhone,
                isSelf: true,
              });
              setContactModalOpen(true);
            }}
          >
            <Pencil className="size-3.5" />
            Meu WhatsApp & Contato
          </Button>
        </div>
      </section>

      {/* Membros e Permissões de Viagem */}
      <section className="rounded-2xl border bg-card p-4 sm:p-6 shadow-soft space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold">Membros da Família</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {family.role === "admin"
                ? "Como administrador, você pode adicionar, editar, remover membros e definir as viagens que cada um acessa."
                : "Membros da família, dados de contato e viagens vinculadas."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs">
              {members.length} {members.length === 1 ? "membro" : "membros"}
            </Badge>
            {family.role === "admin" && (
              <Button
                type="button"
                size="sm"
                className="rounded-full gap-1.5 h-8 text-xs"
                onClick={() => {
                  setInitialMemberContact(null);
                  setAddMemberOpen(true);
                }}
              >
                <UserPlus className="size-3.5" />
                <span>Novo membro</span>
              </Button>
            )}
          </div>
        </div>

        <ul className="divide-y divide-border/60">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
              <div className="flex items-start gap-3 min-w-0">
                <div className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground shrink-0 mt-0.5 sm:mt-0">
                  {m.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-foreground truncate">
                      {m.name}
                      {m.user_id === family.userId ? " (você)" : ""}
                    </span>
                    {m.role === "admin" && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground font-medium">
                        <Crown className="size-3 text-accent" /> Admin
                      </span>
                    )}
                  </div>

                  {/* Status de acesso a viagens */}
                  <div className="mt-0.5 flex items-center gap-2">
                    {m.role === "admin" || m.all_trips_access ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="size-3" /> Todas as viagens permitidas
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-400 font-medium">
                        <Plane className="size-3" /> {m.allowed_trip_ids.length} {m.allowed_trip_ids.length === 1 ? "viagem permitida" : "viagens permitidas"}
                      </span>
                    )}
                  </div>

                  {/* Detalhes de Contato (WhatsApp e E-mail) */}
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    {m.phone ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                        <MessageSquare className="size-3" />
                        {formatPhoneDisplay(m.phone)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted-foreground/70 italic">
                        <Phone className="size-3" />
                        Sem WhatsApp
                      </span>
                    )}

                    {m.email && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[200px] sm:max-w-none">
                        <Mail className="size-3" />
                        {m.email}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Botões de Ação para o Membro */}
              <div className="flex items-center gap-1.5 w-full sm:w-auto shrink-0 justify-end">
                {/* Botão de Editar Contato */}
                {(m.user_id === family.userId || family.role === "admin") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="rounded-xl text-xs h-8 gap-1 hover:bg-secondary flex-1 sm:flex-initial"
                    onClick={() => {
                      setSelectedContact({
                        userId: m.user_id,
                        name: m.name,
                        email: m.email,
                        phone: m.phone,
                        isSelf: m.user_id === family.userId,
                      });
                      setContactModalOpen(true);
                    }}
                    title="Editar WhatsApp e E-mail"
                  >
                    <Pencil className="size-3.5 text-muted-foreground" />
                    <span>{m.user_id === family.userId ? "Meu Perfil" : "Contato"}</span>
                  </Button>
                )}

                {/* Botão para o Admin gerenciar viagens do membro */}
                {family.role === "admin" && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-xs h-8 gap-1.5 hover:bg-primary/5 hover:border-primary/40 flex-1 sm:flex-initial"
                    onClick={() => {
                      setSelectedMember({
                        userId: m.user_id,
                        name: m.name,
                        role: m.role,
                        allTripsAccess: m.all_trips_access,
                        allowedTripIds: m.allowed_trip_ids,
                      });
                      setModalOpen(true);
                    }}
                  >
                    <Plane className="size-3.5 text-primary" />
                    <span>Viagens</span>
                  </Button>
                )}

                {/* Botão para excluir membro (admin) ou sair da família */}
                {((family.role === "admin" && m.user_id !== family.userId) ||
                  (family.role !== "admin" && m.user_id === family.userId)) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                    aria-label={m.user_id === family.userId ? "Sair da família" : `Remover ${m.name}`}
                    title={m.user_id === family.userId ? "Sair da família" : "Remover membro"}
                    onClick={() =>
                      setMemberToRemove({
                        userId: m.user_id,
                        name: m.name,
                        isSelf: m.user_id === family.userId,
                      })
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Entrar em outra família */}
      <section className="rounded-2xl border border-dashed p-4 sm:p-6">
        <h2 className="text-lg sm:text-xl font-semibold">Entrar em outra família</h2>
        <form
          className="mt-3 flex flex-col sm:flex-row gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await supabase.rpc("join_family", { _code: code });
            if (error) {
              toast.error(error.message.includes("inválido") ? "Código de convite inválido" : error.message);
              return;
            }
            setCode("");
            qc.invalidateQueries();
            toast.success("Você entrou na família!");
          }}
        >
          <Input placeholder="Código de convite" value={code} onChange={(e) => setCode(e.target.value)} required className="uppercase" />
          <Button type="submit">Entrar</Button>
        </form>
      </section>

      {/* Modal de gerenciamento de permissões de viagem do membro */}
      <MemberTripAccessModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        member={selectedMember}
        familyId={family.id}
      />

      {/* Modal de edição de dados de contato (WhatsApp e E-mail) */}
      <EditMemberContactModal
        open={contactModalOpen}
        onOpenChange={setContactModalOpen}
        member={selectedContact}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ["members", family.id] });
          qc.invalidateQueries({ queryKey: ["family"] });
        }}
      />

      {/* Modal para adicionar novo membro com alerta WhatsApp */}
      <AddFamilyMemberModal
        open={addMemberOpen}
        onOpenChange={(next) => {
          setAddMemberOpen(next);
          if (!next) setInitialMemberContact(null);
        }}
        familyId={family.id}
        familyName={family.name}
        webhookEnabled={Boolean(family.webhook_enabled && family.webhook_url)}
        initialContact={initialMemberContact}
        onAdded={() => {
          qc.invalidateQueries({ queryKey: ["members", family.id] });
          qc.invalidateQueries({ queryKey: ["family"] });
        }}
      />

      {/* Modal de confirmação para remover membro */}
      <AlertDialog open={!!memberToRemove} onOpenChange={(open) => !open && setMemberToRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {memberToRemove?.isSelf ? "Sair desta família?" : "Remover membro da família?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {memberToRemove?.isSelf
                ? `Você perderá o acesso às viagens e documentos de "${family.name}".`
                : `"${memberToRemove?.name}" perderá acesso às viagens, reservas e documentos de "${family.name}".`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async (e) => {
                e.preventDefault();
                if (!memberToRemove) return;
                setRemoving(true);
                try {
                  await runRemoveMember({
                    data: { familyId: family.id, targetUserId: memberToRemove.userId },
                  });
                  toast.success(
                    memberToRemove.isSelf
                      ? "Você saiu da família."
                      : `${memberToRemove.name} removido(a) da família.`
                  );
                  setMemberToRemove(null);
                  qc.invalidateQueries({ queryKey: ["members", family.id] });
                  qc.invalidateQueries({ queryKey: ["family"] });
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Erro ao remover membro.");
                } finally {
                  setRemoving(false);
                }
              }}
            >
              {removing ? "Removendo…" : memberToRemove?.isSelf ? "Sair da família" : "Remover membro"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
