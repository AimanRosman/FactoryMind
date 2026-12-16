import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { createIncidentApi } from './server/incidentReports'

export default defineConfig(({ mode }) => {
  const hosted = mode === 'hosted'
  const env = loadEnv(mode, process.cwd(), ['OPENAI_', 'FACTORYMIND_'])
  const incidentApi = createIncidentApi({
    databasePath: env.FACTORYMIND_DB_PATH || resolve('.factorymind', 'incidents.sqlite'),
    apiKey: env.OPENAI_API_KEY,
    model: env.OPENAI_MODEL,
    dispatch: {
      onCallName: env.FACTORYMIND_ON_CALL_NAME,
      whatsappGroupJid: env.FACTORYMIND_WHATSAPP_GROUP_JID,
      phone: env.FACTORYMIND_TEST_PHONE,
      sipProvider: env.FACTORYMIND_SIP_PROVIDER_URL,
      sipUsername: env.FACTORYMIND_SIP_USERNAME,
      sipPassword: env.FACTORYMIND_SIP_PASSWORD,
      sipCallerNumber: env.FACTORYMIND_SIP_CALLER_NUMBER,
      liveModel: env.OPENAI_LIVE_MODEL,
      voiceProvider: env.FACTORYMIND_VOICE_PROVIDER,
      whatsappPhone: env.FACTORYMIND_WHATSAPP_TEST_PHONE,
    },
  })
  return {
    define: { __HOSTED_DEMO__: JSON.stringify(hosted) },
    plugins: [
      react(),
      {
        name: 'factorymind-incidents',
        configureServer(server) {
          if (!hosted) server.middlewares.use(incidentApi.middleware)
          server.httpServer?.once('close', incidentApi.close)
        },
        configurePreviewServer(server) {
          if (!hosted) server.middlewares.use(incidentApi.middleware)
          server.httpServer.once('close', incidentApi.close)
        },
      },
    ],
    server: { port: 3000 },
  }
})
