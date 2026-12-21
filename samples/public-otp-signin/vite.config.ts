import { uipathCodedApps } from '@uipath/coded-apps-dev/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative asset paths resolve under the <base href> the platform injects at deploy time.
  base: './',
  // uipath.json lives in public/ so the build copies it into dist, where the deployed app reads
  // its scope and access modes. With UIPATH_PUBLIC_APP=true in .env.local, the dev server also
  // runs the app as a public app.
  plugins: [react(), uipathCodedApps({ configPath: 'public/uipath.json' })],
  optimizeDeps: {
    include: ['@uipath/uipath-typescript'],
  },
})
