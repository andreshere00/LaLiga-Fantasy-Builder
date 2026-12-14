import { PremiumBadge } from "../../components/ui/PremiumBadge";
import { usePremium } from "./usePremium";

/** Marks the selected league as Premium in the shell; renders nothing for Standard leagues. */
export function LeaguePremiumBadge() {
  const { isPremium } = usePremium();
  return isPremium ? <PremiumBadge /> : null;
}
