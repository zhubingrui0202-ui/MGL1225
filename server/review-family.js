export function canReviewFamily(username) {
  return username === 'admin'
}

export function prepareFamilyReview(db, maskReviewNote) {
  // 同名或同号只供对照。只查当前账号可见、未删除的其他家庭，号码沿用详情的遮挡规则。
  const matches = db.prepare(`WITH hits AS (
    SELECT b.family_id, '家长手机号重复' AS reason FROM guardians a JOIN guardians b ON a.phone = b.phone
      WHERE a.family_id = $id AND a.phone != ''
    UNION
    SELECT b.family_id, '家长重名' FROM guardians a JOIN guardians b ON a.name = b.name
      WHERE a.family_id = $id
    UNION
    SELECT b.family_id, '孩子重名' FROM students a JOIN students b ON a.name = b.name
      WHERE a.family_id = $id
  )
  SELECT f.id, f.campus, group_concat(h.reason, '、') AS reasons
    FROM hits h JOIN families f ON f.id = h.family_id JOIN family_access a ON a.family_id = f.id
    WHERE a.username = $username AND f.deleted_at IS NULL AND f.id != $id GROUP BY f.id ORDER BY f.id DESC`)

  function info(username, family, guardians, children) {
    if (!canReviewFamily(username)) return {}
    const related = family.needsReview ? matches.all({ id: family.id, username }) : []
    return {
      canReview: Boolean(family.needsReview),
      relatedFamilies: related.map(({ id, campus, reasons }) => ({
        campus, reasons,
        guardians: guardians.all(id).map(({ name, phone }) => ({ name, phone })),
        children: children.all(id).map(child => child.name),
      })),
    }
  }

  const pending = db.prepare(`SELECT f.review_reasons AS reasons,
    COALESCE((SELECT MAX(revision) FROM family_edits WHERE family_id = f.id), 0) AS revision
    FROM families f JOIN family_access a ON f.id = a.family_id
    WHERE f.id = ? AND a.username = ? AND f.deleted_at IS NULL AND f.needs_review = 1`)
  const clear = db.prepare("UPDATE families SET needs_review = 0, review_reasons = '' WHERE id = ?")
  const record = db.prepare(`INSERT INTO family_edits
    (family_id, revision, request_id, edited_by, edited_at, summary, review_note)
    VALUES (?, ?, ?, ?, datetime('now'), ?, ?)`)

  function confirm(username, body) {
    if (!canReviewFamily(username)) return { status: 403, message: '只有管理员能确认核对结果。' }
    if (body.confirmed !== true || !Number.isSafeInteger(body.revision) || body.revision < 0) {
      return { status: 400, message: '请先核对这户家庭的资料。' }
    }
    const note = body.note ?? ''
    if (typeof note !== 'string' || note.length > 200) {
      return { status: 400, message: '核对备注最多填写 200 个字。' }
    }

    // 核对、编辑、删除共用同一份修改记录，旧窗口不能取消后来产生的新提醒。
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = pending.get(body.id, username)
      if (!row || row.revision !== body.revision) {
        db.exec('ROLLBACK')
        return { status: 409, message: '资料、核对状态或权限已变化，请重新查看这户家庭。' }
      }
      const next = row.revision + 1
      clear.run(body.id)
      record.run(body.id, next, 'review:' + next, username,
        row.reasons ? '资料已核对（' + row.reasons + '）' : '资料已核对', maskReviewNote(body.id, note.trim()))
      db.exec('COMMIT')
      return { status: 200, id: body.id }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return { info, confirm }
}
