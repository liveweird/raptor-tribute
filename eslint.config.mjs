// ESLint flat config: TypeScript-aware recommended rules, tuned for a
// small game codebase — strict on correctness, light on style (Prettier
// owns formatting; see .prettierrc.json).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'tools/smoke/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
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
