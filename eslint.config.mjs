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
      '@typescript-eslint/no-explicit-any': 'warn',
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
);
