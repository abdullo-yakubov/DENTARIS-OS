// HTTP load test for read-heavy endpoints (login + CSRF cookies, closed-loop workers). Targets a SCRATCH deployment only.
// usage: node scripts/perf/api-load.mjs <baseUrl> <email> <password> <patientIdsFile> <invoiceIdsFile> [seconds=20] [conc,conc,...=1,10,50]
import { readFileSync } from 'node:fs'
const [base, email, password, pFile, iFile, secArg, concArg] = process.argv.slice(2)
const seconds = Number(secArg ?? 20)
const levels = (concArg ?? '1,10,50').split(',').map(Number)
const ids = (f) => readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean)
const patients = ids(pFile), invoices = ids(iFile)
const pick = (a) => a[Math.floor(Math.random() * a.length)]

const jar = new Map()
const store = (res) => { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)) } }
const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
async function login() {
  const r1 = await fetch(`${base}/api/auth/csrf`); store(r1)
  const { token } = await r1.json()
  const r2 = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-CSRF-TOKEN': token, cookie: cookie() }, body: JSON.stringify({ email, password }) })
  store(r2)
  if (!r2.ok) throw new Error(`login failed ${r2.status}`)
}

const day = () => { const d = new Date(Date.UTC(2026, 0, 1 + Math.floor(Math.random() * 300))); const to = new Date(d.getTime() + 86400000); return `from=${d.toISOString()}&to=${to.toISOString()}` }
const ops = [
  ['patient search (selective)', 5, () => `/api/patients?q=Lastname${50000 + Math.floor(Math.random() * 40000)}&pageSize=25`],
  ['patient search (common)', 2, () => `/api/patients?q=first${Math.floor(Math.random() * 500)}&pageSize=25`],
  ['patient list page', 3, () => `/api/patients?page=${1 + Math.floor(Math.random() * 20)}&pageSize=25`],
  ['patient detail', 4, () => `/api/patients/${pick(patients)}`],
  ['schedule day', 3, () => `/api/appointments?${day()}`],
  ['patient invoices', 2, () => `/api/invoices?patientId=${pick(patients)}`],
  ['invoice detail', 2, () => `/api/invoices/${pick(invoices)}`],
]
const bag = ops.flatMap((o, i) => Array(o[1]).fill(i))
const pct = (s, p) => s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN

async function run(conc) {
  const lat = ops.map(() => []); const status = {}; let n = 0
  const end = Date.now() + seconds * 1000
  const worker = async () => {
    while (Date.now() < end) {
      const i = pick(bag); const t0 = performance.now()
      let code
      try { const r = await fetch(base + ops[i][2](), { headers: { cookie: cookie() } }); await r.arrayBuffer(); code = r.status } catch { code = 'ERR' }
      if (code === 200) lat[i].push(performance.now() - t0)
      status[code] = (status[code] ?? 0) + 1; n++
    }
  }
  const t0 = performance.now()
  await Promise.all(Array.from({ length: conc }, worker))
  const secs = (performance.now() - t0) / 1000
  const all = lat.flat().sort((a, b) => a - b)
  console.log(`\n== concurrency ${conc}: ${n} req in ${secs.toFixed(1)}s = ${(n / secs).toFixed(0)} req/s, status ${JSON.stringify(status)}`)
  console.log(`   all 200s  p50 ${pct(all, .5).toFixed(1)}  p95 ${pct(all, .95).toFixed(1)}  p99 ${pct(all, .99).toFixed(1)} ms`)
  ops.forEach((o, i) => { const s = lat[i].sort((a, b) => a - b); console.log(`   ${o[0].padEnd(26)} n=${String(s.length).padStart(6)}  p50 ${pct(s, .5).toFixed(1).padStart(7)}  p95 ${pct(s, .95).toFixed(1).padStart(7)}  p99 ${pct(s, .99).toFixed(1).padStart(7)}`) })
}
await login()
for (const c of levels) await run(c)
