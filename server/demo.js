import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { db, demoMode } from './auth.js'
import { mediaType } from './growth-activities.js'
import { readNotice } from '../src/modules/family-school/project-notices.js'

if (!demoMode) throw new Error('只允许在独立演示环境中载入示例。')

// 只在演示版中扩充原有的虚构名单。两个同名孩子所在的家庭不同。
export const families = [
  ['萧山校区', '门店咨询', '许老师',
    [['林知微', '0101', '妈妈', 'demo_mother'], ['顾明川', '0102', '爸爸', 'demo_father']],
    [['顾小满', '小满', '蓝会员', 9, '男', 'T01'], ['顾小禾', '小禾', '共创人', 7, '女', 'T02']]],
  ['萧山校区', '活动现场', '许老师', [['沈一帆', '0404', '爸爸', 'demo_river']],
    [['沈星河', '星河', 'SVIP', 10, '男', 'T04']]],
  ['滨江校区', '朋友介绍', '陈老师', [['顾青禾', '0303', '妈妈', 'demo_other']],
    [['顾小满', '小树', '散客', 8, '女', 'T03']]],
]

const students = new Map()
export function addStudent(trialId, target) {
  students.set(trialId, target)
  if (trialId === 'T01' || trialId === 'T04') {
    db.prepare("INSERT INTO family_access(username, family_id) VALUES ('work', ?)").run(target.id)
  }
}

function day(offset) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

const activities = [
  ['T01', '秋叶博物馆', 2, -33, '学员', '小满把拾到的叶子按形状分类，还发现了银杏叶边缘的小缺口。', ['ginkgo.webp']],
  ['T01', '我的阅读手记', 1, -2, '学员', '小满在笔记里写下了自己最喜欢的段落，准备下次读给大家听。', ['writing.webp'], false],
  ['T04', '湖畔自然笔记', 2, -18, '学员', '星河用放大镜观察叶脉，再把观察到的扇形纹路画进笔记本。', ['nature-study.png']],
  ['T02', '周末图书义卖', 1, -12, '义工', '小禾主动按主题整理绘本，还为一位小读者找到了他喜欢的动物故事。', ['book-fair.png']],
  ['T01', '小小书店店长', 3, -5, '学员', '小满主动帮读者找书，还耐心地介绍了自己最喜欢的绘本。',
    ['bookshop-cover.webp', 'shelving.webp', 'sharing.webp', 'reading.mp4']],
]

function addNotice(studentId, project, period, offset, place, items) {
  const date = day(offset)
  const { notice, error } = readNotice({
    kind: 'meeting', project, period, start: date + 'T09:30', end: date + 'T12:00', place, items,
    body: '请提前十分钟到集合点，找带队老师签到。',
  })
  if (error) throw new Error(error)
  db.prepare(`INSERT INTO trial_project_notices(project, period, content, student_ids, request_id)
    VALUES (?, ?, ?, ?, ?)`).run(project, period, JSON.stringify(notice), JSON.stringify([studentId]), randomUUID())
}

export async function prepareActivities(growth) {
  const album = db.prepare(`INSERT INTO trial_personal_albums
    (student_id, project, period, day, role, remark, attended, version, delivered, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, 'admin')`)
  const addFile = db.prepare('INSERT INTO trial_album_files(album_id, mime, content, thumbnail) VALUES (?, ?, ?, ?)')
  const event = db.prepare("INSERT INTO trial_album_events(album_id, version, action, operator) VALUES (?, ?, ?, 'admin')")

  for (const [trialId, project, period, offset, role, comment, files, delivered = true] of activities) {
    const date = day(offset)
    const buffers = await Promise.all(files.map(file => readFile(new URL('../src/assets/parent/' + file, import.meta.url))))
    const result = growth.record('admin', {
      ...students.get(trialId), isDemo: false, project, period, date, role, comment, activityId: null, requestId: randomUUID(),
    }, buffers)
    if (result.status !== 200) throw new Error(result.message)

    // 预置两边各自的样本，后续操作仍走原有的权限和交付流程。
    const { lastInsertRowid: id } = album.run(trialId, project, period, date, role, comment, delivered ? 2 : 1, Number(delivered))
    event.run(id, 1, 'draft')
    if (delivered) event.run(id, 2, 'deliver')
    for (const buffer of buffers) {
      const mime = mediaType(buffer)
      const thumbnail = mime.startsWith('image/')
        ? await sharp(buffer).resize(960, 960, { fit: 'inside' }).webp({ quality: 84 }).toBuffer()
        : null
      addFile.run(id, mime, buffer, thumbnail)
    }
  }

  addNotice('T01', '自然观察小队', 4, 3, '公园南门集合处', '水杯、小背包、铅笔和笔记本')
  addNotice('T02', '绘本里的冬天', 2, 5, '迷宫蓝共创书店 · 阅读区', '一本喜欢的绘本和水杯')

  const target = { ...students.get('T01'), isDemo: false, startDate: day(-40), endDate: day(0) }
  const { report } = growth.report('admin', target)
  const draft = growth.saveReport('admin', {
    ...target, requestId: randomUUID(), revision: report.revision, sourceKey: report.sourceKey,
    progress: '从辨认叶片到给读者推荐绘本，小满越来越愿意把观察到的细节讲给别人听。最近他还开始用文字记录自己的发现。',
    message: '小满，下次带上你的阅读手记，和大家分享一个最打动你的故事吧！',
  })
  if (draft.status !== 200) throw new Error(draft.message)
}
