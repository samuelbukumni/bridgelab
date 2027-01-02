import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  define: {
    __AMPLIFY_BACKEND_URL__: JSON.stringify(''),
    __AMPLIFY_BACKEND_PUBLISHABLE_KEY__: JSON.stringify(''),
  },
  test: {
    environment: 'jsdom',
    globals: false,
    clearMocks: true,
    restoreMocks: true,
  },
})
