import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(viteConfig, defineConfig({
  test: { environment: 'jsdom', globals: true, testTimeout: 30000, hookTimeout: 30000 },
}))
