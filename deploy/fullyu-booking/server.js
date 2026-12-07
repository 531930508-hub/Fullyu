'use strict'

const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const PORT = Number(process.env.PORT || 3300)
const HOST = process.env.HOST || '127.0.0.1'
const DATA_DIR = process.env.BOOKING_DATA_DIR || '/var/lib/fullyu-booking'
const STORE_FILE = path.join(DATA_DIR, 'bookings.json')
const TOKEN_FILE = path.join(DATA_DIR, 'feishu-token.json')
const LEDGER_TOKEN = process.env.LEDGER_TOKEN || ''
const SMS_TO = (process.env.SMS_TO || '').split(',').map((s) => s.trim()).filter(Boolean)

const ALIYUN = {
  ak: process.env.ALIYUN_SMS_AK || '',
  sk: process.env.ALIYUN_SMS_SK || '',
  sign: process.env.ALIYUN_SMS_SIGN || '',
  template: process.env.ALIYUN_SMS_TEMPLATE || '',
}

const FEISHU = {
  appId: process.env.FEISHU_APP_ID || '',
  appSecret: process.env.FEISHU_APP_SECRET || '',
  spreadsheet: process.env.FEISHU_SPREADSHEET_TOKEN || '',
  sheetId: process.env.FEISHU_SHEET_ID || '',
}

const SERVICE_LABELS = {
  body: 'Bodywork',
  head: 'Head spa',
  ear: 'Ear care',
}
const STORE_LABELS = {
  any: 'Any studio',
  raffles: 'Raffles City',
  century: 'Century Link',
}
const DURATIONS = {
  body: [30, 60, 90, 120, 150, 180],
  head: [60, 90],
  ear: [30, 60],
}

fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 })

let bookings = []
try {
  bookings = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'))
  if (!Array.isArray(bookings)) bookings = []
} catch {
  bookings = []
}

function saveBookings() {
  const tmp = STORE_FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(bookings, null, 2), { mode: 0o600 })
  fs.renameSync(tmp, STORE_FILE)
}

function shanghaiNow(iso) {
  const d = iso ? new Date(iso) : new Date()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d)
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

function json(res, status, body) {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(data)
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a))
  const bb = Buffer.from(String(b))
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb)
}

function ledgerAuthorized(url) {
  if (!LEDGER_TOKEN) return false
  return safeEqual(url.searchParams.get('token') || '', LEDGER_TOKEN)
}

// ---------- Aliyun SMS ----------

