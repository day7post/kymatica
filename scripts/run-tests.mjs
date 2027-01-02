import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const testDir = path.resolve('tests');
const files = fs
  .readdirSync(testDir)
  .filter((f) => f.endsWith('.test.ts'))
  .sort()
  .map((f) => path.join(testDir, f));

const res = spawnSync(process.execPath, ['--no-warnings', '--test', ...files], { stdio: 'inherit' });
process.exit(res.status ?? 1);
