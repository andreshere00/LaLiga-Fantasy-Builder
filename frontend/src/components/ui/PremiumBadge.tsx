import type { ReactNode } from "react";
import { useTranslation } from "../../i18n";
import { Badge } from "./Badge";
import { PremiumMark } from "./PremiumMark";

/** Crown plus label for a premium feature; the visible label names it, so the crown is decorative. */
export function PremiumBadge({ children, className = "" }: { children?: ReactNode; className?: string }) {
  const t = useTranslation();
  return (
    <Badge variant="premium" className={className}>
      <PremiumMark decorative />
      <span>{children ?? t("Premium")}</span>
    </Badge>
  );
}