function percentEncode(value) {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

function aliyunSignedBody(params) {
  const common = {
    Format: 'JSON',
    Version: '2017-05-25',
    AccessKeyId: ALIYUN.ak,
    SignatureMethod: 'HMAC-SHA1',
    SignatureVersion: '1.0',
    SignatureNonce: crypto.randomUUID(),
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    ...params,
  }
  const canonical = Object.keys(common)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(common[k])}`)
    .join('&')
  const stringToSign = `POST&%2F&${percentEncode(canonical)}`
  const signature = crypto.createHmac('sha1', ALIYUN.sk + '&').update(stringToSign).digest('base64')
  return new URLSearchParams({ ...common, Signature: signature }).toString()
}

async function sendSms(booking) {
  if (!ALIYUN.ak || !ALIYUN.sk || !ALIYUN.sign || !ALIYUN.template || !SMS_TO.length) {
    throw new Error('SMS is not configured')
  }
  const params = {
    Action: 'SendSms',
    PhoneNumbers: SMS_TO.join(','),
    SignName: ALIYUN.sign,
    TemplateCode: ALIYUN.template,
    TemplateParam: JSON.stringify({
      name: (booking.name || 'Guest').slice(0, 20),
      when: `${booking.date || ''} ${booking.time || ''}`.trim(),
      guests: String(booking.guests || ''),
      duration: String(booking.duration || ''),
    }),
  }
  const res = await fetch('https://dysmsapi.aliyuncs.com/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: aliyunSignedBody(params),
    signal: AbortSignal.timeout(12000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || body.Code !== 'OK') {
    throw new Error(`Aliyun ${body.Code || res.status}: ${body.Message || 'unknown error'}`)
  }
  return body
}

// ---------- Feishu sheet ----------

let feishuAccess = null
let feishuPending = null

function loadRefreshToken() {
  try {
    const saved = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'))
    if (saved && saved.refresh_token) return saved.refresh_token
  } catch {}
  return process.env.FEISHU_REFRESH_TOKEN || ''
}

function saveRefreshToken(refreshToken) {
  try {
    fs.writeFileSync(TOKEN_FILE, JSON.stringify({ refresh_token: refreshToken, saved_at: new Date().toISOString() }), { mode: 0o600 })
  } catch (err) {
    console.error('[feishu] cannot persist refresh token', err.message)
  }
}

async function feishuToken(force = false) {
  if (!force && feishuAccess && feishuAccess.expiresAt > Date.now() + 60_000) return feishuAccess.token
  if (feishuPending) return feishuPending
  feishuPending = refreshFeishuToken().finally(() => { feishuPending = null })
  return feishuPending
}

async function refreshFeishuToken() {
  const refreshToken = loadRefreshToken()
  if (!FEISHU.appId || !FEISHU.appSecret || !refreshToken) throw new Error('Feishu is not authorized')
  const res = await fetch('https://open.feishu.cn/open-apis/authen/v2/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      client_id: FEISHU.appId,
      client_secret: FEISHU.appSecret,
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(12000),
  })
  const body = await res.json().catch(() => ({}))
  const payload = body && body.data ? body.data : body
  if (!res.ok || !payload.access_token) {
    throw new Error(`Feishu token ${body.code || res.status}: ${body.error_description || body.msg || 'unknown error'}`)
  }
  if (payload.refresh_token && payload.refresh_token !== refreshToken) saveRefreshToken(payload.refresh_token)
  feishuAccess = {
    token: payload.access_token,
    expiresAt: Date.now() + Math.max(60, Number(payload.expires_in || 7200) - 60) * 1000,
  }
  return feishuAccess.token
}

async function appendSheet(booking) {
  if (!FEISHU.spreadsheet || !FEISHU.sheetId) throw new Error('Feishu sheet is not configured')
  const token = await feishuToken()
  const row = [
    shanghaiNow(booking.createdAt),
    [booking.title, booking.name].filter(Boolean).join(' '),
    booking.phone,
    booking.email,
    STORE_LABELS[booking.store] || booking.store,
    SERVICE_LABELS[booking.service] || booking.service,
    booking.duration,
    booking.date,
    booking.time,
    booking.guests,
    'EN',
    '待确认',
    booking.id,
  ]
  const res = await fetch(`https://open.feishu.cn/open-apis/sheets/v2/spreadsheets/${encodeURIComponent(FEISHU.spreadsheet)}/values_append`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      valueRange: { range: `${FEISHU.sheetId}!A1:M1`, values: [row] },
    }),
    signal: AbortSignal.timeout(15000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || body.code !== 0) {
    if (body.code === 99991663 || body.code === 99991661) feishuAccess = null
    throw new Error(`Feishu sheet ${body.code || res.status}: ${body.msg || 'unknown error'}`)
  }
  return body
}

// ---------- delivery ----------

async function deliver(booking, only = null) {
  if (only !== 'sheet' && booking.sms.status !== 'sent') {
    booking.sms.attempts = (booking.sms.attempts || 0) + 1
    try {
      await sendSms(booking)
      booking.sms.status = 'sent'
      booking.sms.error = ''
      booking.sms.sentAt = new Date().toISOString()
    } catch (err) {
      booking.sms.status = 'failed'
      booking.sms.error = err.message
    }
  }
  if (only !== 'sms' && booking.sheet.status !== 'written') {
    booking.sheet.attempts = (booking.sheet.attempts || 0) + 1
    try {
      await appendSheet(booking)
      booking.sheet.status = 'written'
      booking.sheet.error = ''
      booking.sheet.writtenAt = new Date().toISOString()
    } catch (err) {
      booking.sheet.status = 'failed'
      booking.sheet.error = err.message
    }
  }
  saveBookings()
}

// ---------- validation ----------

const RATE_WINDOW_MS = 60 * 60 * 1000
const RATE_MAX = 6
const rateHits = new Map()

function rateLimited(ip) {
  const now = Date.now()
  const hits = (rateHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS)
  if (hits.length >= RATE_MAX) return true
  hits.push(now)
  rateHits.set(ip, hits)
  return false
}

function cleanText(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max)
}

