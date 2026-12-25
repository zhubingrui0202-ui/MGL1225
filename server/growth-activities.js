import { maxObservationLength, maxVoiceBytes } from '../src/modules/growth/archive.js'

// 内部观察单独保存，既不修改老师评语，也不进入活动照片、视频或家长交付记录。
export function prepareGrowthActivities(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS growth_activities (
    id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id),
    project TEXT NOT NULL, period INTEGER NOT NULL, event_date TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('学员', '义工')), comment TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1, request_id TEXT NOT NULL UNIQUE,
    recorded_by TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE UNIQUE INDEX IF NOT EXISTS same_growth_period ON growth_activities(student_id, project, period) WHERE period > 0;
  CREATE UNIQUE INDEX IF NOT EXISTS same_growth_day ON growth_activities(student_id, project, event_date) WHERE period = 0;
  CREATE TABLE IF NOT EXISTS growth_media (
    id INTEGER PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES growth_activities(id),
    mime TEXT NOT NULL, content BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS media_by_activity ON growth_media(activity_id);
  CREATE TABLE IF NOT EXISTS growth_observations (
    id INTEGER PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES growth_activities(id),
    note TEXT NOT NULL, mime TEXT, recording BLOB,
    recorded_by TEXT NOT NULL, recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    request_id TEXT NOT NULL UNIQUE, CHECK (note <> '' OR recording IS NOT NULL)
  );
  CREATE INDEX IF NOT EXISTS observations_by_activity ON growth_observations(activity_id);`)

  const entries = db.prepare(`SELECT id, project, period, event_date AS date, role, comment, revision,
    (SELECT json_group_array(json_object('id', m.id, 'mime', m.mime) ORDER BY m.id)
     FROM growth_media m WHERE m.activity_id = g.id) AS media,
    (SELECT json_group_array(json_object('id', o.id, 'note', o.note, 'hasVoice', o.mime IS NOT NULL,
      'username', o.recorded_by, 'time', strftime('%Y-%m-%d %H:%M:%S', o.recorded_at, 'localtime')) ORDER BY o.id DESC)
     FROM growth_observations o WHERE o.activity_id = g.id) AS observations
    FROM growth_activities g WHERE student_id = ? ORDER BY event_date DESC, id DESC`)
  const media = db.prepare(`SELECT m.mime, length(m.content) AS size FROM growth_media m
    JOIN growth_activities g ON m.activity_id = g.id
    WHERE g.student_id = ? AND g.id = ? AND m.id = ?`)
  const bytes = db.prepare('SELECT substr(content, ?, ?) AS chunk FROM growth_media WHERE id = ?')
  const voice = db.prepare(`SELECT o.mime, length(o.recording) AS size FROM growth_observations o
    JOIN growth_activities g ON o.activity_id = g.id
    WHERE g.student_id = ? AND g.id = ? AND o.id = ? AND o.mime IS NOT NULL`)
  const voiceBytes = db.prepare('SELECT substr(recording, ?, ?) AS chunk FROM growth_observations WHERE id = ?')
  const currentActivity = db.prepare('SELECT revision FROM growth_activities WHERE student_id = ? AND id = ?')
  const existingNote = db.prepare('SELECT activity_id FROM growth_observations WHERE request_id = ?')
  const appendNote = db.prepare(`INSERT INTO growth_observations
    (activity_id, note, mime, recording, recorded_by, request_id) VALUES (?, ?, ?, ?, ?, ?)`)
  const repeated = db.prepare('SELECT id, student_id FROM growth_activities WHERE request_id = ?')
  const duplicate = db.prepare(`SELECT id FROM growth_activities WHERE student_id = ? AND id != ?
    AND project = ? AND ((period > 0 AND period = ?) OR ((period = 0 OR ? = 0) AND event_date = ?))`)
  const insert = db.prepare(`INSERT INTO growth_activities
    (project, period, event_date, role, comment, request_id, recorded_by, student_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
  const update = db.prepare(`UPDATE growth_activities SET project = ?, period = ?, event_date = ?,
    role = ?, comment = ?, request_id = ?, recorded_by = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
    WHERE student_id = ? AND id = ? AND revision = ?`)
  const attach = db.prepare('INSERT INTO growth_media(activity_id, mime, content) VALUES (?, ?, ?)')

  function list(studentId) {
    return entries.all(studentId).map(item => ({
      ...item, media: JSON.parse(item.media), observations: JSON.parse(item.observations),
    }))
  }

  function open({ studentId, activityId, mediaId, isVoice }) {
    if (!Number.isSafeInteger(activityId) || !Number.isSafeInteger(mediaId)) return null
    const item = (isVoice ? voice : media).get(studentId, activityId, mediaId)
    if (!item) return null
    const readBytes = isVoice ? voiceBytes : bytes
    return { ...item, read: (start, length) => Buffer.from(readBytes.get(start + 1, length, mediaId).chunk) }
  }

  function observe(username, body, files) {
    const { studentId, activityId, revision, requestId } = body
    const note = typeof body.note === 'string' ? body.note.trim() : ''
    if (!Number.isSafeInteger(activityId) || !Number.isSafeInteger(revision) ||
        !Array.isArray(files) || files.length > 1 || note.length > maxObservationLength || (!note && !files.length)) {
      return { status: 400, message: '请写下观察或录一段话。' }
    }
    const recording = files[0] ?? null
    const mime = voiceType(recording)
    if (files.length && !mime) return { status: 400, message: '无法保存这段录音，请重新录制或改用文字。' }
    const activity = currentActivity.get(studentId, activityId)
    if (!activity) return { status: 404, message: '无法查看这场活动，请重新打开档案。' }
    const previous = existingNote.get(requestId)
    if (previous?.activity_id === activityId) return null
    if (previous || activity.revision !== revision) {
      return { status: 409, message: '活动资料已变化，请核对后再保存。' }
    }
    appendNote.run(activityId, note, mime, recording, username, requestId)
    return null
  }

  function record(username, body, files) {
    const { studentId, period, date, role, requestId, activityId, revision } = body
    const project = typeof body.project === 'string' ? body.project.normalize('NFKC').trim() : ''
    const comment = typeof body.comment === 'string' ? body.comment.trim() : ''
    const stamp = Date.parse(date)
    if (!project || project.length > 100 || !Number.isInteger(period) || period < 0 || period > 99999 ||
        !['学员', '义工'].includes(role) || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== date ||
        new Date(date + 'T00:00:00').getTime() > Date.now() || comment.length > 4000 ||
        (activityId !== null && (!Number.isSafeInteger(activityId) || !Number.isSafeInteger(revision)))) {
      return { status: 400, message: '请检查活动名称、日期、期次、身份和评语。只能补录已经参加的活动。' }
    }
    const types = files.map(mediaType)
    if (types.includes(null)) return { status: 400, message: '请使用 JPG、PNG、WebP 照片或 MP4、WebM 视频。' }
    const previous = repeated.get(requestId)
    if (previous) {
      return previous.student_id === studentId && (activityId === null || previous.id === activityId)
        ? null : { status: 409, message: '请重新打开档案核对活动。' }
    }
    if (duplicate.get(studentId, activityId ?? 0, project, period, period, date)) {
      return { status: 409, message: '这场活动已经登记过了。请核对期次，或在原记录上点「编辑」。' }
    }
    const values = [project, period, date, role, comment, requestId, username, studentId]
    let id = activityId
    if (id === null) {
      id = insert.run(...values).lastInsertRowid
    } else if (!update.run(...values, id, revision).changes) {
      return { status: 409, message: '记录已变化，请重新打开档案核对。' }
    }
    files.forEach((file, index) => attach.run(id, types[index], file))
    return null
  }

  return { list, open, record, observe }
}

function voiceType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 || buffer.length > maxVoiceBytes) return null
  const header = buffer.subarray(0, 65536)
  if (header.readUInt32BE(0) === 0x1a45dfa3 && header.includes('webm') && header.includes('A_OPUS')) return 'audio/webm'
  if (header.toString('ascii', 0, 4) === 'OggS' && header.includes('OpusHead')) return 'audio/ogg'
  if (header.toString('ascii', 4, 8) === 'ftyp' && buffer.includes('soun') && !buffer.includes('vide')) return 'audio/mp4'
  return null
}

// 根据文件本身识别格式，不把用户提供的文件后缀或网页内容当作可播放媒体。
export function mediaType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null
  if (buffer.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg'
  if (buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png'
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buffer.toString('ascii', 4, 8) === 'ftyp' && /^(isom|iso[2-9]|mp4[12]|M4V |avc1|MSNV|dash)/.test(buffer.toString('ascii', 8, 12))) return 'video/mp4'
  if (buffer.readUInt32BE(0) === 0x1a45dfa3 && buffer.subarray(0, 96).includes('webm')) return 'video/webm'
  return null
}
