import { useId, useRef, useState } from "react";
import type { AutoRule } from "../../api/autoMarket";
import type { SquadCard } from "../../api/mappers";
import { formatEuro } from "../../api/format";
import { usePlayersCatalogQuery } from "../../api/queries";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, FieldDescription, FieldLabel } from "../../components/ui/Fields";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../../components/ui/Tabs";
import { t, useTranslation } from "../../i18n";
import { dateFormatter } from "../../i18n/format";
import { AutoBuySearch, candidates } from "./AutoBuySearch";
import { FavoritesField, useFavoriteCandidates } from "./FavoritesRules";
import { FavoritesRulesDialog } from "./FavoritesRulesDialog";
import { BulkSellDialog } from "./BulkSellDialog";
import { useAutoMarket } from "./AutoMarketProvider";
import { RenewPermission } from "./RenewPermission";
import { NewFlag, useAutoMarketNew } from "./useNewFlag";
import { STATE_LABELS, isLive, reasonLabel, type AutoRuleTarget, type TradeSide } from "./autoRule";
import "./AutoMarket.css";

const STATE_TONE = { executed: "success", listed: "warning", failed: "failure" } as const;

const clauseOf = (card: SquadCard | undefined) => ({
  amount: card?.buyoutClause ?? null, unlockAt: card?.clauseUnlockAt ?? null,
});

function targetOf(rule: AutoRule, squad: readonly SquadCard[], marketValue: number | null): AutoRuleTarget {
  return {
    side: rule.side, playerId: rule.playerId, playerTeamId: rule.playerTeamId, name: rule.playerName,
    marketValue,
    listed: rule.side === "buy" && rule.target === "market",
    // A rival's entry is not in the squad, so its clause and date stay unknown here.
    clause: rule.side === "buy" && rule.target === "market" ? null
      : clauseOf(squad.find((card) => card.id === rule.playerTeamId)),
  };
}

type RuleActions = {
  busy: boolean;
  /** Rule whose cancellation is waiting for the user's confirmation. */
  confirmingId: AutoRule["id"] | null;
  onEdit: (rule: AutoRule) => void;
  onRequestCancel: (rule: AutoRule) => void;
  onKeep: () => void;
  onConfirmCancel: (rule: AutoRule) => void;
};

/** What a rule tied to the end of the clause protection does. */
function unlockSummary(rule: AutoRule): string {
  if (rule.side === "sell") {
    return t("Lists the player {{0}} h before the clause protection ends and accepts an offer from the market value then.", { 0: rule.hoursBefore ?? "–" });
  }
  if (rule.triggerPercent == null) return t("Pays the release clause when its protection ends, with no price limit, if your cash covers it.");
  return t(rule.side === "raise"
    ? "Raises the release clause by {{0}}% just before its protection ends, if your cash covers it."
    : "Pays the release clause when its protection ends, at most {{0}}% over the market value, if your cash covers it.",
  { 0: rule.triggerPercent.toLocaleString() });
}

