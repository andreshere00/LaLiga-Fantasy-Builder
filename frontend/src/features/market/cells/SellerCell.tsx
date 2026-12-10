import { t, useTranslation } from "../../../i18n";
import { Link } from "react-router-dom";

import { MarketActionMenu } from "../actions/MarketActionMenu";
import type { MarketActionsApi } from "../actions/useMarketActions";
import type { MarketActionContext } from "../actions/marketActions";
import bidIconUrl from "../../../assets/button_bid.svg";
import { ManagerIdentity } from "../../shell/ManagerIdentity";
import { bidCountLabel, type MarketRow } from "../model/row";

type SellerCellProps = {
  row: MarketRow;
  actionContext: MarketActionContext;
  actions: MarketActionsApi;
};

function SellerName({ row }: { row: MarketRow }) {
  useTranslation();
  const { seller, sellerTeamId, sellerAvatarUrl } = row;
  if (row.sellerKind === "laliga") {
    return <span className="market-seller">
      <span className="market-laliga-identity">
        <svg className="market-laliga-icon" viewBox="70 0 380 350"
          aria-hidden="true" width={24} height={24}>
          {/* Crop the existing logo to its symbol, above the embedded wordmark. */}
          <image href="/badges/football-logos/spain-la-liga.png" width={512} height={512} />
        </svg>
        {t(seller)}
      </span>
    </span>;
  }
  const identity = <ManagerIdentity name={seller} avatarUrl={sellerAvatarUrl} />;
  if (!sellerTeamId) return <span className="market-seller">{identity}</span>;
  return (
    <Link
      className="market-seller market-seller-link"
      to={`/?team=${encodeURIComponent(sellerTeamId)}`}
    >
      {identity}
    </Link>
  );
}

/** Bid count as an auction icon and a number; the word stays for assistive tech and tooltips. */
export function BidCount({ count }: { count: number | null | undefined }) {
  useTranslation();
  const label = bidCountLabel(count);
  return (
    <span className={"market-bid-count" + (count ? " has-bids" : "")} title={t("Bids: ") + label}>
      <img className="market-bid-count-icon" src={bidIconUrl} alt="" aria-hidden="true" />
      <span className="visually-hidden">{t("Bids: ")}</span>{label}
    </span>
  );
}

export function SellerCell({ row, actionContext, actions }: SellerCellProps) {
  useTranslation();
  return (
    <span className="market-seller-wrap">
      <MarketActionMenu row={row} context={actionContext} actions={actions} showBidAmount />
      <SellerName row={row} />
      <BidCount count={row.numberOfBids} />
    </span>
  );
}
