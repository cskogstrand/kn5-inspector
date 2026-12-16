import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(js.configs.recommended, ...tseslint.configs.strict, {
  files: ['packages/kn5-parser/src/**'],
  rules: {
    // The parser also runs in a browser worker.
    'no-restricted-imports': ['error', { patterns: ['node:*'] }],
    'no-restricted-globals': ['error', 'Buffer', 'process', 'window', 'document'],
  },
});