function RuleItem({ rule, busy, confirmingId, onEdit, onRequestCancel, onKeep, onConfirmCancel }:
  RuleActions & { rule: AutoRule }) {
  const reason = reasonLabel(rule.lastExecution?.reason ?? null);
  const trigger = rule.triggerKind === "relative" && rule.triggerPercent != null
    ? t(rule.side === "sell" ? "Rises {{0}}%" : "Drops {{0}}%", { 0: rule.triggerPercent.toLocaleString() })
    : t(rule.side === "sell" ? "Reaches an amount" : "Falls to an amount");
  const listOnly = rule.triggerKind === "none";
  // A player can have a sell rule and a clause raise: the name tells their controls apart.
  const name = rule.side === "raise" ? t("{{0}} (release clause)", { 0: rule.playerName }) : rule.playerName;
  const action = rule.target === "clause" ? t("pays the release clause")
    : rule.side === "sell" ? t("lists the player") : t("bids");
  return (
    <li className="auto-rule" aria-label={t("Rule for {{0}}", { 0: name })}>
      <div className="auto-rule-heading">
        <h4>{name}</h4>
        <Badge variant={STATE_TONE[rule.state as keyof typeof STATE_TONE] ?? "outline"}>{t(listOnly && rule.state === "listed" ? "On the market, relisted when it ends" : STATE_LABELS[rule.state])}</Badge>
      </div>
      <p>{rule.triggerKind === "unlock" ? unlockSummary(rule) : listOnly
        ? t("Keeps the player listed at their market value. Nothing is sold automatically.")
        : rule.side === "sell" && rule.listNow
          ? t("Lists the player now and accepts an offer of at least {{0}} (value when armed {{1}}).", {
            0: rule.priceMode === "threshold" ? formatEuro(rule.thresholdAmount) : t("the market value"), 1: formatEuro(rule.baselineValue),
          })
          : <>{trigger}: {t("acts at {{0}} (value when armed {{1}}) and {{2}}.", {
            0: formatEuro(rule.thresholdAmount), 1: formatEuro(rule.baselineValue), 2: action,
          })}</>}</p>
      {rule.side === "buy" && rule.maxSpend != null ? <p>{t("Spends at most {{0}}.", { 0: formatEuro(rule.maxSpend) })}</p> : null}
      {rule.state === "listed" && rule.acceptFloor != null
        ? <p>{t("Accepts any offer from {{0}}.", { 0: formatEuro(rule.acceptFloor) })}</p> : null}
      {rule.expiresAt && (rule.state === "armed" || (listOnly && rule.state === "listed")) ? <p>{t("Stops looking on {{0}}.", { 0: dateFormatter().format(new Date(rule.expiresAt)) })}</p> : null}
      {reason ? <p className="auto-rule-reason">{reason}</p> : null}
      {isLive(rule.state) && confirmingId === rule.id ? (
        <div className="auto-rule-confirmation" role="group" aria-label={t("Confirm cancellation")}>
          <p>{t(listOnly ? "Cancel the rule for {{0}}? The player will not be listed again; a current listing stays on the market."
            : rule.side === "raise" ? "Cancel the rule for {{0}}? It will not raise the release clause."
            : "Cancel the rule for {{0}}? Nothing will be bought or sold for it.", { 0: rule.playerName })}</p>
          <div className="auto-rule-actions">
            <Button autoFocus variant="outline" shape="square" disabled={busy} onClick={onKeep}>
              {t("Keep rule")}</Button>
            <Button shape="square" loading={busy} loadingLabel={t("Cancelling rule…")}
              onClick={() => onConfirmCancel(rule)}>{t("Cancel rule")}</Button>
          </div>
        </div>
      ) : isLive(rule.state) ? (
        <div className="auto-rule-actions">
          <Button variant="outline" shape="square" disabled={busy || rule.state !== "armed"}
            aria-label={t("Edit rule for {{0}}", { 0: name })} onClick={() => onEdit(rule)}>{t("Edit")}</Button>
          <Button variant="ghost" shape="square" disabled={busy || rule.state === "executing" || confirmingId != null}
            aria-label={t("Cancel rule for {{0}}", { 0: name })} onClick={() => onRequestCancel(rule)}>{t("Cancel rule")}</Button>
          {rule.state === "listed" ? <p className="fb-helper">{t("The player is already listed, so the rule can no longer be edited.")}</p> : null}
          {rule.state === "executing" ? <p className="fb-helper">{t("The rule is acting now and cannot be changed.")}</p> : null}
        </div>
      ) : null}
    </li>
  );
}

function RuleList({ label, rules, ...actions }: RuleActions & { label: string; rules: readonly AutoRule[] }) {
  return (
    <ul className="auto-rule-list" aria-label={label}>
      {rules.map((rule) => <RuleItem key={rule.id} rule={rule} {...actions} />)}
    </ul>
  );
}

function ActiveRules({ empty, loading, rules, label, ...rest }: RuleActions & {
  empty: string; loading: boolean; rules: readonly AutoRule[]; label: string;
}) {
  if (rules.length > 0) return <RuleList label={label} rules={rules} {...rest} />;
  return loading ? null : <p className="auto-market-empty">{empty}</p>;
}

/** Toolbar entry that lists the league's rules and starts an auto-sell for a squad player. */
type PanelProps = {
  squad: readonly SquadCard[];
  /** Controlled by the Market options menu, which then owns the trigger. */
  open?: boolean; onOpenChange?: (open: boolean) => void; showTrigger?: boolean;
};

export function AutoMarketPanel(props: PanelProps) {
  const auto = useAutoMarket();
  return auto ? <AutoMarketSheet {...props} auto={auto} /> : null;
}

