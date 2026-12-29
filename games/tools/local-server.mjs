// A stand-in for Supabase on this computer: a throwaway Postgres with the migrations, behind the
// same /rest/v1/rpc addresses. It has no live messages, so browsers ask for the state on a timer.
//
//   node tools/local-server.mjs
//   VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_KEY=local npm run dev
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, chownSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import pg from 'pg'

function binFolder() {
  const root = '/usr/lib/postgresql'
  try {
    return join(root, readdirSync(root).sort((a, b) => b - a)[0], 'bin')
  } catch {
    return execFileSync('pg_config', ['--bindir'], { encoding: 'utf8' }).trim()
  }
}

export async function startServer({ port = 54321, dbPort = 54329 } = {}) {
  const bin = binFolder()
  const folder = mkdtempSync(join(tmpdir(), 'rooms-'))
  // Postgres refuses to run as root.
  const user = {}
  if (process.getuid?.() === 0) {
    user.uid = Number(execFileSync('id', ['-u', 'postgres'], { encoding: 'utf8' }))
    user.gid = Number(execFileSync('id', ['-g', 'postgres'], { encoding: 'utf8' }))
    chownSync(folder, user.uid, user.gid)
  }
  const data = join(folder, 'data')
  execFileSync(join(bin, 'initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale'], { ...user, stdio: 'ignore' })
  const db = spawn(join(bin, 'postgres'), ['-D', data, '-p', String(dbPort), '-k', folder, '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'], { ...user, stdio: 'ignore' })
  const config = { host: '127.0.0.1', port: dbPort, user: 'postgres', database: 'postgres' }
  for (let tries = 0; ; tries++) {
    const probe = new pg.Client(config)
    try {
      await probe.connect()
      await probe.end()
      break
    } catch (error) {
      if (tries > 50) throw error
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  // Nothing may leave the database running behind.
  process.once('exit', () => db.kill('SIGKILL'))
  const admin = new pg.Pool({ ...config, max: 2 })
  await admin.query('create role anon; create role authenticated')
  const migrations = new URL('../supabase/migrations/', import.meta.url)
  for (const file of readdirSync(migrations).sort()) await admin.query(readFileSync(new URL(file, migrations), 'utf8'))

  // Browsers get the rights of the anon role, as on Supabase.
  const anon = new pg.Pool({ ...config, max: 10, options: '-c role=anon' })
  async function rpc(name, args) {
    if (!/^(room|cup)_[a-z]+$/.test(name)) throw Object.assign(new Error('unknown function'), { code: '42883' })
    const keys = Object.keys(args).filter((key) => /^p_[a-z]+$/.test(key))
    const list = keys.map((key, i) => `${key} => $${i + 1}`).join(', ')
    const { rows } = await anon.query(`select public.${name}(${list}) as result`, keys.map((key) => (Array.isArray(args[key]) ? JSON.stringify(args[key]) : args[key])))
    return rows[0].result
  }

  const http = createServer((request, response) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }
    if (request.method === 'OPTIONS') return response.writeHead(204, headers).end()
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', async () => {
      try {
        const name = request.url.match(/^\/rest\/v1\/rpc\/(\w+)/)?.[1] ?? ''
        const result = await rpc(name, JSON.parse(body || '{}'))
        response.writeHead(200, headers).end(JSON.stringify(result))
      } catch (error) {
        response.writeHead(400, headers).end(JSON.stringify({ code: error.code, message: error.message }))
      }
    })
  })
  await new Promise((resolve) => http.listen(port, '127.0.0.1', resolve))

  return {
    rpc,
    admin,
    anon,
    async stop() {
      http.closeAllConnections()
      http.close()
      await Promise.all([admin.end(), anon.end()])
      const closed = new Promise((resolve) => db.once('exit', resolve))
      db.kill('SIGINT')
      await closed
      rmSync(folder, { recursive: true, force: true })
    },
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await startServer()
  console.log('Rooms are ready on http://localhost:54321')
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.stop().then(() => process.exit()))
}
