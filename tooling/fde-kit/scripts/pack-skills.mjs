#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skillsDir = join(kitRoot, 'skills');
const distDir = join(kitRoot, 'dist');

mkdirSync(distDir, { recursive: true });

const skills = readdirSync(skillsDir).filter((name) => {
  const dir = join(skillsDir, name);
  return statSync(dir).isDirectory() && existsSync(join(dir, 'SKILL.md'));
});

if (skills.length === 0) {
  console.error(`No skill directories with SKILL.md under ${skillsDir}`);
  process.exit(1);
}

for (const name of skills) {
  const target = join(distDir, `${name}.zip`);
  rmSync(target, { force: true });
  execFileSync('zip', ['-r', '-X', '-q', target, name], { cwd: skillsDir });
  console.log(`packed ${name}.zip`);
}

console.log(`\n${skills.length} skill(s) packed into ${distDir}`);