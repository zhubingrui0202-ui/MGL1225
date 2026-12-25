import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import PDFDocument from 'pdfkit'
import sharp from 'sharp'
import { coverArch, coverCrop, coverFrame, coverTitle } from '../src/modules/growth/archive.js'

const assets = fileURLToPath(new URL('../src/assets/', import.meta.url))
const bookstore = join(assets, 'bookstore.png')
const logo = await sharp(join(assets, 'logo.png')).resize(800).png().toBuffer()
const banner = await sharp(bookstore).resize(1200, 480).jpeg({ quality: 87 }).toBuffer()
const cream = '#FBF7ED', paper = '#FFFDF7', ink = '#283B54', muted = '#526275'
const navy = '#102D69', blue = '#092C9B', gold = '#A7712A', hair = '#C19962', divider = '#DACCB5'
const margin = 44
const bottom = 755

// 用本机字体排版，PDF 内嵌用到的字，家长手机不需要安装相同字体。
function registerFonts(doc) {
  const dir = join(process.env.WINDIR || 'C:/Windows', 'Fonts')
  const fallback = [
    [join(dir, 'msyh.ttc'), 'MicrosoftYaHei'],
    [join(dir, 'simsun.ttc'), 'SimSun'],
    ['/System/Library/Fonts/PingFang.ttc', 'PingFangSC-Regular'],
    ['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', 'NotoSansCJKsc-Regular'],
    ['/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 'WenQuanYiZenHei'],
  ].find(([path]) => existsSync(path))
  if (!fallback) throw new Error('未找到中文字体')
  for (const [name, file, family] of [
    ['body', 'msyh.ttc', 'MicrosoftYaHei'], ['song', 'simsun.ttc', 'SimSun'],
    ['kai', 'simkai.ttf'], ['num', 'georgia.ttf'],
  ]) {
    const path = join(dir, file)
    if (existsSync(path)) doc.registerFont(name, path, family)
    else doc.registerFont(name, ...fallback)
  }
}

async function picture(input, cover, wide = false) {
  try {
    const source = sharp(input, { limitInputPixels: 80_000_000, failOn: 'error' })
    const { autoOrient, format } = await source.metadata()
    if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error()
    source.autoOrient()
    if (cover) {
      // 真正裁掉画框外的像素并清除照片元数据，避免从 PDF 中取回原图的其他部分。
      const { x, y, width, height } = coverFrame
      const mask = '<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1203" viewBox="' +
        [x, y, width, height].join(' ') + '" preserveAspectRatio="none"><path fill="' + cream +
        '" fill-rule="evenodd" d="M 40 240 H 560 V 660 H 40 Z ' + coverArch() + '"/></svg>'
      source.extract(coverCrop(autoOrient.width, autoOrient.height, cover))
        .resize(1500, 1203, { fit: 'fill' }).composite([{ input: Buffer.from(mask) }])
    } else if (wide) {
      source.resize(1200, 700)
    } else {
      source.resize(680, 484)
    }
    return await source.flatten({ background: cream }).jpeg({ quality: 90 }).toBuffer()
  } catch {
    const error = new Error(cover ? '封面照片无法读取，请重新选择照片或使用书店插画。'
      : '有活动照片无法读取，请检查照片，或取消勾选内页照片后再试。')
    error.code = 'REPORT_PHOTO'
    throw error
  }
}

function layout(doc, report) {
  const { width, height } = doc.page
  const center = width / 2, right = width - margin, full = right - margin
  let page = 1

  function text(str, x, y, face, size, color, align = 'left', spacing = 0, bold = 0, maxWidth = full) {
    if (!str) return
    doc.font(face).fontSize(size)
    let w = doc.widthOfString(str, { characterSpacing: spacing })
    if (w > maxWidth) {
      spacing = 0
      size = size * maxWidth / doc.widthOfString(str)
      doc.fontSize(size)
      w = maxWidth
    }
    if (align === 'center') x -= w / 2
    if (align === 'right') x -= w
    doc.save().fillColor(color).strokeColor(color).lineWidth(bold).lineJoin('round')
      .text(str, x, y, { lineBreak: false, baseline: 'alphabetic', characterSpacing: spacing, fill: true, stroke: bold > 0 })
      .restore()
  }

  function rule(x, y, x2, y2, color = divider, weight = .6) {
    doc.moveTo(x, y).lineTo(x2, y2).lineWidth(weight).stroke(color)
  }

  function star(x, y, r, color = hair) {
    doc.save().translate(x, y).scale(r)
      .path('M0 -1 C.15 -.15 .15 -.15 1 0 C.15 .15 .15 .15 0 1 C-.15 .15 -.15 .15 -1 0 C-.15 -.15 -.15 -.15 0 -1Z')
      .fill(color).restore()
  }

  function sprig(x, y, scale, direction = 1) {
    doc.save().translate(x, y).scale(scale * direction, -scale)
    doc.moveTo(0, 0).bezierCurveTo(15, 0, 31, 6, 50, 19).lineWidth(.8).stroke(hair)
    for (const [a, b, angle, length] of [[10, 1, 62, 11], [16, 2, -18, 13], [23, 4, 71, 13],
      [31, 8, -6, 13], [37, 11, 64, 13], [44, 15, 27, 15]]) {
      doc.save().translate(a, b).rotate(angle).scale(length / 12, 1)
        .path('M0 0 C4 3 7.5 2.8 12 0 C7 -2.4 4.6 -3 0 0Z').fill(hair).restore()
    }
    doc.restore()
  }

  function brand(x, y, w) {
    doc.image(logo, x - w * 100 / 5160, y - w * 90 / 5160, { width: w * 5360 / 5160 })
  }

  function drawCover(image) {
    doc.rect(0, 0, width, height).fill(cream)
    doc.rect(19, 19, width - 38, height - 38).lineWidth(.65).stroke(hair)
    doc.rect(23, 23, width - 46, height - 46).lineWidth(.32).stroke('#E5D4B8')
    brand(45, 39, 139)
    doc.save().translate(right - 62, 0).path('M0 0 H60 V81 L30 71 L0 81Z').fill(blue).restore()
    star(right - 32, 23, 6, '#E3B76E')
    text(report.endDate.slice(0, 4), right - 32, 51, 'num', 14.6, '#FFFFFF', 'center', .6)
    text('社会实践', center, 109, 'song', 14, gold, 'center', 5, .27)
    for (const sign of [-1, 1]) {
      rule(center + sign * 104, 104, center + sign * 54, 104, hair)
      star(center + sign * 49, 104, 3.5, gold)
    }
    for (const line of coverTitle(report.name)) {
      text(line.value, center, line.y, 'song', line.size, navy, 'center', line.size * .06, line.size * .02)
    }
    text(report.startDate.replaceAll('-', '.'), center - 20, 207, 'num', 14, muted, 'right', 1.2)
    rule(center - 10, 203, center + 10, 203, gold)
    text(report.endDate.replaceAll('-', '.'), center + 20, 207, 'num', 14, muted, 'left', 1.2)
    const { x, y, width: w, height: h } = coverFrame
    doc.path(coverArch(5)).lineWidth(.85).stroke(hair)
    doc.save().path(coverArch()).clip().image(image, x, y, { width: w, height: h }).restore()
    sprig(58, 274, .87)
    sprig(right - 14, 274, .87, -1)
    const count = report.activities.length
    const volunteers = report.activities.filter(item => item.role === '义工').length
    for (const [i, n] of [count, count - volunteers, volunteers].entries()) {
      const cx = center + (i - 1) * 155
      text(String(n), cx - 8, 721, 'Times-Roman', 37, navy, 'center', 0, 0, 104)
      text('场', cx - 1 + Math.min(52, String(n).length * 9.25), 720, 'song', 12.6, navy)
      text(['参加活动', '担任学员', '担任义工'][i], cx, 753, 'body', 12, ink, 'center', 1.8)
      if (i > 0) {
        rule(cx - 77.5, 688, cx - 77.5, 703, hair)
        star(cx - 77.5, 714, 4.8)
        rule(cx - 77.5, 725, cx - 77.5, 753, hair)
      }
    }
  }

  function nextPage(tag) {
    doc.addPage()
    page++
    doc.rect(0, 0, width, height).fill(paper)
    brand(margin, 32, 116)
    text(report.name, right - 75, 49, 'body', 11.1, navy, 'right', 2, 0, 295)
    star(right - 60, 45, 3)
    text(tag, right, 49, 'body', 10.2, muted, 'right', .95)
    rule(margin, 76, right, 76)
    rule(margin, height - 55, right, height - 55)
    text('迷宫蓝共创书店', margin, height - 31, 'body', 9.5, muted, 'left', .6)
    rule(margin + 81, height - 39, margin + 81, height - 31, hair)
    text('杭州萧山店', margin + 94, height - 31, 'body', 9.5, muted, 'left', .6)
    star(right - 39, height - 34, 3.1)
    text(String(page).padStart(2, '0'), right, height - 30, 'num', 12, navy, 'right', .4)
  }

  // 以实际字宽换行。图片右侧可用宽度较小，写到图片下方后恢复整行宽度。
  function wrap(value, face, size, column = full, rowsBesidePhoto = Infinity) {
    doc.font(face).fontSize(size)
    const lines = []
    const measure = ch => doc.widthOfString(ch)
    for (const paragraph of value.trim().replaceAll('\r\n', '\n').replaceAll('\t', '  ').split('\n')) {
      const chars = Array.from(paragraph)
      let start = 0
      while (start < chars.length) {
        const limit = lines.length < rowsBesidePhoto ? column : full
        let end = start
        let space = limit
        while (end < chars.length && (space -= measure(chars[end])) >= 0) end++
        if (end < chars.length && end - start > 6 && chars.length - end < 4) end = chars.length - 4
        if (end < chars.length && end - start > 1 &&
            ('，。；、：？！）》”」】…'.includes(chars[end]) || '（《“「【'.includes(chars[end - 1]))) end--
        lines.push(chars.slice(start, end).join(''))
        start = end
      }
      if (!chars.length && lines.at(-1)) lines.push('')
    }
    return lines
  }

  function journalPage() {
    nextPage('活动足迹')
    const year = report.startDate.slice(0, 4)
    const last = report.endDate.slice(0, 4)
    text('社会实践记录', margin, 130, 'song', 28, navy, 'left', .8, .62)
    text(year === last ? year : year + ' – ' + last, right, 127, 'num', 17, gold, 'right', .9)
    return 171
  }

  let top
  function activity(item, photo) {
    // 只有一场时让这场照片单独横排，评语接在下方。
    if (report.activities.length === 1 && photo) {
      top = journalPage()
      doc.image(photo, margin, top, { width: full, height: 296 })
      top += 325
      photo = null
    }
    const x = photo ? margin + 247 : margin
    const titles = wrap(item.project, 'song', 22, right - x)
    const offset = 90 + (titles.length - 1) * 28
    const beside = photo ? Math.max(0, Math.floor((158 - offset) / 24) + 1) : 0
    const comments = wrap(item.comment, 'body', 14, right - x, beside)
    const firstFull = photo ? Math.max(188, offset + beside * 24) : offset
    const rowY = i => i < beside ? offset + i * 24 : firstFull + (i - beside) * 24
    const needed = Math.max(photo ? 158 : 58, comments.length ? rowY(comments.length - 1) : offset - 32)
    if (!top || (report.activities.length > 1 && top + Math.min(needed, bottom - 171) > bottom)) {
      top = journalPage()
      if (report.activities.length === 1 && !report.progress.trim() && !report.message.trim()) {
        doc.image(banner, margin, top, { width: full, height: 203 })
        top += 232
      }
    } else if (report.activities.length > 1) rule(margin, top - 24, right, top - 24)
    if (photo) doc.image(photo, margin, top, { width: 222, height: 158 })
    const stamp = item.date.replaceAll('-', '.')
    text(stamp, x, top + 21, 'num', 13.5, gold)
    rule(x + 87, top + 10, x + 87, top + 21, hair)
    if (item.period) text('第 ' + item.period + ' 期', x + 100, top + 21, 'body', 11, muted)
    text(item.role, x + (item.period ? 181 : 100), top + 21, 'body', 11.5,
      item.role === '义工' ? '#17695F' : blue, 'left', 1.4, .28)
    titles.forEach((title, i) => text(title, x, top + 58 + i * 28, 'song', 22, navy, 'left', .45, .5, right - x))
    let lastY = top + Math.max(photo ? 158 : 58, offset - 32)
    let continued = false
    comments.forEach((line, i) => {
      let y = continued ? lastY + 24 : top + rowY(i)
      if (y > bottom) {
        nextPage('活动足迹')
        text(stamp + '  ·  老师评语（续）', margin, 119, 'body', 13, gold)
        continued = true
        y = 158
      }
      const left = i < beside ? x : margin
      text(line, left, y, 'body', 14, ink, 'left', 0, 0, right - left)
      lastY = Math.max(continued ? 0 : lastY, y)
    })
    top = lastY + 49
  }

  function reflection() {
    const sections = [
      ['成长表现', report.progress, 'body', 14, 25, ink],
      ['老师寄语', report.message, 'kai', 16.5, 29, navy],
    ].filter(([, value]) => value.trim())
    if (!sections.length) return
    nextPage('成长回望')
    doc.image(banner, margin, 100, { width: full, height: 203 })
    let y = 359
    for (const [label, value, face, size, leading, color] of sections) {
      const lines = wrap(value, face, size)
      if (y + Math.min(lines.length, 2) * leading + 40 > bottom) {
        nextPage('成长回望')
        y = 126
      }
      if (y > 359) {
        rule(margin, y - 41, center - 20, y - 41)
        star(center, y - 41, 5)
        rule(center + 20, y - 41, right, y - 41)
      }
      text(label, margin, y, 'song', 24, navy, 'left', 1.8, .5)
      sprig(margin + 122, y - 3, .6)
      y += 43
      for (const line of lines) {
        if (y > bottom) {
          nextPage('成长回望')
          text(label + '（续）', margin, 119, 'body', 13, gold)
          y = 158
        }
        text(line, margin, y, face, size, color)
        y += line ? leading : 10
      }
      y += 58
    }
    if (report.message.trim() && y - 20 <= bottom) {
      sprig(right - 166, y - 20, .68)
      text('迷宫蓝的老师', right, y - 20, 'kai', 17.6, navy, 'right', .8, .14)
    }
  }

  return { drawCover, activity, reflection }
}

export async function createReportPdf(report, { cover, photo, includePhotos, readPhoto, isCurrent }) {
  const image = await picture(photo || bookstore, cover)
  const doc = new PDFDocument({
    size: 'A4', margin: 0, lang: 'zh-CN',
    info: { Title: report.name + '的成长报告', Author: '迷宫蓝共创书店', Creator: '迷宫蓝共创书店' },
  })
  const chunks = []
  doc.on('data', chunk => chunks.push(chunk))
  registerFonts(doc)
  const pages = layout(doc, report)
  pages.drawCover(image)
  // 按场次逐张处理，避免同时解码所有原图；不把 PDF 或单独上传的封面写入档案。
  for (const item of report.activities) {
    if (!isCurrent()) throw new Error('当前登录已失效')
    const first = includePhotos && item.photoIds[0]
    pages.activity(item, first ? await picture(readPhoto(item, first), null, report.activities.length === 1) : null)
  }
  pages.reflection()
  return new Promise((resolve, reject) => {
    doc.once('error', reject)
    doc.once('end', () => resolve(Buffer.concat(chunks)))
    doc.end()
  })
}
