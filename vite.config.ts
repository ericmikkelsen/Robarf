import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    fs: {
      // Allow serving files from one level up to the project root
      allow: ['..']
    }
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      input: {
        main: './index.html'
      },
      output: {
        format: 'es'
      }
    }
  },
  worker: {
    format: 'es'
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'esnext'
    }
  }
});