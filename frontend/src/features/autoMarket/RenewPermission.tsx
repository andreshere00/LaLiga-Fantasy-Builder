import { useEffect, useId, useRef } from "react";
import { Button } from "../../components/ui/Button";
import { useNow } from "../../hooks/useNow";
import { t, useTranslation } from "../../i18n";
import { dateFormatter } from "../../i18n/format";

type RenewPermissionProps = {
  /** ``null`` until a rule is armed, saved or renewed after the date started being stored. */
  expiresAt: string | null;
  /** The worker found the permission revoked or expired, whatever the stored date says. */
  paused: boolean;
  /** Another rule change is in flight in this sheet. */
  busy: boolean;
  sellRules: number;
  /** Buying and clause-raise rules. */
  spendRules: number;
  confirming: boolean;
  pending: boolean;
  error: string | null;
  onRequest: () => void;
  onDismiss: () => void;
  onConfirm: () => void;
};

function expiryLabel(expiresAt: string | null, paused: boolean, now: number): string {
  if (paused) return t("Permission to act is paused. Renew it to resume the rules.");
  if (expiresAt == null) return t("The date this permission expires is not known yet. Renewing it records one.");
  const date = new Date(expiresAt);
  return t(date.getTime() > now ? "Permission to act expires on {{0}}." : "Permission to act expired on {{0}}.",
    { 0: dateFormatter().format(date) });
}

/** Shows when the league's write permission lapses and renews it only on a confirmed request. */
export function RenewPermission({
  expiresAt, paused, busy, sellRules, spendRules, confirming, pending, error, onRequest, onDismiss, onConfirm,
}: RenewPermissionProps) {
  useTranslation();
  const now = useNow();
  const labelId = useId();
  // Closing the confirmation removes the focused button: hand focus back to what opened it.
  const trigger = useRef<HTMLButtonElement>(null);
  // Only a dismissed or completed confirmation refocuses; closing the sheet leaves focus to the dialog.
  const refocus = useRef(false);
  useEffect(() => {
    if (!confirming && refocus.current) trigger.current?.focus();
    if (!confirming) refocus.current = false;
  }, [confirming]);
  useEffect(() => { if (error) refocus.current = false; }, [error]);
  return (
    <section className="auto-market-permission" aria-labelledby={labelId}>
      <p id={labelId}>{expiryLabel(expiresAt, paused, now)}</p>
      {confirming ? (
        <div className="auto-rule-confirmation" role="group" aria-label={t("Confirm renewal")}>
          <p>{t("Renew the permission for 30 more days? Every active rule in this league can keep acting, and paused rules resume on the next check.")}</p>
          <p>{t("Selling rules: {{0}}. Buying and clause rules, which can spend money: {{1}}.", { 0: sellRules, 1: spendRules })}</p>
          {error ? <p role="alert">{t(error)}</p> : null}
          <div className="auto-rule-actions">
            <Button autoFocus variant="outline" shape="square" disabled={busy} onClick={() => { refocus.current = true; onDismiss(); }}>
              {t("Not now")}</Button>
            <Button shape="square" loading={pending} loadingLabel={t("Renewing permission…")}
              disabled={busy} onClick={() => { refocus.current = true; onConfirm(); }}>{t("Renew for 30 days")}</Button>
          </div>
        </div>
      ) : (
        <Button ref={trigger} variant="outline" shape="square" disabled={busy} onClick={onRequest}>{t("Renew permission")}</Button>
      )}
    </section>
  );
}
