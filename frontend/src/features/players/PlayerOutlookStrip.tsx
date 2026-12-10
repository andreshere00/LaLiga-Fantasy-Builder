import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getJson, paths } from "../../api/client";
import { CALENDAR_STALE_MS } from "../../api/queries";
import type { PlayerProfileDto } from "../../api/schemas";
import { useAuth } from "../../auth/AuthProvider";
import { Help } from "../../components/ui/Help";
import { Skeleton } from "../../components/ui/Skeleton";
import { t, useTranslation } from "../../i18n";
import starterHigh from "../../assets/button_starter_high.svg";
import starterMid from "../../assets/button_starter_mid.svg";
import starterLow from "../../assets/button_starter_low.svg";
import injuryGreen from "../../assets/button_injury_green.svg";
import injuryYellow from "../../assets/button_injury_yellow.svg";
import injuryRed from "../../assets/button_injury_red.svg";
import { hierarchyPresentation } from "./hierarchy";
import { playerFormPresentation } from "./playerForm";
import { starterProbabilityTone } from "./starterProbability";
import "./PlayerOutlookStrip.css";

const STARTER_ICONS = { low: starterLow, mid: starterMid, high: starterHigh } as const;
const RISK = {
  low: { icon: injuryGreen, label: "Low" },
  medium: { icon: injuryYellow, label: "Medium" },
  high: { icon: injuryRed, label: "High" },
} as const;

/** Loads the profile once the card scrolls near the viewport, sharing the player page's cache. */
function useVisibleProfile(playerId: string) {
  const { accessToken, user } = useAuth();
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (visible || !ref.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);
  const query = useQuery({
    queryKey: ["players", "profile", user?.userId, playerId],
    enabled: visible && accessToken != null && playerId.length > 0,
    staleTime: CALENDAR_STALE_MS,
    retry: false,
    queryFn: ({ signal }) => getJson(paths.playerStatsProfile(playerId), accessToken ?? "", {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    }) as Promise<PlayerProfileDto>,
  });
  return { ref, query };
}

/**
 * Form, starter likelihood, squad role and injury risk as one row of icons. The full words
 * live in the tooltip and the accessible name, so the card stays short.
 */
export function PlayerOutlookStrip({ playerId }: { playerId: string }) {
  useTranslation();
  const { ref, query } = useVisibleProfile(playerId);
  const profile = query.data;
  if (query.isError) return null;
  if (!profile) {
    return <span ref={ref} className="player-outlook-strip is-loading">
      <Skeleton className="player-outlook-strip-skeleton" />
    </span>;
  }
  const form = playerFormPresentation(profile.form?.rating);
  const rawPercent = profile.startProbability?.percent;
  const tone = starterProbabilityTone(rawPercent);
  const percent = tone ? rawPercent ?? null : null;
  const role = hierarchyPresentation(profile.hierarchy?.label ?? null);
  const level = profile.injuryRisk?.level;
  const risk = level && level !== "unknown" ? RISK[level] : null;
  if (!form && percent == null && !role.raw && !risk) return null;

  const rows = [
    form ? { key: "form", term: t("Form"), value: t(form.label) } : null,
    percent != null ? { key: "starter", term: t("Starter likelihood"), value: `${percent}%` } : null,
    role.raw ? { key: "hierarchy", term: t("Hierarchy"), value: t(role.label) } : null,
    risk ? { key: "risk", term: t("Injury risk"), value: t(risk.label) } : null,
  ].filter((row): row is { key: string; term: string; value: string } => row != null);
  const summary = rows.map((row) => `${row.term}: ${row.value}`).join(". ");

  return (
    <Help
      content={<dl className="player-outlook-tooltip">{rows.map((row) => (
        <div key={row.key}><dt>{row.term}</dt><dd>{row.value}</dd></div>
      ))}</dl>}
      tapToOpen
      trigger={<span ref={ref} tabIndex={0} role="img" className="player-outlook-strip"
        aria-label={summary} data-testid="player-outlook-strip" />}
    >
      {form ? <span className="player-outlook-chip" data-kind="form">
        <img className="player-form-rating-icon is-light" src={form.icons.light} alt="" />
        <img className="player-form-rating-icon is-dark" src={form.icons.dark} alt="" />
      </span> : null}
      {percent != null && tone ? <span className="player-outlook-chip" data-kind="starter" data-tone={tone}>
        <img src={STARTER_ICONS[tone]} alt="" />
        <span className="player-outlook-percent">{percent}%</span>
      </span> : null}
      {role.raw ? <span className="player-outlook-chip" data-kind="hierarchy">
        <img src={role.icon} alt="" className={role.neutral ? "player-outlook-neutral-icon" : undefined} />
      </span> : null}
      {risk ? <span className="player-outlook-chip" data-kind="risk">
        <img src={risk.icon} alt="" />
      </span> : null}
    </Help>
  );
}
