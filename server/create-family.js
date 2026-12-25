// 保留旧名单，在原表上补齐新增家庭所需的资料。
export function ensureFamilyFields(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS family_edits (
    family_id INTEGER NOT NULL REFERENCES families(id), revision INTEGER NOT NULL,
    request_id TEXT NOT NULL, edited_by TEXT NOT NULL, edited_at TEXT NOT NULL, summary TEXT NOT NULL,
    review_note TEXT, PRIMARY KEY (family_id, revision), UNIQUE (family_id, request_id)
  )`)
  const fields = {
    family_edits: { review_note: 'TEXT' },
    families: {
      notes: "TEXT NOT NULL DEFAULT ''", created_by: 'TEXT', created_at: 'TEXT',
      request_id: 'TEXT', needs_review: 'INTEGER NOT NULL DEFAULT 0', deleted_at: 'TEXT',
      review_reasons: "TEXT NOT NULL DEFAULT ''", created_summary: "TEXT NOT NULL DEFAULT ''",
    },
    guardians: { wechat: "TEXT NOT NULL DEFAULT ''", relationship: "TEXT NOT NULL DEFAULT ''" },
    students: { age: 'INTEGER', gender: "TEXT NOT NULL DEFAULT ''", registered_on: 'TEXT' },
  }
  for (const [table, columns] of Object.entries(fields)) {
    const existing = db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name)
    for (const [column, type] of Object.entries(columns)) {
      if (!existing.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
    }
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS family_request ON families(created_by, request_id)')
}

// 当前试用版只有本地管理员具备建档权限，填写负责人不会授予查看权。
export function canCreateFamily(username) {
  return username === 'admin'
}

function invalid(field, message) {
  throw Object.assign(new Error(message), { field })
}

function text(value, field, label, limit = 60) {
  if (value == null) return ''
  if (typeof value !== 'string') invalid(field, '请检查' + label)
  const result = value.normalize('NFKC').trim()
  if (result.length > limit) invalid(field, label + '最多填写 ' + limit + ' 个字')
  return result
}

export function readFamily(body) {
  if (!Array.isArray(body?.guardians) || !body.guardians.length) invalid('guardian-0-name', '请至少登记一位家长')
  if (!Array.isArray(body.children) || !body.children.length) invalid('child-0-name', '请至少登记一个孩子')
  const guardians = body.guardians.map((person, i) => {
    const prefix = 'guardian-' + i + '-'
    const name = text(person?.name, prefix + 'name', '家长姓名', 40)
    if (!name) invalid(prefix + 'name', '请填写第 ' + (i + 1) + ' 位家长的姓名')
    const phone = text(person.phone, prefix + 'phone', '手机号', 24).replace(/[\s-]/g, '').replace(/^\+86/, '')
    if (!phone && i === 0) invalid(prefix + 'phone', '请填写第一位家长的手机号')
    if (phone && !/^1\d{10}$/.test(phone)) invalid(prefix + 'phone', '请填写 11 位手机号，号码应以 1 开头')
    return {
      name, phone,
      wechat: text(person.wechat, prefix + 'wechat', '微信号', 60),
      relationship: text(person.relationship, prefix + 'relationship', '与孩子关系', 20),
    }
  })
  const children = body.children.map((person, i) => {
    const prefix = 'child-' + i + '-'
    const name = text(person?.name, prefix + 'name', '孩子姓名', 40)
    if (!name) invalid(prefix + 'name', '请填写第 ' + (i + 1) + ' 个孩子的姓名')
    const age = typeof person.age === 'number' ? String(person.age) : text(person.age, prefix + 'age', '年龄')
    if (age && (!/^\d{1,3}$/.test(age) || Number(age) > 120)) invalid(prefix + 'age', '请填写周岁整数，暂时不知道可以留空')
    const gender = person.gender ?? ''
    const membership = person.membership ?? '散客'
    if (!['', '男', '女'].includes(gender)) invalid(prefix + 'gender', '请检查孩子的性别')
    if (!['散客', '蓝会员', '共创人', 'SVIP'].includes(membership)) invalid(prefix + 'membership', '请检查孩子的会员身份')
    const nickname = text(person.nickname, prefix + 'nickname', '小名', 40)
    return { name, nickname, age: age === '' ? null : Number(age), gender, membership }
  })
  return {
    guardians, children,
    campus: text(body.campus, 'campus', '归属校区'),
    owner: text(body.owner, 'owner', '负责人'),
    source: text(body.source, 'source', '客户来源'),
    notes: text(body.notes, 'notes', '内部备注', 500),
  }
}

// 查重和查名单使用同一范围，不透露其他校区未授权家庭的信息。
export function findConflicts(db, username, family, previous) {
  const active = `SELECT 1 FROM family_access a JOIN families f ON a.family_id = f.id AND f.deleted_at IS NULL`
  const byPhone = db.prepare(`${active} JOIN guardians g ON a.family_id = g.family_id
    WHERE a.username = ? AND g.phone = ? AND a.family_id <> ? LIMIT 1`)
  const byGuardian = db.prepare(`${active} JOIN guardians g ON a.family_id = g.family_id
    WHERE a.username = ? AND g.name = ? AND a.family_id <> ? LIMIT 1`)
  const byChild = db.prepare(`${active} JOIN students s ON a.family_id = s.family_id
    WHERE a.username = ? AND s.name = ? AND a.family_id <> ? LIMIT 1`)
  // 编辑时按原成员顺序比对。只检查新填或变动的值，避免这户自己的旧资料反复触发提醒。
  function repeated(group, key, query) {
    const counts = new Map()
    for (const person of family[group]) counts.set(person[key], (counts.get(person[key]) || 0) + 1)
    return family[group].some((person, i) => {
      const value = person[key]
      if (!value || value === previous?.[group][i]?.[key]) return false
      return counts.get(value) > 1 || query.get(username, value, previous?.id ?? -1)
    })
  }
  const reasons = []
  if (repeated('guardians', 'phone', byPhone)) reasons.push('家长手机号重复')
  if (repeated('guardians', 'name', byGuardian)) reasons.push('家长重名')
  if (repeated('children', 'name', byChild)) reasons.push('孩子重名')
  return reasons
}

export function appendMembers(db, id, guardians, children) {
  const addGuardian = db.prepare('INSERT INTO guardians(family_id, name, phone, wechat, relationship) VALUES (?, ?, ?, ?, ?)')
  const addChild = db.prepare(`INSERT INTO students(family_id, name, nickname, age, gender, membership, registered_on)
    VALUES (?, ?, ?, ?, ?, ?, date('now', 'localtime'))`)
  for (const person of guardians) {
    addGuardian.run(id, person.name, person.phone, person.wechat, person.relationship)
  }
  for (const child of children) {
    addChild.run(id, child.name, child.nickname, child.age, child.gender, child.membership)
  }
}

export function createFamily(db, username, body) {
  if (!canCreateFamily(username)) return { status: 403, message: '当前账号没有新增家庭的权限' }
  const requestId = body?.requestId
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)) {
    return { status: 400, message: '这次保存缺少登记编号，请重新打开表单' }
  }
  let family
  try {
    family = readFamily(body)
  } catch (error) {
    if (!error.field) throw error
    return { status: 400, message: error.message, field: error.field }
  }

  // 一次提交只建一户。即使网络中断后重试，也不会留下半户或重复登记。
  db.exec('BEGIN IMMEDIATE')
  try {
    const previous = db.prepare('SELECT id, needs_review AS needsReview FROM families WHERE created_by = ? AND request_id = ?')
      .get(username, requestId)
    if (previous) {
      db.exec('COMMIT')
      return { status: 200, ...previous }
    }
    const reasons = findConflicts(db, username, family)
    if (reasons.length && body.confirmReview !== true) {
      db.exec('ROLLBACK')
      return { status: 409, message: reasons.join('、') + '，请先核对资料。' }
    }
    const needsReview = reasons.length ? 1 : 0
    // 只记建档当时的人数和核对提示，日后补登记、核对完成也不会改写这段历史。
    const summary = '登记了 ' + family.guardians.length + ' 位家长、' + family.children.length + ' 个孩子' +
      (needsReview ? '。标为待核对（' + reasons.join('、') + '）' : '')
    const { lastInsertRowid: id } = db.prepare(`INSERT INTO families
      (campus, source, owner, notes, created_by, created_at, request_id, needs_review, review_reasons, created_summary)
      VALUES (?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, ?)`)
      .run(family.campus, family.source, family.owner, family.notes, username, requestId, needsReview, reasons.join('、'), summary)
    db.prepare('INSERT INTO family_access(username, family_id) VALUES (?, ?)').run(username, id)
    appendMembers(db, id, family.guardians, family.children)
    db.exec('COMMIT')
    return { status: 201, id, needsReview }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
