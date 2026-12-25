import { DatabaseSync } from 'node:sqlite'
import { ensureFamilyFields, canCreateFamily } from './create-family.js'
import { canEditFamily, updateFamily } from './update-family.js'
import { canReviewFamily, prepareFamilyReview } from './review-family.js'
import { prepareCustomerExport } from './export-customers.js'
import { prepareFamilyTimeline } from './family-timeline.js'
import { prepareGrowthArchive } from './growth-archive.js'

const pageSize = 8
const filterKeys = ['campus', 'source', 'owner']
const maskedPhone = `CASE WHEN length(phone) = 11 THEN substr(phone, 1, 3) || '****' || substr(phone, -4)
                          WHEN phone = '' THEN '' ELSE '****' END`
const revision = 'COALESCE((SELECT MAX(revision) FROM family_edits WHERE family_id = f.id), 0)'

export function canManageDeletion(username) {
  return username === 'admin'
}

// 列表按家庭授权。同名、同手机号都不能用来合并两户。
function prepareList(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS families (
      id INTEGER PRIMARY KEY, campus TEXT NOT NULL, source TEXT NOT NULL, owner TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS family_access (
      username TEXT NOT NULL, family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      PRIMARY KEY (username, family_id)
    );
    CREATE TABLE IF NOT EXISTS guardians (
      id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES families(id),
      name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES families(id),
      name TEXT NOT NULL, nickname TEXT NOT NULL DEFAULT '', membership TEXT NOT NULL DEFAULT '散客'
    );
    CREATE INDEX IF NOT EXISTS guardians_by_family ON guardians(family_id);
    CREATE INDEX IF NOT EXISTS students_by_family ON students(family_id);
  `)
  ensureFamilyFields(db)

  const scope = `FROM families f JOIN family_access a ON a.family_id = f.id`
  const reviewCount = db.prepare(`SELECT count(*) AS total ${scope}
    WHERE a.username = ? AND f.deleted_at IS NULL AND f.needs_review = 1`)
  const choices = db.prepare(`SELECT f.campus, f.source, f.owner ${scope}
    WHERE a.username = ? AND (f.deleted_at IS NOT NULL) = ? AND (? = 0 OR f.needs_review = 1)`)
  // 先选出满足所有条件的家庭，再分页读出一家人的资料，避免多名家长与孩子交叉重复。
  const matches = `${scope} WHERE a.username = $username
    AND (f.deleted_at IS NOT NULL) = $deleted
    AND ($pending = 0 OR f.needs_review = 1)
    AND ($campus = '' OR f.campus = $campus)
    AND ($source = '' OR f.source = $source)
    AND ($owner = '' OR f.owner = $owner)
    AND ($keyword = '' OR EXISTS (
      SELECT 1 FROM guardians WHERE family_id = f.id AND
        (instr(lower(name), lower($keyword)) OR ($phone != '' AND instr(phone, $phone)))
    ) OR EXISTS (
      SELECT 1 FROM students WHERE family_id = f.id AND
        (instr(lower(name), lower($keyword)) OR instr(lower(nickname), lower($keyword)))
    ))`
  const count = db.prepare(`SELECT count(*) AS total ${matches}`)
  const customerExport = prepareCustomerExport(db, matches, revision)
  const pageRows = db.prepare(`SELECT f.id, f.campus, f.source, f.owner, f.needs_review AS needsReview,
    CASE WHEN $pending THEN f.review_reasons END AS reviewReasons,
    strftime('%Y-%m-%d %H:%M', f.deleted_at, 'localtime') AS deletedAt,
    CASE WHEN f.deleted_at IS NOT NULL THEN ${revision} END AS revision,
    (SELECT json_group_array(json_object('name', name, 'phone', ${maskedPhone}) ORDER BY id)
      FROM guardians WHERE family_id = f.id) AS guardians,
    (SELECT json_group_array(json_object('name', name, 'nickname', nickname, 'membership', membership) ORDER BY id)
      FROM students WHERE family_id = f.id) AS children
    ${matches} ORDER BY f.deleted_at DESC, f.id DESC LIMIT $limit OFFSET $offset`)

  function search(params, requestedPage) {
    const options = {}
    const available = choices.all(params.username, params.deleted, params.pending)
    for (const key of filterKeys) {
      options[key] = [...new Set(available.map(row => row[key]).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'zh-CN'))
    }
    const exportSummary = customerExport.summary(params)
    const total = exportSummary?.familyCount ?? count.get(params).total
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)))
    const rows = pageRows.all({ ...params, limit: pageSize, offset: (page - 1) * pageSize })
    for (const row of rows) {
      row.guardians = JSON.parse(row.guardians)
      row.children = JSON.parse(row.children)
    }
    return { rows, options, total, page, pageSize, exportSummary, reviewCount: reviewCount.get(params.username).total }
  }
  return { search, exportCustomers: customerExport.generate }
}

function prepareDirectory(db) {
  const { search, exportCustomers } = prepareList(db)
  const { readTimeline, maskReviewNote } = prepareFamilyTimeline(db)
  const review = prepareFamilyReview(db, maskReviewNote)
  const family = db.prepare(`SELECT f.id, f.campus, f.source, f.owner, f.needs_review AS needsReview,
    f.review_reasons AS reviewReasons,
    CASE WHEN $private THEN ${revision} ELSE 0 END AS revision,
    strftime('%Y-%m-%d %H:%M', f.created_at, 'localtime') AS createdAt,
    CASE WHEN $private THEN f.created_by END AS createdBy,
    CASE WHEN $private THEN f.notes END AS notes
    FROM families f JOIN family_access a ON f.id = a.family_id
    WHERE a.username = $username AND f.id = $id AND f.deleted_at IS NULL`)
  const guardians = db.prepare(`SELECT id, name, relationship, ${maskedPhone} AS phone,
    CASE WHEN wechat = '' THEN '' ELSE '******' END AS wechat
    FROM guardians WHERE family_id = ? ORDER BY id`)
  const children = db.prepare(`SELECT id, name, nickname, age, gender, membership, registered_on AS registeredOn
    FROM students WHERE family_id = ? ORDER BY id`)

  function detail(username, id, includeTimeline = true) {
    const canSeePrivate = username === 'admin'
    const row = family.get({ username, id, private: Number(canSeePrivate) })
    if (!row) return null
    const canEdit = canEditFamily(username)
    return {
      ...row, canRevealContacts: canSeePrivate, canEdit, canDelete: canManageDeletion(username),
      ...review.info(username, row, guardians, children),
      ...(includeTimeline ? readTimeline(id, canSeePrivate) : {}),
      guardians: guardians.all(id), children: children.all(id),
    }
  }

  // 详情只带遮盖后的号码。管理员主动查看时再核对这一户和这一位家长。
  const readContact = db.prepare(`SELECT g.id, g.phone, g.wechat FROM guardians g
    JOIN family_access a ON a.family_id = g.family_id
    JOIN families f ON f.id = g.family_id
    WHERE a.username = ? AND g.family_id = ? AND g.id = ? AND f.deleted_at IS NULL`)
  function contact(username, id, guardianId) {
    if (username !== 'admin' || !Number.isSafeInteger(guardianId) || guardianId < 1) return null
    return readContact.get(username, id, guardianId) ?? null
  }

  // 只在整户上标记删除。与编辑共用版本号，旧窗口不能覆盖后来修改、删除或恢复的资料。
  const deletionState = db.prepare(`SELECT f.deleted_at IS NOT NULL AS deleted, ${revision} AS revision
    FROM families f JOIN family_access a ON a.family_id = f.id WHERE a.username = ? AND f.id = ?`)
  const changeStatus = db.prepare(`UPDATE families SET deleted_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?`)
  const recordStatus = db.prepare(`INSERT INTO family_edits (family_id, revision, request_id, edited_by, edited_at, summary)
    VALUES (?, ?, ?, ?, datetime('now'), ?)`)
  function setDeleted(username, body, deleted) {
    if (!canManageDeletion(username)) return { status: 403, message: '只有管理员可以删除或恢复家庭。' }
    if (body.confirmed !== true || !Number.isSafeInteger(body.revision) || typeof deleted !== 'boolean') {
      return { status: 400, message: '请重新核对这户家庭后再确认。' }
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      const state = deletionState.get(username, body.id)
      if (!state || Boolean(state.deleted) === deleted || body.revision !== state.revision) {
        db.exec('ROLLBACK')
        return { status: 409, message: '这户的资料、状态或查看权限已变化，请刷新列表后重新核对。' }
      }
      const next = state.revision + 1
      changeStatus.run(Number(deleted), body.id)
      recordStatus.run(body.id, next, 'status:' + next, username, deleted ? '删除家庭' : '恢复家庭')
      db.exec('COMMIT')
      return { status: 200, id: body.id }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return { search, exportCustomers, detail, contact, setDeleted, review: review.confirm, growth: prepareGrowthArchive(db),
    update: (username, body) => updateFamily(db, username, body, (user, id) => detail(user, id, false)) }
}

// 本地试用使用独立的内存库。示例不写入 crm.sqlite，也不混入正式查询结果。
function openDemoList() {
  const demo = new DatabaseSync(':memory:')
  const directory = prepareDirectory(demo)
  addExamples(demo)
  return directory
}

function addExamples(demo, showcase) {
  const family = demo.prepare(`INSERT INTO families (id, campus, source, owner, notes, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, 'admin', datetime(?, 'utc'))`)
  const grant = demo.prepare("INSERT INTO family_access (username, family_id) VALUES ('admin', ?)")
  const guardian = demo.prepare('INSERT INTO guardians (family_id, name, phone, relationship, wechat) VALUES (?, ?, ?, ?, ?)')
  const child = demo.prepare(`INSERT INTO students (family_id, name, nickname, membership, registered_on, age, gender)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
  const examples = [
    ...(showcase?.families || []),
    ['萧山校区', '门店咨询', '许老师',
      [['林晓雨', '2618', '妈妈', 'demo_parent_01'], ['周明远', '4829', '爸爸', 'demo_parent_02']],
      [['周子墨', '墨墨', '共创人', 10, '男'], ['周可心', '可可', '散客', 7, '女']], '周末方便参加活动，出发前请在微信确认集合地点。'],
    ['滨江校区', '朋友介绍', '陈老师', [['沈知夏', '7036']], [['方星宇', '小宇', '蓝会员']]],
    ['萧山校区', '微信咨询', '王老师', [['许清和', '3951']], [['许一诺', '诺诺', 'SVIP']]],
    ['萧山校区', '活动现场', '陈老师', [['陈书宁', '8053']], [['顾言', '言言', '散客']]],
    ['滨江校区', '门店咨询', '许老师', [['宋安然', '1579']], [['陆小满', '满满', '蓝会员']]],
    ['萧山校区', '朋友介绍', '王老师', [['叶文轩', '8902']], [['叶诗语', '小语', '共创人']]],
    ['滨江校区', '微信咨询', '陈老师', [['徐雨桐', '4310']], [['何以安', '安安', 'SVIP'], ['何以乐', '乐乐', '蓝会员']]],
    ['萧山校区', '活动现场', '许老师', [['方云舒', '5237']], [['方知远', '远远', '散客']]],
    ['滨江校区', '朋友介绍', '王老师', [['唐可欣', '6843']], [['唐沐阳', '小阳', '蓝会员']]],
    ['萧山校区', '门店咨询', '陈老师', [['孟映雪', '1704']], [['江星河', '星星', '散客']]],
    ['滨江校区', '活动现场', '王老师', [['梁青', '5326']], [['陆小满', '小鹿', '共创人']]],
    ['萧山校区', '微信咨询', '许老师', [['苏晨', '0947']], [['苏向阳', '阳阳', '蓝会员']]],
  ]
  examples.forEach(([campus, source, owner, parents, children, notes = ''], index) => {
    const id = examples.length - index
    const date = '2026-01-' + String(id).padStart(2, '0')
    family.run(id, campus, source, owner, notes, date + ' 10:30:00')
    grant.run(id)
    parents.forEach(([name, suffix, relation = '', wechat = '']) => guardian.run(id, name, '1000000' + suffix, relation, wechat))
    children.forEach(([name, nickname, membership, age = null, gender = '', trialId]) => {
      const { lastInsertRowid } = child.run(id, name, nickname, membership, date, age, gender)
      if (trialId) showcase.addStudent(trialId, { id, studentId: lastInsertRowid })
    })
  })
  // 示例中的两位陆小满来自不同家庭，只标记其中一户供核对。
  demo.prepare("UPDATE families SET needs_review = 1, review_reasons = '孩子重名' WHERE id = ?").run(2)
}

export function createCustomerDirectory(db, allowDemo, showcase) {
  const directory = prepareDirectory(db)
  if (showcase) addExamples(db, showcase)
  const hasData = db.prepare('SELECT 1 FROM families LIMIT 1')
  let demo

  function sourceFor(username) {
    if (allowDemo && username === 'admin' && !hasData.get()) {
      demo ??= openDemoList()
      return demo
    }
    return directory
  }

  // 导出与列表共用相同的搜索、筛选和家庭授权条件，页码只用于列表。
  function listParams(username, body) {
    // 旧页面仍带有已停用的筛选条件时，不能悄悄扩大名单或导出范围。
    if (body?.tag) return null
    const params = { username, deleted: Number(body?.deleted === true), pending: Number(body?.pending === true) }
    if (params.deleted && (params.pending || !canManageDeletion(username))) return null
    for (const key of ['keyword', ...filterKeys]) {
      const value = body?.[key] ?? ''
      if (typeof value !== 'string' || value.length > 80) return null
      params[key] = value.normalize('NFKC').trim()
    }
    const phone = params.keyword.replace(/[\s-]/g, '')
    params.phone = /^\d+$/.test(phone) ? phone : ''
    return params
  }

  function search(username, body) {
    const { page = 1 } = body ?? {}
    const params = listParams(username, body)
    if (!params || !Number.isSafeInteger(page) || page < 1) return null
    const source = sourceFor(username)
    const result = source.search(params, page)
    return { username, isDemo: source === demo, isShowcase: !!showcase, canCreate: canCreateFamily(username),
      canReview: canReviewFamily(username), canViewDeleted: canManageDeletion(username), ...result }
  }

  async function exportCustomers(username, body, isCurrent) {
    const params = listParams(username, body)
    if (!params || body?.confirmed !== true || body.deleted || body.pending) {
      return { status: 400, message: '请在客户列表核对导出范围后再试。' }
    }
    const source = sourceFor(username)
    const sameList = () => source === sourceFor(username) && body.isDemo === (source === demo)
    if (!sameList()) return { status: 409, message: '名单已切换，请刷新后重新确认。' }
    return source.exportCustomers(params, body, () => sameList() && isCurrent())
  }

  // 示例与正式家庭可能有相同的编号。旧页面不能凭示例编号打开刚登记的正式家庭。
  function forFamily(username, body) {
    if (!Number.isSafeInteger(body?.id) || body.id < 1) return null
    const source = sourceFor(username)
    return body.isDemo === (source === demo) ? source : null
  }

  const growth = {
    search(username, body) {
      const source = sourceFor(username)
      const result = source.growth.search(username, body ?? {})
      return result && { username, isDemo: source === demo, isShowcase: !!showcase, ...result }
    },
    detail: (username, body) => forFamily(username, body)?.growth.detail(username, body),
    file: (username, body) => forFamily(username, body)?.growth.file(username, body),
    media: (username, body) => forFamily(username, body)?.growth.media(username, body),
    report: (username, body) => forFamily(username, body)?.growth.report(username, body),
    saveReport: (username, body) => forFamily(username, body)?.growth.saveReport(username, body),
    observe: (username, body, files) => forFamily(username, body)?.growth.observe(username, body, files)
      ?? { status: 404, message: '当前档案不可用，请返回列表重新选择。' },
    record: (username, body, files) => forFamily(username, body)?.growth.record(username, body, files)
      ?? { status: 404, message: '当前档案不可用，请返回列表重新选择。' },
    upload: (username, body, content) => forFamily(username, body)?.growth.upload(username, body, content)
      ?? { status: 404, message: '名单已切换，请返回列表重新选择。' },
  }

  return {
    search, exportCustomers, growth,
    detail: (username, body) => forFamily(username, body)?.detail(username, body.id),
    contact: (username, body) => forFamily(username, body)?.contact(username, body.id, body.guardianId),
    update: (username, body) => forFamily(username, body)?.update(username, body)
      ?? { status: 404, message: '这户家庭已不可用，请返回列表重新选择。' },
    setDeleted: (username, body, deleted) => forFamily(username, body)?.setDeleted(username, body, deleted)
      ?? { status: 404, message: '这户家庭已不可用，请返回列表重新选择。' },
    review: (username, body) => forFamily(username, body)?.review(username, body)
      ?? { status: 404, message: '这户家庭已不可用，请返回列表重新选择。' },
  }
}
