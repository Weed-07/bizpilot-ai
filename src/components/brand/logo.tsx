import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900 shadow-sm ring-1 ring-navy-900/10",
        className,
      )}
    >
      <svg viewBox="0 0 32 32" aria-hidden="true" className="h-6 w-6">
        <path
          d="M8.5 24V8h6.7c3.2 0 5.4 1.7 5.4 4.3 0 1.8-1 3.1-2.5 3.7 2 .5 3.3 2 3.3 4.1 0 2.9-2.3 4.7-5.8 4.7H8.5Z"
          fill="#ffffff"
        />
        <path d="M12.2 11.2h2.7c1.5 0 2.4.7 2.4 1.9 0 1.2-.9 1.9-2.4 1.9h-2.7v-3.8Z" fill="#0b1f3a" />
        <path d="M12.2 17.4h3c1.7 0 2.7.8 2.7 2.1 0 1.3-1 2.1-2.7 2.1h-3v-4.2Z" fill="#0b1f3a" />
        <path d="M23.8 6.2 25.9 11l4.8 2.1-4.8 2.2-2.1 4.8-2.2-4.8-4.8-2.2 4.8-2.1 2.2-4.8Z" fill="#60a5fa" />
      </svg>
    </span>
  );
}

export function BrandLogo({
  className,
  wordmarkClassName,
  showWordmark = true,
  tone = "dark",
}: {
  className?: string;
  wordmarkClassName?: string;
  showWordmark?: boolean;
  tone?: "dark" | "light";
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark />
      {showWordmark ? (
        <span
          className={cn(
            "text-[1.05rem] font-semibold tracking-tight",
            tone === "light" ? "text-white" : "text-navy-900",
            wordmarkClassName,
          )}
        >
          BizPilot <span className="text-brand-500">AI</span>
        </span>
      ) : null}
    </span>
  );
}
