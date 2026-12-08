import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Root lint policy for ASHENKEEP.
 *
 * Architectural guard (docs/03 §2, rule 1): src/sim/** is pure simulation. It may
 * not reach into Babylon, the renderer, the UI/audio/input/platform layers, or the
 * DOM. This is enforced here at lint time and again by tests/unit/sim-purity.test.ts.
 */
const FORBIDDEN_SIM_IMPORTS = [
  {
    group: [
      '@babylonjs/*',
      '@babylonjs',
      '**/render/**',
      '**/ui/**',
      '**/audio/**',
      '**/input/**',
      '**/platform/**',
    ],
    message:
      'src/sim must stay engine-free and DOM-free (docs/03 §2 rule 1). Move engine/UI code into src/render or src/ui.',
  },
  {
    group: ['**/debug/**'],
    message: 'src/sim must not depend on debug tooling. Inject flags through data instead.',
  },
];

const FORBIDDEN_SIM_GLOBALS = [
  {
    name: 'window',
    message: 'src/sim must be DOM-free (no window).',
  },
  {
    name: 'document',
    message: 'src/sim must be DOM-free (no document).',
  },
  {
    name: 'performance',
    message: 'src/sim must not read timers directly; the caller owns the clock.',
  },
  {
    name: 'requestAnimationFrame',
    message: 'src/sim must not schedule frames; core/loop owns the frame clock.',
  },
];

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'docs/**',
      'public/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      eqeqeq: ['error', 'always'],
      'prefer-const': 'error',
      'no-var': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: FORBIDDEN_SIM_IMPORTS,
        },
      ],
      'no-restricted-globals': ['error', ...FORBIDDEN_SIM_GLOBALS],
    },
  },
  {
    // Plain .mjs tooling and the flat config itself are outside tsconfig's program.
    files: ['tools/**/*.mjs', 'eslint.config.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['tests/**/*.ts', 'tools/**/*.mjs'],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
    },
  },
  {
    files: ['*.config.ts', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
);
