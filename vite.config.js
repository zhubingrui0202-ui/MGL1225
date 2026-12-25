import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [vue()],
  publicDir: false,
  server: {
    // 只给浏览器提供前端文件，数据库、服务端代码和需求文档留在本机。
    fs: {
      allow: ['admin', 'mobile', 'src', 'node_modules'].map(dir => resolve(dir)),
      deny: ['.env', '.env.*', '**/.git/**', '**/*.sqlite*', '**/server/**', '**/outputs/**', '**/work/**'],
    },
  },
  build: {
    rolldownOptions: {
      input: {
        admin: resolve('admin/index.html'),
        mobile: resolve('mobile/index.html'),
      },
    },
  },
})
