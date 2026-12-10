import { t, useTranslation } from "../../i18n";
import { Link, useMatch } from "react-router-dom";
import { preloadHandlers } from "../../app/routeModules";

import infoIcon from "../../assets/button_info.svg";
import infoRedIcon from "../../assets/button_info_red.svg";
import infoRedWhiteIcon from "../../assets/button_info_red_white.svg";

type PlayerDetailsLinkProps = {
  playerId: string;
  playerName: string;
  className?: string;
  /** Gray player card by default, red when the market or players row is hovered. */
  card?: boolean;
  returnTo?: string;
};

/** Navigates to the player detail screen with an info icon. */
export function PlayerDetailsLink({
  playerId,
  playerName,
  className,
  card = false,
  returnTo,
}: PlayerDetailsLinkProps) {
  useTranslation();
  const match = useMatch(`/players/${playerId}`);
  const active = match != null;
  return (
    <Link
      to={`/players/${encodeURIComponent(playerId)}`}
      state={returnTo ? { returnTo } : undefined}
      className={["player-details-link", className].filter(Boolean).join(" ")}
      aria-label={t("{{0}}, view details", { 0: playerName })}
      {...preloadHandlers(`/players/${playerId}`)}
    >
      {card ? (
        <>
          <img
            className="player-details-icon is-for-gray"
            src={infoRedWhiteIcon}
            alt=""
            aria-hidden
          />
          <img className="player-details-icon is-for-red" src={infoIcon} alt="" aria-hidden />
        </>
      ) : (
        <img src={active ? infoRedIcon : infoIcon} alt="" aria-hidden />
      )}
    </Link>
  );
}

/**
 * Makes a list-row portrait open the player detail screen. It covers the photo for pointer and
 * touch only: the row's name link already reaches the same page by keyboard and screen reader, so
 * this one is left out of the tab order and the accessibility tree. The club crest stays above it.
 */
export function PlayerPortraitLink({ playerId, returnTo }: { playerId: string; returnTo?: string }) {
  useTranslation();
  return (
    <Link
      to={`/players/${encodeURIComponent(playerId)}`}
      state={returnTo ? { returnTo } : undefined}
      className="player-portrait-link"
      tabIndex={-1}
      aria-hidden="true"
      title={t("Player details")}
      {...preloadHandlers(`/players/${playerId}`)}
    >
      {/* Hover hint: the portrait is a pointer shortcut to the details the name link also opens. */}
      <span className="player-portrait-hint">{t("Details")}</span>
    </Link>
  );
}
