import { useEffect, useState } from "react";
import { materialIconPaths } from "../../assets/material-icons/paths";
import { SectionMenu } from "../../components/ui/SectionMenu";

type SectionLink = { id: string; label: string; icon: string; needs?: "detail" | "radar" };

const SECTIONS: readonly SectionLink[] = [
  { id: "player-overview", label: "Overview", icon: materialIconPaths.account_circle },
  { id: "player-radar-title", label: "Performance profile", icon: materialIconPaths.bar_chart, needs: "radar" },
  { id: "player-form-title", label: "Form", icon: materialIconPaths.trending_up },
  { id: "player-market-title", label: "Market value", icon: materialIconPaths.euro_symbol },
  { id: "player-matches-title", label: "Matches", icon: materialIconPaths.event, needs: "detail" },
  { id: "player-fantasy-title", label: "News & injuries", icon: materialIconPaths.assignment, needs: "detail" },
];

/** The player's sections behind the shared three-line menu; the radar link follows its heading. */
export function PlayerSectionNavigation({ detailReady, radar = false }: { detailReady: boolean; radar?: boolean }) {
  // The radar hides itself when nothing is published, so its link waits for the heading.
  const [radarShown, setRadarShown] = useState(false);
  useEffect(() => {
    if (!radar) {
      setRadarShown(false);
      return undefined;
    }
    const check = () => setRadarShown(document.getElementById("player-radar-title") != null);
    check();
    const page = document.querySelector(".player-detail-page") ?? document.body;
    const observer = new MutationObserver(check);
    observer.observe(page, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [radar]);
  const sections = SECTIONS
    .filter(({ needs }) => needs == null || (needs === "detail" ? detailReady : radar && radarShown))
    .map(({ id, label, icon }) => ({
      id,
      label,
      icon: <svg viewBox="0 0 24 24" focusable="false"><path d={icon} /></svg>,
    }));
  return <SectionMenu className="player-detail-sections" label="Player sections" sections={sections} hashHistory />;
}
