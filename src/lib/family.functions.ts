import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dispatchWhatsAppViaConfig } from "@/lib/evolution";
import { getServiceSupabase } from "@/lib/supabase-service";
import { normalizeWhatsApp } from "@/lib/phone";
import {
  FamilyContactsListSchema,
  buildFamilyInviteContent,
  findContactByPhone,
  normalizeFamilyContacts,
  normalizePendingInvites,
} from "@/lib/family-contacts";
import type { Json } from "@/integrations/supabase/types";

const AddMemberSchema = z.object({
  familyId: z.string().uuid(),
  name: z.string().trim().min(1, "Informe o nome do membro."),
  email: z.string().trim().email("Informe um e-mail válido."),
  phone: z.string().optional(),
  role: z.enum(["admin", "member"]).default("member"),
  password: z.string().optional(),
  notifyWhatsApp: z.boolean().default(true),
  allTripsAccess: z.boolean().default(true),
  allowedTripIds: z.array(z.string().uuid()).default([]),
});

interface WelcomeTripInfo {
  title: string;
  main_destination?: string | null;
  start_date?: string | null;
  end_date?: string | null;
}

function formatDateBr(iso?: string | null): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const RemoveMemberSchema = z.object({
  familyId: z.string().uuid(),
  targetUserId: z.string().uuid(),
});

function buildMemberWelcomeWhatsAppMessage({
  memberName,
  familyName,
  email,
  password,
  appUrl,
  isNewAccount,
  allTripsAccess,
  trips,
}: {
  memberName: string;
  familyName: string;
  email: string;
  password?: string | null;
  appUrl: string;
  isNewAccount: boolean;
  allTripsAccess: boolean;
  trips: WelcomeTripInfo[];
}): string {
  const lines = [
    `👋 *Bem-vindo(a) ao Maluki Viagens, ${memberName}!*`,
    ``,
    `Você foi adicionado(a) à família *${familyName}* para acompanhar roteiros, voos, reservas, documentos e checklists das viagens.`,
    ``,
    `🔗 *Acesse o app:* ${appUrl}/auth`,
    `📧 *E-mail:* ${email}`,
  ];

  if (isNewAccount && password) {
    lines.push(`🔑 *Senha inicial:* ${password}`);
    lines.push(`_(Recomendamos alterar sua senha após o primeiro acesso.)_`);
  } else {
    lines.push(`_(Entre com a sua conta já cadastrada no app.)_`);
  }

  lines.push(``);
  if (allTripsAccess) {
    lines.push(`🧳 *Viagens liberadas:* Todas as viagens da família`);
    if (trips.length > 0) {
      for (const trip of trips) {
        const dest = trip.main_destination ? ` — ${trip.main_destination}` : "";
        const period =
          trip.start_date && trip.end_date
            ? ` (${formatDateBr(trip.start_date)} a ${formatDateBr(trip.end_date)})`
            : "";
        lines.push(`  • *${trip.title}*${dest}${period}`);
      }
    }
  } else if (trips.length > 0) {
    lines.push(`🧳 *Viagens que você está participando:*`);
    for (const trip of trips) {
      const dest = trip.main_destination ? ` — ${trip.main_destination}` : "";
      const period =
        trip.start_date && trip.end_date
          ? ` (${formatDateBr(trip.start_date)} a ${formatDateBr(trip.end_date)})`
          : "";
      lines.push(`  • *${trip.title}*${dest}${period}`);
    }
  } else {
    lines.push(`🧳 *Viagens:* Nenhuma viagem específica vinculada no momento.`);
  }

  lines.push(``, `✈️ Boas viagens em família!`);
  return lines.join("\n");
}

/**
 * Server function para adicionar um novo membro (cria conta se não existir ou vincula existente)
 * e envia alerta de boas-vindas por WhatsApp via webhook configurado.
 */
