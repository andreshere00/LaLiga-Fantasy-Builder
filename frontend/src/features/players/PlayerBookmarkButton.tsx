import { useId } from "react";
import { Help } from "../../components/ui/Help";
import { t, useTranslation } from "../../i18n";

import "./PlayerBookmarkButton.css";

type PlayerBookmarkButtonProps = {
  pressed: boolean;
  disabled?: boolean;
  playerName: string;
  onToggle: () => void;
  showLabel?: boolean;
  /** Borderless toggle for dense rows; the 44px hit area stays. */
  variant?: "quiet";
};

export function PlayerBookmarkButton({
  pressed,
  disabled = false,
  playerName,
  onToggle,
  showLabel = false,
  variant,
}: PlayerBookmarkButtonProps) {
  useTranslation();
  const descriptionId = useId();
  const effects = [
    t("Followed in Favorites and highlighted in Market and Players."),
    t("Optional alerts when they go on the market or their clause opens."),
    t("Auto market buys or sells favorites only through rules you arm."),
  ];
  const button = (
    <button
      type="button"
      disabled={disabled}
      className={["player-bookmark-btn", variant === "quiet" && "is-quiet", pressed && "is-active"].filter(Boolean).join(" ")}
      aria-label={t("Favorite {{0}}", { 0: playerName })}
      aria-describedby={descriptionId}
      aria-pressed={pressed}
      onClick={onToggle}
    />
  );
  // What a favorite does, on hover and keyboard focus; screen readers get it as the description.
  return (
    <Help
      trigger={button}
      tapToOpen={false}
      content={<div className="player-bookmark-help">
        <strong>{pressed ? t("Remove from favorites") : t("Save to favorites")}</strong>
        <ul className="player-bookmark-help-list">
          {effects.map((effect) => <li key={effect}>{effect}</li>)}
        </ul>
      </div>}
    >
      <svg className="player-bookmark-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 3h12v18l-6-4-6 4V3Z" stroke="currentColor" strokeWidth="1.5" fill={pressed ? "currentColor" : "none"} />
      </svg>
      {showLabel ? <span>{t("Favorite")}</span> : null}
      <span id={descriptionId} className="visually-hidden">{effects.join(" ")}</span>
    </Help>
  );
}
