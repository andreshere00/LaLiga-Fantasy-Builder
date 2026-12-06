import { useEffect, useId, useRef } from "react";
import { Button } from "../../components/ui/Button";
import { useNow } from "../../hooks/useNow";
import { t, useTranslation } from "../../i18n";

type RenewPermissionProps = {
  /** ``null`` until a rule is armed, saved or renewed after the date started being stored. */
  expiresAt: string | null;
  sellRules: number;
  buyRules: number;
  confirming: boolean;
  pending: boolean;
  error: string | null;
  onRequest: () => void;
  onDismiss: () => void;
  onConfirm: () => void;
};

function expiryLabel(expiresAt: string | null, now: number): string {
  if (expiresAt == null) return t("The date this permission expires is not known yet. Renewing it records one.");
  const date = new Date(expiresAt);
  return t(date.getTime() > now ? "Permission to act expires on {{0}}." : "Permission to act expired on {{0}}.",
    { 0: date.toLocaleDateString() });
}

/** Shows when the league's write permission lapses and renews it only on a confirmed request. */
export function RenewPermission({
  expiresAt, sellRules, buyRules, confirming, pending, error, onRequest, onDismiss, onConfirm,
}: RenewPermissionProps) {
  useTranslation();
  const now = useNow();
  const labelId = useId();
  // Closing the confirmation removes the focused button: hand focus back to what opened it.
  const trigger = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(confirming);
  useEffect(() => {
    if (wasConfirming.current && !confirming) trigger.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  return (
    <section className="auto-market-permission" aria-labelledby={labelId}>
      <p id={labelId}>{expiryLabel(expiresAt, now)}</p>
      {confirming ? (
        <div className="auto-rule-confirmation" role="group" aria-label={t("Confirm renewal")}>
          <p>{t("Renew the permission for 30 more days? Every active rule in this league can keep acting, and paused rules resume on the next check.")}</p>
          <p>{t("Selling rules: {{0}}. Buying rules, which can spend money: {{1}}.", { 0: sellRules, 1: buyRules })}</p>
          {error ? <p role="alert">{t(error)}</p> : null}
          <div className="auto-rule-actions">
            <Button autoFocus variant="outline" shape="square" disabled={pending} onClick={onDismiss}>
              {t("Not now")}</Button>
            <Button shape="square" loading={pending} loadingLabel={t("Renewing permission…")}
              onClick={onConfirm}>{t("Renew for 30 days")}</Button>
          </div>
        </div>
      ) : (
        <Button ref={trigger} variant="outline" shape="square" onClick={onRequest}>{t("Renew permission")}</Button>
      )}
    </section>
  );
}