export const addFamilyMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => AddMemberSchema.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = context.claims?.sub as string | undefined;
    if (!callerId) throw new Error("Usuário não autenticado.");

    const serviceDb = getServiceSupabase();

    // 1. Verifica se o solicitante é admin da família
    const { data: callerMember, error: callerErr } = await serviceDb
      .from("family_members")
      .select("role")
      .eq("family_id", data.familyId)
      .eq("user_id", callerId)
      .maybeSingle();

    if (callerErr || callerMember?.role !== "admin") {
      throw new Error("Apenas administradores da família podem adicionar membros.");
    }

    // 2. Carrega dados da família e configuração de webhook
    const { data: family, error: famErr } = await serviceDb
      .from("families")
      .select("id, name, invite_code, webhook_url, webhook_enabled, webhook_secret")
      .eq("id", data.familyId)
      .single();

    if (famErr || !family) {
      throw new Error("Família não encontrada.");
    }

    const normalizedEmail = data.email.trim().toLowerCase();
    const normalizedPhone = data.phone?.trim() ? normalizeWhatsApp(data.phone) : null;
    const effectiveAllTrips = data.role === "admin" ? true : data.allTripsAccess;
    const effectiveAllowedTripIds = effectiveAllTrips ? [] : Array.from(new Set(data.allowedTripIds));

    // 3. Verifica se já existe usuário com esse e-mail
    let userId: string | null = null;
    let isNewAccount = false;
    let generatedPassword: string | null = null;

    const { data: existingProfile } = await serviceDb
      .from("profiles")
      .select("id")
      .ilike("email", normalizedEmail)
      .maybeSingle();

    if (existingProfile?.id) {
      userId = existingProfile.id;
    } else {
      const { data: listed } = await serviceDb.auth.admin.listUsers({ perPage: 1000 });
      const foundAuth = listed?.users?.find((u) => u.email?.toLowerCase() === normalizedEmail);
      if (foundAuth?.id) userId = foundAuth.id;
    }

    if (userId) {
      // Usuário já existe — verifica se já está na família
      const { data: alreadyInFamily } = await serviceDb
        .from("family_members")
        .select("user_id")
        .eq("family_id", data.familyId)
        .eq("user_id", userId)
        .maybeSingle();

      if (alreadyInFamily) {
        throw new Error("Este e-mail já pertence a um membro desta família.");
      }

      const { error: insertMemErr } = await serviceDb.from("family_members").insert({
        family_id: data.familyId,
        user_id: userId,
        role: data.role,
        all_trips_access: effectiveAllTrips,
        allowed_trip_ids: effectiveAllowedTripIds,
      });
      if (insertMemErr) throw new Error(insertMemErr.message);

      // Atualiza telefone/nome se informados
      await serviceDb
        .from("profiles")
        .update({
          full_name: data.name.trim(),
          email: normalizedEmail,
          ...(normalizedPhone ? { phone: normalizedPhone } : {}),
        })
        .eq("id", userId);
    } else {
      // Cria nova conta no Supabase Auth; o trigger handle_new_user cria profile e family_members
      isNewAccount = true;
      const customPw = data.password?.trim();
      const finalPassword =
        customPw && customPw.length >= 6
          ? customPw
          : `Maluki${crypto.randomBytes(3).toString("hex")}`;
      generatedPassword = customPw && customPw.length >= 6 ? null : finalPassword;

      const { data: created, error: createErr } = await serviceDb.auth.admin.createUser({
        email: normalizedEmail,
        password: finalPassword,
        email_confirm: true,
        user_metadata: {
          full_name: data.name.trim(),
          family_invite_code: family.invite_code,
        },
      });

      if (createErr || !created.user) {
        throw new Error(createErr?.message || "Erro ao criar usuário.");
      }

      userId = created.user.id;

      await serviceDb
        .from("profiles")
        .update({
          full_name: data.name.trim(),
          email: normalizedEmail,
          phone: normalizedPhone,
        })
        .eq("id", userId);

      await serviceDb
        .from("family_members")
        .update({
          role: data.role,
          all_trips_access: effectiveAllTrips,
          allowed_trip_ids: effectiveAllowedTripIds,
        })
        .eq("family_id", data.familyId)
        .eq("user_id", userId);
    }

    // 4. Alerta por WhatsApp via configuração da família (Evolution API / webhook)
    let whatsappSent = false;
    let whatsappError: string | null = null;

    if (data.notifyWhatsApp && normalizedPhone && family.webhook_enabled && family.webhook_url) {
      let participatingTrips: WelcomeTripInfo[] = [];
      if (effectiveAllTrips) {
        const { data: famTrips } = await serviceDb
          .from("trips")
          .select("title, main_destination, start_date, end_date")
          .eq("family_id", data.familyId)
          .order("start_date", { ascending: true });
        participatingTrips = famTrips || [];
      } else if (effectiveAllowedTripIds.length > 0) {
        const { data: selTrips } = await serviceDb
          .from("trips")
          .select("title, main_destination, start_date, end_date")
          .eq("family_id", data.familyId)
          .in("id", effectiveAllowedTripIds)
          .order("start_date", { ascending: true });
        participatingTrips = selTrips || [];
      }

      const appUrl = (process.env["SITE_URL"] || "https://viagens.gooses.cc").replace(/\/+$/, "");
      const usedPassword = isNewAccount ? (data.password?.trim() || generatedPassword) : null;
      const messageText = buildMemberWelcomeWhatsAppMessage({
        memberName: data.name.trim(),
        familyName: family.name,
        email: normalizedEmail,
        password: usedPassword,
        appUrl,
        isNewAccount,
        allTripsAccess: effectiveAllTrips,
        trips: participatingTrips,
      });

      const payload = {
        event: "member_added",
        message_type: "membro_adicionado",
        control: {
          type: "membro_adicionado",
          action: "member_added",
          description: "Novo Membro Adicionado à Família",
          category: "sistema",
          target_channel: "whatsapp",
        },
        timestamp: new Date().toISOString(),
        family: {
          id: family.id,
          name: family.name,
        },
        member: {
          id: userId,
          name: data.name.trim(),
          email: normalizedEmail,
          phone: normalizedPhone,
          role: data.role,
          is_new_account: isNewAccount,
        },
        recipients: [
          {
            name: data.name.trim(),
            email: normalizedEmail,
            phone: normalizedPhone,
          },
        ],
        formatted_message: messageText,
        whatsapp_message: messageText,
      };

      const dispatchResult = await dispatchWhatsAppViaConfig({
        url: family.webhook_url.trim(),
        secret: family.webhook_secret,
        recipients: [
          {
            name: data.name.trim(),
            email: normalizedEmail,
            phone: normalizedPhone,
          },
        ],
        text: messageText,
        fallbackPayload: payload,
        timeoutMs: 10000,
      });

      if (dispatchResult.ok) {
        whatsappSent = true;
      } else {
        whatsappError = dispatchResult.message;
      }
    }

    return {
      ok: true,
      userId,
      isNewAccount,
      generatedPassword,
      whatsappSent,
      whatsappError,
    };
  });

