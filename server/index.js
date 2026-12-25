import express from 'express'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { auth, currentTrialParent, currentUser, db, demoMode } from './auth.js'
import { noticeRoutes } from './project-notices.js'
import { albumRoutes } from './personal-albums.js'
import { canManageDeletion, createCustomerDirectory } from './customers.js'
import { createFamily } from './create-family.js'
import { growthRoutes } from './growth-routes.js'

const app = express()
const server = createServer(app)
const port = Number(process.env.PORT || (demoMode ? 5194 : 5173))
const showcase = demoMode ? await import('./demo.js') : null
const customers = createCustomerDirectory(db, !process.argv.includes('--production'), showcase)
if (showcase) await showcase.prepareActivities(customers.growth)
app.disable('x-powered-by')

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (req.method === 'POST' && !req.is('application/json')) return res.sendStatus(415)
  next()
})
function saveFamily(req, res, isEditing) {
  const user = currentUser(req)
  if (!user) return res.sendStatus(401)
  if (isEditing && req.body?.username !== user.username) return res.sendStatus(403)
  try {
    const { status, ...result } = isEditing
      ? customers.update(user.username, req.body)
      : createFamily(db, user.username, req.body)
    res.status(status).json(result)
  } catch {
    res.status(500).json({ message: '保存失败，资料仍在表单里，请重试' })
  }
}
const familyJson = express.json({ limit: '64kb' })
app.post('/api/customers', familyJson, (req, res) => saveFamily(req, res, false))
app.post('/api/customers/update', familyJson, (req, res) => saveFamily(req, res, true))
app.post(['/api/growth/save-report', '/api/notices/publish'], express.json({ limit: '32kb' }))
app.use('/api', express.json({ limit: '4kb' }), auth)
app.use('/api/notices', noticeRoutes)
app.use('/api/albums', albumRoutes)
app.post('/api/customers/search', (req, res) => {
  const user = currentUser(req)
  if (!user) return res.sendStatus(401)
  if (req.body?.deleted === true && !canManageDeletion(user.username)) return res.sendStatus(403)
  const result = customers.search(user.username, req.body)
  if (!result) return res.status(400).json({ message: '请检查搜索条件或页码' })
  res.json(result)
})
app.post('/api/customers/export', async (req, res) => {
  const user = currentUser(req)
  if (!user) return res.sendStatus(401)
  if (req.body?.username !== user.username) return res.sendStatus(403)
  try {
    const result = await customers.exportCustomers(user.username, req.body,
      () => !res.destroyed && currentUser(req)?.username === user.username)
    if (result.status !== 200) return res.status(result.status).json({ message: result.message })
    res.attachment(result.filename).send(result.file)
  } catch {
    res.status(500).json({ message: '生成表格失败，请稍后重试。' })
  }
})
for (const action of ['delete', 'restore', 'review']) {
  app.post('/api/customers/' + action, (req, res) => {
    const user = currentUser(req)
    if (!user) return res.sendStatus(401)
    if (req.body?.username !== user.username) return res.sendStatus(403)
    try {
      const { status, ...result } = action === 'review'
        ? customers.review(user.username, req.body)
        : customers.setDeleted(user.username, req.body, action === 'delete')
      res.status(status).json(result)
    } catch {
      res.status(500).json({ message: '未能保存这次操作，请稍后重试。' })
    }
  })
}
for (const action of ['detail', 'contact']) {
  app.post('/api/customers/' + action, (req, res) => {
    const user = currentUser(req)
    if (!user) return res.sendStatus(401)
    if (req.body?.username !== user.username) return res.sendStatus(403)
    const result = customers[action](user.username, req.body)
    if (!result) return res.sendStatus(404)
    res.json(result)
  })
}
app.use('/api/growth', growthRoutes(currentUser, () => customers.growth))
app.use('/api', (req, res) => res.sendStatus(404))

app.get('/', (req, res) => res.redirect('/admin/'))
// 两端共用一份登录记录。直接输入工作页面地址也必须先登录。
for (const area of ['admin', 'mobile']) {
  const prefix = '/' + area
  app.get([prefix, prefix + '/index.html', prefix + '/login', prefix + '/customers', prefix + '/growth', prefix + '/notices', prefix + '/albums'], (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const user = currentUser(req)
    let destination = req.path === prefix + '/growth' ? '/growth' : '/customers'
    if (req.path === prefix + '/notices' && user?.username === 'admin') destination = '/notices'
    const isAlbum = req.path === prefix + '/albums'
    if (isAlbum && user?.username === 'admin') destination = '/albums'
    const target = currentTrialParent(req) ? (isAlbum ? '/mobile/albums' : '/mobile/notices') : prefix + (user ? destination : '/login')
    if (req.path !== target) return res.redirect(target)
    req.url = prefix + '/index.html'
    next()
  })
}

if (process.argv.includes('--production')) {
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))))
} else {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({
    appType: 'mpa',
    server: { middlewareMode: true, ws: { server } },
  })
  app.use(vite.middlewares)
}

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? '端口被占用，请检查是否已启动本项目。' : error.message)
  process.exit(1)
})

server.listen(port, '127.0.0.1', () => {
  if (demoMode) {
    console.log('仅供演示，请勿填写真实资料。关闭服务后清空本次修改。')
    console.log('账号和密码相同。管理员 admin，员工 work，家长 demo。')
    console.log('家长端  http://localhost:' + port + '/mobile/')
  }
  console.log('迷宫蓝已启动，按 Ctrl+C 停止。')
  console.log('电脑端  http://127.0.0.1:' + port + '/admin/')
  console.log('手机端  http://127.0.0.1:' + port + '/mobile/')
})
