import * as React from "react"
import * as SwitchPrimitives from "@radix-ui/react-switch"

import { cn } from "@/lib/utils"

// Visual spec ported from the Uiverse.io "mrhyddenn" toggle (white track +
// grey ring off, solid green on, oversized drop-shadowed thumb) onto our
// existing Radix Switch primitive, so every call site keeps the same
// checked/onCheckedChange API, keyboard support, and focus ring the rest of
// the design system uses — only the look changes.
const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "peer relative inline-flex h-[35px] w-[62px] shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-300",
      "border-[#ccc] bg-white data-[state=checked]:border-transparent data-[state=checked]:bg-[#5fdd54]",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none block h-8 w-8 translate-x-px rounded-2xl bg-white transition-transform duration-300",
        "shadow-[0_2px_5px_rgba(0,0,0,0.4)]",
        "data-[state=checked]:translate-x-[26px]"
      )}
    />
  </SwitchPrimitives.Root>
))
Switch.displayName = SwitchPrimitives.Root.displayName

export { Switch }