/**
 * Server function para remover um membro da família (admin ou o próprio membro saindo),
 * impedindo a remoção do último administrador.
 */
export const removeFamilyMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => RemoveMemberSchema.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = context.claims?.sub as string | undefined;
    if (!callerId) throw new Error("Usuário não autenticado.");

    const serviceDb = getServiceSupabase();

    const { data: members, error: listErr } = await serviceDb
      .from("family_members")
      .select("user_id, role")
      .eq("family_id", data.familyId);

    if (listErr) throw new Error(listErr.message);

    const caller = members?.find((m) => m.user_id === callerId);
    const target = members?.find((m) => m.user_id === data.targetUserId);

    if (!caller) throw new Error("Você não pertence a esta família.");
    if (!target) throw new Error("Membro não encontrado na família.");
    if (caller.role !== "admin" && callerId !== data.targetUserId) {
      throw new Error("Apenas administradores podem remover outros membros.");
    }

    const adminCount = (members || []).filter((m) => m.role === "admin").length;
    if (target.role === "admin" && adminCount <= 1) {
      throw new Error("Não é possível remover o único administrador da família.");
    }

    const { error: delErr } = await serviceDb
      .from("family_members")
      .delete()
      .eq("family_id", data.familyId)
      .eq("user_id", data.targetUserId);

    if (delErr) throw new Error(delErr.message);

    return { ok: true };
  });

