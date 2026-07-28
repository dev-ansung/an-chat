import { create } from "zustand"

import { getDefaultEndpointConfig, listEndpointConfigs } from "@/lib/db/settings"
import type { EndpointConfig } from "@/lib/db/schema"

interface SettingsState {
  endpoints: EndpointConfig[]
  activeEndpoint: EndpointConfig | null
  loaded: boolean
  refresh: () => Promise<void>
}

export const useSettingsStore = create<SettingsState>((set) => ({
  endpoints: [],
  activeEndpoint: null,
  loaded: false,
  refresh: async () => {
    const [endpoints, activeEndpoint] = await Promise.all([
      listEndpointConfigs(),
      getDefaultEndpointConfig(),
    ])
    set({ endpoints, activeEndpoint: activeEndpoint ?? null, loaded: true })
  },
}))
