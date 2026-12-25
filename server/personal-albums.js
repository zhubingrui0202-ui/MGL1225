import express from 'express'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { currentUser, db } from './auth.js'
import { roster, trialChildren } from './project-notices.js'
import { mediaType } from './growth-activities.js'
import { albumLimit, missingContent, readAlbum, sizeHint } from '../src/modules/family-school/personal-albums.js'

// 和正式家庭、补录活动分开。试用名单中的一名孩子每期只有一份交付。
db.exec(`
  CREATE TABLE IF NOT EXISTS trial_personal_albums (
    id INTEGER PRIMARY KEY, student_id TEXT NOT NULL, project TEXT NOT NULL, period INTEGER NOT NULL,
    day TEXT NOT NULL, role TEXT NOT NULL, remark TEXT NOT NULL, attended INTEGER NOT NULL CHECK (attended = 1),
    version INTEGER NOT NULL, delivered INTEGER NOT NULL DEFAULT 0, preview_key TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_by TEXT NOT NULL,
    UNIQUE (student_id, project, period)
  );
  CREATE TABLE IF NOT EXISTS trial_album_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT, album_id INTEGER NOT NULL REFERENCES trial_personal_albums(id),
    mime TEXT NOT NULL, content BLOB NOT NULL, thumbnail BLOB
  );
  CREATE INDEX IF NOT EXISTS trial_files_by_album ON trial_album_files(album_id);
  CREATE TABLE IF NOT EXISTS trial_album_events (
    album_id INTEGER NOT NULL REFERENCES trial_personal_albums(id), version INTEGER NOT NULL,
    action TEXT NOT NULL, operator TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (album_id, version)
  );
`)

const fields = `id, student_id AS studentId, project, period, day, role, remark, version`
const staffFields = `${fields}, delivered, updated_by AS updatedBy,
  strftime('%Y-%m-%d %H:%M', updated_at, 'localtime') AS updatedAt`
const list = db.prepare(`SELECT ${staffFields} FROM trial_personal_albums ORDER BY updated_at DESC, id DESC`)
const mine = db.prepare(`SELECT ${fields} FROM trial_personal_albums WHERE student_id = ? AND delivered = 1
  ORDER BY day DESC, period DESC, id DESC`)
const find = db.prepare(`SELECT ${staffFields}, preview_key AS previewKey FROM trial_personal_albums WHERE id = ?`)
const files = db.prepare('SELECT id, mime, length(content) AS size FROM trial_album_files WHERE album_id = ? ORDER BY id')
const insertFile = db.prepare('INSERT INTO trial_album_files(album_id, mime, content, thumbnail) VALUES (?, ?, ?, ?)')
const removeFile = db.prepare('DELETE FROM trial_album_files WHERE album_id = ? AND id = ?')
const log = db.prepare('INSERT INTO trial_album_events(album_id, version, action, operator) VALUES (?, ?, ?, ?)')
const conflict = '这份相册已有变动，请关闭后重新打开，核对最新内容。'

function withFiles(row) {
  const { previewKey, ...album } = row
  return { ...album, media: files.all(album.id) }
}

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status, isAlbumError: true })
}

// 同一次保存里同时更新评语、文件和版本。任何一项失败都保留原稿。
function commit(res, change) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = change()
    db.exec('COMMIT')
    res.json(result)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

async function readFile(file) {
  const content = Buffer.from(await file.arrayBuffer())
  const mime = mediaType(content)
  let thumbnail = null
  if (mime?.startsWith('image/')) {
    try {
      thumbnail = await sharp(content, { limitInputPixels: 64000000 }).rotate()
        .resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer()
    } catch {
      check(false, '有照片无法读取，请更换后再保存。')
    }
  } else {
    const video = mime === 'video/mp4' && content.includes('moov') && content.includes('mdat') && content.includes('vide')
    const webm = mime === 'video/webm' && /V_(VP8|VP9|AV1)/.test(content.subarray(0, 65536).toString('latin1'))
    check(video || webm, '有文件无法识别，请使用 JPG、PNG、WebP 照片或 MP4、WebM 视频。')
  }
  return { mime, content, thumbnail }
}

function saveDraft(input, album, additions, operator) {
  const { id, version, keepIds, preview } = input
  check(Array.isArray(keepIds) && new Set(keepIds).size === keepIds.length, '请核对已选文件。')
  const { studentId, project, period, day, role, remark } = album
  check(Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(version), conflict, 409)
  const current = id ? find.get(id) : null
  if (id) {
    check(current && !current.delivered && current.version === version && current.studentId === studentId &&
      current.project === project && current.period === period, conflict, 409)
  } else {
    check(version === 0 && !db.prepare(`SELECT id FROM trial_personal_albums
      WHERE student_id = ? AND project = ? AND period = ?`).get(studentId, project, period),
      '该孩子本期已有相册，请回到列表打开原相册。', 409)
  }
  const previous = id ? files.all(id) : []
  const retained = new Set(keepIds)
  const kept = previous.filter(file => retained.has(file.id))
  check(kept.length === retained.size, '只能保留该孩子本期已有的文件。')
  const size = kept.reduce((sum, file) => sum + file.size, 0) + additions.reduce((sum, file) => sum + file.content.length, 0)
  check(size <= albumLimit, sizeHint, 413)
  const previewKey = preview === true ? randomUUID() : null
  if (previewKey) {
    const error = missingContent(album, [...kept, ...additions])
    check(!error, error)
  }

  let albumId = id
  if (id) {
    db.prepare(`UPDATE trial_personal_albums SET day = ?, role = ?, remark = ?, preview_key = ?,
      updated_by = ?, updated_at = CURRENT_TIMESTAMP, version = version + 1 WHERE id = ?`)
      .run(day, role, remark, previewKey, operator, id)
    for (const file of previous) if (!retained.has(file.id)) removeFile.run(id, file.id)
  } else {
    albumId = db.prepare(`INSERT INTO trial_personal_albums
      (student_id, project, period, day, role, remark, attended, version, preview_key, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`)
      .run(studentId, project, period, day, role, remark, previewKey, operator).lastInsertRowid
  }
  for (const file of additions) insertFile.run(albumId, file.mime, file.content, file.thumbnail)
  log.run(albumId, version + 1, 'draft', operator)
  return { album: withFiles(find.get(albumId)), previewKey }
}