const SaveFamilyContactsSchema = z.object({
  familyId: z.string().uuid(),
  contacts: FamilyContactsListSchema,
});

/**
 * Salva a agenda de contatos da família em notification_settings.contacts.
 */
export const saveFamilyContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SaveFamilyContactsSchema.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = context.claims?.sub as string | undefined;
    if (!callerId) throw new Error("Usuário não autenticado.");

    const serviceDb = getServiceSupabase();
    const { data: membership } = await serviceDb
      .from("family_members")
      .select("role")
      .eq("family_id", data.familyId)
      .eq("user_id", callerId)
      .maybeSingle();

    if (!membership) {
      throw new Error("Você não pertence a esta família.");
    }

    const { data: fam, error: famErr } = await serviceDb
      .from("families")
      .select("notification_settings")
      .eq("id", data.familyId)
      .single();

    if (famErr) throw new Error("Não foi possível carregar os dados da família.");

    const currentSettings =
      fam?.notification_settings && typeof fam.notification_settings === "object"
        ? (fam.notification_settings as Record<string, unknown>)
        : {};

    const nextSettings = {
      ...currentSettings,
      contacts: data.contacts,
    } as unknown as Json;

    const { error: updateErr } = await serviceDb
      .from("families")
      .update({ notification_settings: nextSettings })
      .eq("id", data.familyId);

    if (updateErr) throw new Error("Erro ao salvar contatos da família.");

    return normalizeFamilyContacts(data.contacts);
  });

const SendFamilyInviteSchema = z.object({
  familyId: z.string().uuid(),
  phone: z.string().trim().optional().default(""),
  email: z.string().trim().optional().default(""),
  name: z.string().trim().optional().default(""),
  allTripsAccess: z.boolean().default(true),
  allowedTripIds: z.array(z.string().uuid()).default([]),
});

/**
 * Envia convite da família com o código para o e-mail informado (ou encontrado pelo celular)
 * e salva as permissões de viagens (todas ou específicas) para aplicar quando a pessoa entrar.
 */
