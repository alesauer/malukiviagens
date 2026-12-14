export interface NovaViagemAlertSettings {
  enabled: boolean;
  target_channel: "whatsapp" | "email" | "all";
  include_budget: boolean;
  include_category: boolean;
  include_link: boolean;
  custom_prefix: string;
  custom_suffix: string;
}

export interface ProgramacaoDoDiaAlertSettings {
  enabled: boolean;
  target_channel: "whatsapp" | "email" | "all";
  preferred_time: string; // Ex: "08:00"
  include_times: boolean;
  include_locations: boolean;
  include_notes: boolean;
  include_count: boolean;
  custom_prefix: string;
  custom_suffix: string;
}

export interface LembreteViagemAlertSettings {
  enabled: boolean;
  target_channel: "whatsapp" | "email" | "all";
  days_in_advance: number[]; // Ex: [30, 15, 7, 1]
  preferred_time: string; // Ex: "09:00"
  include_checklist_warning: boolean;
  custom_prefix: string;
  custom_suffix: string;
}

export interface AtualizacaoViagemAlertSettings {
  enabled: boolean;
  target_channel: "whatsapp" | "email" | "all";
  custom_prefix: string;
  custom_suffix: string;
}

export interface RoteiroPdfVesperaAlertSettings {
  enabled: boolean;
  target_channel: "whatsapp" | "email" | "all";
  custom_prefix: string;
  custom_suffix: string;
}

export interface AlertaCheckinAlertSettings {
  enabled: boolean;
  target_channel: "whatsapp" | "email" | "all";
  hours_in_advance: number;
  include_confirmation_code: boolean;
  include_provider: boolean;
  include_address: boolean;
  include_notes: boolean;
  custom_prefix: string;
  custom_suffix: string;
}

export interface CheckinReservationInfo {
  title: string;
  kindLabel: string;
  provider?: string | null | undefined;
  confirmationCode?: string | null | undefined;
  startsAtFormatted?: string | null | undefined;
  address?: string | null | undefined;
  notes?: string | null | undefined;
  linkUrl?: string | null | undefined;
}

export interface FamilyNotificationSettings {
  general_channel: "whatsapp" | "email" | "all";
  only_trip_members: boolean;
  nova_viagem: NovaViagemAlertSettings;
  programacao_do_dia: ProgramacaoDoDiaAlertSettings;
  lembrete_viagem: LembreteViagemAlertSettings;
  atualizacao_viagem: AtualizacaoViagemAlertSettings;
  roteiro_pdf_vespera: RoteiroPdfVesperaAlertSettings;
  alerta_checkin: AlertaCheckinAlertSettings;
}

export const DEFAULT_NOTIFICATION_SETTINGS: FamilyNotificationSettings = {
  general_channel: "whatsapp",
  only_trip_members: true,
  nova_viagem: {
    enabled: true,
    target_channel: "whatsapp",
    include_budget: true,
    include_category: true,
    include_link: false,
    custom_prefix: "✈️ *Nova Viagem Planejada!*",
    custom_suffix: "🔗 Acesse: http://viagens.gooses.cc",
  },
  programacao_do_dia: {
    enabled: true,
    target_channel: "whatsapp",
    preferred_time: "08:00",
    include_times: true,
    include_locations: true,
    include_notes: true,
    include_count: true,
    custom_prefix: "📅 *Bom dia! Confira a programação do dia:*",
    custom_suffix: "🌟 Tenham um excelente dia de viagem!",
  },
  lembrete_viagem: {
    enabled: true,
    target_channel: "whatsapp",
    days_in_advance: [15, 7, 1],
    preferred_time: "09:00",
    include_checklist_warning: true,
    custom_prefix: "⏰ *A contagem regressiva começou!*",
    custom_suffix: "📋 Não esqueça de conferir as malas e documentos!",
  },
  atualizacao_viagem: {
    enabled: true,
    target_channel: "whatsapp",
    custom_prefix: "✏️ *Atenção: uma viagem foi atualizada!*",
    custom_suffix: "Confira o roteiro e os detalhes atualizados no aplicativo.",
  },
  roteiro_pdf_vespera: {
    enabled: true,
    target_channel: "whatsapp",
    custom_prefix: "📄 *Seu roteiro em PDF está pronto!*",
    custom_suffix: "✈️ Boa viagem! Salve o PDF no celular para consultar mesmo sem internet.",
  },
  alerta_checkin: {
    enabled: true,
    target_channel: "whatsapp",
    hours_in_advance: 48,
    include_confirmation_code: true,
    include_provider: true,
    include_address: true,
    include_notes: true,
    custom_prefix: "🛫 *Hora de fazer o Check-in! (faltam 48h)*",
    custom_suffix: "🪪 Tenha em mãos os documentos dos viajantes e o localizador da reserva.",
  },
};

