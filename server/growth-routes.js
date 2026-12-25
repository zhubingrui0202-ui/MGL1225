import express from 'express'
import { maxArchiveBytes, maxActivityBytes, maxVoiceBytes, reportFilename } from '../src/modules/growth/archive.js'
import { exportGrowthReport } from './growth-reports.js'

export function growthRoutes(currentUser, directoryFor) {
  const router = express.Router()
  router.use((req, res, next) => {
    const user = currentUser(req)
    if (!user) return res.sendStatus(401)
    res.locals.username = user.username
    res.locals.growth = directoryFor(req)
    if (!res.locals.growth) return res.sendStatus(404)
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
    next()
  })

  for (const action of ['search', 'detail', 'file']) {
    router.post('/' + action, (req, res) => {
      const { username, growth } = res.locals
      if (action !== 'search' && req.body?.username !== username) return res.sendStatus(403)
      const result = growth[action](username, req.body)
      if (!result) return res.status(action === 'search' ? 400 : 404).json({ message: '无法查看这份档案，请返回列表重新选择。' })
      if (action !== 'file') return res.json(result)
      res.attachment(result.filename).type('application/octet-stream').send(Buffer.from(result.content))
    })
  }

  for (const [path, action] of [['/report', 'report'], ['/save-report', 'saveReport']]) {
    router.post(path, (req, res) => {
      const { username, growth } = res.locals
      if (username !== 'admin' || req.body?.username !== username) return res.sendStatus(403)
      try {
        const result = growth[action](username, req.body)
        if (!result) return res.status(404).json({ message: '当前档案不可用，请返回列表重新选择。' })
        const { status, ...data } = result
        res.status(status).json(data)
      } catch {
        res.status(500).json({ message: '暂时无法处理这份报告，请稍后重试。' })
      }
    })
  }

  // 拖动音视频进度条时会分段读取，每一段都重新核对账号、家庭、学员和活动。
  router.get(['/media/:id/:studentId/:activityId/:mediaId', '/voice/:id/:studentId/:activityId/:mediaId'], (req, res) => {
    if (!['0', '1'].includes(req.query.demo)) return res.sendStatus(404)
    const { username, growth } = res.locals
    const { id, studentId, activityId, mediaId } = req.params
    const item = growth.media(username, { id: Number(id), studentId: Number(studentId),
      activityId: Number(activityId), mediaId: Number(mediaId), isVoice: req.path.startsWith('/voice/'),
      isDemo: req.query.demo === '1' })
    if (!item) return res.sendStatus(404)
    const ranges = req.range(item.size)
    if (ranges === -1) return res.set('Content-Range', 'bytes */' + item.size).sendStatus(416)
    res.set({ 'Accept-Ranges': 'bytes', 'Cross-Origin-Resource-Policy': 'same-origin' }).type(item.mime)
    if (ranges?.type === 'bytes' && ranges.length === 1) {
      const { start, end } = ranges[0]
      res.status(206).set('Content-Range', 'bytes ' + start + '-' + end + '/' + item.size)
      return res.send(item.read(start, end - start + 1))
    }
    res.send(item.read(0, item.size))
  })

  const limits = { upload: maxArchiveBytes, record: maxActivityBytes, observe: maxVoiceBytes, 'export-report': maxArchiveBytes }
  for (const [action, limit] of Object.entries(limits)) {
    const multipart = action !== 'upload'
    const type = multipart ? 'multipart/form-data' : 'application/octet-stream'
    const readBody = express.raw({ type, limit: multipart ? limit + 1024 * 1024 : limit })
    const tooLarge = { upload: '单个文件不能超过 20 MB。', record: '照片和视频合计不能超过 100 MB。',
      observe: '录音超过 5 MB，请分段记录。', 'export-report': '封面照不能超过 20 MB，请换一张较小的照片。' }[action]
    router.put('/' + action, (req, res) => {
      const { username, growth } = res.locals
      if (username !== 'admin') return res.sendStatus(403)
      if (!req.is(type)) return res.sendStatus(415)
      readBody(req, res, async error => {
        if (error) return res.status(error.status || 400).json({ message: error.status === 413
          ? tooLarge : '上传未完成，请重试。' })
        let target, content
        try {
          if (multipart) {
            const form = await new Response(req.body, { headers: { 'Content-Type': req.get('Content-Type') } }).formData()
            target = JSON.parse(form.get('details'))
            const media = form.getAll('media')
            if (media.reduce((total, file) => total + file.size, 0) > limit) {
              return res.status(413).json({ message: tooLarge })
            }
            content = await Promise.all(media.map(async file => Buffer.from(await file.arrayBuffer())))
          } else {
            target = JSON.parse(decodeURIComponent(req.get('X-Archive')))
            content = req.body
          }
        } catch {
          return res.status(400).json({ message: '请检查资料和文件后重试。' })
        }
        if (target?.username !== username) return res.sendStatus(403)
        if (currentUser(req)?.username !== username) return res.sendStatus(401)
        try {
          if (action === 'export-report') {
            const result = await exportGrowthReport(growth, username, target, content,
              () => !res.destroyed && currentUser(req)?.username === username)
            if (!result.file) return res.status(result.status).json({ message: result.message })
            return res.attachment(reportFilename(result.report)).type('application/pdf').send(result.file)
          }
          const { status, ...data } = growth[action](username, target, content)
          res.status(status).json(data)
        } catch {
          if (action === 'export-report') return res.status(500).json({ message: '生成 PDF 失败，请稍后重试。草稿仍然保留。' })
          res.status(500).json({ message: '未能保存，填写的内容仍在，请重试。' })
        }
      })
    })
  }
  return router
}
