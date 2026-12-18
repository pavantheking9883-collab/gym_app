import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export function createBaseEslintConfig() {
  return tseslint.config(
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      ignores: ['dist/**', '.next/**', 'node_modules/**', 'coverage/**'],
    },
    {
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/no-explicit-any': 'error',
      },
    },
  );
}
