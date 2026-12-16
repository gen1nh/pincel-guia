import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist', 'node_modules', 'playwright-report', 'test-results'] },
  ...tseslint.configs.recommended,
  // Official React hooks plugin (eslint-plugin-react-hooks, MIT).
  // Only the classic rules are on for now: the v7 recommended set also
  // enables the React Compiler rules (refs, set-state-in-effect,
  // immutability, ...), which flag 33 pre-existing patterns in this
  // codebase. Turning those on is its own PR, not a drive-by.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
];
