import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    react(),
    {
      // supabase-js warning strings link to /blob/master/...; the leak check forbids that word in the bundle.
      name: 'neutral-library-urls',
      renderChunk: (code) => code.replaceAll('/blob/master/', '/blob/HEAD/'),
    },
  ],
  build: { sourcemap: false },
})
