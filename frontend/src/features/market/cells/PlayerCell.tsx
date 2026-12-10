import type { ReactNode } from "react";
import { t, useTranslation } from "../../../i18n";
import { Help } from "../../../components/ui/Help";
import { Link } from "react-router-dom";

import bidIconUrl from "../../../assets/button_bid.svg";
import shieldRedIconUrl from "../../../assets/button_shield_red.svg";
import notificationRedIconUrl from "../../../assets/icon_notification_red.svg";
import { leagueId } from "../../../api/mappers";
import { useLeague } from "../../lineup/LeagueProvider";
import { useMarketOffersMenu } from "../offers/MarketOffersContext";
import { PlayerTile } from "../../lineup/PlayerTile";
import { bidAmountTooltipLabel } from "../bidTooltip";
import { protectionDescription } from "../model/protection";
import type { MarketRow } from "../model/row";
import { PlayerPortraitLink } from "../../players/PlayerDetailsLink";
import { PlayerOutlookStrip } from "../../players/PlayerOutlookStrip";

type PlayerCellProps = {
  row: MarketRow;
  now: number;
  columnLabel?: string;
  bookmark?: ReactNode;
};

export function PlayerCell({ row, now, columnLabel = t("Player"), bookmark }: PlayerCellProps) {
  useTranslation();
  const offersMenu = useMarketOffersMenu();
  const { selected } = useLeague();
  const hasOffers = row.sellerKind === "self" && row.playerTeamId != null && selected != null
    && offersMenu?.pendingOffers?.leagueKey === leagueId(selected)
    && offersMenu.pendingOffers.playerTeamIds.includes(row.playerTeamId);
  const clauseTooltip = protectionDescription(row, now);
  const bidded = row.myBid != null;
  const bidMoney = row.myBid?.money;
  return (
    <>
      <div className="market-card">
        {row.playerId && row.positionId !== 5 ? (
          <PlayerPortraitLink playerId={row.playerId} returnTo="/market" />
        ) : null}
        <PlayerTile
          name={row.name}
          captain={false}
          variant="squad"
          showName={false}
          photoUrl={row.photoUrl}
          teamBadgeUrl={row.teamBadgeUrl}
          linkClub
        />
      </div>
      <span className="market-name-wrap" data-label={columnLabel}>
        <span className="player-identity-layout">
          {bookmark}
          <Help className="market-name-line" content={bidded && bidMoney != null ? bidAmountTooltipLabel(bidMoney) : null}>
            {bidded ? (
              <img className="market-bid-icon" src={bidIconUrl} alt="" aria-hidden />
            ) : null}
            <span
              className={
                ["market-name", bidded && "is-bidded", clauseTooltip && "is-protected"]
                  .filter(Boolean)
                  .join(" ")
              }
            >
              {row.playerId && row.positionId !== 5 ? <Link className="players-name-link" to={"/players/" + encodeURIComponent(row.playerId)} state={{ returnTo: "/market" }}>{row.name}</Link> : row.name}
            </span>
          </Help>
          <span className="player-status-indicators">
            {hasOffers ? <Help content={t("This player has offers.")}
              trigger={<button type="button" className="market-player-offers-flag"
                aria-label={t("View offers for {{0}}", { 0: row.name })}
                onClick={() => {
                  if (row.playerTeamId) offersMenu?.openForPlayer(row.playerTeamId, row.name);
                }} />}>
              <img src={notificationRedIconUrl} alt="" aria-hidden="true" />
            </Help> : null}
            {clauseTooltip ? (
              <Help content={clauseTooltip} className="market-clause-flag">
                <img className="market-clause-flag-icon" src={shieldRedIconUrl} alt="" aria-hidden />
              </Help>
            ) : null}
          </span>
        </span>
        {row.playerId && row.positionId !== 5 ? <PlayerOutlookStrip playerId={row.playerId} /> : null}
      </span>
    </>
  );
}
