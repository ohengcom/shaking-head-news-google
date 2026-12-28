import fs from 'node:fs'
import path from 'node:path'

const rootDir = process.cwd()
const standaloneDir = path.join(rootDir, '.next', 'standalone')
const serverEntry = path.join(standaloneDir, 'server.js')
const staticSrc = path.join(rootDir, '.next', 'static')
const staticDest = path.join(standaloneDir, '.next', 'static')
const publicSrc = path.join(rootDir, 'public')
const publicDest = path.join(standaloneDir, 'public')
const standalonePkgPath = path.join(standaloneDir, 'package.json')

if (!fs.existsSync(serverEntry)) {
  console.error('[prepare:standalone] Missing .next/standalone/server.js. Run "pnpm build" first.')
  process.exit(1)
}

function copyDirRecursive(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.cpSync(src, dest, { recursive: true, force: true })
}

if (fs.existsSync(staticSrc)) {
  copyDirRecursive(staticSrc, staticDest)
  console.log('[prepare:standalone] Copied .next/static -> .next/standalone/.next/static')
} else {
  console.warn('[prepare:standalone] Warning: .next/static not found.')
}

if (fs.existsSync(publicSrc)) {
  copyDirRecursive(publicSrc, publicDest)
  console.log('[prepare:standalone] Copied public -> .next/standalone/public')
} else {
  console.log('[prepare:standalone] No public/ directory found; skipping.')
}

const serverSource = fs.readFileSync(serverEntry, 'utf8')
const looksEsm =
  /^\s*(?:import\s|export\s)/m.test(serverSource) && !/\brequire\s*\(/.test(serverSource)

const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
const appVersion = typeof rootPkg.version === 'string' && rootPkg.version.trim() ? rootPkg.version.trim() : '2026.12.28+v2'

const minimalPkg = {
  name: 'shaking-head-news-google-standalone',
  private: true,
  version: appVersion,
  ...(looksEsm ? { type: 'module' } : {}),
  engines: {
    node: '>=24',
  },
  scripts: {
    start: 'node server.js',
  },
}

if (!fs.existsSync(standalonePkgPath)) {
  fs.writeFileSync(standalonePkgPath, `${JSON.stringify(minimalPkg, null, 2)}\n`, 'utf8')
  console.log(
    `[prepare:standalone] Generated .next/standalone/package.json (v${appVersion}, format: ${looksEsm ? 'ESM' : 'CJS'})`
  )
} else {
  const existing = JSON.parse(fs.readFileSync(standalonePkgPath, 'utf8'))
  if (looksEsm && existing.type !== 'module') {
    existing.type = 'module'
  }
  if (!looksEsm && existing.type === 'module') {
    delete existing.type
  }
  existing.version = appVersion
  existing.engines = { ...(existing.engines || {}), node: '>=24' }
  existing.scripts = { ...(existing.scripts || {}), start: 'node server.js' }
  fs.writeFileSync(standalonePkgPath, `${JSON.stringify(existing, null, 2)}\n`, 'utf8')
  console.log(
    `[prepare:standalone] Verified .next/standalone/package.json (v${appVersion}, format: ${looksEsm ? 'ESM' : 'CJS'})`
  )
}

console.log('[prepare:standalone] Standalone bundle ready at .next/standalone')
