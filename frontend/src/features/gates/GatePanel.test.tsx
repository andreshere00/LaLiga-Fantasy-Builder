// ---- Mocks, fixtures & helpers ---- //

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { i18n } from "../../i18n";
import { GatePanel } from "./GatePanel";

const harness = vi.hoisted(() => ({ connectLaliga: vi.fn(), reload: vi.fn(), logout: vi.fn() }));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ login: vi.fn(), reload: harness.reload, logout: harness.logout, connectLaliga: harness.connectLaliga }),
}));

function renderGate(status: "signed-out" | "unlinked" | "needs-reauth" | "unavailable") {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<GatePanel status={status} />} />
        <Route path="/connect-laliga" element={<p>connect page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("GatePanel", () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage("en");
  });

  // ---- Happy path ---- //

  it.each(["unlinked", "needs-reauth"] as const)(
    "connectAction_%s_opensConnectPage",
    status => {
      // Arrange
      renderGate(status);

      // Act
      fireEvent.click(screen.getByRole("link", { name: "Connect LaLiga" }));

      // Assert
      expect(screen.getByText("connect page")).toBeTruthy();
      expect(harness.connectLaliga).not.toHaveBeenCalled();
    },
  );

  it("logOutAction_unavailable_signsOutInsteadOfRetrying", () => {
    // Arrange
    renderGate("unavailable");

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    // Assert
    expect(harness.logout).toHaveBeenCalledOnce();
    expect(harness.reload).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("signedOut_offersAccountCreationAndLegalPages", () => {
    // Arrange
    renderGate("signed-out");

    // Assert
    expect(screen.getByRole("link", { name: "Create account" }).getAttribute("href")).toBe("/register");
    expect(screen.getByRole("link", { name: "Terms of Service" }).getAttribute("href")).toBe("/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" }).getAttribute("href")).toBe("/privacy");
  });

  it("signedOut_showsFeatureCarouselAndPersonalUseNote", () => {
    // Arrange
    renderGate("signed-out");

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Go to slide 4" }));

    // Assert
    expect(screen.getByRole("heading", { name: "Data for every player and club" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next slide" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/strictly personal and limited use/)).toBeTruthy();
  });

  it("carouselArrowKeys_moveBetweenSlides", () => {
    // Arrange
    renderGate("signed-out");
    const carousel = screen.getByRole("region", { name: "What the app does" });

    // Act
    fireEvent.keyDown(carousel, { key: "ArrowRight" });

    // Assert
    expect(screen.getByRole("button", { name: "Go to slide 2" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("button", { name: "Previous slide" }).hasAttribute("disabled")).toBe(false);
  });

  // ---- Edge cases ---- //

  it.each(["unlinked", "needs-reauth", "unavailable"] as const)(
    "carousel_%s_isNotShown",
    status => {
      renderGate(status);
      expect(screen.queryByRole("region", { name: "What the app does" })).toBeNull();
    },
  );

  it("signedInWithoutLaLiga_hasNoAccountCreationOrConsentNote", () => {
    renderGate("unlinked");
    expect(screen.queryByRole("link", { name: "Create account" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Terms of Service" })).toBeNull();
  });

  it.each([
    ["unlinked", "Tu sesión está activa. Conecta tu cuenta de LaLiga para continuar."],
    ["needs-reauth", "Tu conexión con LaLiga ha caducado. Vuelve a conectarla para continuar."],
  ] as const)("body_%s_isTranslatedInSpanish", async (status, expected) => {
    // Arrange
    await i18n.changeLanguage("es");

    // Act
    renderGate(status);

    // Assert
    expect(screen.getByText(expected)).toBeTruthy();
  });
});
