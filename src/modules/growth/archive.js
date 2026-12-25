export const maxArchiveBytes = 20 * 1024 * 1024
export const maxActivityBytes = 100 * 1024 * 1024
export const maxVoiceBytes = 5 * 1024 * 1024
export const maxObservationLength = 1000
export const maxReportProgress = 2000
export const maxReportMessage = 1000
export const coverFrame = { x: 47, y: 246, width: 501.28, height: 402 }

export function coverTitle(name) {
  const title = Array.from(name + '的成长报告')
  const mid = Math.ceil(title.length / 2)
  const lines = title.length > 20 ? [title.slice(0, mid), title.slice(mid)] : [title]
  const size = Math.min(lines.length > 1 ? 24 : 46, 490 / lines[0].length / 1.06)
  return lines.map((line, i) => ({ value: line.join(''), y: lines.length === 1 ? 171 : 147 + i * 30, size }))
}

// 预览与 PDF 共用同一幅拱窗、裁切范围和文件名。位置按剩余可移动距离的比例保存。
export function coverArch(border = 0) {
  const x = coverFrame.x - border
  const y = coverFrame.y - border
  const w = coverFrame.width + 2 * border
  const r = 121 + border
  const bottom = coverFrame.y + coverFrame.height + border
  return [
    'M', x, bottom, 'V', y + r,
    'C', x, y + r * .447715, x + w * .223858, y, x + w / 2, y,
    'C', x + w * .776142, y, x + w, y + r * .447715, x + w, y + r,
    'V', bottom, 'Z',
  ].join(' ')
}

export function coverCrop(width, height, { x, y, zoom }) {
  const scale = Math.max(coverFrame.width / width, coverFrame.height / height) * zoom
  const w = Math.max(1, Math.round(coverFrame.width / scale))
  const h = Math.max(1, Math.round(coverFrame.height / scale))
  return { width: w, height: h, left: Math.round((width - w) * x), top: Math.round((height - h) * y) }
}

export function reportFilename({ name, startDate, endDate }) {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_') + '的成长报告_' + startDate + '_' + endDate + '.pdf'
}

export function activityPhotoUrl({ id, studentId, isDemo }, activityId, fileId) {
  return '/api/growth/media/' + [id, studentId, activityId, fileId].join('/') + '?demo=' + Number(isDemo)
}

export const archiveFormats = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.wps,.et,.dps,.jpg,.jpeg,.png,.webp,.txt'

export function checkArchiveFile(name, size) {
  if (typeof name !== 'string' || !name.trim() || name.length > 180 || /[\\/<>:"|?*\u0000-\u001f\u007f]/u.test(name)) {
    return '请简化文件名，去掉特殊符号后重试。'
  }
  if (!archiveFormats.split(',').some(ext => name.toLowerCase().endsWith(ext))) {
    return '请选 PDF、Word、Excel、PPT、WPS、图片或 TXT 文本文件。'
  }
  if (!size) return '文件是空的，请重新选择。'
  if (size > maxArchiveBytes) return '单个文件不能超过 20 MB，请减小文件后重试。'
  return ''
}

// 从两处打开档案时都只发送编号，不把姓名、搜索内容或文件地址留在网址里。
export async function requestArchive(action, params, signal, file) {
  const response = await fetch('/api/growth/' + action, {
    method: file ? 'PUT' : 'POST',
    headers: file instanceof FormData ? {} : file
      ? { 'Content-Type': 'application/octet-stream', 'X-Archive': encodeURIComponent(JSON.stringify(params)) }
      : { 'Content-Type': 'application/json' },
    body: file || JSON.stringify(params),
    signal: AbortSignal.any && AbortSignal.timeout
      ? AbortSignal.any([signal, AbortSignal.timeout(file ? 90000 : 30000)]) : signal,
  })
  if (response.status === 401) window.location.replace('./')
  if (!response.ok) {
    const { message } = await response.json().catch(() => ({}))
    const error = new Error(message || '档案暂时不可用，请返回后重试。')
    error.status = response.status
    throw error
  }
  return action === 'file' || action === 'export-report' ? response.blob() : response.json()
}
