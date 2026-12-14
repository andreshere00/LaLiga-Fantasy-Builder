// ---- Mocks, fixtures & helpers ---- //

import { describe, expect, it } from "vitest";

import type { LineupGroup, LineupSlotView, SquadCard } from "../../api/mappers";
import {
  applyFormationCode,
  applyPitchPick,
  draftFromGroups,
  groupsForPitchDisplay,
  isDraftComplete,
  lineupWriteBody,
  missingDraftPositions,
  unfilledLineupRoles,
  roleFromPositionId,
  squadPickerPool,
} from "./lineupDraft";

const media = {
  masterPlayerId: null,
  photoUrl: null,
  teamBadgeUrl: null,
  marketValue: null,
  onMarket: false,
  listingId: null,
  salePrice: null,
};

const slot = (id: string, name: string): LineupSlotView => ({
  id,
  masterPlayerId: null,
  name,
});

const squad: SquadCard[] = [
  { id: "gk", name: "GK", captain: false, positionId: 1, ...media },
  { id: "d1", name: "D1", captain: false, positionId: 2, ...media },
  { id: "d2", name: "D2", captain: false, positionId: 2, ...media },
  { id: "m1", name: "M1", captain: false, positionId: 3, ...media },
  { id: "m2", name: "M2", captain: false, positionId: 3, ...media },
  { id: "s1", name: "S1", captain: false, positionId: 4, ...media },
  { id: "s2", name: "S2", captain: false, positionId: 4, ...media },
];

function groups442(): LineupGroup[] {
  return [
    { role: "goalkeeper", players: [slot("gk", "GK")] },
    { role: "defender", players: [slot("d1", "D1"), slot("d2", "D2")] },
    { role: "midfield", players: [slot("m1", "M1"), slot("m2", "M2")] },
    { role: "striker", players: [slot("s1", "S1"), slot("s2", "S2")] },
  ];
}

// ---- Happy path ---- //

describe("lineupDraft", () => {
  it("draftFromGroups_builds_slot_ids_from_groups", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2]);
    expect(draft?.defender).toEqual(["d1", "d2", "", ""]);
    expect(isDraftComplete(draft!)).toBe(false);
  });

  it("missingDraftPositions_partial_442_counts_empty_slots", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    expect(missingDraftPositions(draft)).toBe(4);
  });

  it("draftFromGroups_marks_full_lineup_complete", () => {
    const draft = draftFromGroups(
      [
        { role: "goalkeeper", players: [slot("gk", "GK")] },
        {
          role: "defender",
          players: [slot("d1", "D1"), slot("d2", "D2"), slot("d3", "D3"), slot("d4", "D4")],
        },
        {
          role: "midfield",
          players: [slot("m1", "M1"), slot("m2", "M2"), slot("m3", "M3"), slot("m4", "M4")],
        },
        { role: "striker", players: [slot("s1", "S1"), slot("s2", "S2")] },
      ],
      [4, 4, 2],
    );
    expect(isDraftComplete(draft!)).toBe(true);
    expect(missingDraftPositions(draft!)).toBe(0);
  });

  it("applyFormationCode_keeps_players_that_still_fit", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const next = applyFormationCode(draft, squad, "3,4,3");
    expect(next.defender).toEqual(["d1", "d2", ""]);
    expect(next.striker).toEqual(["s1", "s2", ""]);
    expect(isDraftComplete(next)).toBe(false);
  });

  it("applyFormationCode_padded_line_with_bench_fills_holes", () => {
    const withBench: SquadCard[] = [
      ...squad,
      { id: "d3", name: "D3", captain: false, positionId: 2, ...media },
    ];
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const next = applyFormationCode(draft, withBench, "3,4,3");
    expect(next.defender).toEqual(["d1", "d2", "d3"]);
  });

  it("applyFormationCode_hole_in_the_middle_fills_from_bench", () => {
    const withBench: SquadCard[] = [
      ...squad,
      { id: "d3", name: "D3", captain: false, positionId: 2, ...media },
    ];
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const next = applyFormationCode(
      { ...draft, defender: ["d1", "", "d2", ""] },
      withBench,
      "3,4,3",
    );
    expect(next.defender).toEqual(["d1", "d2", "d3"]);
  });

  it("applyFormationCode_empty_goalkeeper_fills_from_squad", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const next = applyFormationCode({ ...draft, goalkeeper: [""] }, squad, "4,4,2");
    expect(next.goalkeeper).toEqual(["gk"]);
  });

  it("applyPitchPick_swaps_same_line_or_replaces_from_bench", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const swapped = applyPitchPick(
      draft,
      { role: "defender", playerId: "d1" },
      "d2",
      squad,
    );
    expect(swapped.defender).toEqual(["d2", "d1", "", ""]);
  });

  it("applyPitchPick_rejects_other_position", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const same = applyPitchPick(
      draft,
      { role: "defender", playerId: "d1" },
      "m1",
      squad,
    );
    expect(same).toEqual(draft);
  });

  it("lineupWriteBody_includes_captain_when_still_in_lineup", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const body = lineupWriteBody(draft, "m1", { isCaptainAvailable: true });
    expect(body.captain).toBe("m1");
    expect(body.tacticalFormation).toEqual([4, 4, 2]);
  });

  it("lineupWriteBody_captain_module_off_omits_captain", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const body = lineupWriteBody(draft, "m1", { isCaptainAvailable: false });
    expect(body).not.toHaveProperty("captain");
    expect(body.tacticalFormation).toEqual([4, 4, 2]);
  });
});

