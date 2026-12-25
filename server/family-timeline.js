// 仅在家庭详情已核实账号和家庭权限后读取。建档和后续操作沿用原记录，不再另写一份。
export function prepareFamilyTimeline(db) {
  const history = db.prepare(`
    WITH events AS (
      SELECT 0 AS revision, 'created' AS kind, created_at AS occurred, created_by AS actor,
        created_summary AS summary, NULL AS review_note
      FROM families WHERE id = $id AND datetime(created_at) IS NOT NULL
      UNION ALL
      SELECT revision, CASE
        WHEN review_note IS NOT NULL THEN 'reviewed'
        WHEN summary = '删除家庭' THEN 'deleted'
        WHEN summary = '恢复家庭' THEN 'restored'
        ELSE 'edited' END, edited_at, edited_by, summary, review_note
      FROM family_edits WHERE family_id = $id
    )
    SELECT kind, summary, strftime('%Y-%m-%d %H:%M:%S', occurred, 'localtime') AS time,
      CASE WHEN $admin THEN revision END AS revision,
      CASE WHEN $admin THEN actor END AS username,
      CASE WHEN $admin THEN review_note END AS note
    FROM events WHERE $admin OR kind NOT IN ('deleted', 'restored')
    ORDER BY datetime(occurred) DESC, events.revision DESC`)
  const accounts = db.prepare(`SELECT DISTINCT wechat FROM guardians
    WHERE family_id = ? AND wechat <> '' ORDER BY length(wechat) DESC`)

  // 保存时就遮住当前联系方式，避免换号后在旧备注里重新露出。读取时也照顾以前的备注。
  function maskReviewNote(id, note) {
    return note ? maskNote(note, accounts.all(id)) : ''
  }

  function readTimeline(id, isAdmin) {
    const rows = history.all({ id, admin: Number(isAdmin) })
    let wechats
    let lastEdit = null
    let lastReview = null
    const timeline = rows.map(row => {
      const { kind, time, username, revision, summary } = row
      const event = { kind, time, summary: describe(kind, summary) }
      if (!isAdmin) return event

      event.username = username
      if (row.note) {
        wechats ??= accounts.all(id)
        event.note = maskNote(row.note, wechats)
      }
      // 保留原详情页使用的最近修改和最近核对字段，共用同一批记录。
      if (kind !== 'created') {
        const edit = { revision, username, summary, time: time?.slice(0, 16) }
        if (!lastEdit || revision > lastEdit.revision) lastEdit = edit
        if (kind === 'reviewed' && (!lastReview || revision > lastReview.revision)) {
          lastReview = { ...edit, note: event.note || '' }
        }
      }
      return event
    })
    return isAdmin ? { timeline, lastEdit, lastReview } : { timeline }
  }
  return { readTimeline, maskReviewNote }
}

function describe(kind, summary) {
  if (kind === 'deleted' || kind === 'restored') return ''
  if (kind === 'reviewed') {
    const reasons = summary.match(/^资料已核对（(.+)）$/)
    return reasons ? '核对原因　' + reasons[1] : ''
  }
  // 早期记录只保存了变动类别，按原来的粒度显示。
  return summary.replaceAll('家庭标签', '家庭信息')
}

function maskNote(note, wechats) {
  let text = note.replace(/1(?:[\s-]*\d){10}/g, '******')
  for (const { wechat } of wechats) text = text.replaceAll(wechat, '******')
  return text.replace(/(微信(?:号|ID)?|wechat|wx)([\s:：=]*)[a-z][\w-]{5,}/gi, '$1$2******')
}
