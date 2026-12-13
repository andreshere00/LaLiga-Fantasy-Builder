import type { ReactNode } from "react";

import { PremiumMark } from "../../components/ui/PremiumMark";
import { useTranslation } from "../../i18n";
import type { PremiumModule } from "../lineup/premium";
import { usePremium } from "./usePremium";

/**
 * Renders its children when the module is on for the selected league. Otherwise it shows a
 * disabled, explained state (never an error): the league is not Premium, or its admin switched
 * the module off. Pass `fallback` to render something else instead, or `hideWhenOff` to render nothing.
 */
export function PremiumGate({ module, children, fallback, hideWhenOff = false }: {
  module: PremiumModule;
  children: ReactNode;
  fallback?: ReactNode;
  hideWhenOff?: boolean;
}) {
  const t = useTranslation();
  const { has, isPremium, isLoading } = usePremium();
  if (has(module)) return <>{children}</>;
  if (hideWhenOff || isLoading) return null;
  if (fallback !== undefined) return <>{fallback}</>;
  return (
    <p className="fb-premium fb-helper" aria-disabled="true" data-premium-module={module}>
      <PremiumMark decorative />{" "}
      {isPremium ? t("Switched off by your league admin") : t("Premium league only")}
    </p>
  );
}
