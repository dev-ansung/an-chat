import { create } from "zustand"

import type { RetryPolicy } from "@/lib/llm/retry"

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  pattern: "",
  flags: "i",
  maxAttempts: 3,
  backoffBaseMs: 500,
  backoffMultiplier: 2,
  timeoutMs: 30000,
}

export interface RetryFilterState extends RetryPolicy {
  setPolicy: (changes: Partial<RetryPolicy>) => void
}

export const useRetryFilterStore = create<RetryFilterState>((set) => ({
  ...DEFAULT_RETRY_POLICY,
  setPolicy: (changes) => set((state) => ({ ...state, ...changes })),
}))
