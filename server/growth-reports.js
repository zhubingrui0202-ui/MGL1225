import { createHash } from 'node:crypto'
import { maxReportMessage, maxReportProgress } from '../src/modules/growth/archive.js'
import { mediaType } from './growth-activities.js'

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

export function prepareGrowthReports(db) {
  // 同一个孩子、同一段日期只有一份草稿。场次和评语始终从活动记录读取。
  db.exec(`CREATE TABLE IF NOT EXISTS growth_report_drafts (
    student_id INTEGER NOT NULL REFERENCES students(id),
    start_date TEXT NOT NULL, end_date TEXT NOT NULL,
    progress TEXT NOT NULL, message TEXT NOT NULL, source_key TEXT NOT NULL,
    revision INTEGER NOT NULL, request_id TEXT NOT NULL UNIQUE,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, start_date, end_date)
  )`)
  const history = db.prepare(`SELECT start_date AS startDate, end_date AS endDate, revision,
    strftime('%Y-%m-%d %H:%M', updated_at, 'localtime') AS updatedAt
    FROM growth_report_drafts WHERE student_id = ? ORDER BY updated_at DESC, end_date DESC, start_date DESC`)
  const draft = db.prepare(`SELECT progress, message, source_key AS sourceKey, request_id AS requestId, revision
    FROM growth_report_drafts WHERE student_id = ? AND start_date = ? AND end_date = ?`)
  // 只取报告使用的字段，不复制导师观察、录音、家庭资料或附件。
  const records = db.prepare(`SELECT g.id, project, period, event_date AS date, role, comment, revision,
    (SELECT json_group_array(m.id ORDER BY m.id) FROM growth_media m
      WHERE m.activity_id = g.id AND m.mime LIKE 'image/%') AS photoIds
    FROM growth_activities g WHERE student_id = ? AND event_date BETWEEN ? AND ? ORDER BY event_date, g.id`)
  const upsert = db.prepare(`INSERT INTO growth_report_drafts
    (student_id, start_date, end_date, progress, message, source_key, request_id, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(student_id, start_date, end_date) DO UPDATE SET
      progress = excluded.progress, message = excluded.message, source_key = excluded.source_key,
      request_id = excluded.request_id, revision = revision + 1, updated_at = CURRENT_TIMESTAMP`)

  function generate(student, { startDate, endDate }) {
    if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
      return { status: 400, message: '请检查起止日期，开始日期不能晚于结束日期。' }
    }
    const { studentId, name } = student
    const activities = records.all(studentId, startDate, endDate)
      .map(item => ({ ...item, photoIds: JSON.parse(item.photoIds) }))
    const saved = draft.get(studentId, startDate, endDate)
    if (!activities.length && !saved) {
      return { status: 400, message: '这段时间没有活动记录，请调整日期或先补录活动。' }
    }
    // 保存前核对选中的孩子和活动版本，避免另一处刚改过资料，这里仍按旧内容保存。
    const versions = activities.map(item => [item.id, item.revision])
    const sourceKey = createHash('sha256').update(JSON.stringify([studentId, name, startDate, endDate, versions])).digest('hex')
    return { status: 200, report: {
      studentId, name, startDate, endDate, activities, sourceKey,
      changed: !!saved && saved.sourceKey !== sourceKey, revision: saved?.revision ?? 0,
      progress: saved?.progress ?? '', message: saved?.message ?? '',
    } }
  }

  function save(student, body) {
    const { studentId, startDate, endDate, progress, message, revision, sourceKey, requestId } = body
    if (typeof progress !== 'string' || progress.length > maxReportProgress ||
        typeof message !== 'string' || message.length > maxReportMessage ||
        !Number.isSafeInteger(revision) || revision < 0) {
      return { status: 400, message: '请检查成长表现和老师寄语的长度。' }
    }
    const result = generate(student, body)
    if (!result.report) return result
    const current = result.report
    if (!current.activities.length || current.sourceKey !== sourceKey) {
      return { status: 409, message: '这段时间的活动或学员资料有变化，请重新核对后再保存。' }
    }
    const previous = draft.get(studentId, startDate, endDate)
    if (previous?.requestId === requestId && previous.progress === progress && previous.message === message) return null
    if (current.revision !== revision || previous?.requestId === requestId) {
      return { status: 409, message: '这份草稿已在其他窗口保存，请重新打开核对。' }
    }
    upsert.run(studentId, startDate, endDate, progress, message, sourceKey, requestId)
    return null
  }

  return { list: studentId => history.all(studentId), generate, save }
}

// 文件只使用已保存的报告和本次确认的选项。不能由浏览器指定正文、图片路径或其他孩子的照片。
export async function exportGrowthReport(growth, username, target, files, isCurrent) {
  const { cover, confirmed, includePhotos, revision, sourceKey } = target
  if (username !== 'admin' || target.username !== username) return { status: 403 }
  const invalid = { status: 400, message: '请核对报告内容和封面照片后再确认导出。' }
  if (confirmed !== true || typeof includePhotos !== 'boolean' ||
      !['bookstore', 'activity', 'upload'].includes(cover?.kind) ||
      ![cover.x, cover.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
      !Number.isFinite(cover.zoom) || cover.zoom < 1 || cover.zoom > 3 ||
      files.length !== (cover.kind === 'upload' ? 1 : 0) ||
      (files.length && !mediaType(files[0])?.startsWith('image/'))) return invalid

  function check() {
    if (!isCurrent()) return { status: 401 }
    const result = growth.report(username, target)
    if (!result) return { status: 404, message: '请重新打开学员档案。' }
    if (!result.report) return result
    const report = result.report
    if (!report.revision || !report.activities.length || report.changed ||
        report.revision !== revision || report.sourceKey !== sourceKey) {
      return { status: 409, message: '报告或活动资料有变化，请重新打开草稿，核对并保存后再导出。' }
    }
    return result
  }

  const result = check()
  if (!result.report) return result
  const { report } = result
  const selected = report.activities.find(item => item.photoIds.includes(cover.photoId))
  if (cover.kind === 'activity' && !selected) return invalid
  function readPhoto(activity, mediaId) {
    const image = growth.media(username, {
      id: target.id, studentId: report.studentId, isDemo: target.isDemo, activityId: activity.id, mediaId,
    })
    if (!image?.mime.startsWith('image/')) throw new Error('照片已不可用')
    return image.read(0, image.size)
  }
  try {
    const { createReportPdf } = await import('./growth-report-pdf.js')
    const photo = cover.kind === 'activity' ? readPhoto(selected, cover.photoId) : files[0]
    const file = await createReportPdf(report, { cover, photo, includePhotos, readPhoto, isCurrent })
    const latest = check()
    return latest.report ? { status: 200, file, report } : latest
  } catch (error) {
    const latest = check()
    if (!latest.report) return latest
    if (error.code === 'REPORT_PHOTO') return { status: 422, message: error.message }
    throw error
  }
}