/**
 * Mescla as configurações salvas no banco com os valores padrões para garantir integridade
 */
export function mergeNotificationSettings(
  saved?: Partial<FamilyNotificationSettings> | null
): FamilyNotificationSettings {
  if (!saved || typeof saved !== "object") {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }

  return {
    general_channel: saved.general_channel || DEFAULT_NOTIFICATION_SETTINGS.general_channel,
    only_trip_members: saved.only_trip_members ?? DEFAULT_NOTIFICATION_SETTINGS.only_trip_members,
    nova_viagem: {
      ...DEFAULT_NOTIFICATION_SETTINGS.nova_viagem,
      ...(saved.nova_viagem || {}),
    },
    programacao_do_dia: {
      ...DEFAULT_NOTIFICATION_SETTINGS.programacao_do_dia,
      ...(saved.programacao_do_dia || {}),
    },
    lembrete_viagem: {
      ...DEFAULT_NOTIFICATION_SETTINGS.lembrete_viagem,
      ...(saved.lembrete_viagem || {}),
    },
    atualizacao_viagem: {
      ...DEFAULT_NOTIFICATION_SETTINGS.atualizacao_viagem,
      ...(saved.atualizacao_viagem || {}),
    },
    roteiro_pdf_vespera: {
      ...DEFAULT_NOTIFICATION_SETTINGS.roteiro_pdf_vespera,
      ...(saved.roteiro_pdf_vespera || {}),
    },
    alerta_checkin: {
      ...DEFAULT_NOTIFICATION_SETTINGS.alerta_checkin,
      ...(saved.alerta_checkin || {}),
    },
  };
}