export const albumRoutes = express.Router()
albumRoutes.post('/mine', (req, res) => {
  const children = trialChildren(req)
  if (!children.length) return res.sendStatus(401)
  const studentId = req.body?.studentId ?? children[0].studentId
  if (!children.some(s => s.studentId === studentId)) return res.sendStatus(403)
  res.json({ children, studentId, albums: mine.all(studentId).map(withFiles) })
})

// 原图、缩略图、视频分段及下载都走这道检查。撤回或改版后，旧地址不再生效。
albumRoutes.get('/file/:studentId/:id/:version/:fileId', (req, res) => {
  const { studentId, id, version, fileId } = req.params
  const admin = currentUser(req)?.username === 'admin'
  if (!admin && !trialChildren(req).some(s => s.studentId === studentId)) return res.sendStatus(403)
  const file = db.prepare(`SELECT f.mime, length(f.content) AS size FROM trial_album_files f
    JOIN trial_personal_albums a ON a.id = f.album_id
    WHERE a.student_id = ? AND a.id = ? AND a.version = ? AND f.id = ? AND (a.delivered = 1 OR ? = 1)`)
    .get(studentId, id, version, fileId, Number(admin))
  if (!file) return res.sendStatus(404)
  res.set({ 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' })
  if (req.query.thumb === '1' && file.mime.startsWith('image/')) {
    return res.type('image/webp').send(Buffer.from(db.prepare('SELECT thumbnail FROM trial_album_files WHERE id = ?').get(fileId).thumbnail))
  }
  if (req.query.download === '1') {
    const ext = file.mime.split('/')[1]
    res.attachment('album-' + Number(id) + '-' + Number(fileId) + '.' + ext)
  }
  res.type(file.mime).set('Accept-Ranges', 'bytes')
  const ranges = req.range(file.size)
  if (ranges === -1) return res.set('Content-Range', 'bytes */' + file.size).sendStatus(416)
  let start = 0
  let end = file.size - 1
  if (ranges?.type === 'bytes' && ranges.length === 1) {
    start = ranges[0].start
    end = ranges[0].end
    res.status(206).set('Content-Range', 'bytes ' + start + '-' + end + '/' + file.size)
  }
  const bytes = db.prepare('SELECT substr(content, ?, ?) AS part FROM trial_album_files WHERE id = ?')
    .get(start + 1, end - start + 1, fileId)
  res.send(Buffer.from(bytes.part))
})

albumRoutes.use((req, res, next) => {
  const user = currentUser(req)
  if (!user) return res.sendStatus(401)
  if (user.username !== 'admin') return res.sendStatus(403)
  res.locals.operator = user.username
  next()
})

albumRoutes.post('/list', (req, res) => {
  res.json({ students: roster, albums: list.all().map(withFiles) })
})

albumRoutes.put('/draft', express.raw({ type: 'multipart/form-data', limit: albumLimit + 1024 * 1024 }), async (req, res) => {
  let input, media
  try {
    const form = await new Response(req.body, { headers: { 'Content-Type': req.get('Content-Type') } }).formData()
    input = JSON.parse(form.get('details'))
    media = form.getAll('media')
  } catch {
    return res.status(400).json({ message: '无法读取相册，请检查文件后重试。' })
  }
  const { album, error } = readAlbum(input, roster)
  check(!error, error)
  check(media.every(file => file instanceof File && file.size), '文件为空，请重新选择。')
  check(media.reduce((n, file) => n + file.size, 0) <= albumLimit, sizeHint, 413)
  const additions = []
  for (const file of media) additions.push(await readFile(file))
  if (res.destroyed || currentUser(req)?.username !== res.locals.operator) return res.sendStatus(401)
  commit(res, () => saveDraft(input, album, additions, res.locals.operator))
})

for (const action of ['deliver', 'withdraw']) {
  albumRoutes.post('/' + action, (req, res) => {
    const { id, version, studentId, confirmed, previewKey } = req.body || {}
    check(confirmed === true && Number.isSafeInteger(id), '请先核对并确认本次操作。')
    const deliver = action === 'deliver'
    commit(res, () => {
      const album = find.get(id)
      check(album && album.studentId === studentId && album.version === version &&
        Boolean(album.delivered) !== deliver, conflict, 409)
      if (deliver) {
        check(album.previewKey && album.previewKey === previewKey, '请先预览最新草稿。')
        const error = missingContent(album, files.all(id))
        check(!error, error)
      }
      db.prepare(`UPDATE trial_personal_albums SET delivered = ?, version = version + 1, preview_key = NULL,
        updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(Number(deliver), res.locals.operator, id)
      log.run(id, version + 1, action, res.locals.operator)
      return { id }
    })
  })
}

albumRoutes.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.isAlbumError) return res.status(error.status).json({ message: error.message })
  if (error.status === 413) return res.status(413).json({ message: sizeHint })
  res.status(500).json({ message: '没有保存成功，请检查文件和连接后重试。' })
})
