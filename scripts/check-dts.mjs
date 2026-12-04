// Type-checks every published subpath of the built package with skipLibCheck off.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const subpaths = Object.keys(pkg.exports).filter((k) => k !== './package.json');
const dir = '.dts-check';
let failed = false;

rmSync(dir, { recursive: true, force: true });
mkdirSync(dir);
const imports = subpaths.map((k, i) => `import * as m${i} from '${pkg.name}${k.slice(1)}';\nexport const k${i} = m${i};`);
// Passing a UiPath from /core into a service of another subpath catches core types that
// do not match across declaration files. /attachments is where the mismatch was reported.
const wiring = [
  `import { UiPath } from '${pkg.name}/core';`,
  `import { Attachments } from '${pkg.name}/attachments';`,
  `declare const sdk: UiPath;`,
  `export const attachments = new Attachments(sdk);`,
];
writeFileSync(join(dir, 'main.ts'), [...imports, ...wiring].join('\n'));

for (const [moduleResolution, module] of [['bundler', 'esnext'], ['nodenext', 'nodenext']]) {
  const config = join(dir, `tsconfig.${moduleResolution}.json`);
  writeFileSync(config, JSON.stringify({
    compilerOptions: { target: 'es2022', module, moduleResolution, strict: true, noEmit: true, skipLibCheck: false, types: ['node'], lib: ['es2022', 'dom'] },
    files: ['main.ts'],
  }));
  try {
    execFileSync('npx', ['tsc', '-p', config], { encoding: 'utf8' });
    console.log(`${moduleResolution}: ok (${subpaths.length} subpaths)`);
  } catch (error) {
    failed = true;
    const lines = String(error.stdout).split('\n').filter((l) => l.includes('error TS'));
    console.error(`${moduleResolution}: ${lines.length} errors\n${lines.slice(0, 20).join('\n') || error.message}`);
  }
}

rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
