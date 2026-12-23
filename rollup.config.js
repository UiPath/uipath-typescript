import resolve from '@rollup/plugin-node-resolve';  // Resolves node_modules dependencies
import commonjs from '@rollup/plugin-commonjs';     // Converts CommonJS modules to ES6
import typescript from '@rollup/plugin-typescript'; // Compiles TypeScript to JavaScript
import dts from 'rollup-plugin-dts';              // Generates TypeScript declaration files
import json from '@rollup/plugin-json';           // Imports JSON files as ES6 modules
import alias from '@rollup/plugin-alias';         // Path alias support (@/ -> src/)
import builtins from 'builtin-modules';           // List of Node.js built-in modules (fs, crypto, etc.)
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

// Get __dirname equivalent in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const allDependencies = [
  ...Object.keys(pkg.dependencies || {}),
  ...Object.keys(pkg.optionalDependencies || {}),
  ...Object.keys(pkg.peerDependencies || {}),         // Installed by the app (e.g. @uipath/robot for local-robot)
  ...builtins                                     // Node.js built-in modules - part of Node.js core, no installation needed (crypto, fs, path, etc.)
];

// Path alias configuration (@/ -> src/)
const aliasConfig = {
  entries: [
    { find: /^@\/(.*)/, replacement: path.resolve(__dirname, 'src/$1') }
  ]
};

// Base plugins configuration for Node.js and ESM/CJS builds
const createPlugins = (isBrowser) => [
  alias(aliasConfig),              // Path alias resolution (@/ -> src/)
  resolve({
    browser: isBrowser,        // When true: resolve browser-compatible versions of modules (e.g., polyfills)
    preferBuiltins: !isBrowser // When false: prefer Node.js built-ins (crypto, fs) over browser polyfills
  }),
  commonjs({
    transformMixedEsModules: true, // Handle packages that mix ESM and CommonJS
    ignoreTryCatch: false          // Don't ignore try-catch when transforming
  }),
  json(),                          // Allow importing JSON files as modules
  typescript({
    tsconfig: './tsconfig.json',
    declaration: false,
    sourceMap: false,
    declarationMap: false
  })
];

// Browser-specific plugins for UMD build
const createBrowserPlugins = () => [
  alias(aliasConfig),              // Path alias resolution (@/ -> src/)
  resolve({
    browser: true,
    preferBuiltins: false
  }),
  commonjs({
    transformMixedEsModules: true,
    ignoreTryCatch: false
  }),
  json(),
  typescript({
    tsconfig: './tsconfig.json',
    declaration: false,
    sourceMap: false,
    declarationMap: false
  })
];

// Rollup build configurations for different output formats
const configs = [
  // ESM bundle (for Node.js and modern bundlers like Vite, Webpack etc.)
  {
    input: 'src/index.ts',              // Entry point of the SDK
    output: {
      file: 'dist/index.mjs',          // Output as .mjs for explicit ESM
      format: 'es',
      inlineDynamicImports: true
    },
    plugins: createPlugins(false),
    external: allDependencies
  },

  // CommonJS bundle (for Node.js and older bundlers)
  {
    input: 'src/index.ts',              // Entry point of the SDK
    output: {
      file: 'dist/index.cjs',          // Output as .cjs for explicit CommonJS
      format: 'cjs',
      exports: 'named',
      inlineDynamicImports: true
    },
    plugins: createPlugins(false),
    external: allDependencies
  },

  // UMD bundle (for browsers via script tag or older bundlers)
  {
    input: 'src/index.ts',              // Entry point of the SDK
    output: {
      file: 'dist/index.umd.js',       // Output as UMD for universal compatibility
      format: 'umd',                    // Universal Module Definition format
      name: 'UiPath',                   // Global variable name when loaded via script tag
      inlineDynamicImports: true
    },
    plugins: createBrowserPlugins()
  },

  // Main type definitions
  {
    input: 'src/index.ts',
    output: {
      file: 'dist/index.d.ts',
      format: 'es'
    },
    plugins: [alias(aliasConfig), dts()]
  }
];

