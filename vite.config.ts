import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Only forward the two public Amplify Gen 3 frontend settings so both
// Vite (`VITE_*`) and Amplify CLI / hosting (`AMPLIFY_BACKEND_*`) env names work
// without exposing any server-only environment variables to the browser bundle.
const amplifyBackendUrl =
  process.env.VITE_AMPLIFY_BACKEND_URL ?? process.env.AMPLIFY_BACKEND_URL ?? ''
const amplifyPublishableKey =
  process.env.VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY ??
  process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ??
  ''

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __AMPLIFY_BACKEND_URL__: JSON.stringify(amplifyBackendUrl),
    __AMPLIFY_BACKEND_PUBLISHABLE_KEY__: JSON.stringify(amplifyPublishableKey),
  },
})
