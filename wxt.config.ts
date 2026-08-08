import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'AI Job Hunter',
    description: 'Personal job application copilot. Detects and fills job applications locally.',
    permissions: ['storage', 'activeTab', 'tabs', 'windows', 'downloads'],
    host_permissions: ['*://*.linkedin.com/*', '<all_urls>'],
    action: {
      default_title: 'AI Job Hunter',
    },
  },
});
