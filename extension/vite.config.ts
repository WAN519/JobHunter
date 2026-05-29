import { crx, defineManifest } from '@crxjs/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const manifest = defineManifest({
  manifest_version: 3,
  name: 'JobHunter',
  version: '0.1.0',
  description: 'AI-powered job discovery, resume tailoring, and cover-letter generation.',

  permissions: ['storage', 'alarms', 'downloads', 'sidePanel'],
  host_permissions: [
    'https://www.linkedin.com/*',
    'http://localhost/*',
  ],

  background: {
    service_worker: 'src/service-worker/background.ts',
    type: 'module',
  },

  content_scripts: [
    {
      matches: ['https://www.linkedin.com/jobs/*'],
      js: ['src/content-scripts/linkedin.ts'],
      run_at: 'document_idle',
    },
  ],

  side_panel: {
    default_path: 'src/side-panel/index.html',
  },

  action: {
    default_title: 'JobHunter',
  },
})

export default defineConfig({
  plugins: [react(), crx({ manifest })],
})