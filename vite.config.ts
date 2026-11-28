import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router')) {
            return 'vendor-react'
          }
          if (id.includes('/@ant-design/icons/')) {
            return 'vendor-antd-icons'
          }
          if (id.includes('/antd/') || id.includes('/antd-style/') || id.includes('/@rc-component/')) {
            return 'vendor-antd'
          }
          if (id.includes('/i18next') || id.includes('/react-i18next/')) {
            return 'vendor-i18n'
          }
        },
      },
    },
  },
})
