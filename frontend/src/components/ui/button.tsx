import { cn } from "@/lib/utils";
import type { ComponentProps } from "react";
export function Button({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      className={cn(
        "primary inline-flex items-center justify-center gap-2 font-medium disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
