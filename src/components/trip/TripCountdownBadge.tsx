import { Clock } from "lucide-react";
import { soonCountdownLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  startDate: string;
  endDate: string;
  variant?: "default" | "hero";
  className?: string;
};

/** Renders a countdown badge when the trip starts in 10 days or less. */
export function TripCountdownBadge({ startDate, endDate, variant = "default", className }: Props) {
  const label = soonCountdownLabel(startDate, endDate);
  if (!label) return null;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shrink-0",
        variant === "hero"
          ? "bg-background/20 text-primary-foreground border border-primary-foreground/25 backdrop-blur-xs"
          : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25",
        className,
      )}
    >
      <Clock className="size-3 shrink-0" />
      {label}
    </span>
  );
}
