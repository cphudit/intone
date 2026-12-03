import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import svelteConfig from './app/svelte.config.js';

// The app holds a live microphone. Any path that turns a string into markup or
// code is a way for injected content to listen in, so these are errors, not
// warnings. See docs/ARCHITECTURE.md, "Security".
const NO_MARKUP_SINKS = 'Render text with textContent or Svelte markup; HTML sinks are banned (docs/ARCHITECTURE.md#security).';

export default defineConfig(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'test-audio/**', 'bench/.venv/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  svelte.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    files: ['app/sw/**/*.js'],
    // __PRECACHE__ is filled in by the build (vite.config.ts).
    languageOptions: { globals: { ...globals.serviceworker, __PRECACHE__: 'readonly' } },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.svelte'],
        svelteConfig,
      },
    },
  },
  {
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: NO_MARKUP_SINKS },
        { property: 'outerHTML', message: NO_MARKUP_SINKS },
        { property: 'insertAdjacentHTML', message: NO_MARKUP_SINKS },
        { property: 'createContextualFragment', message: NO_MARKUP_SINKS },
        { object: 'document', property: 'write', message: NO_MARKUP_SINKS },
        { object: 'document', property: 'writeln', message: NO_MARKUP_SINKS },
      ],
      'svelte/no-at-html-tags': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
);
