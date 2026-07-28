import { ArrowRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"

interface ContinueButtonProps {
  onClick: () => void
  disabled?: boolean
}

export function ContinueButton({ onClick, disabled }: ContinueButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            aria-label="Continue assistant message"
            onClick={onClick}
            disabled={disabled}
          >
            <ArrowRightIcon className="size-4" />
          </Button>
        }
      />
      <TooltipContent>Continue assistant message</TooltipContent>
    </Tooltip>
  )
}
