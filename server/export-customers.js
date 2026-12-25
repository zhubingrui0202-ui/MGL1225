import { createHash } from 'node:crypto'
import ExcelJS from 'exceljs'

export function prepareCustomerExport(db, matches, revision) {
  // 当前只有 admin 默认可导出。老板要单独获得导出授权，仍只限本人有权管理的家庭。
  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_export_owners (username TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS customer_exports (
      id INTEGER PRIMARY KEY, exported_by TEXT NOT NULL, exported_at TEXT NOT NULL,
      family_count INTEGER NOT NULL, child_count INTEGER NOT NULL, family_ids TEXT NOT NULL
    );
  `)
  const authorizedOwner = db.prepare('SELECT 1 FROM customer_export_owners WHERE username = ?')
  const roster = db.prepare(`SELECT f.id, ${revision} AS revision,
    (SELECT count(*) FROM students WHERE family_id = f.id) AS childCount
    ${matches} ORDER BY f.id DESC`)
  const families = db.prepare(`SELECT f.id, f.campus, f.source, f.owner, f.needs_review AS needsReview
    ${matches} ORDER BY f.id DESC`)
  const guardians = db.prepare('SELECT name, relationship, phone, wechat FROM guardians WHERE family_id = ? ORDER BY id')
  const children = db.prepare(`SELECT name, nickname, membership, age, gender, registered_on AS registeredOn
    FROM students WHERE family_id = ? ORDER BY id`)
  const record = db.prepare(`INSERT INTO customer_exports
    (exported_by, exported_at, family_count, child_count, family_ids) VALUES (?, datetime('now'), ?, ?, ?)`)

  function summary(params) {
    if (params.pending || params.deleted) return null
    if (params.username !== 'admin' && !authorizedOwner.get(params.username)) return null
    const members = roster.all(params)
    // 即使户数相同，换了一户、修改了资料或改变了筛选条件也要重新确认。
    const version = createHash('sha256').update(JSON.stringify([params, members])).digest('base64url')
    const childCount = members.reduce((sum, row) => sum + row.childCount, 0)
    return { familyCount: members.length, childCount, version }
  }

  async function generate(params, body, isCurrent) {
    const scope = summary(params)
    if (!scope) return { status: 403, message: '当前账号无权导出客户资料。' }
    const changed = { status: 409, message: '名单、资料或权限有变化，请刷新后重新确认导出范围。' }
    if (!scope.familyCount || body.version !== scope.version) return changed

    // 分别读取家长和孩子，避免两位家长和两个孩子交叉生成四行。
    const rows = families.all(params).map(family => ({
      ...family,
      guardians: guardians.all(family.id),
      children: children.all(family.id),
    }))
    const file = await createWorkbook(rows, body.isDemo)
    if (!isCurrent() || summary(params)?.version !== scope.version) return changed
    // 只记录经办人、时间、范围和数量，不把联系方式或搜索文字写进操作记录。
    record.run(params.username, scope.familyCount, scope.childCount, JSON.stringify(rows.map(row => row.id)))
    const now = new Date()
    const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
      .map(value => String(value).padStart(2, '0')).join('')
    const filename = (body.isDemo ? '示例-' : '') + '客户资料-' + stamp + '.xlsx'
    return { status: 200, file, filename }
  }
  return { summary, generate }
}

function createWorkbook(families, isDemo) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet(isDemo ? '示例客户资料' : '客户资料', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1, showGridLines: false }],
  })
  const parentCount = families.reduce((max, family) => Math.max(max, family.guardians.length), 1)
  const columns = [['孩子姓名', 16], ['小名', 14], ['会员身份', 14]]
  for (let i = 1; i <= parentCount; i++) {
    const parent = '家长' + i
    columns.push([parent + '姓名', 16], [parent + '手机号', 19], [parent + '微信号', 26], [parent + '关系', 15])
  }
  columns.push(['归属校区', 18], ['负责人', 14], ['客户来源', 18],
    ['年龄', 10], ['性别', 10], ['登记日期', 16], ['待核对', 12], ['家庭编号', 14])
  sheet.columns = columns.map(([header, width]) => ({ header, width }))
  const header = sheet.getRow(1)
  header.height = 29
  header.font = { name: 'Microsoft YaHei', size: 11, bold: true, color: { argb: 'FFFFFFFF' } }
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF164882' } }
  header.alignment = { vertical: 'middle', indent: 1 }

  families.forEach((family, index) => {
    const contacts = []
    for (let i = 0; i < parentCount; i++) {
      const person = family.guardians[i]
      contacts.push(person?.name, person?.phone, person?.wechat, person?.relationship)
    }
    // 旧档案可能还没有登记孩子，保留这一户，孩子相关列留空。
    for (const child of family.children.length ? family.children : [{}]) {
      const row = sheet.addRow([child.name, child.nickname, child.membership, ...contacts,
        family.campus, family.owner, family.source, child.age, child.gender,
        child.registeredOn, family.needsReview ? '是' : '否', family.id])
      row.font = { name: 'Microsoft YaHei', size: 10, color: { argb: 'FF213E60' } }
      row.alignment = { vertical: 'middle', wrapText: true, indent: 1 }
      if (index % 2) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF7FF' } }
      // 姓名、手机、微信等始终按文字写入，保留前导零，也不把开头像公式的资料当作公式。
      row.eachCell(cell => {
        if (typeof cell.value === 'string') cell.numFmt = '@'
      })
    }
  })
  sheet.autoFilter = { from: 'A1', to: { row: sheet.rowCount, column: columns.length } }
  return workbook.xlsx.writeBuffer()
}
