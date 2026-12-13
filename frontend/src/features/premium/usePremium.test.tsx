import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---- Mocks, fixtures & helpers ---- //
const getJson = vi.hoisted(() => vi.fn());
vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()), getJson,
}));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ accessToken: "jwt" }) }));
vi.mock("../lineup/LeagueProvider", () => ({ useLeague: () => ({ selected: { id: "L1" } }) }));

import { LeaguePremiumBadge } from "./LeaguePremiumBadge";
import { PremiumGate } from "./PremiumGate";
import { usePremium } from "./usePremium";

/** A rejection created lazily, when the query actually runs. */
const failLater = () => getJson.mockImplementation(
  () => new Promise((_, reject) => { setTimeout(() => reject(new Error("upstream failed")), 0); }),
);
/** A request that stays pending until the test ends. */
const stayPending = () => getJson.mockImplementation(() => new Promise((resolve) => { setTimeout(resolve, 50, null); }));

const modules = { formations: false, captain: false, bench: false, coach: false, loan: false, ideal: false };
const entitlements = (premium: boolean, on: Partial<typeof modules> = {}) => ({
  leagueId: "L1", premium, modules: { ...modules, ...on }, formations: [],
});

function Probe() {
  const { isPremium, has } = usePremium();
  return <p>{`premium=${isPremium} captain=${has("captain")} bench=${has("bench")}`}</p>;
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return client;
}

/**
 * React Query 5 exposes `query.promise`, which rejects with the query and has no consumer here,
 * so Vitest would report a failed request as an unhandled error. The failure is what these tests assert.
 */
const unhandled = process.listeners("unhandledRejection");
beforeEach(() => {
  getJson.mockReset();
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", () => {});
});
afterEach(() => {
  cleanup();
  process.removeAllListeners("unhandledRejection");
  for (const listener of unhandled) process.on("unhandledRejection", listener);
});

describe("usePremium", () => {
  // ---- Happy path ---- //
  it("premiumLeagueWithModuleOn_enablesOnlyThatModule", async () => {
    getJson.mockResolvedValue(entitlements(true, { captain: true }));
    renderWithClient(<Probe />);
    await screen.findByText("premium=true captain=true bench=false");
  });

  it("entitlementsChange_updatesGatedUiWithoutReload", async () => {
    getJson.mockResolvedValue(entitlements(true, { captain: true }));
    const client = renderWithClient(<Probe />);
    await screen.findByText("premium=true captain=true bench=false");

    getJson.mockResolvedValue(entitlements(true));
    await act(async () => { await client.invalidateQueries({ queryKey: ["premium", "L1"] }); });

    await screen.findByText("premium=true captain=false bench=false");
  });

  // ---- Error paths ---- //
  it("standardLeague_disablesEveryModuleEvenWhenFlagsAreTrue", async () => {
    getJson.mockResolvedValue(entitlements(false, { captain: true }));
    renderWithClient(<Probe />);
    await screen.findByText("premium=false captain=false bench=false");
  });

  it("whileLoading_failsClosed", () => {
    stayPending();
    renderWithClient(<Probe />);
    expect(screen.getByText("premium=false captain=false bench=false")).toBeTruthy();
  });

  it("requestFails_failsClosed", async () => {
    failLater();
    renderWithClient(<Probe />);
    await waitFor(() => expect(getJson).toHaveBeenCalled());
    expect(screen.getByText("premium=false captain=false bench=false")).toBeTruthy();
  });

  it("refetchFailsAfterSuccess_switchesModulesOff", async () => {
    getJson.mockResolvedValue(entitlements(true, { captain: true }));
    const client = renderWithClient(<Probe />);
    await screen.findByText("premium=true captain=true bench=false");

    failLater();
    await act(async () => { await client.invalidateQueries({ queryKey: ["premium", "L1"] }); });

    await screen.findByText("premium=false captain=false bench=false");
  });
});

describe("PremiumGate", () => {
  // ---- Happy path ---- //
  it("moduleOn_rendersChildren", async () => {
    getJson.mockResolvedValue(entitlements(true, { captain: true }));
    renderWithClient(<PremiumGate module="captain"><button>Make captain</button></PremiumGate>);
    await screen.findByRole("button", { name: "Make captain" });
  });

  // ---- Error paths ---- //
  it("standardLeague_explainsPremiumOnly", async () => {
    getJson.mockResolvedValue(entitlements(false));
    renderWithClient(<PremiumGate module="captain"><button>Make captain</button></PremiumGate>);
    await screen.findByText("Premium league only");
    expect(screen.queryByRole("button", { name: "Make captain" })).toBeNull();
  });

  it("moduleSwitchedOff_explainsTheAdminSwitchedItOff", async () => {
    getJson.mockResolvedValue(entitlements(true));
    renderWithClient(<PremiumGate module="captain"><button>Make captain</button></PremiumGate>);
    await screen.findByText("Switched off by your league admin");
  });

  // ---- Edge cases ---- //
  it("whileLoading_rendersNothingInsteadOfFlashingTheReason", () => {
    stayPending();
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <PremiumGate module="captain"><button>Make captain</button></PremiumGate>
      </QueryClientProvider>,
    );
    expect(container.textContent).toBe("");
  });

  it("hideWhenOff_rendersNothingForAStandardLeague", async () => {
    getJson.mockResolvedValue(entitlements(false));
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PremiumGate module="bench" hideWhenOff><button>Bench</button></PremiumGate>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(getJson).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});

describe("LeaguePremiumBadge", () => {
  it("premiumLeague_showsTheCrownBadge", async () => {
    getJson.mockResolvedValue(entitlements(true));
    renderWithClient(<LeaguePremiumBadge />);
    await screen.findByText("Premium");
  });

  it("standardLeague_showsNothing", async () => {
    getJson.mockResolvedValue(entitlements(false));
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}><LeaguePremiumBadge /></QueryClientProvider>,
    );
    await waitFor(() => expect(getJson).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