export function buildPersonalizedWhatsAppMessage({
  event,
  settings,
  familyName,
  trip,
  activities = [],
  date,
  daysLeft = 7,
  destinationTip,
  weatherText,
  changeSummary,
  tripPdfUrl,
  checkinItems = [],
}: {
  event:
    | "nova_viagem"
    | "programacao_do_dia"
    | "lembrete_viagem"
    | "atualizacao_viagem"
    | "roteiro_pdf_vespera"
    | "alerta_checkin"
    | "teste";
  settings: FamilyNotificationSettings;
  familyName: string;
  trip: {
    title: string;
    destination?: string | null | undefined;
    start_date: string;
    end_date: string;
    budget?: number | null | undefined;
    category?: string | null | undefined;
    days_count?: number | null | undefined;
  };
  activities?: Array<{
    title: string;
    time?: string | null | undefined;
    location?: string | null | undefined;
    notes?: string | null | undefined;
    documents?: Array<{ title: string; url: string }> | undefined;
  }> | undefined;
  date?: string | undefined;
  daysLeft?: number | undefined;
  destinationTip?: string | undefined;
  weatherText?: string | undefined;
  changeSummary?: string | undefined;
  tripPdfUrl?: string | undefined;
  checkinItems?: CheckinReservationInfo[] | undefined;
}): string {
  const pad = (d: string) => {
    try {
      const [y, m, day] = d.split("-");
      return `${day}/${m}/${y}`;
    } catch {
      return d;
    }
  };

  const periodStr = `${pad(trip.start_date)} até ${pad(trip.end_date)}`;
  const daysCount = trip.days_count ? ` (${trip.days_count} ${trip.days_count === 1 ? "dia" : "dias"})` : "";

  if (event === "teste") {
    return (
      `🔔 *Teste de Notificação Personalizada — Maluki Viagens*\n\n` +
      `Olá! Este é um teste do envio com suas configurações personalizadas de alerta.\n\n` +
      `👨‍👩‍👧‍👦 *Família:* ${familyName}\n` +
      `📍 *Destino exemplo:* ${trip.destination || "Gramado, RS"}\n` +
      `📅 *Período:* ${periodStr}${daysCount}\n\n` +
      `✅ Seus alertas estão ativos e prontos para o WhatsApp!\n\n` +
      `🔗 Acesse: https://viagens.gooses.cc`
    );
  }

  if (event === "nova_viagem") {
    const s = settings.nova_viagem;
    const prefix = s.custom_prefix.trim() || `✈️ *Nova Viagem Planejada — ${familyName}*`;
    const legacySuffix = "🌟 Acesse o Maluki Viagens para planejar o roteiro juntos!";
    const rawSuffix = s.custom_suffix.trim();
    const suffix =
      !rawSuffix || rawSuffix === legacySuffix
        ? "🔗 Acesse: http://viagens.gooses.cc"
        : rawSuffix;

    const parts = [
      prefix,
      "",
      `🧳 *${trip.title}*`,
      `📍 *Destino:* ${trip.destination || "Não informado"}`,
      `📅 *Período:* ${periodStr}${daysCount}`,
    ];

    if (s.include_category && trip.category) {
      parts.push(`🏷️ *Tipo:* ${trip.category}`);
    }

    if (s.include_budget && trip.budget) {
      parts.push(`💰 *Orçamento previsto:* R$ ${trip.budget.toFixed(2)}`);
    }

    if (s.include_link && !suffix.includes("viagens.gooses.cc")) {
      parts.push(`🔗 *Ver no app:* http://viagens.gooses.cc`);
    }

    if (suffix) {
      parts.push("", suffix);
    }

    if (!parts.join("\n").includes("viagens.gooses.cc")) {
      parts.push("🔗 Acesse: https://viagens.gooses.cc");
    }

    if (weatherText?.trim()) {
      parts.push("", weatherText.trim());
    }

    return parts.join("\n");
  }

  if (event === "programacao_do_dia") {
    const s = settings.programacao_do_dia;
    const prefix = s.custom_prefix.trim() || `📅 *Programação do Dia — ${familyName}*`;
    const suffix = s.custom_suffix.trim() || "🌟 Tenham um excelente dia de viagem!";
    const formattedDate = date ? pad(date) : pad(new Date().toISOString().split("T")[0] || "");

    const parts = [
      prefix,
      "",
      `🧳 *${trip.title}*`,
      `📆 *Data:* ${formattedDate}`,
    ];

    if (trip.destination) {
      parts.push(`📍 *Destino:* ${trip.destination}`);
    }

    parts.push("");
    if (s.include_count) {
      const total = activities.length;
      parts.push(`*Atividades planejadas (${total} ${total === 1 ? "item" : "itens"}):*`);
    } else {
      parts.push("*Atividades planejadas:*");
    }

    if (activities.length === 0) {
      parts.push("• Nenhuma atividade específica agendada para hoje. Dia livre!");
    } else {
      activities.forEach((a) => {
        let line = "• ";
        if (s.include_times && a.time) {
          line += `*${a.time}* - `;
        }
        line += a.title;
        if (s.include_locations && a.location) {
          line += ` (${a.location})`;
        }
        if (s.include_notes && a.notes) {
          line += ` — _${a.notes}_`;
        }
        parts.push(line);
      });

      const attachedDocs: Array<{ title: string; url: string; activityTitle: string }> = [];
      const seenUrls = new Set<string>();
      for (const a of activities) {
        for (const doc of a.documents || []) {
          if (!seenUrls.has(doc.url)) {
            seenUrls.add(doc.url);
            attachedDocs.push({ ...doc, activityTitle: a.title });
          }
        }
      }

      if (attachedDocs.length > 0) {
        parts.push("", "📎 *Documentos das atividades:*");
        for (const doc of attachedDocs) {
          parts.push(`• ${doc.title} (${doc.activityTitle}): ${doc.url}`);
        }
      }
    }

    if (suffix) {
      parts.push("", suffix);
    }

    if (!suffix.includes("viagens.gooses.cc")) {
      parts.push("🔗 Acesse: https://viagens.gooses.cc");
    }

    if (weatherText?.trim()) {
      parts.push("", weatherText.trim());
    }

    return parts.join("\n");
  }

  if (event === "lembrete_viagem") {
    const s = settings.lembrete_viagem;
    const prefix = s.custom_prefix.trim() || `⏰ *Lembrete de Viagem — ${familyName}*`;
    const suffix = s.custom_suffix.trim() || "📋 Não esqueça de conferir o checklist de malas e reservas!";

    const countdownLine =
      daysLeft === undefined
        ? "A sua viagem está chegando!"
        : daysLeft <= 0
          ? "É hoje! Sua viagem começa hoje!"
          : `Faltam apenas *${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}* para a viagem!`;

    const parts = [
      prefix,
      "",
      countdownLine,
      "",
      `🧳 *${trip.title}*`,
      `📍 *Destino:* ${trip.destination || "Não informado"}`,
      `📅 *Início:* ${pad(trip.start_date)}`,
    ];

    if (destinationTip?.trim()) {
      parts.push("", `💡 *Dica de hoje sobre o destino:*\n${destinationTip.trim()}`);
    }

    if (s.include_checklist_warning) {
      parts.push("", "⚠️ *Atenção:* Revise se os documentos, passaportes e itens da mala já estão concluídos.");
    }

    if (suffix) {
      parts.push("", suffix);
    }

    if (!parts.join("\n").includes("viagens.gooses.cc")) {
      parts.push("🔗 Acesse: https://viagens.gooses.cc");
    }

    if (weatherText?.trim()) {
      parts.push("", weatherText.trim());
    }

    return parts.join("\n");
  }

  if (event === "roteiro_pdf_vespera") {
    const s = settings.roteiro_pdf_vespera;
    const prefix = s.custom_prefix.trim() || `📄 *Roteiro em PDF — ${familyName}*`;
    const suffix = s.custom_suffix.trim() || "✈️ Boa viagem! Salve o PDF no celular para consultar offline.";

    const parts = [
      prefix,
      "",
      "Amanhã começa a sua viagem! Segue o link para baixar o roteiro completo em PDF:",
      "",
      `🧳 *${trip.title}*`,
      `📍 *Destino:* ${trip.destination || "Não informado"}`,
      `📅 *Período:* ${periodStr}${daysCount}`,
    ];

    if (tripPdfUrl?.trim()) {
      parts.push("", `📥 *Baixar Roteiro PDF:* ${tripPdfUrl.trim()}`);
    }

    if (suffix) {
      parts.push("", suffix);
    }

    if (!parts.join("\n").includes("viagens.gooses.cc")) {
      parts.push("🔗 Acesse: https://viagens.gooses.cc");
    }

    return parts.join("\n");
  }

  if (event === "alerta_checkin") {
    const s = settings.alerta_checkin;
    const prefix = s.custom_prefix.trim() || `🛫 *Hora do Check-in! — ${familyName}*`;
    const suffix = s.custom_suffix.trim() || "🪪 Tenha em mãos os documentos e o localizador da reserva.";

    const parts = [
      prefix,
      "",
      `🧳 *${trip.title}*`,
      `📍 *Destino:* ${trip.destination || "Não informado"}`,
      `📅 *Início da viagem:* ${pad(trip.start_date)}`,
    ];

    if (checkinItems.length > 0) {
      parts.push("", "*Reservas / Check-ins previstos:*");
      for (const item of checkinItems) {
        parts.push(`• *${item.kindLabel}:* ${item.title}`);
        if (s.include_provider && item.provider) {
          parts.push(`  🏢 Companhia / Local: ${item.provider}`);
        }
        if (s.include_confirmation_code && item.confirmationCode) {
          parts.push(`  🔑 Localizador / Código: *${item.confirmationCode}*`);
        }
        if (item.startsAtFormatted) {
          parts.push(`  🕒 Horário: ${item.startsAtFormatted}`);
        }
        if (s.include_address && item.address) {
          parts.push(`  📍 Endereço: ${item.address}`);
        }
        if (s.include_notes && item.notes) {
          parts.push(`  📝 Obs.: ${item.notes}`);
        }
        if (item.linkUrl) {
          parts.push(`  🔗 Link: ${item.linkUrl}`);
        }
      }
    } else {
      parts.push(
        "",
        "Faltam *48 horas* para a viagem! Verifique se há check-in online disponível para voos, hospedagens ou transportes no aplicativo."
      );
    }

    if (suffix) {
      parts.push("", suffix);
    }

    if (!parts.join("\n").includes("viagens.gooses.cc")) {
      parts.push("🔗 Acesse: https://viagens.gooses.cc");
    }

    return parts.join("\n");
  }

  // atualizacao_viagem
  const s = settings.atualizacao_viagem;
  const prefix = s.custom_prefix.trim() || `✏️ *Atualização de Viagem — ${familyName}*`;
  const suffix = s.custom_suffix.trim() || "Confira o roteiro e os detalhes atualizados no aplicativo.";

  const parts = [
    prefix,
    "",
    `A viagem *${trip.title}* foi alterada:`,
    `📍 *Destino:* ${trip.destination || "Não informado"}`,
    `📅 *Período:* ${periodStr}${daysCount}`,
  ];

  if (changeSummary?.trim()) {
    parts.push(`📝 *Alteração:* ${changeSummary.trim()}`);
  }

  if (suffix) {
    parts.push("", suffix);
  }

  if (!suffix.includes("viagens.gooses.cc")) {
    parts.push("🔗 Acesse: https://viagens.gooses.cc");
  }

  return parts.join("\n");
}
