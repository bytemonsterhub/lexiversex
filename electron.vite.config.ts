import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('shared')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('shared')
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': resolve('shared')
      }
    },
    plugins: [vue()],
    css: {
      preprocessorOptions: {
        scss: {
          // 只注入 mixin 与函数，设计 token 走 CSS 自定义属性（见 styles/tokens.css），
          // 这样组件里不用重复 @use，也不会和运行时换肤打架。
          // 显式带 .scss 后缀：sass 不做 partial 猜测，避免解析歧义。
          additionalData: '@use "@/styles/mixins.scss" as *;\n'
        }
      }
    }
  }
})