// ---- Edge cases ---- //

describe("unfilledLineupRoles", () => {
  it("unfilledLineupRoles_reports_only_roles_with_an_empty_slot", () => {
    const groups: LineupGroup[] = [
      { role: "goalkeeper", players: [{ id: "gk", masterPlayerId: null, name: "GK" }] },
      {
        role: "defender",
        players: [{ id: "empty-defender-0", masterPlayerId: null, name: "", isEmpty: true }],
      },
      { role: "midfield", players: [{ id: "m1", masterPlayerId: null, name: "M1" }] },
      { role: "striker", players: [] },
    ];

    expect([...unfilledLineupRoles(groups)]).toEqual(["defender"]);
  });
});

describe("groupsForPitchDisplay", () => {
  it("groupsForPitchDisplay_keeps_fixture_points_from_lineup_slot", () => {
    const groups = groupsForPitchDisplay(
      [
        {
          role: "goalkeeper",
          players: [{ ...slot("gk", "GK"), fixturePoints: 7 }],
        },
        { role: "defender", players: [] },
        { role: "midfield", players: [] },
        { role: "striker", players: [] },
      ],
      [4, 4, 2],
      new Map(),
    );
    expect(groups[0]?.players[0]?.fixturePoints).toBe(7);
  });

  it("groupsForPitchDisplay_keeps_mvp_flag_from_lineup_slot", () => {
    const groups = groupsForPitchDisplay(
      [
        {
          role: "goalkeeper",
          players: [{ ...slot("gk", "GK"), fixturePoints: 12, isMvp: true }],
        },
        { role: "defender", players: [] },
        { role: "midfield", players: [] },
        { role: "striker", players: [] },
      ],
      [4, 4, 2],
      new Map(),
    );
    expect(groups[0]?.players[0]?.isMvp).toBe(true);
  });

  it("groupsForPitchDisplay_keeps_lineup_slots_when_squad_not_loaded", () => {
    const groups = groupsForPitchDisplay(groups442(), [4, 4, 2], new Map());
    const midfield = groups.find((group) => group.role === "midfield")?.players ?? [];
    expect(midfield[0]).toMatchObject({ id: "m1", name: "M1" });
    expect(midfield[0]?.isEmpty).not.toBe(true);
  });

  it("groupsForPitchDisplay_marks_missing_slots_empty", () => {
    const squadById = new Map(squad.map((player) => [player.id, player]));
    const groups = groupsForPitchDisplay(
      groups442(),
      [4, 4, 2],
      squadById,
    );
    const defenders = groups.find((group) => group.role === "defender")?.players ?? [];
    expect(defenders.filter((slot) => slot.isEmpty).length).toBe(2);
  });

  it("applyPitchPick_fills_empty_slot_by_index", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const next = applyPitchPick(
      draft,
      { role: "defender", playerId: "empty-defender-2" },
      "d1",
      squad,
    );
    expect(next.defender[2]).toBe("d1");
  });
});

describe("lineupDraft edge cases", () => {
  it("roleFromPositionId_maps_laliga_ids", () => {
    expect(roleFromPositionId(3)).toBe("midfield");
    expect(roleFromPositionId(99)).toBeNull();
  });

  it("squadPickerPool_excludes_players_already_in_the_draft", () => {
    const draft = draftFromGroups(groups442(), [4, 4, 2])!;
    const pool = squadPickerPool(squad, draft, "defender", "");
    expect(pool.map((player) => player.id)).toEqual([]);
  });
});
