import { t, useTranslation } from "../../i18n";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "../../components/ui/Button";
import { PulseRing } from "../../components/ui/PulseRing";
import type { AuthStatus } from "../../auth/types";
import { useAuth } from "../../auth/AuthProvider";
import { LegalConsent } from "../../auth/LegalConsent";
import { FeatureCarousel } from "./FeatureCarousel";
import { GoalBackdrop } from "./GoalBackdrop";
import "./GatePanel.css";

type GateCopy = {
  title: string;
  body: string;
  action?: "login" | "laliga" | "retry";
};

const COPY: Record<Exclude<AuthStatus, "ready">, GateCopy> = {
  loading: {
    title: "Loading",
    body: "Checking your session...",
  },
  "signed-out": {
    title: "Your LaLiga Fantasy team, with data",
    body: "Lineup, market and stats in one place.",
    action: "login",
  },
  unlinked: {
    title: "Connect LaLiga",
    body: "Your session is active. Connect your LaLiga account to continue.",
    action: "laliga",
  },
  "needs-reauth": {
    title: "Reconnect LaLiga",
    body: "Your LaLiga connection expired. Connect it again to continue.",
    action: "laliga",
  },
  unavailable: {
    title: "Connection check failed",
    body: "LaLiga connection could not be checked. Try again or log out.",
    action: "retry",
  },
};

export function GatePanel({ status }: { status: Exclude<AuthStatus, "ready"> }) {
  useTranslation();
  const { login, reload, logout } = useAuth();
  const copy = COPY[status];

  return (
    <>
    <div className={status === "signed-out" ? "gate-layout" : undefined}>
    <section className="gate">
      {status === "loading" ? (
        <PulseRing label={t("Checking your session…")} />
      ) : null}
      <h1>{t(copy.title)}</h1>
      <p>{t(copy.body)}</p>
      {copy.action === "login" ? (
        <div className="gate-actions">
          <Button type="button" shape="square" onClick={login}>
            {t("Log in")}</Button>
          <Link className={buttonVariants({ variant: "outline" })} to="/register">
            {t("Create account")}</Link>
        </div>
      ) : null}
      {status === "signed-out" ? (
        <>
          <p className="gate-hint">{t("You link your LaLiga account after you sign up.")}</p>
          <LegalConsent />
          <p className="gate-hint">{t("A personal project for strictly personal and limited use. Not affiliated with LaLiga.")}</p>
        </>
      ) : null}
      {copy.action === "laliga" ? (
        // The connect page picks whichever linking method this installation enables.
        <Link className={buttonVariants()} to="/connect-laliga">
          {t("Connect LaLiga")}</Link>
      ) : null}
      {copy.action === "retry" ? (
        <div className="gate-actions">
          <Button type="button" onClick={() => void reload()}>
            {t("Retry")}</Button>
          <Button type="button" variant="outline" onClick={() => void logout()}>
            {t("Log out")}</Button>
        </div>
      ) : null}
    </section>
    {status === "signed-out" ? <FeatureCarousel /> : null}
    </div>
    {status === "signed-out" ? <GoalBackdrop /> : null}
    </>
  );
}
