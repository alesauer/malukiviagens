import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TripNavigation } from "./TripNavigation";

describe("TripNavigation", () => {
  it("renders 5 categories on desktop and mobile bottom nav with safe area, active state and badges", () => {
    const html = renderToString(
      <TripNavigation
        activeTab="hospedagem"
        onSelectTab={vi.fn()}
        counts={{ hospedagem: 2, transporte: 1, checklist: 3 }}
      />,
    );

    // 5 categorias no desktop e mobile
    expect(html).toContain("Roteiro");
    expect(html).toContain("Reservas");
    expect(html).toContain("Financeiro");
    expect(html).toContain("Gastos");
    expect(html).toContain("Preparação");
    expect(html).toContain("Mais");

    // Breadcrumb contextual no mobile indicando o sub-item ativo
    expect(html).toContain("Hospedagem");

    // Badges somados por categoria (hospedagem 2 + transporte 1 = 3)
    expect(html).toContain("3 itens");

    // Bottom navigation fixa sem scroll horizontal e com Safe Area
    expect(html).toContain("grid-cols-5");
    expect(html).toContain("pb-[env(safe-area-inset-bottom)]");

    // Estado ativo acessível
    expect(html).toContain('aria-current="page"');
  });

  it("omits mobile contextual breadcrumb when a direct category tab is active", () => {
    const html = renderToString(
      <TripNavigation activeTab="roteiro" onSelectTab={vi.fn()} />,
    );

    expect(html).not.toContain("Trocar");
  });
});
