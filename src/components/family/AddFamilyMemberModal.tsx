import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, KeyRound, Mail, MessageSquare, Phone, ShieldCheck, User, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addFamilyMember } from "@/lib/family.functions";
import { isValidPhone } from "@/lib/phone";

interface AddFamilyMemberModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  familyId: string;
  familyName: string;
  webhookEnabled: boolean;
  onAdded?: () => void;
}

export function AddFamilyMemberModal({
  open,
  onOpenChange,
  familyId,
  familyName,
  webhookEnabled,
  onAdded,
}: AddFamilyMemberModalProps) {
  const runAddMember = useServerFn(addFamilyMember);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [password, setPassword] = useState("");
  const [notifyWhatsApp, setNotifyWhatsApp] = useState(true);
  const [saving, setSaving] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    name: string;
    email: string;
    generatedPassword: string | null;
    whatsappSent: boolean;
    whatsappError: string | null;
  } | null>(null);

  function resetForm() {
    setName("");
    setEmail("");
    setPhone("");
    setRole("member");
    setPassword("");
    setNotifyWhatsApp(true);
    setCreatedResult(null);
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetForm();
    onOpenChange(next);
  }

  function handlePhoneChange(val: string) {
    const digits = val.replace(/\D/g, "");
    if (digits.length <= 11 && !val.startsWith("+")) {
      if (digits.length > 6) {
        setPhone(`(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`);
      } else if (digits.length > 2) {
        setPhone(`(${digits.slice(0, 2)}) ${digits.slice(2)}`);
      } else if (digits.length > 0) {
        setPhone(`(${digits}`);
      } else {
        setPhone("");
      }
    } else {
      setPhone(val);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!name.trim()) {
      toast.error("Informe o nome do membro.");
      return;
    }
    if (!email.trim()) {
      toast.error("Informe o e-mail do membro.");
      return;
    }
    if (phone.trim() && !isValidPhone(phone)) {
      toast.error("Informe um WhatsApp válido com DDD.");
      return;
    }
    if (password.trim() && password.trim().length < 6) {
      toast.error("A senha inicial deve ter pelo menos 6 caracteres.");
      return;
    }
    if (notifyWhatsApp && !phone.trim()) {
      toast.error("Informe o número de WhatsApp para enviar o alerta ao novo membro.");
      return;
    }

    setSaving(true);
    try {
      const res = await runAddMember({
        data: {
          familyId,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined,
          role,
          password: password.trim() || undefined,
          notifyWhatsApp,
        },
      });

      onAdded?.();

      if (res.whatsappSent) {
        toast.success(`${name.trim()} adicionado(a) e alertado(a) por WhatsApp!`);
      } else if (notifyWhatsApp && res.whatsappError) {
        toast.warning(`Membro adicionado, mas o alerta WhatsApp falhou: ${res.whatsappError}`);
      } else {
        toast.success(`${name.trim()} adicionado(a) à família!`);
      }

      if (res.generatedPassword) {
        setCreatedResult({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          generatedPassword: res.generatedPassword,
          whatsappSent: res.whatsappSent,
          whatsappError: res.whatsappError,
        });
      } else {
        handleOpenChange(false);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível adicionar o membro.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[88dvh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-display">
            <UserPlus className="size-5 text-primary" />
            Adicionar novo membro
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
            Inclua um familiar diretamente em <strong>{familyName}</strong> com notificação de boas-vindas por WhatsApp.
          </DialogDescription>
        </DialogHeader>

        {createdResult ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2 text-sm">
              <p className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <Check className="size-4" />
                Conta criada e vinculada à família!
              </p>
              <p className="text-xs text-muted-foreground">
                <strong>Membro:</strong> {createdResult.name} ({createdResult.email})
              </p>
              {createdResult.generatedPassword && (
                <div className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
                  <div className="text-xs">
                    <span className="text-muted-foreground block">Senha inicial gerada:</span>
                    <code className="font-mono font-semibold text-sm">{createdResult.generatedPassword}</code>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1"
                    onClick={() => {
                      navigator.clipboard.writeText(createdResult.generatedPassword!);
                      toast.success("Senha copiada!");
                    }}
                  >
                    <Copy className="size-3.5" />
                    Copiar
                  </Button>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {createdResult.whatsappSent
                  ? "Mensagem de boas-vindas enviada via WhatsApp."
                  : createdResult.whatsappError
                    ? `Alerta WhatsApp não enviado: ${createdResult.whatsappError}`
                    : "Alerta por WhatsApp não enviado (webhook desativado ou sem número)."}
              </p>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => handleOpenChange(false)} className="w-full">
                Concluir
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="add-member-name" className="flex items-center gap-1.5">
                <User className="size-3.5 text-muted-foreground" /> Nome completo *
              </Label>
              <Input
                id="add-member-name"
                required
                placeholder="Ex.: Maria Sauer"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="add-member-email" className="flex items-center gap-1.5">
                <Mail className="size-3.5 text-muted-foreground" /> E-mail *
              </Label>
              <Input
                id="add-member-email"
                type="email"
                required
                placeholder="maria@exemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="add-member-phone" className="flex items-center gap-1.5">
                <Phone className="size-3.5 text-muted-foreground" /> WhatsApp (com DDD)
              </Label>
              <Input
                id="add-member-phone"
                type="tel"
                placeholder="(31) 99999-9999"
                value={phone}
                onChange={(e) => handlePhoneChange(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="add-member-role" className="flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5 text-muted-foreground" /> Permissão
                </Label>
                <Select value={role} onValueChange={(v) => setRole(v as "admin" | "member")}>
                  <SelectTrigger id="add-member-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">Membro</SelectItem>
                    <SelectItem value="admin">Administrador</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="add-member-password" className="flex items-center gap-1.5">
                  <KeyRound className="size-3.5 text-muted-foreground" /> Senha (opcional)
                </Label>
                <Input
                  id="add-member-password"
                  type="text"
                  placeholder="Auto se vazio"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-muted/40 p-3 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <Label htmlFor="notify-member-wa" className="flex items-center gap-1.5 text-sm font-medium cursor-pointer">
                  <MessageSquare className="size-4 text-emerald-600" />
                  Alertar membro por WhatsApp
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  {webhookEnabled
                    ? "Envia mensagem de boas-vindas com o acesso pelo webhook."
                    : "Ative o webhook em Geral → Integrações para enviar automaticamente."}
                </p>
              </div>
              <Switch
                id="notify-member-wa"
                checked={notifyWhatsApp}
                onCheckedChange={setNotifyWhatsApp}
              />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={saving}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving} className="gap-1.5 rounded-full">
                <UserPlus className="size-4" />
                {saving ? "Adicionando…" : "Adicionar membro"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
