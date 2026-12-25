import { appendMembers, findConflicts, readFamily } from './create-family.js'

// 试用版只有管理员可以编辑，另外还要核对这户的访问范围。
export function canEditFamily(username) {
  return username === 'admin'
}

const stale = { status: 409, code: 'stale', message: '这户资料已更新。为避免覆盖，请先查看最新资料再修改。' }

// 原有成员按编号一一对应，只能在末尾补登记无编号的新成员。
function sameMembers(people, originals) {
  return Array.isArray(people) && people.length >= originals.length && people.every((person, i) =>
    person && typeof person === 'object' && !Array.isArray(person) && person.id === originals[i]?.id)
}

// 时间轴只用固定的栏目名称描述变动，不复制填写的内容。
function changedFields(before, after, labels) {
  const fields = Object.keys(labels).filter(key => before[key] !== after[key])
  return [...new Set(fields.map(key => labels[key]))].join('、')
}

function save(db, username, body, previous) {
  if (!previous) return { status: 404, message: '当前无法编辑这户家庭，请返回列表重新选择。' }
  const { id, requestId } = body
  const priorSave = db.prepare(`SELECT 1 FROM family_edits
    WHERE family_id = ? AND request_id = ? AND edited_by = ?`).get(id, requestId, username)
  if (priorSave) return { status: 200, id, needsReview: previous.needsReview }
  if (body.revision !== previous.revision) return stale
  if (!sameMembers(body.guardians, previous.guardians) || !sameMembers(body.children, previous.children)) {
    return { status: 400, message: '原有家长或孩子与这户档案不符，请重新打开家庭详情。' }
  }
  // 表单只收到遮挡后的联系方式。没有填写新值时，直接沿用本户原值。
  previous.guardians = db.prepare(`SELECT id, name, phone, wechat, relationship FROM guardians
    WHERE family_id = ? ORDER BY id`).all(id)
  const guardians = body.guardians.map((person, i) => ({ ...previous.guardians[i], ...person }))
  const children = body.children.map((person, i) => ({ ...previous.children[i], ...person }))
  for (const [i, child] of children.entries()) {
    const membership = previous.children[i]?.membership ?? '散客'
    if (child.membership !== undefined && child.membership !== membership) {
      return { status: 400, message: '请到会员中心办理会员身份变更。' }
    }
    child.membership = membership
  }
  const family = readFamily({ ...previous, ...body, guardians, children })
  const reasons = findConflicts(db, username, family, previous)
  if (previous.guardians.some((person, i) => person.phone && person.phone !== family.guardians[i].phone)) {
    reasons.push('原手机号有变动')
  }
  if (reasons.length && body.confirmReview !== true) {
    return { status: 409, code: 'review', message: reasons.join('、') + '，请核对。继续保存会将这户标为待核对。' }
  }

  const changes = []
  const needsReview = reasons.length ? 1 : previous.needsReview
  const household = changedFields(previous, family, { campus: '归属校区', source: '客户来源', owner: '负责人' })
  if (household) changes.push('更新了' + household)
  if (family.notes !== previous.notes) changes.push('更新了家庭信息')
  const updateGuardian = db.prepare(`UPDATE guardians SET name = ?, phone = ?, wechat = ?, relationship = ?
    WHERE family_id = ? AND id = ?`)
  const updateChild = db.prepare(`UPDATE students SET name = ?, nickname = ?, age = ?, gender = ?
    WHERE family_id = ? AND id = ?`)
  for (const [i, before] of previous.guardians.entries()) {
    const person = family.guardians[i]
    const fields = changedFields(before, person, {
      name: '姓名', phone: '联系方式', wechat: '联系方式', relationship: '与孩子的关系',
    })
    if (!fields) continue
    updateGuardian.run(person.name, person.phone, person.wechat, person.relationship, id, before.id)
    const who = family.guardians.length > 1 ? '第 ' + (i + 1) + ' 位家长' : '家长'
    changes.push('更新了' + who + '的' + fields)
  }
  for (const [i, before] of previous.children.entries()) {
    const child = family.children[i]
    const fields = changedFields(before, child, { name: '姓名', nickname: '小名', age: '年龄', gender: '性别' })
    if (!fields) continue
    updateChild.run(child.name, child.nickname, child.age, child.gender, id, before.id)
    const who = family.children.length > 1 ? '第 ' + (i + 1) + ' 个孩子' : '孩子'
    changes.push('更新了' + who + '的' + fields)
  }
  const newGuardians = family.guardians.slice(previous.guardians.length)
  const newChildren = family.children.slice(previous.children.length)
  if (newGuardians.length) changes.push('补登记家长 ' + newGuardians.length + ' 位')
  if (newChildren.length) changes.push('补登记孩子 ' + newChildren.length + ' 位')
  appendMembers(db, id, newGuardians, newChildren)

  if (!changes.length) return { status: 200, id, needsReview, unchanged: true }
  if (reasons.length) changes.push('标为待核对（' + reasons.join('、') + '）')
  // 只保留触发核对的原因，不复制号码或姓名。普通编辑不能抹掉之前的提醒。
  const previousReasons = previous.reviewReasons ? previous.reviewReasons.split('、') : []
  const reviewReasons = [...new Set([...previousReasons, ...reasons])].join('、')
  db.prepare(`UPDATE families SET campus = ?, source = ?, owner = ?, notes = ?,
    needs_review = ?, review_reasons = ? WHERE id = ?`)
    .run(family.campus, family.source, family.owner, family.notes, needsReview, reviewReasons, id)
  // 记录经办人和修改范围，不把手机号、微信号或备注复制到时间轴。
  db.prepare(`INSERT INTO family_edits (family_id, revision, request_id, edited_by, edited_at, summary)
    VALUES (?, ?, ?, ?, datetime('now'), ?)`).run(id, previous.revision + 1, requestId, username, changes.join('。'))
  return { status: 200, id, needsReview }
}

export function updateFamily(db, username, body, detail) {
  if (!canEditFamily(username)) return { status: 403, message: '当前账号没有编辑权限。' }
  if (typeof body.requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.requestId)) {
    return { status: 400, message: '请重新打开编辑页面。' }
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = save(db, username, body, detail(username, body.id))
    db.exec(result.status === 200 ? 'COMMIT' : 'ROLLBACK')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    if (error.field) return { status: 400, field: error.field, message: error.message }
    throw error
  }
}
