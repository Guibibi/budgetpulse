// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@nuxt/ui', 'nuxt-auth-utils'],

  css: ['~/assets/css/main.css'],

  app: {
    head: {
      title: 'BudgetPulse',
      htmlAttrs: { lang: 'en' },
      meta: [
        {
          name: 'description',
          content: 'A warm, calm companion for tracking spending and planning your budget.',
        },
        { name: 'application-name', content: 'BudgetPulse' },
        { name: 'apple-mobile-web-app-title', content: 'BudgetPulse' },
        { name: 'theme-color', content: '#1a1410' },
      ],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap',
        },
      ],
    },
  },

  runtimeConfig: {
    encryptionKey: process.env.NUXT_ENCRYPTION_KEY || '',
    databasePath: process.env.DATABASE_PATH || './data/budget.db',
    lunchMoneyApiBase: process.env.LUNCHMONEY_API_BASE || 'https://api.lunchmoney.dev/v2',
    session: {
      password: process.env.NUXT_SESSION_PASSWORD || '',
      maxAge: 60 * 60 * 24 * 30, // 30 days
    },
  },
})
