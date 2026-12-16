import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config({ ignores: ['**/dist/', '**/test-results/', '**/playwright-report/'] }, js.configs.recommended, ...tseslint.configs.strict, {
  files: ['packages/{kn5-parser,track-folder,validator}/src/**'],
  rules: {
    // These packages also run in a browser worker.
    'no-restricted-imports': ['error', { patterns: ['node:*'] }],
    'no-restricted-globals': ['error', 'Buffer', 'process', 'window', 'document'],
  },
});
