// Static checks only. Run without starting Docker Desktop or creating local secrets.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('../../', import.meta.url))
const env = { ...process.env }
delete env.COMPOSE_PROJECT_NAME
for (const line of readFileSync(new URL('../../.env.example', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!/^[A-Z_]+=/.test(line)) continue
  const [key, value] = line.split('=')
  env[key] = value || 'configcheck'
}

function config(...overlays) {
  const files = ['compose.yaml', ...overlays.map(name => 'compose.' + name + '.yaml')]
  const args = ['compose', '--env-file', '.env.example', '--profile', '*',
    ...files.flatMap(file => ['-f', file]), 'config', '--format', 'json']
  const result = JSON.parse(execFileSync('docker', args, { cwd, env, encoding: 'utf8' }))
  const { services } = result
  for (const [name, service] of Object.entries(services)) {
    for (const port of service.ports || []) {
      assert.ok(['web', 'mobile', 'postgres'].includes(name))
      assert.equal(port.host_ip, '127.0.0.1')
    }
    if (['mobile', 'android'].includes(name)) {
      for (const key of Object.keys(service.environment)) {
        assert.match(key, /^(EXPO_PUBLIC_|REACT_NATIVE_PACKAGER_HOSTNAME$)/)
      }
    }
  }
  if (services.web) {
    assert.equal(new URL(services.web.environment.DATABASE_URL).username, 'alohris_web')
    assert.equal(new URL(services.automation.environment.DATABASE_URL).username, 'alohris_automation')
    assert.ok(!services.automation.environment.JWT_SECRET)
    assert.ok(!services.web.depends_on.redis)
    assert.equal(services.automation.depends_on.redis.condition, 'service_healthy')
    assert.ok(services.web.volumes.find(v => v.source === 'private_reports')?.read_only)
  }
  console.log(files.join(' + '), 'OK')
  return result
}

const base = config()
assert.deepEqual(Object.keys(base.services).sort(), ['postgres', 'redis'])
assert.ok(!base.services.postgres.ports)
const dev = config('dev')
const legacy = config('dev', 'geopunch')
const prod = config('prod')
assert.equal(dev.services.postgres.ports.length,1)
assert.equal(legacy.services.postgres.ports.length,1)
assert.notEqual(dev.services.postgres.ports[0].published,legacy.services.postgres.ports[0].published)
assert.notEqual(dev.services.web.ports[0].published, legacy.services.web.ports[0].published)
assert.match(dev.services.web.healthcheck.test.join(' '), /\/api\/health/)
assert.match(legacy.services.web.healthcheck.test.join(' '), /\/login/)
for (const stack of [dev, prod, legacy]) {
  for (const [service, purpose] of [['web', 'web'], ['automation', 'job']]) {
    const keys = Object.keys(stack.services[service].environment)
    const credentials = keys.filter(key => /^t_[a-f0-9]{32}_/.test(key))
    assert.ok(credentials.every(key => stack !== legacy && key.endsWith('_' + purpose)))
  }
}
assert.equal(new Set([dev, legacy, prod].map(c => c.volumes.postgres_data.name)).size, 3)
assert.equal(dev.services.web.build.target, 'development')
assert.equal(legacy.services.automation.build.args.APP_SOURCE, 'infra/docker/probe')
assert.equal(prod.services.web.build.target, 'production')
assert.equal(prod.services.web.environment.AUTH_COOKIE_SECURE, 'true')
assert.ok(!prod.services.postgres.ports && !prod.services.mobile && !prod.services.android)
for (const service of ['web', 'automation']) {
  assert.ok(!prod.services[service].build.args?.APP_SOURCE)
}
assert.ok(!prod.services.postgres.volumes.some(v => v.target.includes('geopunch')))
for (const stack of [config('dev', 'geopunch', 'maps'), config('prod', 'maps')]) {
  assert.equal(stack.services.web.environment.MAP_TILE_UPSTREAM_URL, 'http://tiles/tile')
  assert.ok(!stack.services.tiles.ports)
}
