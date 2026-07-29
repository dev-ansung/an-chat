import { create } from "zustand"

export interface GenerationDefaults {
  temperature: number
  maxTokens: number
  imageMaxDimension: number
  imageQuality: number
}

export interface GenerationDefaultsState extends GenerationDefaults {
  setDefaults: (changes: Partial<GenerationDefaults>) => void
}

export const DEFAULT_GENERATION_SETTINGS: GenerationDefaults = {
  temperature: 0.7,
  maxTokens: 2048,
  imageMaxDimension: 1568,
  imageQuality: 80,
}

export const useGenerationDefaultsStore = create<GenerationDefaultsState>((set) => ({
  ...DEFAULT_GENERATION_SETTINGS,
  setDefaults: (changes) => set((state) => ({ ...state, ...changes })),
}))
