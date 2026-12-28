/**
 * Konfigurasi URL Backend Cloudflare Worker.
 * Saat lokal, otomatis mengarah ke `wrangler dev` (http://127.0.0.1:8787).
 * Setelah deploy Worker, ganti PROD_API_URL dengan URL Worker Anda.
 */
window.SPJ_CONFIG = {
  PROD_API_URL: 'https://spj-keuangan-api.yanes026.workers.dev',
  DEV_API_URL: 'http://127.0.0.1:8787',
  getApiBaseUrl() {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return this.DEV_API_URL;
    }
    return this.PROD_API_URL;
  },
};
