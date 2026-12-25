export const noticeTypes = {
  meeting: '集合通知',
  change: '改期通知',
  cancel: '取消通知',
  custom: '自定义通知',
}

export function hasSchedule(kind) {
  return kind === 'meeting' || kind === 'change'
}

function validTime(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false
  const date = new Date(value + ':00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value
}

// 只保留当前模板要发给家长的内容，换成取消通知后不会夹带原来的集合时间。
export function readNotice(input) {
  const text = key => typeof input?.[key] === 'string' ? input[key].trim() : ''
  const project = text('project').normalize('NFKC')
  const kind = text('kind')
  const period = input?.period
  const title = kind === 'custom' ? text('title') : noticeTypes[kind]
  const body = text('body')
  if (!project || project.length > 100 || /[\r\n]/.test(project)) return { error: '请填写项目名称，最多 100 个字。' }
  if (!Number.isInteger(period) || period < 1 || period > 99999) return { error: '请填写第几期，范围是 1 至 99999。' }
  if (!Object.hasOwn(noticeTypes, kind)) return { error: '请选择通知类型。' }
  if (!title || title.length > 80 || /[\r\n]/.test(title)) return { error: '请填写通知标题，最多 80 个字。' }
  if (body.length > 2000) return { error: '通知内容最多填写 2000 个字。' }
  const notice = { project, period, kind, title, body }
  if (hasSchedule(kind)) {
    const start = text('start')
    const end = text('end')
    const place = text('place')
    const items = text('items')
    if (!validTime(start) || !validTime(end)) return { error: '请填写完整的活动开始和结束时间。' }
    if (end <= start) return { error: '结束时间要晚于开始时间。' }
    if (!place || place.length > 200) return { error: '请填写集合地点，最多 200 个字。' }
    if (items.length > 500) return { error: '携带物品最多填写 500 个字。' }
    Object.assign(notice, { start, end, place, items })
  } else if (!body) {
    return { error: kind === 'cancel' ? '请填写取消说明或后续安排。' : '请填写通知正文。' }
  }
  return { notice }
}

export function activityTime({ start, end }) {
  const until = end.slice(0, 10) === start.slice(0, 10) ? end.slice(11) : end.replace('T', ' ')
  return start.replace('T', ' ') + ' 至 ' + until
}

export async function requestNotices(action, inputs, signal) {
  const response = await fetch('/api/notices/' + action, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(inputs),
  })
  if (response.status === 401 || response.status === 403) window.location.replace('./')
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    throw new Error(result?.message || '未能处理，请刷新后重试。')
  }
  return result
}
