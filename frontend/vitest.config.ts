import { defineConfig, mergeConfig } from 'vitest/config'
import { baseConfig } from './vite.config.ts'

// Tests unitarios y de componentes (Vitest + Testing Library, en jsdom).
// La prueba de navegador real vive en e2e/ y la ejecuta Playwright: aquí se excluye.
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/test/setup.ts'],
      env: { VITE_API_URL: 'http://api.test' },
      restoreMocks: true,
    },
  }),
)
