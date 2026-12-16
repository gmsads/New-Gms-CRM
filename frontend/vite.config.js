import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    visualizer({
      filename: 'bundle-analysis.html',
      open: false,
      gzipSize: true,
      brotliSize: true,
    })
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Match exact package dirs: the old `includes('react')` also swallowed unrelated
            // packages (e.g. recharts' react-* deps), and forcing jspdf/recharts into named
            // chunks pulled shared deps into them so both got preloaded on the login page.
            if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
              return 'vendor';
            }
            if (/[\\/]node_modules[\\/](lucide-react|framer-motion)[\\/]/.test(id)) {
              return 'ui';
            }
            // recharts, jspdf, xlsx: left to Rollup so they load only with the pages that use them
          }
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      // Forward all /api/* requests to the backend — eliminates CORS in dev
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
