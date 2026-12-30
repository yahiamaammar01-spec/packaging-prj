// Starts an isolated backend for end-to-end tests: fresh SQLite database + separate upload folder,
// migrated with Alembic and seeded with reference data, demo products and a test admin.
// It never touches the development database (backend/dev.db) or a production database.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E } from './env.mjs';

const backend = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend');
const python = [join(backend, '.venv', 'Scripts', 'python.exe'), join(backend, '.venv', 'bin', 'python')].find(existsSync) ?? 'python';

for (const p of ['e2e.db', 'e2e-uploads']) rmSync(join(backend, p), { recursive: true, force: true });

const env = {
  ...process.env,
  DATABASE_URL: 'sqlite:///./e2e.db',
  JWT_SECRET: E2E.jwtSecret,
  CORS_ORIGINS: E2E.frontendUrl,
  UPLOAD_DIR: './e2e-uploads',
  FIRST_ADMIN_EMAIL: E2E.adminEmail,
  FIRST_ADMIN_PASSWORD: E2E.adminPassword,
  // Many logins/forms happen in a few seconds during a test run.
  RATE_LIMIT_AUTH_PER_MINUTE: '1000',
  RATE_LIMIT_PUBLIC_FORMS_PER_MINUTE: '1000',
};

for (const args of [['-m', 'alembic', 'upgrade', 'head'], ['-m', 'app.seed', '--demo']]) {
  const r = spawnSync(python, args, { cwd: backend, env, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const server = spawn(python, ['-m', 'uvicorn', 'app.main:app', '--port', String(E2E.backendPort)], { cwd: backend, env, stdio: 'inherit' });
const stop = () => server.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => process.exit(code ?? 0));
