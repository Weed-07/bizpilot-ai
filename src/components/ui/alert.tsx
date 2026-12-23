import type { HTMLAttributes, ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

type AlertVariant = "info" | "success" | "error" | "warning";

const styles: Record<AlertVariant, { box: string; icon: string }> = {
  info: { box: "border-brand-200 bg-brand-50 text-navy-900", icon: "text-brand-600" },
  success: { box: "border-emerald-200 bg-emerald-50 text-emerald-950", icon: "text-emerald-600" },
  error: { box: "border-red-200 bg-red-50 text-red-950", icon: "text-red-600" },
  warning: { box: "border-amber-200 bg-amber-50 text-amber-950", icon: "text-amber-600" },
};

const icons = {
  info: Info,
  success: CheckCircle2,
  error: AlertCircle,
  warning: TriangleAlert,
} as const;

export function Alert({
  variant = "info",
  title,
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  variant?: AlertVariant;
  title?: string;
  children?: ReactNode;
}) {
  const Icon = icons[variant];
  const style = styles[variant];
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm", style.box, className)}
      {...props}
    >
      <Icon aria-hidden="true" className={cn("mt-0.5 h-4 w-4 shrink-0", style.icon)} />
      <div className="min-w-0 space-y-1 leading-relaxed">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="text-current/90">{children}</div> : null}
      </div>
    </div>
  );
}
