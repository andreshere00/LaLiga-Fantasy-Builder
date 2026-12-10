// ---- Mocks, fixtures & helpers ---- //
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextMatchweekSummary, favourite } from "./NextMatchweekSummary";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ accessToken: "app-jwt", user: { userId: "user-a" } }) }));
// Club n sits n-th in the table, except club 20, which has no position.
vi.mock("../../api/queries", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../api/queries")>(),
  useCompetitionStandingsQuery: () => ({ data: { rows: Array.from({ length: 19 }, (_, index) => ({
    team: { id: index + 1 }, position: index + 1,
  })) } }),
}));

let failed: boolean;
let currentState: number;
const rows = (week: number, state: number) => Array.from({ length: 10 }, (_, index) => ({
  id: `${week}-${index}`, localId: index === 0 ? 1 : index === 1 ? 14 : index * 2 + 1,
  visitorId: index === 0 ? 14 : index === 1 ? 1 : index * 2 + 2, matchState: state,
  matchDate: "2026-10-24T18:00:00+02:00",
}));

function renderSummary(ui: ReactElement = <NextMatchweekSummary />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  failed = false; currentState = 1;
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    if (failed) return Response.json({ error: "unavailable" }, { status: 503 });
    if (path === "/api/calendar/current") return Response.json({ weekNumber: 10, previousWeek: 9, nextWeek: 11, isLive: false });
    const week = Number(path.split("/")[4]);
    return Response.json(rows(week, week === 10 ? currentState : 1));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe("favourite", () => {
  // ---- Happy path ---- //
  it("favourite_betterPosition_returnsThatSide", () => {
    expect(favourite(3, 14)).toBe("home");
    expect(favourite(14, 3)).toBe("away");
  });

  // ---- Edge cases ---- //
  it("favourite_withinTwoPlaces_returnsEven", () => expect(favourite(5, 7)).toBe("even"));
  it("favourite_missingPosition_returnsNull", () => expect(favourite(5, undefined)).toBeNull());
});

describe("NextMatchweekSummary", () => {
  // ---- Happy path ---- //
  it("render_upcomingRound_marksFavouritesAndEven", async () => {
    renderSummary();
    expect(await screen.findByText("Matchweek 10 favourites")).toBeTruthy();
    expect((await screen.findAllByText(/Favourite: /)).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Even").length).toBeGreaterThan(0);
  });

  it("render_currentRoundStarted_showsNextWeek", async () => {
    currentState = 7;
    renderSummary();
    expect(await screen.findByText("Matchweek 11 favourites")).toBeTruthy();
  });

  // ---- Error paths ---- //
  it("render_calendarFails_showsUnavailable", async () => {
    failed = true;
    renderSummary();
    expect(await screen.findByText("Next matchweek unavailable")).toBeTruthy();
  });

  // ---- Edge cases ---- //
  it("render_beforeData_showsLoading", () => {
    renderSummary();
    expect(screen.getByText("Loading calendar…")).toBeTruthy();
  });
});
