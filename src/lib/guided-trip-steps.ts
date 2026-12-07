import type { AddItemOptionId } from "@/components/trip/AddTripItemDialog";

export type GuidedTripStep = {
  id: AddItemOptionId;
  label: string;
  prompt: string;
  defaultTimeline: boolean;
};

export const GUIDED_TRIP_STEPS: readonly GuidedTripStep[] = [
  {
    id: "voo",
    label: "Voo",
    prompt: "Vamos começar pelos voos! Envie o PDF ou print da passagem para eu ler e preencher os dados.",
    defaultTimeline: true,
  },
  {
    id: "hospedagem",
    label: "Hospedagem",
    prompt: "Agora vamos para a hospedagem. Envie o voucher do hotel, pousada ou Airbnb.",
    defaultTimeline: false,
  },
  {
    id: "carro",
    label: "Carro",
    prompt: "Vai alugar carro? Envie o comprovante ou reserva da locadora.",
    defaultTimeline: false,
  },
  {
    id: "onibus",
    label: "Ônibus / Trem",
    prompt: "Tem passagens de ônibus ou trem? Envie o bilhete para eu cadastrar.",
    defaultTimeline: true,
  },
  {
    id: "seguro",
    label: "Seguro",
    prompt: "Tem apólice de seguro-viagem? Envie o PDF ou imagem para deixar tudo salvo.",
    defaultTimeline: false,
  },
  {
    id: "documento",
    label: "Documento",
    prompt: "Quer guardar algum documento importante (passaporte, visto, vacina, CNH)?",
    defaultTimeline: false,
  },
  {
    id: "atividade",
    label: "Passeio",
    prompt: "Tem algum passeio, roteiro ou trajeto (origem/destino) em arquivo? Envie para eu analisar.",
    defaultTimeline: true,
  },
  {
    id: "ingresso",
    label: "Ingresso",
    prompt: "Tem ingressos de parques, museus ou atrações? Envie aqui para cadastrar.",
    defaultTimeline: true,
  },
  {
    id: "restaurante",
    label: "Restaurante",
    prompt: "Tem reserva de restaurante? Envie o comprovante.",
    defaultTimeline: true,
  },
  {
    id: "gasto",
    label: "Gasto",
    prompt: "Quer lançar algum gasto a partir de um recibo ou nota fiscal?",
    defaultTimeline: false,
  },
  {
    id: "checklist",
    label: "Checklist",
    prompt: "Tem alguma lista do que levar para transformar em item do checklist?",
    defaultTimeline: false,
  },
  {
    id: "emergencia",
    label: "Emergência",
    prompt: "Por fim, quer salvar algum contato de emergência (cartão do hotel, consulado, seguro)?",
    defaultTimeline: false,
  },
];

export function nextGuidedStepIndex(current: number, total: number = GUIDED_TRIP_STEPS.length): number {
  return current + 1 < total ? current + 1 : total;
}
