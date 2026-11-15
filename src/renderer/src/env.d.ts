/// <reference types="vite/client" />

import type { LexiApi } from '@shared/types'

declare global {
  interface Window {
    api: LexiApi
  }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

export {}