export const sendFamilyInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SendFamilyInviteSchema.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = context.claims?.sub as string | undefined;
    if (!callerId) throw new Error("Usuário não autenticado.");

    const serviceDb = getServiceSupabase();
    const { data: membership } = await serviceDb
      .from("family_members")
      .select("role")
      .eq("family_id", data.familyId)
      .eq("user_id", callerId)
      .maybeSingle();

    if (!membership) {
      throw new Error("Você não pertence a esta família.");
    }

    const { data: fam, error: famErr } = await serviceDb
      .from("families")
      .select("id, name, invite_code, webhook_enabled, webhook_url, webhook_secret, notification_settings")
      .eq("id", data.familyId)
      .single();

    if (famErr || !fam) {
      throw new Error("Família não encontrada.");
    }

    const ns =
      fam.notification_settings && typeof fam.notification_settings === "object"
        ? (fam.notification_settings as Record<string, unknown>)
        : {};
    const contacts = normalizeFamilyContacts(ns["contacts"]);
    const matchedContact = data.phone ? findContactByPhone(contacts, data.phone) : null;

    const resolvedEmail = (data.email || matchedContact?.email || "").trim().toLowerCase();
    const resolvedName = (data.name || matchedContact?.name || "").trim();
    const normalizedPhone = normalizeWhatsApp(data.phone || matchedContact?.phone || "");

    if (!normalizedPhone && !resolvedEmail) {
      throw new Error("Informe o celular/WhatsApp (ou o e-mail) de destino.");
    }

    if (resolvedEmail) {
      const emailCheck = z.string().email().safeParse(resolvedEmail);
      if (!emailCheck.success) {
        throw new Error("Informe um endereço de e-mail válido.");
      }
    }

    const effectiveAllowedIds = data.allTripsAccess ? [] : data.allowedTripIds;
    if (!data.allTripsAccess && effectiveAllowedIds.length === 0) {
      throw new Error("Selecione ao menos uma viagem ou marque 'Acesso a todas as viagens'.");
    }

    // Resolve nomes das viagens liberadas para compor o texto do convite
    let tripSummary = "Todas as viagens da família";
    if (!data.allTripsAccess && effectiveAllowedIds.length > 0) {
      const { data: selectedTrips } = await serviceDb
        .from("trips")
        .select("title, main_destination")
        .eq("family_id", data.familyId)
        .in("id", effectiveAllowedIds);
      const labels = (selectedTrips ?? []).map((t) => t.main_destination || t.title);
      if (labels.length > 0) {
        tripSummary = labels.join(", ");
      }
    }

    // Persiste permissões pendentes do convite por celular e/ou e-mail
    const existingPending = normalizePendingInvites(ns["pendingInvites"]).filter(
      (p) =>
        !(resolvedEmail && p.email === resolvedEmail) &&
        !(normalizedPhone && p.phone === normalizedPhone),
    );
    const nextPending = [
      ...existingPending,
      {
        email: resolvedEmail || undefined,
        phone: normalizedPhone || undefined,
        allTripsAccess: data.allTripsAccess,
        allowedTripIds: effectiveAllowedIds,
        createdAt: new Date().toISOString(),
      },
    ];

    await serviceDb
      .from("families")
      .update({
        notification_settings: {
          ...ns,
          pendingInvites: nextPending,
        } as unknown as Json,
      })
      .eq("id", data.familyId);

    const appUrl = (process.env["SITE_URL"] || "https://viagens.gooses.cc").replace(/\/+$/, "");
    const { subject, textBody, mailtoUrl } = buildFamilyInviteContent({
      familyName: fam.name,
      inviteCode: fam.invite_code,
      appUrl,
      recipientName: resolvedName,
      recipientEmail: resolvedEmail,
      tripSummary,
    });

    let emailSent = false;
    let emailMethod: "resend" | "supabase" | "manual" = "manual";

    const resendKey = process.env["RESEND_API_KEY"];
    if (resolvedEmail && resendKey) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env["RESEND_FROM"] || "Maluki Viagens <onboarding@resend.dev>",
            to: [resolvedEmail],
            subject,
            text: textBody,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) {
          emailSent = true;
          emailMethod = "resend";
        }
      } catch (err) {
        console.warn("[FamilyInvite] Falha ao enviar via Resend:", err);
      }
    }

    if (resolvedEmail && !emailSent) {
      try {
        const { error: inviteErr } = await serviceDb.auth.admin.inviteUserByEmail(resolvedEmail, {
          data: {
            family_invite_code: fam.invite_code,
            family_name: fam.name,
            invited_phone: normalizedPhone || undefined,
          },
          redirectTo: `${appUrl}/auth`,
        });
        if (!inviteErr) {
          emailSent = true;
          emailMethod = "supabase";
        }
      } catch (err) {
        console.warn("[FamilyInvite] inviteUserByEmail indisponível:", err);
      }
    }

    let whatsappSent = false;
    if (normalizedPhone && fam.webhook_enabled && fam.webhook_url) {
      const evoResult = await dispatchWhatsAppViaConfig({
        url: fam.webhook_url,
        secret: fam.webhook_secret,
        recipients: [
          {
            name: resolvedName || undefined,
            email: resolvedEmail,
            phone: normalizedPhone,
          },
        ],
        text: textBody,
      });
      whatsappSent = evoResult.ok;
    }

    const whatsappShareUrl = normalizedPhone
      ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(textBody)}`
      : `https://wa.me/?text=${encodeURIComponent(textBody)}`;

    return {
      ok: true,
      resolvedEmail,
      resolvedName,
      inviteCode: fam.invite_code,
      emailSent,
      emailMethod,
      whatsappSent,
      mailtoUrl,
      whatsappShareUrl,
    };
  });

