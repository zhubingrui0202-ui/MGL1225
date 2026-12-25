import { createApp } from 'vue'
import './style.css'

// Express 已根据登录状态决定当前地址，两端只加载自己需要的界面。
const [, area, page] = window.location.pathname.split('/')
document.documentElement.dataset.area = area
document.title = ({ customers: '客户列表', growth: '成长档案', notices: '项目通知', albums: '个人相册' }[page] || '登录') + ' · 迷宫蓝'

async function openPage() {
  if (page === 'notices' || page === 'albums') {
    const { user } = await fetch('/api/session').then(response => response.json())
    if (page === 'albums') {
      if (user?.isTrialParent) return import('./pages/family-school/personal-album/ParentAlbumPage.vue')
      return import('./pages/family-school/personal-album/PersonalAlbumsPage.vue')
    }
    if (user?.isTrialParent) return import('./pages/family-school/ParentNoticesPage.vue')
    return import('./pages/family-school/ProjectNoticesPage.vue')
  }
  if (page === 'growth') return import('./pages/growth/StudentListPage.vue')
  if (page === 'customers') {
    return import('./pages/customer/CustomerListPage.vue')
  }
  if (area === 'mobile') {
    return import('../mobile/src/pages/account/LoginPage.vue')
  }
  return import('../admin/src/pages/account/LoginPage.vue')
}

openPage().then(({ default: Page }) => createApp(Page).mount('#app'))

// 浏览器从历史缓存恢复时重新检查登录状态。
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload()
})
