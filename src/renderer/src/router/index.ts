import { createRouter, createWebHashHistory } from 'vue-router'

/**
 * hash 模式：打包后页面从 file:// 加载，history 模式的深链会 404。
 *
 * meta.flush = 内容贴边铺满（星穹大厅要占满整块，不能有内容页的内边距）
 * meta.hall  = 强制深色外壳（星空场景下顶部导航也必须是深色）
 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'galaxy',
      component: () => import('@/views/GalaxyView.vue'),
      meta: { title: '星穹', flush: true, hall: true }
    },
    {
      path: '/station/:stationId',
      name: 'station',
      component: () => import('@/views/LibraryView.vue'),
      meta: { title: '星港' }
    },
    {
      path: '/library',
      name: 'library',
      component: () => import('@/views/LibraryView.vue'),
      meta: { title: '训练库' }
    },
    {
      path: '/import',
      name: 'import',
      component: () => import('@/views/ImportView.vue'),
      meta: { title: '导入材料' }
    },
    {
      path: '/practice/:packId',
      name: 'practice',
      component: () => import('@/views/PracticeView.vue'),
      meta: { title: '练习', bare: true }
    },
    {
      path: '/result/:packId',
      name: 'result',
      component: () => import('@/views/ResultView.vue'),
      meta: { title: '结果' }
    },
    {
      path: '/lexicon',
      name: 'lexicon',
      component: () => import('@/views/LexiconView.vue'),
      meta: { title: '词网' }
    },
    {
      path: '/words',
      name: 'words',
      component: () => import('@/views/WordsView.vue'),
      meta: { title: '背词' }
    },
    {
      path: '/orbit',
      name: 'orbit',
      component: () => import('@/views/OrbitView.vue'),
      meta: { title: '星轨' }
    },
    {
      path: '/review',
      name: 'review',
      component: () => import('@/views/ReviewView.vue'),
      meta: { title: '复盘' }
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
      meta: { title: '设置' }
    },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})

export default router
