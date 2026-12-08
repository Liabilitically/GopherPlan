import { CheckCircle2, Clock3, AlertTriangle, XCircle, Lock } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";

export type RequirementVisualStatus =
  | "complete"
  | "in_progress"
  | "partial"
  | "locked"
  | "incomplete"
  | "needs_review";

const CONFIG: Record<
  RequirementVisualStatus,
  {
    label: string;
    variant: BadgeProps["variant"];
    Icon: typeof CheckCircle2;
  }
> = {
  complete: {
    label: "Satisfied",
    variant: "complete",
    Icon: CheckCircle2,
  },
  in_progress: {
    label: "In Progress",
    variant: "progress",
    Icon: Clock3,
  },
  partial: {
    label: "Partial",
    variant: "partial",
    Icon: Clock3,
  },
  locked: {
    label: "Covered in Plan",
    variant: "locked",
    Icon: Lock,
  },
  incomplete: {
    label: "Outstanding",
    variant: "outstanding",
    Icon: XCircle,
  },
  needs_review: {
    label: "Needs Review",
    variant: "partial",
    Icon: AlertTriangle,
  },
};

export function StatusBadge({
  status,
  customLabel,
}: {
  status: RequirementVisualStatus;
  customLabel?: string;
}) {
  const { label, variant, Icon } = CONFIG[status];
  return (
    <Badge variant={variant} className="font-semibold">
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{customLabel ?? label}</span>
    </Badge>
  );
}
