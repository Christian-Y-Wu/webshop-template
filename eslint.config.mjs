import next from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', '.studio/**'] },
  ...next,
  ...typescript,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Reading localStorage after mount and putting it in state is exactly
      // how a static page gets a visitor's own cart. The rule can't tell that
      // from a derived value, and there are a dozen such places here.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
];

export default config;
