// Type-checks every published subpath of the built package with skipLibCheck off.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const subpaths = Object.keys(pkg.exports).filter((k) => k !== './package.json');
const dir = '.dts-check';
let failed = false;

rmSync(dir, { recursive: true, force: true });
mkdirSync(dir);
const imports = subpaths.map((k, i) => `import * as m${i} from '${pkg.name}${k.slice(1)}';\nexport const k${i} = m${i};`);
// Catches core types that differ between declaration files.
const wiring = [
  `import { UiPath } from '${pkg.name}/core';`,
  `import { UiPath as ServiceClient } from '${pkg.name}/services';`,
  `import { Attachments } from '${pkg.name}/attachments';`,
  `declare const sdk: UiPath;`,
  `export const attachments = new Attachments(sdk);`,
  `declare const client: ServiceClient;`,
  `export const core: UiPath = client;`,
  `export const cached: Attachments = client.attachments;`,
  `export const separate = new Attachments(client);`,
  // A consumer subclass may declare its own baseUrl, so the class must not publish a private one
  `export class OwnBaseUrl extends Attachments { baseUrl = 'https://example.com'; }`,
];
writeFileSync(join(dir, 'main.ts'), [...imports, ...wiring].join('\n'));

// Each environment runs alone, because the DOM lib and @types/node together
// would hide a name that only one of them declares.
const environments = [
  ['browser', { lib: ['es2022', 'dom'], types: [] }],
  ['node', { lib: ['es2022'], types: ['node'] }],
];

for (const [moduleResolution, module] of [['bundler', 'esnext'], ['nodenext', 'nodenext']]) {
  for (const [environment, { lib, types }] of environments) {
    const label = `${environment}/${moduleResolution}`;
    const config = join(dir, `tsconfig.${environment}.${moduleResolution}.json`);
    writeFileSync(config, JSON.stringify({
      compilerOptions: { target: 'es2022', module, moduleResolution, strict: true, noEmit: true, skipLibCheck: false, types, lib },
      files: ['main.ts'],
    }));
    try {
      execFileSync(process.execPath, [tsc, '-p', config], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      console.log(`${label}: ok (${subpaths.length} subpaths)`);
    } catch (error) {
      failed = true;
      const lines = String(error.stdout ?? '').split('\n').filter((l) => l.includes('error TS'));
      if (lines.length) {
        console.error(`${label}: ${lines.length} errors\n${lines.slice(0, 20).join('\n')}`);
      } else {
        console.error(`${label}: tsc failed\n${error.stderr || error.stdout || error.message}`);
      }
    }
  }
}

rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
