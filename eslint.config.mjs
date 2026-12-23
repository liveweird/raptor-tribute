// ESLint flat config: TypeScript-aware strict rules, tuned for a small
// game codebase — strict on correctness, light on style (Prettier owns
// formatting; see .prettierrc.json). Complexity/size rules are warnings
// only: dispatch and validation functions are legitimately complex.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'tools/smoke/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // Visibility, not a gate: the codebase has legitimately complex
      // dispatch/validation functions (replay, Game loop). Thresholds
      // flag only the egregious tail. strict-type-checked was evaluated
      // and measured at 312 errors; see BACKLOG.
      complexity: ['warn', 20],
      'max-lines': ['warn', { max: 500, skipBlankLines: true, skipComments: true }],
      'max-params': ['warn', 6],
      // Assertions are the approved idiom for loop-guaranteed indexed
      // access under noUncheckedIndexedAccess (see the flag pass).
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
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
