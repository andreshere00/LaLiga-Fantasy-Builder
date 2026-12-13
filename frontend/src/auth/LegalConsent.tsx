import { Link } from "react-router-dom";

import { t, useTranslation } from "../i18n";

/** Consent note under sign-in and sign-up actions (shadcn login-03 pattern). */
export function LegalConsent() {
  useTranslation();
  return <p className="auth-legal">{t("By continuing, you agree to our ")}<Link to="/terms">{t("Terms of Service")}</Link>{t(" and ")}<Link to="/privacy">{t("Privacy Policy")}</Link>.</p>;
}
