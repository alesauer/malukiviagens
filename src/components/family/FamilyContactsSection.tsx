import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Contact,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { saveFamilyContacts } from "@/lib/family.functions";
import {
  filterFamilyContacts,
  type FamilyContact,
} from "@/lib/family-contacts";
import { formatPhoneDisplay } from "@/lib/phone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

interface FamilyContactsSectionProps {
  familyId: string;
  contacts: FamilyContact[];
  memberEmails: Set<string>;
  isAdmin: boolean;
  onAddAsMember: (contact: FamilyContact) => void;
  onPrefillInvite: (contact: FamilyContact) => void;
}

function formatBrPhoneInput(val: string): string {
  const digits = val.replace(/\D/g, "");
  if (digits.length <= 11 && !val.startsWith("+")) {
    if (digits.length > 6) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    }
    if (digits.length > 2) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    }
    if (digits.length > 0) {
      return `(${digits}`;
    }
  }
  return val;
}

export function FamilyContactsSection({
  familyId,
  contacts,
  memberEmails,
  isAdmin,
  onAddAsMember,
  onPrefillInvite,
}: FamilyContactsSectionProps) {
  const qc = useQueryClient();
  const runSaveContacts = useServerFn(saveFamilyContacts);

  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FamilyContact | null>(null);
  const [deleting, setDeleting] = useState<FamilyContact | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [relationship, setRelationship] = useState("");
  const [notes, setNotes] = useState("");

  const filteredContacts = useMemo(
    () => filterFamilyContacts(contacts, search),
    [contacts, search],
  );

  function openNew() {
    setEditing(null);
    setName("");
    setEmail("");
    setPhone("");
    setRelationship("");
    setNotes("");
    setFormOpen(true);
  }

  function openEdit(c: FamilyContact) {
    setEditing(c);
    setName(c.name);
    setEmail(c.email);
    setPhone(c.phone);
    setRelationship(c.relationship);
    setNotes(c.notes);
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Informe o nome do contato.");
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const nextList: FamilyContact[] = editing
        ? contacts.map((c) =>
            c.id === editing.id
              ? {
                  ...c,
                  name: name.trim(),
                  email: email.trim(),
                  phone: phone.trim(),
                  relationship: relationship.trim(),
                  notes: notes.trim(),
                  updatedAt: now,
                }
              : c,
          )
        : [
            {
              id: crypto.randomUUID(),
              name: name.trim(),
              email: email.trim(),
              phone: phone.trim(),
              relationship: relationship.trim(),
              notes: notes.trim(),
              createdAt: now,
              updatedAt: now,
            },
            ...contacts,
          ];

      await runSaveContacts({ data: { familyId, contacts: nextList } });
      await qc.invalidateQueries({ queryKey: ["family"] });
      setFormOpen(false);
      toast.success(editing ? "Contato atualizado!" : "Contato adicionado à agenda!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar contato.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setSaving(true);
    try {
      const nextList = contacts.filter((c) => c.id !== deleting.id);
      await runSaveContacts({ data: { familyId, contacts: nextList } });
      await qc.invalidateQueries({ queryKey: ["family"] });
      setDeleting(null);
      toast.success("Contato excluído.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir contato.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-6 shadow-soft space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg sm:text-xl font-semibold">
            <Contact className="size-5 text-primary" />
            Agenda de Contatos
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Cadastre familiares e amigos para enviar convites ou adicioná-los diretamente como membros da família.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs">
            {contacts.length} {contacts.length === 1 ? "contato" : "contatos"}
          </Badge>
          <Button
            type="button"
            size="sm"
            className="h-8 rounded-full gap-1.5 text-xs"
            onClick={openNew}
          >
            <Plus className="size-3.5" />
            Novo contato
          </Button>
        </div>
      </div>

      {contacts.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar contato por nome, celular, e-mail ou parentesco..."
            className="rounded-xl pl-9"
          />
        </div>
      )}

      {filteredContacts.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 p-6 text-center text-xs sm:text-sm text-muted-foreground">
          {contacts.length === 0
            ? "Nenhum contato cadastrado ainda. Clique em “Novo contato” para começar."
            : "Nenhum contato encontrado para essa busca."}
        </div>
      ) : (
        <ul className="divide-y divide-border/60">
          {filteredContacts.map((c) => {
            const alreadyMember = Boolean(c.email && memberEmails.has(c.email.toLowerCase()));
            return (
              <li
                key={c.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{c.name}</span>
                    {c.relationship && (
                      <Badge variant="secondary" className="text-[10px]">
                        {c.relationship}
                      </Badge>
                    )}
                    {alreadyMember && (
                      <Badge className="bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300 text-[10px]">
                        Já é membro
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    {c.phone && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                        <MessageSquare className="size-3" />
                        {formatPhoneDisplay(c.phone)}
                      </span>
                    )}
                    {c.email && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <Mail className="size-3" />
                        {c.email}
                      </span>
                    )}
                  </div>
                  {c.notes && (
                    <p className="text-[11px] text-muted-foreground/80 line-clamp-1">{c.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                  {!alreadyMember && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 rounded-xl text-xs gap-1"
                      onClick={() => onPrefillInvite(c)}
                      title="Preencher convite com este contato"
                    >
                      <Send className="size-3.5 text-primary" />
                      <span>Convidar</span>
                    </Button>
                  )}

                  {isAdmin && !alreadyMember && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 rounded-xl text-xs gap-1"
                      onClick={() => onAddAsMember(c)}
                      title="Adicionar contato como membro da família"
                    >
                      <UserPlus className="size-3.5" />
                      <span>Adicionar à família</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 rounded-xl text-muted-foreground hover:text-foreground"
                    onClick={() => openEdit(c)}
                    aria-label={`Editar ${c.name}`}
                  >
                    <Pencil className="size-3.5" />
                  </Button>

                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setDeleting(c)}
                    aria-label={`Excluir ${c.name}`}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Modal Criar / Editar Contato */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar contato" : "Novo contato"}</DialogTitle>
            <DialogDescription>
              Salve os dados para facilitar convites e inclusão na família.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fc-name">Nome *</Label>
              <Input
                id="fc-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Maria Clara"
                required
                className="rounded-xl"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fc-phone">Celular / WhatsApp</Label>
                <Input
                  id="fc-phone"
                  value={phone}
                  onChange={(e) => setPhone(formatBrPhoneInput(e.target.value))}
                  placeholder="(11) 99999-9999"
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fc-rel">Parentesco / Relação</Label>
                <Input
                  id="fc-rel"
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  placeholder="Ex: Irmã, Amigo, Tio"
                  className="rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fc-email">E-mail</Label>
              <Input
                id="fc-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="maria@exemplo.com"
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fc-notes">Observações</Label>
              <Input
                id="fc-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opcional"
                className="rounded-xl"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Salvando..." : editing ? "Salvar alterações" : "Criar contato"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirmação de exclusão */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir contato?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.name}" será removido(a) da agenda de contatos da família.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                void handleDelete();
              }}
            >
              {saving ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
