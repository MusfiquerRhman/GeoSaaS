import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, cpSync, renameSync, mkdtempSync, lstatSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const [flag, path, ...rest] = process.argv.slice(2)
if ((flag && flag !== '--geopunch') || rest.length) {
  throw new Error('Usage: node infra/docker/setup.mjs [--geopunch [path-to-GeoPunch]]')
}
const env = join(root, '.env')
if (!existsSync(env)) {
  const template = readFileSync(join(root, '.env.example'), 'utf8')
  const content = template.replace(/^([A-Z_]+(?:PASSWORD|SECRET))=$/gm,
    (_, key) => key + '=' + randomBytes(32).toString('hex'))
  writeFileSync(env, content, { flag: 'wx', mode: 0o600 })
  console.log('Created .env with independent random credentials.')
} else {
  console.log('Keeping existing .env unchanged.')
}

if (flag === '--geopunch') {
  const legacy = resolve(path || join(root, '../../GeoPunch'))
  const destination = join(root, '.docker-src')
  if (existsSync(destination)) {
    if (!['web/package-lock.json', 'mobile/package-lock.json', 'schema.sql'].every(file => existsSync(join(destination, file)))) {
      throw new Error('Incomplete .docker-src. Move the folder aside and repeat setup.')
    }
    console.log('Keeping existing snapshot. Move .docker-src aside before refreshing it.')
    process.exit(0)
  }
  const ddl = readFileSync(join(legacy, 'SQL', 'CREATE TABLES.sql'), 'utf8').replaceAll('\r\n', '\n')
  // Never feed unreviewed SQL or an export of real customer records to the initializer.
  const reviewed = [
    '596f712e2d48731fbd0f7ff4bba0faccd6dde19646d860cebb940ce63369edf3',
    'c822f55851c8269bc361b801042e2aa7ae40e0cc4b9843b7f9710f87ae5b2407', // Admin read-only flag
  ]
  if (!reviewed.includes(createHash('sha256').update(ddl).digest('hex'))) {
    throw new Error('GeoPunch DDL changed. Review the schema before updating its checksum.')
  }
  const temp = mkdtempSync(join(root, '.docker-src-'))
  const shared = ['app', 'assets', 'components', 'hooks', 'utils', 'package.json', 'package-lock.json', 'tsconfig.json']
  function snapshot(source, target, files) {
    const from = join(legacy, source)
    for (const item of [...shared, ...files]) {
      cpSync(join(from, item), join(temp, target, item), {
        recursive: true,
        filter(file) {
          const name = relative(from, file).replaceAll('\\', '/')
          if (['app/generated', 'public/uploads'].includes(name)) return false
          if (/(^|\/)(\.|node_modules$|build$|dist$|local\.properties$|credentials\.json$|google-services\.json$)/i.test(name)) return false
          if (/\.(jks|keystore|pem|p12|key|log|apk|aab|tsbuildinfo)$/i.test(name)) return false
          if (lstatSync(file).isSymbolicLink()) throw new Error('Unexpected link in ' + name)
          return true
        },
      })
    }
  }
  snapshot('geo_punch_next_app', 'web', ['prisma', 'public', 'next.config.ts', 'prisma.config.ts', 'proxy.ts', 'postcss.config.mjs'])
  snapshot('geo_punch', 'mobile', ['constants', 'context', 'modules', 'styles', 'app.config.ts', 'app.json', 'expo-env.d.ts'])
  writeFileSync(join(temp, 'schema.sql'), ddl)
  renameSync(temp, destination)
  console.log('Prepared local GeoPunch source snapshots and empty schema in .docker-src.')
}
