export const albumLimit = 100 * 1024 * 1024
export const sizeHint = '每本相册的照片和视频合计不能超过 100 MB。'

export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

// 工作端和服务端按相同标准检查。家长和到场名单仍由服务端单独核实。
export function readAlbum(input, students) {
  const clean = key => typeof input?.[key] === 'string' ? input[key].replace(/[\u200B\uFEFF]/g, '').trim() : ''
  const project = clean('project').normalize('NFKC')
  const day = clean('day')
  const remark = clean('remark')
  const { period, role, studentId } = input || {}
  if (!students.some(s => s.studentId === studentId)) return { error: '请选择到场的孩子。' }
  if (!project || project.length > 100 || /[\r\n]/.test(project)) return { error: '请填写项目名称，最多 100 个字。' }
  if (!Number.isInteger(period) || period < 1 || period > 99999) return { error: '请填写期次，范围是 1 至 99999。' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day || day > today()) {
    return { error: '请填写正确的活动日期，不能晚于今天。' }
  }
  if (!['学员', '义工'].includes(role) || input.attended !== true) return { error: '请核实孩子的身份，确认本期实际到场。' }
  if (typeof input.remark !== 'string' || remark.length > 4000) return { error: '评语最多填写 4000 个字。' }
  return { album: { studentId, project, period, day, role, remark } }
}

export function missingContent(album, media) {
  if (!album.remark) return '请先填写给孩子的评语。'
  if (!media.some(file => file.mime.startsWith('image/'))) return '请至少添加一张本期的个人照片。'
  return ''
}

export function fileUrl(album, file, mode = '') {
  return '/api/albums/file/' + [album.studentId, album.id, album.version, file.id].join('/') + mode
}

export function counts(media) {
  const videos = media.filter(f => f.mime.startsWith('video/')).length
  return (media.length - videos) + ' 张照片' + (videos ? ' · ' + videos + ' 个视频' : '')
}

export async function requestAlbum(action, input, signal) {
  const upload = input instanceof FormData
  const response = await fetch('/api/albums/' + action, {
    method: upload ? 'PUT' : 'POST', signal,
    headers: upload ? undefined : { 'Content-Type': 'application/json' },
    body: upload ? input : JSON.stringify(input),
  })
  if (response.status === 401 || response.status === 403) window.location.replace('./')
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.message || '暂时无法读取相册，请重新加载。')
  return result
}
