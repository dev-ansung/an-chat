import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"

interface BranchSwitcherProps {
  index: number
  total: number
  onPrevious: () => void
  onNext: () => void
}

export function BranchSwitcher({ index, total, onPrevious, onNext }: BranchSwitcherProps) {
  if (total <= 1) {
    return null
  }

  return (
    <div className="mr-1 flex items-center gap-0.5 text-xs text-muted-foreground">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Previous branch"
              onClick={onPrevious}
              disabled={index <= 1}
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
          }
        />
        <TooltipContent>Previous branch</TooltipContent>
      </Tooltip>
      <span>
        {index}/{total}
      </span>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Next branch"
              onClick={onNext}
              disabled={index >= total}
            >
              <ChevronRightIcon className="size-4" />
            </Button>
          }
        />
        <TooltipContent>Next branch</TooltipContent>
      </Tooltip>
    </div>
  )
}
