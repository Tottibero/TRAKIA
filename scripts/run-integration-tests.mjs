import { spawn } from 'node:child_process'
import { getIntegrationProcessEnvironment } from './integration-database.mjs'

let env
try {
  env = getIntegrationProcessEnvironment()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', env })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} ${args.join(' ')} failed (${signal ?? code}).`))
    })
  })
}

try {
  // Authentication modules are loaded by AppModule in integration test processes.
  // This synthetic key keeps CLI tests independent of deployment credentials.
  env.JWT_SECRET = 'integration-test-secret-at-least-thirty-two-bytes'
  if (process.env.TRAKIA_SKIP_INTEGRATION_BUILD !== 'true') {
    await run('pnpm', ['--filter', '@trakia/contracts', 'build'])
    await run('pnpm', ['--filter', '@trakia/api', 'build'])
  }
  // Verify the effective TypeORM destination before the first schema-changing command.
  await run('pnpm', ['--filter', '@trakia/api', 'exec', 'node', 'test/verify-integration-database.mjs'])
  await run('pnpm', ['--filter', '@trakia/api', 'db:migration:run'])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/exercise-catalog.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/exercises-keys-http.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/training-plan-import-review.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/training-plan-imports-http.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/training-plans.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/training-plan-read.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/workout-plan-rescheduling.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/workout-execution-start.integration.test.mjs',
  ])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/workout-executions-online-http.integration.test.mjs',
  ])
  await run('pnpm', ['--filter', '@trakia/api', 'exec', 'node', '--test', 'test/users.integration.test.mjs'])
  await run('pnpm', [
    '--filter',
    '@trakia/api',
    'exec',
    'node',
    '--test',
    'test/auth-admin.integration.test.mjs',
  ])
  await run('pnpm', ['--filter', '@trakia/api', 'exec', 'node', '--test', 'test/health.e2e.test.mjs'])
  await run('pnpm', ['--filter', '@trakia/api', 'exec', 'node', '--test', 'test/auth.e2e.test.mjs'])
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
