import { useState } from "react";
import { cn } from "@/lib/cn";

export function Avatar({
  src,
  name,
  className,
}: {
  src: string;
  name: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    const label = name === "You" ? "You" : name.slice(0, 1);
    return (
      <span
        className={cn(
          "grid place-items-center bg-blue-soft font-semibold text-blue",
          className,
        )}
      >
        {label}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className={cn("object-cover", className)}
      onError={() => setFailed(true)}
    />
  );
}
