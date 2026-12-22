// Seeds a DEMO organization with SYNTHETIC data only (no real people). Idempotent: exits if the instance is already initialized.
// usage: node scripts/demo-seed.mjs [baseUrl=http://localhost:5081]
const base = process.argv[2] ?? 'http://localhost:5081'
const PASSWORD = 'Demo-Passw0rd!2026'
// Optional override for the Owner account (keeps a personal password out of the repo): DEMO_OWNER_EMAIL / DEMO_OWNER_PASSWORD
const OWNER_PASSWORD = process.env.DEMO_OWNER_PASSWORD ?? PASSWORD
const users = [
  { fullName: 'Demo Owner', email: process.env.DEMO_OWNER_EMAIL ?? 'owner@demo.dentalis.test', role: 'Owner' },
  { fullName: 'Demo Dentist One', email: 'dentist1@demo.dentalis.test', role: 'Dentist' },
  { fullName: 'Demo Dentist Two', email: 'dentist2@demo.dentalis.test', role: 'Dentist' },
  { fullName: 'Demo Receptionist', email: 'reception@demo.dentalis.test', role: 'Receptionist' },
  { fullName: 'Demo Manager', email: 'manager@demo.dentalis.test', role: 'Manager' },
  { fullName: 'Demo Administrator', email: 'admin@demo.dentalis.test', role: 'Administrator' },
]

class Client {
  jar = new Map()
  store(res) { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.jar.set(kv.slice(0, i), kv.slice(i + 1)) } }
  cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ') }
  async csrf() { const r = await fetch(`${base}/api/auth/csrf`, { headers: { cookie: this.cookie() } }); this.store(r); this.token = (await r.json()).token }
  async call(method, path, body) {
    if (method !== 'GET' && !this.token) await this.csrf()
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'X-CSRF-TOKEN': this.token ?? '', cookie: this.cookie() }, body: body === undefined ? undefined : JSON.stringify(body) })
    this.store(r)
    const text = await r.text()
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 300)}`)
    return text ? JSON.parse(text) : null
  }
  async login(email, password = PASSWORD) { this.jar.clear(); this.token = null; await this.csrf(); await this.call('POST', '/api/auth/login', { email, password }); await this.csrf() }
}

const status = await (await fetch(`${base}/api/setup/status`)).json()
if (status.initialized) { console.log('Already initialized — nothing to do. Demo logins: see below.'); printLogins(); process.exit(0) }

const c = new Client()
await c.call('POST', '/api/setup/organization', {
  organizationName: 'Demo Dental Group (synthetic)', clinicName: 'Demo Clinic Dushanbe', adminFullName: users[0].fullName,
  adminEmail: users[0].email, adminPassword: OWNER_PASSWORD, countryCode: 'TJ', timeZoneId: 'Asia/Dushanbe', currencyCode: 'TJS', defaultLocale: 'ru',
})
await c.login(users[0].email, OWNER_PASSWORD)
for (const u of users.slice(1)) await c.call('POST', '/api/users', { fullName: u.fullName, email: u.email, password: PASSWORD, role: u.role })

// Deterministic pseudo-random so reruns on a fresh DB look the same.
let seed = 42; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
const pick = (a) => a[Math.floor(rnd() * a.length)]
const last = ['Demoov', 'Testzoda', 'Samplev', 'Fakeyev', 'Mockov', 'Synthetic', 'Exampleev', 'Placeholderov', 'Dummyzoda', 'Specimenov']
const first = ['Alim', 'Bakhtior', 'Dilnoza', 'Farrukh', 'Gulnora', 'Hamid', 'Iroda', 'Jamshed', 'Kamila', 'Latif', 'Madina', 'Nodir', 'Olim', 'Parvina', 'Rustam']
const patients = []
for (let i = 1; i <= 30; i++) {
  const female = rnd() < 0.5
  patients.push((await c.call('POST', '/api/patients', {
    lastName: `${pick(last)}${i}`, firstName: pick(first), middleName: null,
    birthDate: `${1955 + Math.floor(rnd() * 55)}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`,
    sex: female ? 'Female' : 'Male', phone: `+992000${String(100000 + i).slice(-6)}`, email: `patient${i}@demo.invalid`, address: 'Demo address (synthetic)', note: 'SYNTHETIC DEMO PATIENT',
  })).patient)
}

// Appointments: this week, 2 dentists, 30-minute slots
const dentists = await c.call('GET', '/api/appointments/dentists')
const today = new Date(); today.setUTCHours(0, 0, 0, 0)
let n = 0
for (let d = 0; d < 6; d++) for (const dentist of dentists) for (const hour of [4, 5, 6, 8, 9, 11]) { // UTC; Dushanbe is UTC+5
  if (rnd() < 0.35) continue
  const startsAt = new Date(today.getTime() + d * 86400000 + hour * 3600000 + (rnd() < 0.5 ? 0 : 1800000))
  try { await c.call('POST', '/api/appointments', { patientId: pick(patients).id, dentistId: dentist.id, startsAt: startsAt.toISOString(), durationMinutes: 30, reason: pick(['Check-up', 'Cleaning', 'Filling', 'Consultation']) }); n++ } catch { /* slot conflict: skip */ }
}
console.log(`patients ${patients.length}, appointments ${n}`)

// Clinical: dentist writes records and chart entries; finance: receptionist invoices
const dent = new Client(); await dent.login(users[1].email)
for (const p of patients.slice(0, 10)) {
  const rec = await dent.call('POST', `/api/patients/${p.id}/records`, { type: 'Examination', title: 'Initial examination (demo)', content: 'SYNTHETIC DEMO TEXT. Not a real clinical record. UNVALIDATED.' })
  if (rnd() < 0.7) await dent.call('POST', `/api/patients/${p.id}/records/${rec.id}/approve`)
  await dent.call('POST', `/api/patients/${p.id}/chart`, { tooth: pick([11, 16, 21, 26, 36, 46]), surfaces: 'O', kind: 'Finding', code: 'DEMO-CARIES', note: 'demo finding' })
}
const rec = new Client(); await rec.login(users[3].email)
let inv = 0
for (const p of patients.slice(0, 12)) {
  const i = await rec.call('POST', '/api/invoices', { patientId: p.id, currency: 'TJS', lines: [{ description: 'Consultation (demo)', quantity: 1, unitPrice: 150, tooth: null }, { description: 'Filling (demo)', quantity: 1, unitPrice: 350, tooth: 16 }] })
  await rec.call('POST', `/api/invoices/${i.id}/issue`)
  if (rnd() < 0.7) await rec.call('POST', `/api/invoices/${i.id}/payments`, { amount: rnd() < 0.5 ? 500 : 200, method: pick(['Cash', 'Card', 'Transfer']), idempotencyKey: crypto.randomUUID() })
  inv++
}
console.log(`records 10, chart entries 10, invoices ${inv}`)
printLogins()

function printLogins() {
  console.log('\nDemo logins (all passwords: ' + PASSWORD + '):')
  for (const u of users) console.log(`  ${u.role.padEnd(14)} ${u.email}`)
}
