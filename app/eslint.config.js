// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // These three rules target the React Compiler, which this app does not use
    // (app.json: reactCompiler false). They misreport Reanimated shared-value
    // writes (`sv.value = ...`), intentional randomness in one-shot animations,
    // and syncing fetched data into editable form state.
    rules: {
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-effect': 'off',
    },
  },
]);
