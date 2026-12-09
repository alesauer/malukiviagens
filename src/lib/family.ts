import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { FamilyNotificationSettings } from "@/lib/notification-settings";
import { applyPendingInvitePermissions } from "@/lib/family.functions";
import { normalizePendingInvites } from "@/lib/family-contacts";
import { normalizeWhatsApp } from "@/lib/phone";

export type Family = {
  id: string;
  name: string;
  invite_code: string;
  role: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userPhone?: string;
  deepseek_api_key?: string | null;
  openai_api_key?: string | null;
  ai_provider?: string | null;
  webhook_url?: string | null;
  webhook_enabled?: boolean | null;
  webhook_secret?: string | null;
  webhook_events?: string[] | null;
  notification_settings?: FamilyNotificationSettings | null;
};

/** The signed-in user's current family (first one joined, or the most recent if they joined another). */
export function useFamily() {
  return useQuery({
    queryKey: ["family"],
    queryFn: async (): Promise<Family> => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Sem sessão");
      const { data: rows, error } = await supabase
        .from("family_members")
        .select("role, joined_at, families(id, name, invite_code, deepseek_api_key, openai_api_key, ai_provider, webhook_url, webhook_enabled, webhook_secret, webhook_events, notification_settings)")
        .eq("user_id", u.user.id)
        .order("joined_at", { ascending: false });
      if (error) throw error;
      const row = rows?.[0];
      if (!row?.families) throw new Error("Família não encontrada");
      const fam = row.families as unknown as Record<string, any>;
      const { data: p } = await supabase.from("profiles").select("full_name, email, phone").eq("id", u.user.id).maybeSingle();
      const userEmail = (p?.email || u.user.email || "").trim().toLowerCase();
      const userPhone = normalizeWhatsApp(p?.phone || "");
      const ns = fam.notification_settings as Record<string, unknown> | null | undefined;
      if ((userEmail || userPhone) && ns && Array.isArray(ns["pendingInvites"])) {
        const pending = normalizePendingInvites(ns["pendingInvites"]);
        if (
          pending.some(
            (inv) => (userEmail && inv.email === userEmail) || (userPhone && inv.phone === userPhone),
          )
        ) {
          await applyPendingInvitePermissions({ data: { familyId: fam.id } }).catch(() => null);
        }
      }
      return {
        ...fam,
        role: row.role,
        userId: u.user.id,
        userName: p?.full_name || u.user.email || "",
        userEmail: p?.email || u.user.email || "",
        userPhone: p?.phone || "",
      } as Family;
    },
  });
}
