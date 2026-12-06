import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const processes = [
  spawn(process.execPath, ['--env-file-if-exists=.env', '--watch', 'backend/server.mjs'], {
    cwd: root, stdio: 'inherit', env: { ...process.env, DATA_DIR: 'backend/data' },
  }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], {
    cwd: fileURLToPath(new URL('../frontend/', import.meta.url)), stdio: 'inherit',
  }),
];
function stop(code = 0) {
  process.exitCode ||= code;
  for (const child of processes) child.kill();
}
for (const child of processes) {
  child.on('exit', code => stop(code ?? 0));
  child.on('error', error => { console.error(error.message); stop(1); });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
