import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { promisify } from 'node:util'
import { Router } from 'express'

const hashPassword = promisify(scrypt)
const sessionLifetime = 12 * 60 * 60 * 1000
const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/' }

// 演示账号只存在于独立的内存库。与日常服务同时运行时也不共用登录记录。
export const demoMode = process.argv.includes('--demo')
const sessionName = demoMode ? 'crm_demo_session' : 'crm_session'
const inMemory = demoMode || process.env.NODE_ENV === 'test'
if (!inMemory) mkdirSync(new URL('../data/', import.meta.url), { recursive: true })
export const db = new DatabaseSync(inMemory
  ? ':memory:' : new URL('../data/crm.sqlite', import.meta.url))
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    salt BLOB NOT NULL,
    password_hash BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL REFERENCES users(username),
    expires_at INTEGER NOT NULL
  );
`)

const findUser = db.prepare('SELECT * FROM users WHERE username = ?')

// 试用家长的账号和登录记录只留在内存中，工作端的 currentUser 永远不会返回试用家长。
const trialParents = new Map()
const trialSessions = new Map()

export async function registerTrialParent(id) {
  let username = id
  while (findUser.get(username) || trialParents.has(username)) username += '-demo'
  const password = demoMode ? 'demo' : randomBytes(6).toString('hex')
  const salt = randomBytes(16)
  trialParents.set(username, {
    username, salt, password_hash: await hashPassword(password, salt, 64), trial: true,
  })
  return { username, password }
}

async function createAccount(username, password) {
  const salt = randomBytes(16)
  const hash = await hashPassword(password, salt, 64)
  db.prepare('INSERT INTO users VALUES (?, ?, ?)').run(username, salt, hash)
}

if (demoMode) {
  await createAccount('admin', 'admin')
  await createAccount('work', 'work')
} else if (!findUser.get('admin')) {
  const password = randomBytes(9).toString('base64url')
  await createAccount('admin', password)
  console.log('首次创建本地测试账号，请保存密码。账号：admin  密码：' + password)
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}

function currentToken(req) {
  const token = req.headers.cookie?.match(new RegExp('(?:^|;\\s*)' + sessionName + '=([a-f0-9]{64})(?:;|$)'))?.[1]
  return token ? tokenHash(token) : null
}

export function currentUser(req) {
  const key = currentToken(req)
  if (!key) return null
  return db.prepare('SELECT username FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .get(key, Date.now()) ?? null
}

export function currentTrialParent(req) {
  const session = trialSessions.get(currentToken(req))
  if (!session || session.expiresAt <= Date.now()) return null
  return { username: session.username, isTrialParent: true }
}

export const auth = Router()

auth.get('/session', (req, res) => {
  res.json({ user: currentUser(req) || currentTrialParent(req) })
})

auth.post('/login', async (req, res) => {
  const { username, password } = req.body ?? {}
  if (typeof username !== 'string' || !username.trim() || typeof password !== 'string' || !password) {
    return res.status(400).json({ message: '请填写账号和密码' })
  }

  const account = findUser.get(username.trim()) || trialParents.get(username.trim())
  const hash = await hashPassword(password, account?.salt ?? Buffer.alloc(16), 64)
  if (!account || !timingSafeEqual(account.password_hash, hash)) {
    return res.status(401).json({ message: '账号或密码不正确，请重新输入' })
  }

  const token = randomBytes(32).toString('hex')
  const old = currentToken(req)
  for (const [key, session] of trialSessions) {
    if (key === old || session.expiresAt <= Date.now()) trialSessions.delete(key)
  }
  db.prepare('DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?')
    .run(Date.now(), old)
  const expiresAt = Date.now() + sessionLifetime
  if (account.trial) {
    trialSessions.set(tokenHash(token), { username: account.username, expiresAt })
  } else {
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(tokenHash(token), account.username, expiresAt)
  }
  res.cookie(sessionName, token, { ...cookieOptions, maxAge: sessionLifetime })
  res.status(204).end()
})

auth.post('/logout', (req, res) => {
  trialSessions.delete(currentToken(req))
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(currentToken(req))
  res.clearCookie(sessionName, cookieOptions)
  res.status(204).end()
})
