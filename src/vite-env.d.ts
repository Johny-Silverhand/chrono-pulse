/// <reference types="vite/client" />

import type { AlarmApi, ChronoApi } from '../shared/types'

declare global {
  interface Window {
    chronopulse?: ChronoApi
    chronoAlarm?: AlarmApi
  }
}

export {}
