// Streaming AES-256-GCM file encryption for backups (no third-party deps).
// Usage: node scripts/backup-crypt.mjs encrypt|decrypt <in> <out>      key: env DENTALIS_BACKUP_KEY (base64, 32 bytes)
//        node scripts/backup-crypt.mjs keygen                          prints a new key (store it OUTSIDE the backup location)
// Format: "DBK1" | iv(12) | ciphertext | tag(16). On decrypt the output is written to <out>.partial and renamed only
// after the authentication tag verifies, so tampered or truncated input never yields a usable file.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, openSync, readSync, closeSync, fstatSync, renameSync, rmSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'

const MAGIC = Buffer.from('DBK1')
const [mode, input, output] = process.argv.slice(2)

if (mode === 'keygen') { console.log(randomBytes(32).toString('base64')); process.exit(0) }

const key = Buffer.from(process.env.DENTALIS_BACKUP_KEY ?? '', 'base64')
if (key.length !== 32) { console.error('DENTALIS_BACKUP_KEY must be base64 of exactly 32 bytes (run: node scripts/backup-crypt.mjs keygen)'); process.exit(2) }
if (!input || !output || !['encrypt', 'decrypt'].includes(mode)) { console.error('usage: encrypt|decrypt <in> <out>'); process.exit(2) }

try {
  if (mode === 'encrypt') {
    const iv = randomBytes(12)
    const c = createCipheriv('aes-256-gcm', key, iv)
    const out = createWriteStream(output)
    out.write(Buffer.concat([MAGIC, iv]))
    await pipeline(createReadStream(input), c, out, { end: false })
    out.end(c.getAuthTag())
    await new Promise((r, j) => { out.on('finish', r); out.on('error', j) })
  } else {
    const fd = openSync(input, 'r'); const size = fstatSync(fd).size
    if (size < 4 + 12 + 16) throw new Error('file too short')
    const head = Buffer.alloc(16); readSync(fd, head, 0, 16, 0)
    const tag = Buffer.alloc(16); readSync(fd, tag, 0, 16, size - 16); closeSync(fd)
    if (!head.subarray(0, 4).equals(MAGIC)) throw new Error('not a DBK1 file')
    const d = createDecipheriv('aes-256-gcm', key, head.subarray(4, 16)); d.setAuthTag(tag)
    const partial = output + '.partial'
    try {
      await pipeline(createReadStream(input, { start: 16, end: size - 17 }), d, createWriteStream(partial))
      renameSync(partial, output)
    } catch (e) { rmSync(partial, { force: true }); throw e }
  }
} catch (e) { console.error(`${mode} failed: ${e.message}`); process.exit(1) }