// Service-level entry points for modular imports
const serviceEntries = [
  {
    name: 'core',
    input: 'src/core/index.ts',
    output: 'core/index'
  },
  {
    name: 'services',
    input: 'src/services/client.ts',
    output: 'services/index'
  },
  {
    name: 'entities',
    input: 'src/services/data-fabric/index.ts',
    output: 'entities/index'
  },
  {
    name: 'tasks',
    input: 'src/services/action-center/index.ts',
    output: 'tasks/index'
  },
  {
    name: 'assets',
    input: 'src/services/orchestrator/assets/index.ts',
    output: 'assets/index'
  },
  {
    name: 'resources',
    input: 'src/resources/index.ts',
    output: 'resources/index'
  },
  {
    name: 'jobs',
    input: 'src/services/orchestrator/jobs/index.ts',
    output: 'jobs/index'
  },
  {
    name: 'attachments',
    input: 'src/services/orchestrator/attachments/index.ts',
    output: 'attachments/index'
  },
  {
    name: 'queues',
    input: 'src/services/orchestrator/queues/index.ts',
    output: 'queues/index'
  },
  {
    name: 'buckets',
    input: 'src/services/orchestrator/buckets/index.ts',
    output: 'buckets/index'
  },
  {
    name: 'processes',
    input: 'src/services/orchestrator/processes/index.ts',
    output: 'processes/index'
  },
  {
    name: 'cases',
    input: 'src/services/maestro/cases/index.ts',
    output: 'cases/index'
  },
  {
    name: 'maestro-processes',
    input: 'src/services/maestro/processes/index.ts',
    output: 'maestro-processes/index'
  },
  {
    name: 'conversational-agent',
    input: 'src/services/conversational-agent/index.ts',
    output: 'conversational-agent/index'
  },
  {
    // Browser only; loads @uipath/robot with a dynamic import() and is never imported by the main entry
    name: 'local-robot',
    input: 'src/services/conversational-agent/local-robot/index.ts',
    output: 'local-robot/index'
  },
  {
    name: 'feedback',
    input: 'src/services/agents/feedback/index.ts',
    output: 'feedback/index'
  },
  {
    name: 'agent-memory',
    input: 'src/services/agents/memory/index.ts',
    output: 'agent-memory/index'
  },
  {
    name: 'traces',
    input: 'src/services/observability/traces/index.ts',
    output: 'traces/index'
  },
  {
    name: 'document-understanding',
    input: 'src/services/document-understanding/index.ts',
    output: 'document-understanding/index'
  },
  {
    name: 'orchestrator-du-module',
    input: 'src/services/orchestrator/du-module/index.ts',
    output: 'orchestrator-du-module/index'
  },
  {
    name: 'agents',
    input: 'src/services/agents/index.ts',
    output: 'agents/index'
  },
  {
    name: 'agenthub',
    input: 'src/services/agenthub/index.ts',
    output: 'agenthub/index'
  },
  {
    name: 'governance',
    input: 'src/services/governance/index.ts',
    output: 'governance/index'
  },
  {
    name: 'notifications',
    input: 'src/services/notification/index.ts',
    output: 'notifications/index'
  },
  {
    name: 'functions',
    input: 'src/services/orchestrator/functions/index.ts',
    output: 'functions/index'
  },
  {
    name: 'folders',
    input: 'src/services/orchestrator/folders/index.ts',
    output: 'folders/index'
  },
  {
    name: 'triggers',
    input: 'src/services/orchestrator/triggers/index.ts',
    output: 'triggers/index'
  },
  {
    name: 'orchestrator-users',
    input: 'src/services/orchestrator/users/index.ts',
    output: 'orchestrator-users/index'
  },
  {
    name: 'settings',
    input: 'src/services/platform/settings/index.ts',
    output: 'settings/index'
  },
  {
    name: 'business-apps',
    input: 'src/services/maestro/business-apps/index.ts',
    output: 'business-apps/index'
  },
  {
    name: 'users',
    input: 'src/services/platform/users/index.ts',
    output: 'users/index'
  },
  {
    name: 'connections',
    input: 'src/services/integration-service/index.ts',
    output: 'connections/index'
  },
  {
    name: 'roles',
    input: 'src/services/platform/roles/index.ts',
    output: 'roles/index'
  },
  {
    name: 'groups',
    input: 'src/services/platform/groups/index.ts',
    output: 'groups/index'
  },
  {
    name: 'directory',
    input: 'src/services/platform/directory/index.ts',
    output: 'directory/index'
  },
  {
    name: 'ontologies',
    input: 'src/services/ontology/index.ts',
    output: 'ontologies/index'
  }
];

// Keep the service client and modular imports on the same classes in
// declarations. A second copy would have incompatible private fields.
const serviceImports = new Map(
  serviceEntries.filter(({ input }) => input.endsWith('/index.ts')).map(({ input, name }) => [
    input.replace(/^src\//, '@/').replace(/\/index\.ts$/, ''),
    `${pkg.name}/${name}`
  ])
);

const reuseServiceModules = {
  name: 'reuse-service-modules',
  resolveId(source) {
    const id = serviceImports.get(source);
    if (id) return { id, external: true };
  }
};

const bundleOnlyServiceClient = {
  name: 'bundle-only-service-client',
  generateBundle(_, bundle) {
    const source = path.resolve(__dirname, 'src') + path.sep;
    const client = path.resolve(__dirname, 'src/services/client.ts');
    const inlined = Object.values(bundle)
      .flatMap((chunk) => Object.keys(chunk.modules ?? {}))
      .filter((id) => id.startsWith(source) && id !== client);
    if (inlined.length > 0) {
      this.error(`The services client must import SDK code through its subpath entry points, but its declarations inline ${inlined.map((id) => path.relative(__dirname, id)).join(', ')}.`);
    }
  }
};

// Generate ESM and CJS builds of all service entries, which share their common code in dist/chunks
const serviceInputs = Object.fromEntries(serviceEntries.map(({ input, output }) => [output, input]));

// ESM bundle
configs.push({
  input: serviceInputs,
  output: { dir: 'dist', format: 'es', entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs' },
  plugins: createPlugins(false),
  external: allDependencies
});

// CommonJS bundle
configs.push({
  input: serviceInputs,
  output: { dir: 'dist', format: 'cjs', exports: 'named', entryFileNames: '[name].cjs', chunkFileNames: 'chunks/[name]-[hash].cjs' },
  plugins: createPlugins(false),
  external: allDependencies
});

// Type definitions reference only modules shipped in this package.
serviceEntries.forEach(({ name, input, output }) => {
  configs.push({
    input,
    output: { file: `dist/${output}.d.ts`, format: 'es' },
    plugins: [...(name === 'services' ? [reuseServiceModules, bundleOnlyServiceClient] : []), alias(aliasConfig), dts()]
  });
});

// Export all build configurations
export default configs;