const ApplyPendingInviteSchema = z.object({
  familyId: z.string().uuid(),
});

/**
 * Aplica automaticamente as permissões de viagens (todas ou específicas)
 * definidas no convite quando o usuário convidado entra na família.
 */
export const applyPendingInvitePermissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ApplyPendingInviteSchema.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = context.claims?.sub as string | undefined;
    if (!callerId) return { applied: false };

    const serviceDb = getServiceSupabase();
    const [{ data: userRes }, { data: profile }] = await Promise.all([
      serviceDb.auth.admin.getUserById(callerId),
      serviceDb.from("profiles").select("email, phone").eq("id", callerId).maybeSingle(),
    ]);
    const userEmail = (profile?.email || userRes?.user?.email || "").trim().toLowerCase();
    const userPhone = normalizeWhatsApp(profile?.phone || "");
    if (!userEmail && !userPhone) return { applied: false };

    const { data: fam } = await serviceDb
      .from("families")
      .select("notification_settings")
      .eq("id", data.familyId)
      .maybeSingle();

    const ns =
      fam?.notification_settings && typeof fam.notification_settings === "object"
        ? (fam.notification_settings as Record<string, unknown>)
        : null;
    if (!ns) return { applied: false };

    const pending = normalizePendingInvites(ns["pendingInvites"]);
    const match = pending.find(
      (p) => (userEmail && p.email === userEmail) || (userPhone && p.phone === userPhone),
    );
    if (!match) return { applied: false };

    await serviceDb
      .from("family_members")
      .update({
        all_trips_access: match.allTripsAccess,
        allowed_trip_ids: match.allTripsAccess ? [] : match.allowedTripIds,
      })
      .eq("family_id", data.familyId)
      .eq("user_id", callerId);

    const remaining = pending.filter((p) => p !== match);
    await serviceDb
      .from("families")
      .update({
        notification_settings: {
          ...ns,
          pendingInvites: remaining,
        } as unknown as Json,
      })
      .eq("id", data.familyId);

    return { applied: true };
  });

const RotateInviteCodeSchema = z.object({
  familyId: z.string().uuid(),
});

/**
 * Gera um novo código de convite aleatório (8 caracteres hexadecimais em maiúsculas)
 * e atualiza `families.invite_code` para que o próximo convite funcione normalmente no `join_family`.
 */
export const rotateFamilyInviteCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => RotateInviteCodeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = context.claims?.sub as string | undefined;
    if (!callerId) throw new Error("Usuário não autenticado.");

    const serviceDb = getServiceSupabase();
    const { data: membership } = await serviceDb
      .from("family_members")
      .select("role")
      .eq("family_id", data.familyId)
      .eq("user_id", callerId)
      .maybeSingle();

    if (!membership) {
      throw new Error("Você não pertence a esta família.");
    }

    const newCode = crypto.randomBytes(4).toString("hex").toUpperCase();
    const { error } = await serviceDb
      .from("families")
      .update({ invite_code: newCode })
      .eq("id", data.familyId);

    if (error) {
      throw new Error("Não foi possível gerar novo código de convite.");
    }

    return { inviteCode: newCode };
  });

