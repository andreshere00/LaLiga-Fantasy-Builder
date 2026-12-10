import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayerInjuryAlert } from "./PlayerInjuryAlert";

// ---- Mocks, fixtures & helpers ---- //

vi.mock("../translation/ScrapedText", () => ({
  ScrapedText: ({ text }: { text: string }) => <span>{text}</span>,
}));

const NOW = Date.parse("2026-10-12T10:00:00Z");

function renderAlert(playerStatus: string | null, profile: Record<string, unknown> | null,
  sectionHref: string | null = "#player-fantasy-title") {
  return render(<PlayerInjuryAlert playerStatus={playerStatus} profile={profile} now={NOW}
    sectionHref={sectionHref} />);
}

afterEach(cleanup);

describe("PlayerInjuryAlert", () => {
  // ---- Happy path ---- //

  it("renders_injuredPlayer_showsDiagnosisReturnAndStart", () => {
    // Arrange
    const profile = { injury: { active: true, diagnosis: "Lesión de rodilla", since: "2026-09-28",
      availabilityText: "Baja hasta finales de noviembre" } };

    // Act
    renderAlert("injured", profile);

    // Assert
    const alert = screen.getByRole("complementary", { name: "Injured" });
    expect(alert.classList.contains("is-out")).toBe(true);
    expect(alert.textContent).toContain("Knee injury");
    expect(alert.textContent).toContain("Out until late November");
    expect(alert.textContent).toContain("Since 28 Sept · 14 days");
    expect(screen.getByRole("link", { name: /News & injuries/ }).getAttribute("href"))
      .toBe("#player-fantasy-title");
  });

  it("renders_doubtfulPlayer_usesWarningTone", () => {
    // Arrange
    const profile = { injury: { active: true, diagnosis: "Molestias", availabilityText: "Duda para la jornada 8" } };

    // Act
    renderAlert("doubtful", profile);

    // Assert
    const alert = screen.getByRole("complementary", { name: "Doubtful" });
    expect(alert.classList.contains("is-doubt")).toBe(true);
    expect(alert.textContent).toContain("Doubtful for matchday 8");
  });

  it("renders_expectedReturnDate_formatsTheDate", () => {
    // Arrange
    const profile = { injury: { active: true, expectedReturn: "2026-11-08" } };

    // Act
    renderAlert("injured", profile);

    // Assert
    expect(screen.getByRole("complementary").textContent).toContain("Expected back 8 Nov");
  });

  // ---- Edge cases ---- //

  it("renders_availablePlayerWithoutInjury_rendersNothing", () => {
    // Arrange / Act
    const { container } = renderAlert("ok", { injury: { availabilityText: "Available" } });

    // Assert
    expect(container.innerHTML).toBe("");
  });

  it("renders_explicitlyInactiveInjuryWithStaleOpenHistory_rendersNothing", () => {
    // Arrange
    const profile = { injury: { active: false },
      injuryHistory: [{ diagnosis: "Lesión de rodilla", start: "2026-09-01", ongoing: true }] };

    // Act
    const { container } = renderAlert("ok", profile);

    // Assert
    expect(container.innerHTML).toBe("");
  });

  it("renders_ongoingHistoryRecordOnly_usesItsDiagnosisAndStart", () => {
    // Arrange
    const profile = { injuryHistory: [
      { diagnosis: "Old", start: "2025-01-01", ongoing: false },
      { diagnosis: "Lesión de rodilla", start: "2026-10-02", ongoing: true },
    ] };

    // Act
    renderAlert("injured", profile, null);

    // Assert
    const alert = screen.getByRole("complementary", { name: "Injured" });
    expect(alert.textContent).toContain("Knee injury");
    expect(alert.textContent).toContain("Since 2 Oct · 10 days");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders_suspendedWithSourceText_showsTheSourceWording", () => {
    // Arrange / Act
    renderAlert("suspended", { injury: { availabilityText: "Sancionado" } });

    // Assert
    const alert = screen.getByRole("complementary", { name: "Suspended" });
    expect(alert.textContent).toContain("Sancionado");
  });

  it("renders_availableStatusButSourceSaysDoubt_flagsDoubtful", () => {
    // Arrange / Act
    renderAlert("ok", { injury: { availabilityText: "Duda para la jornada 8" } });

    // Assert
    expect(screen.getByRole("complementary", { name: "Doubtful" })).toBeTruthy();
  });
});