function AutoMarketSheet({ auto, squad, open: controlled, onOpenChange, showTrigger = true }: PanelProps & {
  auto: NonNullable<ReturnType<typeof useAutoMarket>>;
}) {
  useTranslation();
  const ids = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [inner, setInner] = useState(false);
  const open = controlled ?? inner;
  const setOpen = onOpenChange ?? setInner;
  const flag = useAutoMarketNew();
  const [entry, setEntry] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [favoritesSide, setFavoritesSide] = useState<TradeSide | null>(null);
  const favorites = useFavoriteCandidates(open, squad, auto.liveRuleFor);
  const sellable = squad.filter((card) => card.marketValue != null && card.masterPlayerId);
  // Players already on the market are included: their rule adopts the listing and takes over when it ends.
  const unruled = sellable.filter((card) => !auto.liveRuleFor(card.masterPlayerId!, "sell"));
  const alreadyListed = unruled.filter((card) => card.onMarket).length;
  const chosen = sellable.find((card) => card.id === entry) ?? null;
  const live = auto.live;
  const history = auto.rules.filter((rule) => !isLive(rule.state)).slice(0, 10);
  // Clause raises are about your own players, so they sit with the sales.
  const listFor = (side: TradeSide) => live.filter((rule) => (rule.side === "buy") === (side === "buy"));
  const sellRules = live.filter((rule) => rule.side === "sell").length;
  const openFor = (card: SquadCard, side: "sell" | "raise") => {
    setOpen(false);
    // A live raise is edited; a second one would be rejected.
    auto.openRule({
      side, playerId: card.masterPlayerId!, playerTeamId: card.id, name: card.name, photoUrl: card.photoUrl,
      teamBadgeUrl: card.teamBadgeUrl, marketValue: card.marketValue, clause: clauseOf(card), listed: card.onMarket,
    }, side === "raise" ? auto.liveRuleFor(card.masterPlayerId!, "raise") : null);
  };
  const busy = auto.cancel.isPending || auto.renew.isPending;
  const [renewing, setRenewing] = useState(false);
  const [confirmingId, setConfirmingId] = useState<AutoRule["id"] | null>(null);
  // Selling and buying are separate tasks: one tab at a time keeps the sheet short.
  const [side, setSide] = useState<TradeSide>("sell");
  // The buying tab loads the catalog; this only reads it, so an edit shows today's value, not the armed one.
  const catalog = usePlayersCatalogQuery(false);
  const valueOf = (playerId: string) => squad.find((card) => card.masterPlayerId === playerId)?.marketValue
    ?? candidates(catalog.data).find(({ target }) => target.playerId === playerId)?.target.marketValue ?? null;
  const listProps: RuleActions = {
    busy,
    confirmingId,
    onEdit: (rule) => { setOpen(false); auto.openRule(targetOf(rule, squad, valueOf(rule.playerId)), rule); },
    onRequestCancel: (rule) => setConfirmingId(rule.id),
    onKeep: () => setConfirmingId(null),
    onConfirmCancel: (rule) => auto.cancel.mutate(rule, { onSettled: () => setConfirmingId(null) }),
  };
  return <>
    {showTrigger ? <Button ref={trigger} shape="square" variant="outline" className="auto-market-trigger"
      aria-label={t("Auto market, {{0}} active", { 0: live.length })}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => { flag.dismiss(); setOpen(true); }}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="auto-market-icon"><path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6M18 3v4h-4M6 21v-4h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" /></svg>
      <span className="auto-market-label">{t("Auto market ")}</span><span className="auto-market-count">{live.length}</span>
      {flag.isNew ? <NewFlag /> : null}
    </Button> : null}
    <Dialog open={open} title={t("Auto market")} layout="sheet" className="auto-market-panel" busy={busy}
      onClose={() => { setConfirmingId(null); setRenewing(false); setOpen(false); }} finalFocus={() => (trigger.current?.isConnected ? trigger.current
        : document.querySelector<HTMLElement>("[data-market-options-trigger]") ?? false)}
      footer={<Button variant="outline" shape="square" disabled={busy}
        onClick={() => { setConfirmingId(null); setRenewing(false); setOpen(false); }}>{t("Close")}</Button>}>
      <p>{t("Rules act on their own, even when this app is closed. Most act once; list-only rules keep the player on the market. You confirm each one when you arm it.")}</p>
      {auto.status === "needs_reauth" ? <p role="alert">{t("Rules are paused because your LaLiga session or their 30-day permission expired. Link your account again if your session ended, then renew the permission to resume them.")}</p> : null}
      {auto.status === "not_member" ? <p role="alert">{t("Rules are paused because this account is no longer in the league.")}</p> : null}
      {auto.status === "degraded" ? <p role="status">{t("LaLiga was unavailable on the last check. Rules will try again soon.")}</p> : null}
      {auto.rulesQuery.isError && !auto.rulesQuery.data ? <p role="alert">{t("Rules could not be loaded. Try again in a moment.")}</p> : null}
      {live.length > 0 ? <RenewPermission expiresAt={auto.grantExpiresAt}
        paused={auto.status === "needs_reauth"} busy={busy} sellRules={sellRules}
        spendRules={live.length - sellRules} confirming={renewing} pending={auto.renew.isPending} error={auto.renewError}
        onRequest={() => { auto.renew.reset(); setRenewing(true); }} onDismiss={() => setRenewing(false)}
        onConfirm={() => auto.renew.mutate(undefined, { onSuccess: () => setRenewing(false) })} /> : null}
      <Tabs value={side} onValueChange={(value) => setSide(value as TradeSide)}>
      <TabsList aria-label={t("Rule type")}>
        <TabsTab value="sell">{t("Selling")} ({listFor("sell").length})</TabsTab>
        <TabsTab value="buy">{t("Buying")} ({listFor("buy").length})</TabsTab>
      </TabsList>
      <TabsPanel value="sell" className="auto-market-section">
        <ActiveRules empty={t("No active auto-sells.")} loading={auto.rulesQuery.isLoading} rules={listFor("sell")}
          label={t("Active auto-sells")} {...listProps} />
        <Field>
          <FieldLabel id={`${ids}-squad`}>{t("Sell one of my players automatically")}</FieldLabel>
          <div role="radiogroup" aria-labelledby={`${ids}-squad`} className="auto-market-players">
            {sellable.map((card) => (
              <label key={card.id} className="auto-market-player" data-selected={card.id === entry || undefined}>
                <input type="radio" name={`${ids}-player`} value={card.id} checked={card.id === entry}
                  onChange={() => setEntry(card.id)} />
                {card.photoUrl ? <img className="auto-market-photo" src={card.photoUrl} alt="" /> : <span className="auto-market-photo" aria-hidden="true" />}
                <span className="auto-market-player-name">{card.name}</span>
                <span className="auto-market-player-meta">
                  {card.teamBadgeUrl ? <img className="auto-market-badge" src={card.teamBadgeUrl} alt="" /> : null}
                  <span>{t("FSYP")} {card.totalPoints ?? "–"}</span>
                  <span>{formatEuro(card.marketValue)}</span>
                  {card.onMarket ? <span className="auto-market-listed">{t("On the market")}</span> : null}
                </span>
              </label>
            ))}
          </div>
          <div className="auto-market-actions">
            <Button shape="square" disabled={!chosen}
              onClick={() => chosen && openFor(chosen, "sell")}>{t("Set up auto-sell")}</Button>
            <Button variant="outline" shape="square" disabled={!chosen}
              onClick={() => chosen && openFor(chosen, "raise")}>{t("Raise clause automatically…")}</Button>
            <Button variant="outline" shape="square" disabled={unruled.length === 0}
              onClick={() => { setOpen(false); auto.clearBulkMessage(); setBulkOpen(true); }}>{t("List all my players…")}</Button>
          </div>
          {chosen ? null : <FieldDescription>{t("Choose a player to set up an auto-sell or a clause raise for them.")}</FieldDescription>}
          {unruled.length === 0 && sellable.length > 0
            ? <FieldDescription>{t("All your players already have an auto-sell.")}</FieldDescription> : null}
        </Field>
        <FavoritesField side="sell" players={favorites.sells} hasFavorites={favorites.hasFavorites}
          onLaunch={() => { setOpen(false); auto.clearBulkMessage(); setFavoritesSide("sell"); }} />
      </TabsPanel>
      <TabsPanel value="buy" className="auto-market-section">
        <ActiveRules empty={t("No active auto-buys.")} loading={auto.rulesQuery.isLoading} rules={listFor("buy")}
          label={t("Active auto-buys")} {...listProps} />
        <AutoBuySearch open={open} onPick={(target) => {
          const existing = auto.liveRuleFor(target.playerId, "buy");
          setOpen(false);
          if (existing) {
            auto.openRule({
              ...targetOf(existing, squad, target.marketValue), photoUrl: target.photoUrl, teamBadgeUrl: target.teamBadgeUrl,
            }, existing);
          } else auto.openRule(target);
        }} />
        <FavoritesField side="buy" players={favorites.buys} hasFavorites={favorites.hasFavorites}
          onLaunch={() => { setOpen(false); auto.clearBulkMessage(); setFavoritesSide("buy"); }} />
        <FieldDescription>{t("You can also open Options on a player in the market to auto-buy them.")}</FieldDescription>
      </TabsPanel>
      </Tabs>
      {history.length > 0 ? (
        <details className="auto-market-section auto-market-history">
          <summary>{t("History")} ({history.length})</summary>
          <RuleList label={t("Finished rules")} rules={history} {...listProps} />
        </details>
      ) : null}
    </Dialog>
    <FavoritesRulesDialog open={favoritesSide != null} side={favoritesSide ?? "buy"}
      players={favoritesSide === "sell" ? favorites.sells : favorites.buys} pending={auto.armMany.isPending}
      error={auto.bulkMessage} onClose={() => setFavoritesSide(null)}
      onConfirm={(writes) => auto.armMany.mutate(writes, { onSuccess: () => setFavoritesSide(null) })} />
    <BulkSellDialog open={bulkOpen} cards={unruled} alreadyListed={alreadyListed} pending={auto.armMany.isPending} error={auto.bulkMessage}
      onClose={() => setBulkOpen(false)}
      onConfirm={(writes) => auto.armMany.mutate(writes, { onSuccess: () => setBulkOpen(false) })} />
  </>;
}
