import { Router } from 'express'
import { currentTrialParent, currentUser, db, demoMode, registerTrialParent } from './auth.js'
import { readNotice } from '../src/modules/family-school/project-notices.js'

// 固定的虚构关系专供本机试用。编号与正式家庭、成长档案和报名记录完全分开。
const students = [
  { studentId: 'T01', name: '顾小满' },
  { studentId: 'T02', name: '顾小禾' },
  { studentId: 'T03', name: '顾小满' },
  { studentId: 'T04', name: '沈星河' },
]
const households = [
  [demoMode ? 'demo' : 'demo01', '小满和小禾的妈妈', ['T01', 'T02']],
  ['demo02', '小禾的爸爸', ['T02']],
  ['demo03', '另一户小满的家长', ['T03']],
  ['demo04', '星河的家长', ['T04']],
]
const parents = await Promise.all(households
  .filter(([username]) => !demoMode || username === 'demo')
  .map(async ([username, name, children]) => ({
    ...await registerTrialParent(username), name, children,
  })))
export const roster = students.map(student => ({
  ...student, parents: households.filter(([, , children]) => children.includes(student.studentId)).map(([, name]) => name),
}))

// 通知和个人相册共用已核实的试用关系。相册不读取密码，也不把收到通知当成到场。
export function trialChildren(req) {
  const session = currentTrialParent(req)
  const parent = session && parents.find(p => p.username === session.username)
  return parent ? students.filter(s => parent.children.includes(s.studentId)) : []
}

db.exec(`CREATE TABLE IF NOT EXISTS trial_project_notices (
  id INTEGER PRIMARY KEY, project TEXT NOT NULL, period INTEGER NOT NULL,
  content TEXT NOT NULL, student_ids TEXT NOT NULL, request_id TEXT NOT NULL UNIQUE,
  published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS trial_notices_by_period ON trial_project_notices(project, period, id);`)
const fields = `id, content, strftime('%Y-%m-%d %H:%M', published_at, 'localtime') AS publishedAt`
const history = db.prepare(`SELECT ${fields}, student_ids AS studentIds FROM trial_project_notices ORDER BY id DESC`)
// 先取每一期最新的通知，再检查收件人。新名单移除某个孩子后，该孩子不能看到早先的版本。
const forStudent = db.prepare(`SELECT ${fields} FROM trial_project_notices
  WHERE id IN (SELECT max(id) FROM trial_project_notices GROUP BY project, period)
  AND EXISTS (SELECT 1 FROM json_each(student_ids) WHERE value = ?) ORDER BY id DESC`)
const latest = db.prepare('SELECT max(id) AS id FROM trial_project_notices WHERE project = ? AND period = ?')
const prior = db.prepare('SELECT id, content, student_ids FROM trial_project_notices WHERE request_id = ?')
const add = db.prepare(`INSERT INTO trial_project_notices(project, period, content, student_ids, request_id)
  VALUES (?, ?, ?, ?, ?)`)

function unpack({ id, content, publishedAt }) {
  return { id, ...JSON.parse(content), publishedAt }
}

function publish({ notice: input, studentIds, confirmed, previousId, requestId }) {
  const { notice, error } = readNotice(input)
  if (error) return { status: 400, message: error }
  if (confirmed !== true || !Number.isSafeInteger(previousId) || previousId < 0 ||
      typeof requestId !== 'string' || !/^[a-z0-9_-]{16,80}$/i.test(requestId)) {
    return { status: 400, message: '请先预览并确认这份通知。' }
  }
  if (!Array.isArray(studentIds) || !studentIds.length || studentIds.length > roster.length ||
      new Set(studentIds).size !== studentIds.length ||
      studentIds.some(id => !roster.some(student => student.studentId === id))) {
    return { status: 400, message: '请从本期试用名单中选择孩子。' }
  }
  const content = JSON.stringify(notice)
  const recipients = JSON.stringify(studentIds.toSorted())
  db.exec('BEGIN IMMEDIATE')
  try {
    const saved = prior.get(requestId)
    const current = latest.get(notice.project, notice.period).id ?? 0
    if (saved && saved.id === current && saved.content === content && saved.student_ids === recipients) {
      db.exec('COMMIT')
      return { status: 200, id: saved.id }
    }
    if (saved || current !== previousId) {
      db.exec('ROLLBACK')
      return { status: 409, message: '本期已有新通知，请返回列表查看最新内容，再点「更新通知」。' }
    }
    const result = add.run(notice.project, notice.period, content, recipients, requestId)
    db.exec('COMMIT')
    return { status: 200, id: result.lastInsertRowid }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export const noticeRoutes = Router()
noticeRoutes.post('/mine', (req, res) => {
  const session = currentTrialParent(req)
  if (!session) return res.sendStatus(401)
  const parent = parents.find(p => p.username === session.username)
  const studentId = req.body?.studentId ?? parent.children[0]
  if (!parent.children.includes(studentId)) return res.sendStatus(403)
  res.json({
    parent: parent.name, studentId, children: students.filter(s => parent.children.includes(s.studentId)),
    notices: forStudent.all(studentId).map(unpack),
  })
})

noticeRoutes.use((req, res, next) => {
  const user = currentUser(req)
  if (!user) return res.sendStatus(401)
  if (user.username !== 'admin') return res.sendStatus(403)
  next()
})
noticeRoutes.post('/list', (req, res) => {
  res.json({ students: roster, notices: history.all().map(row => ({
    ...unpack(row), studentIds: JSON.parse(row.studentIds),
  })) })
})
noticeRoutes.post('/accounts', (req, res) => {
  res.json({ parents, demoMode })
})
noticeRoutes.post('/publish', (req, res) => {
  try {
    const { status, ...result } = publish(req.body || {})
    res.status(status).json(result)
  } catch {
    res.status(500).json({ message: '未能发布，请检查连接后重试。' })
  }
})
