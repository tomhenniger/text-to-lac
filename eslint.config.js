import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import texte from './tools/eslint-texte.js';

const forbiddenSinks = [
  { selector: "MemberExpression[property.name=/^(innerHTML|outerHTML|insertAdjacentHTML)$/]", message: 'Kein HTML aus Zeichenketten.' },
  { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Kein HTML aus Zeichenketten.' },
];

export default tseslint.config(
  { ignores: ['tests/fixtures/v1', 'dist', 'node_modules', 'public', '.pruefstand', '.harness', 'test-results', 'playwright-report', 'docs/design'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // Bildpuffer werden im Kern per Index gelesen; die Grenzen sichern die Schleifen.
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/consistent-type-imports': 'error',
      // Node übersetzt outline.ts ohne tsconfig; die Typen von opentype.js hängen deshalb an der Datei.
      '@typescript-eslint/triple-slash-reference': ['error', { path: 'always' }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-syntax': ['error', ...forbiddenSinks],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/engine/**', 'src/dev/**', '**/*.test.ts'],
    plugins: { texte: { rules: { fest: texte } } },
    rules: { 'texte/fest': 'error' },
  },
  {
    files: ['src/engine/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'navigator', 'localStorage', 'fetch', 'Image', 'DOMParser', 'process', 'Buffer', 'performance'].map((name) => ({
          name,
          message: 'Die Engine läuft ohne DOM, Netz und Laufzeitumgebung.',
        })),
      ],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Zufall nur über einen Startwert.' }],
    },
  },
);
