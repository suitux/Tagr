import path from 'path'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    silent: true,
    // `next build` copies the sources, tests included, into .next/standalone
    exclude: [...configDefaults.exclude, '**/.next/**'],
    environment: 'happy-dom',
    setupFiles: ['./vitest.setup.tsx']
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
})
