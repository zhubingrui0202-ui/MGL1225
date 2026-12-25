export async function submitAccount(action, fields = {}) {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })

  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.message || '操作未成功，请稍后再试')
  }

  // 返回所在端的入口，由服务端检查登录状态后打开对应页面。
  window.location.replace('./')
}
