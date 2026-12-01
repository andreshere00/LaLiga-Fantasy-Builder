import { t, useTranslation } from "../../i18n";
import { Skeleton } from "../../components/ui/Skeleton";
import "./PlayerScreenLoading.css";

function LoadingBlock({ className = "" }: { className?: string }) {
  return <span className={["player-loading-block", className].filter(Boolean).join(" ")} />;
}

export function PlayersScreenLoading() {
  useTranslation();
  return (
    <div
      className="players-loading-state"
      role="status"
      aria-label={t("Loading players")}
      aria-busy="true"
    >
      <span className="visually-hidden">{t("Loading players…")}</span>
      <div className="players-loading-toolbar">
        <LoadingBlock className="players-loading-title" />
        <LoadingBlock className="players-loading-search" />
      </div>
      <div className="players-loading-table" aria-hidden="true">
        <div className="players-loading-head">
          {Array.from({ length: 9 }, (_, index) => (
            <LoadingBlock key={index} />
          ))}
        </div>
        {Array.from({ length: 7 }, (_, row) => (
          <div className="players-loading-row" key={row}>
            <LoadingBlock className="players-loading-avatar" />
            {Array.from({ length: 8 }, (_, cell) => (
              <LoadingBlock key={cell} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Holds the player page's shape (header, section bar, panels) so content lands without a jump. */
export function PlayerDetailScreenLoading() {
  useTranslation();
  return (
    <div className="player-detail-loading" role="status" aria-busy="true">
      <span className="visually-hidden">{t("Loading player details…")}</span>
      <div className="player-detail-loading-header">
        <Skeleton className="player-detail-loading-photo" />
        <div className="player-detail-loading-identity">
          <Skeleton className="player-detail-loading-name" />
          <Skeleton className="player-detail-loading-line" />
          <div className="player-detail-loading-metrics">
            {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} />)}
          </div>
        </div>
      </div>
      <div className="player-detail-loading-tabs">
        {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} />)}
      </div>
      {Array.from({ length: 2 }, (_, index) => <Skeleton key={index} className="player-detail-loading-panel" />)}
    </div>
  );
}
