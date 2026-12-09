import { supabase } from "@/integrations/supabase/client";
import { dispatchTripWebhook } from "@/lib/webhook.functions";

/**
 * Dispara o alerta de viagem atualizada em segundo plano sem bloquear a interface.
 */
export async function notifyTripUpdated(tripId: string, changeSummary?: string): Promise<void> {
  if (!tripId) return;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    await dispatchTripWebhook({
      data: {
        tripId,
        event: "trip_updated",
        ...(changeSummary?.trim() ? { changeSummary: changeSummary.trim().slice(0, 240) } : {}),
      },
      headers,
    });
  } catch {
    // Nunca bloqueia o fluxo principal caso webhook esteja desativado ou offline
  }
}