function validate(input) {
  const name = cleanText(input.name, 80)
  const title = cleanText(input.title, 20)
  const phone = cleanText(input.phone, 24)
  const email = cleanText(input.email, 120)
  const store = cleanText(input.store, 20) || 'any'
  const service = cleanText(input.service, 20)
  const duration = Number(input.duration)
  const date = cleanText(input.date, 10)
  const time = cleanText(input.time, 5)
  const guests = Number(input.guests)

  if (!name) return { error: 'Name is required.' }
  const digits = phone.replace(/\D/g, '')
  if (!/^\+[\d\s()-]{6,22}$/.test(phone) || digits.length < 7 || digits.length > 15) {
    return { error: 'Please include your country code, starting with +.' }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: 'Please enter a valid email.' }
  if (!DURATIONS[service] || !DURATIONS[service].includes(duration)) return { error: 'Please choose an available duration.' }
  if (!STORE_LABELS[store]) return { error: 'Unknown studio.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Please choose a date.' }
  if (!/^(?:1[0-9]|2[01]):(?:00|30)$/.test(time)) return { error: 'Please choose a valid arrival time.' }
  if (!Number.isInteger(guests) || guests < 1 || guests > 8) return { error: 'Please choose 1–8 guests.' }
  const when = new Date(`${date}T${time}:00+08:00`)
  if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() - 5 * 60 * 1000) {
    return { error: 'Please choose a future time in Shanghai.' }
  }

  return {
    value: { name, title, phone, email, store, service, duration, date, time, guests },
  }
}

// ---------- HTTP ----------

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, {
      ok: true,
      bookings: bookings.length,
      sms: Boolean(ALIYUN.ak && ALIYUN.sk && ALIYUN.sign && ALIYUN.template && SMS_TO.length),
      sheet: Boolean(FEISHU.spreadsheet && FEISHU.sheetId),
      token: Boolean(loadRefreshToken()),
    })
  }

  if (req.method === 'POST' && url.pathname === '/api/booking-request') {
    const ip = (req.headers['x-real-ip'] || req.socket.remoteAddress || '').toString()
    if (rateLimited(ip)) return json(res, 429, { ok: false, error: 'Too many requests. Please try again later.' })
    let raw = ''
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 12_000) return json(res, 413, { ok: false, error: 'Payload too large.' })
    }
    let input
    try {
      input = JSON.parse(raw)
    } catch {
      return json(res, 400, { ok: false, error: 'Invalid request.' })
    }
    const checked = validate(input)
    if (checked.error) return json(res, 422, { ok: false, error: checked.error })

    const booking = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      language: 'en',
      ip,
      userAgent: cleanText(req.headers['user-agent'], 200),
      ...checked.value,
      sms: { status: 'pending', attempts: 0, error: '' },
      sheet: { status: 'pending', attempts: 0, error: '' },
    }
    bookings.push(booking)
    saveBookings()
    console.log(`[booking] ${booking.id} ${shanghaiNow(booking.createdAt)} ${booking.date} ${booking.time}`)
    json(res, 201, { ok: true, id: booking.id, receivedAt: booking.createdAt })
    deliver(booking).catch((err) => console.error('[delivery]', err.message))
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/bookings') {
    if (!ledgerAuthorized(url)) return json(res, 401, { ok: false })
    return json(res, 200, { ok: true, bookings })
  }

  if (req.method === 'GET' && url.pathname === '/ledger.csv') {
    if (!ledgerAuthorized(url)) return json(res, 401, { ok: false })
    const header = ['提交时间', '称呼', '手机号', '邮箱', '门店', '项目', '时长(分钟)', '日期', '时间', '人数', '语言', '短信', '表格', '编号']
    const rows = bookings.map((b) => [
      shanghaiNow(b.createdAt), [b.title, b.name].filter(Boolean).join(' '), b.phone, b.email,
      STORE_LABELS[b.store] || b.store, SERVICE_LABELS[b.service] || b.service, b.duration,
      b.date, b.time, b.guests, b.language, b.sms.status, b.sheet.status, b.id,
    ])
    const csv = [header, ...rows].map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n')
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="full yu booking requests.csv"',
      'Cache-Control': 'no-store',
    })
    res.end('\ufeff' + csv)
    return
  }

  return json(res, 404, { ok: false })
})

server.listen(PORT, HOST, () => {
  console.log(`[booking] listening on ${HOST}:${PORT}, data ${DATA_DIR}`)
})

// Catch up on anything that failed while the service was down.
setTimeout(() => {
  for (const booking of bookings) {
    if (booking.sms.status !== 'sent' || booking.sheet.status !== 'written') {
      deliver(booking).catch((err) => console.error('[catch-up]', err.message))
    }
  }
}, 3_000)

// Retry failed deliveries, keep the Feishu refresh token alive.
setInterval(() => {
  for (const booking of bookings) {
    if (booking.sms.status !== 'sent' || booking.sheet.status !== 'written') {
      deliver(booking).catch((err) => console.error('[retry]', err.message))
    }
  }
}, 5 * 60 * 1000)

setInterval(() => {
  if (FEISHU.appId && loadRefreshToken()) {
    feishuToken(true).catch((err) => console.error('[feishu refresh]', err.message))
  }
}, 12 * 60 * 60 * 1000)

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
