import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

// Preset completo do React Compiler travado: todas as regras em error
// (inclusive as que o preset deixa em warn), para regressão não entrar
// silenciosa. Passava com 0 mensagens quando foi ligado (17/12/2026).
const reactHooksRules = Object.fromEntries(
  Object.keys(reactHooks.configs['recommended-latest'].rules).map((rule) => [
    rule,
    'error',
  ]),
);

export default [
  { ignores: ['dist', 'node_modules', 'playwright-report', 'test-results'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooksRules,
  },
];
