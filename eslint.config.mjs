// ESLint flat config: TypeScript-aware strict rules, tuned for a small
// game codebase — strict on correctness, light on style (Prettier owns
// formatting; see .prettierrc.json). Complexity/size rules are warnings
// only: dispatch and validation functions are legitimately complex.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'tools/smoke/', 'coverage/'] },
  js.configs.recommended,
  // Typed rules need type information, so they apply to TypeScript only.
  ...tseslint.configs.strictTypeChecked.map((config) => ({
    ...config,
    files: ['**/*.ts'],
  })),
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      // Visibility, not a gate: the codebase has legitimately complex
      // dispatch/validation functions (replay, Game loop). Thresholds
      // flag only the egregious tail.
      complexity: ['warn', 20],
      'max-lines': ['warn', { max: 500, skipBlankLines: true, skipComments: true }],
      'max-params': ['warn', 6],
      // Assertions are the approved idiom for loop-guaranteed indexed
      // access under noUncheckedIndexedAccess (see the flag pass).
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // Node tooling runs on Node globals, not DOM. (server/ declares its
    // own /* global */ header, so it is left out here.)
    files: ['tools/**/*.mjs'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        console: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
        setInterval: 'readonly',
        clearTimeout: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
      },
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      // The sim is pure and explicit; occasional deliberate `any` is fine
      // in test scaffolding, but src/ stays typed.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      // Test hooks and effects are vi.fn() mocks with no `this` to lose,
      // and tests round-trip JSON / read three.js generic-any geometry.
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      // Numbers and booleans stringify unambiguously; objects, null and
      // undefined still error so accidental `[object Object]` stays caught.
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
    },
  },
  {
    // Boundary contract (README): sim/, content/ and core/ are pure TS —
    // headless, no DOM, no three.js, no presentation/orchestration imports.
    files: ['src/sim/**/*.ts', 'src/content/**/*.ts', 'src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three', 'three/*'],
              message: 'sim/content/core must stay headless: no three.js.',
            },
            {
              group: ['**/render/**', '**/audio/**', '**/ui/**', '**/game/**'],
              message: 'sim/content/core must not depend on presentation or orchestration.',
            },
          ],
        },
      ],
    },
  },
);
