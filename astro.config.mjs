import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'viewport',
  },
  integrations: [react(), sitemap({
    filter: (page) => {
      const p = new URL(page).pathname.replace(/\/$/, '');
      if (p === '' || /^\/(convert|terms|report)(\/|$)/.test(p)) return false;
      return !/^\/[a-z]{2}\/(terms|report)$/.test(p);
    },
    serialize(item) {
      item.url = item.url.replace(/\/$/, '');
      if (item.links) {
        item.links = item.links.map((link) => ({
          ...link,
          url: link.url.replace(/\/$/, ''),
        }));
      }
      if (item.url.includes('/convert')) {
        item.changefreq = 'monthly';
        item.priority = 0.8;
      } else {
        item.changefreq = 'weekly';
        item.priority = 1.0;
      }
      return item;
    },
  })],
  site: 'https://packbridge.manpuc.me',
  vite: {
    // Preview deployments exercise report states locally and must never send real reports.
    define: {
      'import.meta.env.PB_REPORT_PREVIEW': JSON.stringify(process.env.VERCEL_ENV === 'preview'),
    },
    server: {
      // ngrok 経由でスマホ実機から dev を確認するためのホスト許可
      allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.ngrok.io'],
    },
    worker: {
      format: 'es'
    }
  },
  i18n: {
    defaultLocale: 'ja',
    locales: ['ja', 'en', 'ko', 'zh', 'tl', 'es', 'fr', 'de'],
    routing: {
      prefixDefaultLocale: true
    }
  }
});