import { checkArchiveFile } from '../src/modules/growth/archive.js'
import { prepareGrowthActivities } from './growth-activities.js'
import { prepareGrowthReports } from './growth-reports.js'

const pageSize = 8
const canManageFiles = username => username === 'admin'
const validKey = value => typeof value === 'string' && /^[a-z0-9_-]{16,80}$/i.test(value)
const unavailable = { status: 404, message: '这份档案已不可用，请返回列表重新选择。' }
const changed = { status: 409, message: '文件已有变化，请重新打开档案，核对最新版再更新。' }

// 与客户中心共用正式或示例名单。先核对家庭授权，学员按自己的编号分别列出。
export function prepareGrowthArchive(db) {
  const activities = prepareGrowthActivities(db)
  const reports = prepareGrowthReports(db)
  // 本机试用。文件和本次版本信息一起写入 SQLite，学生资料只引用原学员编号。
  db.exec(`CREATE TABLE IF NOT EXISTS student_archive_versions (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id),
    document_id TEXT NOT NULL, version INTEGER NOT NULL,
    filename TEXT NOT NULL, content BLOB NOT NULL,
    uploaded_by TEXT NOT NULL, uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    request_id TEXT NOT NULL UNIQUE,
    UNIQUE(student_id, document_id, version)
  )`)
  const scope = `FROM students s JOIN families f ON f.id = s.family_id
    JOIN family_access a ON a.family_id = f.id
    WHERE a.username = $username AND f.deleted_at IS NULL`
  const fields = `s.id AS studentId, f.id AS id, s.name, s.nickname, s.age, s.gender, s.membership,
    s.registered_on AS registeredOn, f.campus,
    (SELECT group_concat(name, '、' ORDER BY id) FROM guardians WHERE family_id = f.id) AS guardians`
  const matches = scope + `
    AND ($campus = '' OR f.campus = $campus)
    AND ($keyword = '' OR instr(lower(s.name), lower($keyword)) OR instr(lower(s.nickname), lower($keyword))
      OR EXISTS (SELECT 1 FROM guardians WHERE family_id = f.id AND instr(lower(name), lower($keyword))))`
  const campuses = db.prepare(`SELECT DISTINCT f.campus ${scope} AND f.campus <> ''`)
  const count = db.prepare(`SELECT count(*) AS total ${matches}`)
  const rows = db.prepare(`SELECT ${fields},
    CASE WHEN $admin THEN (SELECT count(*) FROM growth_activities WHERE student_id = s.id) END AS activityCount
    ${matches}
    ORDER BY f.id DESC, s.id LIMIT $limit OFFSET $offset`)
  const selected = db.prepare(`SELECT ${fields} ${scope} AND f.id = $id AND s.id = $studentId`)
  const siblings = db.prepare('SELECT id AS studentId, name FROM students WHERE family_id = ? ORDER BY id')
  const history = db.prepare(`SELECT id AS versionId, document_id AS documentId, version, filename,
    length(content) AS size, uploaded_by AS uploadedBy,
    strftime('%Y-%m-%d %H:%M', uploaded_at, 'localtime') AS uploadedAt
    FROM student_archive_versions WHERE student_id = ? ORDER BY id DESC`)
  const read = db.prepare(`SELECT v.filename, v.content FROM student_archive_versions v
    JOIN students s ON s.id = v.student_id JOIN families f ON f.id = s.family_id
    JOIN family_access a ON a.family_id = f.id WHERE a.username = ? AND f.deleted_at IS NULL
    AND f.id = ? AND s.id = ? AND v.id = ?`)
  const latest = db.prepare(`SELECT MAX(version) AS version FROM student_archive_versions
    WHERE student_id = ? AND document_id = ?`)
  const previous = db.prepare(`SELECT student_id AS studentId, document_id AS documentId, version, filename
    FROM student_archive_versions WHERE request_id = ?`)
  const save = db.prepare(`INSERT INTO student_archive_versions
    (student_id, document_id, version, filename, uploaded_by, request_id, content)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)

  function search(username, { page = 1, campus = '', keyword = '' }) {
    if (!Number.isSafeInteger(page) || page < 1 || typeof campus !== 'string' || campus.length > 80 ||
        typeof keyword !== 'string' || keyword.length > 80) return null
    const params = { username, campus: campus.trim(), keyword: keyword.normalize('NFKC').trim() }
    const { total } = count.get(params)
    page = Math.min(page, Math.max(1, Math.ceil(total / pageSize)))
    return {
      total, page, pageSize,
      campuses: campuses.all({ username }).map(item => item.campus).sort((a, b) => a.localeCompare(b, 'zh-CN')),
      canManageFiles: canManageFiles(username),
      rows: rows.all({ ...params, admin: Number(canManageFiles(username)), limit: pageSize, offset: (page - 1) * pageSize }),
    }
  }

  function studentFor(username, { id, studentId }) {
    if (!Number.isSafeInteger(studentId) || studentId < 1) return null
    return selected.get({ username, id, studentId })
  }

  function detail(username, target) {
    const student = studentFor(username, target)
    if (!student) return null
    const archive = { student, siblings: siblings.all(target.id), canManageFiles: canManageFiles(username) }
    if (archive.canManageFiles) {
      archive.activities = activities.list(student.studentId)
      archive.reports = reports.list(student.studentId)
      archive.versions = history.all(student.studentId)
    }
    return archive
  }

  function file(username, { id, studentId, versionId }) {
    if (!canManageFiles(username) || !Number.isSafeInteger(studentId) || !Number.isSafeInteger(versionId)) return null
    return read.get(username, id, studentId, versionId)
  }

  function media(username, target) {
    if (!canManageFiles(username) || !studentFor(username, target)) return null
    return activities.open(target)
  }

  // 一次保存的文字、照片、视频要么全部成功，要么全部保留在原表单，不能留下半条记录。
  function write(username, target, apply) {
    if (!canManageFiles(username)) return { status: 403, message: '只有管理员可以补充档案。' }
    if (!validKey(target.requestId)) return { status: 400, message: '请重新打开档案。' }
    db.exec('BEGIN IMMEDIATE')
    try {
      const student = studentFor(username, target)
      const error = student ? apply(student) : unavailable
      if (error) {
        db.exec('ROLLBACK')
        return error
      }
      const archive = detail(username, target)
      db.exec('COMMIT')
      return { status: 200, archive }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function record(username, target, files) {
    return write(username, target, () => activities.record(username, target, files))
  }

  function observe(username, target, files) {
    return write(username, target, () => activities.observe(username, target, files))
  }

  function report(username, target) {
    if (!canManageFiles(username)) return unavailable
    const student = studentFor(username, target)
    return student ? reports.generate(student, target) : unavailable
  }

  function saveReport(username, target) {
    return write(username, target, student => reports.save(student, target))
  }

  function upload(username, target, content) {
    if (!canManageFiles(username)) return { status: 403, message: '只有管理员能上传文件。' }
    const { studentId, filename, requestId, documentId, baseVersion } = target
    const message = checkArchiveFile(filename, content?.byteLength)
    if (message || !Buffer.isBuffer(content) ||
        !Number.isSafeInteger(baseVersion) || baseVersion < 0 ||
        (baseVersion === 0 ? documentId !== null : !validKey(documentId))) {
      return { status: 400, message: message || '请重新选择文件。' }
    }
    // 新文件沿用首次上传的请求编号。后续更新必须指明该孩子的原文件和当前版本。
    const key = documentId ?? requestId
    return write(username, target, () => {
      const existing = previous.get(requestId)
      if (existing) {
        if (existing.studentId !== studentId || existing.documentId !== key ||
            existing.version !== baseVersion + 1 || existing.filename !== filename) return changed
      } else {
        const { version } = latest.get(studentId, key)
        if ((version ?? 0) !== baseVersion) return changed
        save.run(studentId, key, baseVersion + 1, filename, username, requestId, content)
      }
      return null
    })
  }

  return { search, detail, file, upload, record, media, observe, report, saveReport }
}
