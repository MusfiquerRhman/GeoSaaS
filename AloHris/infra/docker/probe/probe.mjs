// Local infrastructure test only. Never consumes a business queue or an outbox.
import { Queue, Worker } from 'bullmq'
import pg from 'pg'
import { randomUUID } from 'node:crypto'

const name = 'alohris-docker-probe'
const url = new URL(process.env.REDIS_URL)
const connection = {
  host: url.hostname, port: Number(url.port), password: url.password,
  maxRetriesPerRequest: null,
}
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 4000 })
const report = error => console.error(error.message)

if (process.argv[2] === 'check') {
  // Check the real worker by asking it to run a query and validating the response.
  const queue = new Queue(name, { connection: { ...connection, maxRetriesPerRequest: 1 } })
  queue.on('error', report)
  const timer = setTimeout(() => process.exit(1), 8000)
  const job = await queue.add('select-one', {}, {
    jobId: randomUUID(), removeOnComplete: { age: 60, count: 20 }, removeOnFail: 10,
  })
  try {
    for (;;) {
      const current = await queue.getJob(job.id)
      if (current?.returnvalue === 1) break
      if (current?.failedReason) throw new Error(current.failedReason)
      await new Promise(resolve => setTimeout(resolve, 150))
    }
    console.log('BullMQ job and PostgreSQL SELECT 1 passed.')
  } finally {
    await queue.close()
    clearTimeout(timer)
  }
} else {
  const worker = new Worker(name, async job => {
    if (job.name !== 'select-one') throw new Error('Unexpected probe job')
    const result = await db.query('SELECT 1 AS ok')
    return result.rows[0].ok
  }, { connection })
  worker.on('error', report)
  db.on('error', report)
  await worker.waitUntilReady()
  console.log('Docker probe ready. HRIS workers are disabled.')
  const close = async () => {
    await worker.close()
    await db.end()
  }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
