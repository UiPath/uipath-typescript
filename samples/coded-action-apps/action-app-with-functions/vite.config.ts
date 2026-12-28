import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { uipathCodedApps } from '@uipath/coded-apps-dev/vite';

export default defineConfig({
  // Required: assets resolve under the <base href> the platform injects.
  base: './',
  plugins: [react(), uipathCodedApps()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react')) return 'react';
          if (id.includes('@uipath/uipath-typescript')) return 'sdk';
          if (id.includes('@uipath/apollo') || id.includes('lucide')) return 'apollo';
          return 'vendor';
        },
      },
    },
  },
});
