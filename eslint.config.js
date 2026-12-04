import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import tseslint from 'typescript-eslint'

// Physical (left/right) layout utilities break RTL — use ms/me/ps/pe/start/end.
const physical = String.raw`(^|\s)-?(ml|mr|pl|pr|left|right|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|border-l|border-r|text-left|text-right|float-left|float-right)(-|\s|$)`

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'playwright-report', 'test-results', 'design'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended, jsxA11y.flatConfigs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-restricted-syntax': [
        'error',
        {
          selector: `JSXAttribute[name.name='className'] Literal[value=/${physical}/]`,
          message: 'Use logical utilities (ms/me/ps/pe/start/end/text-start) — RTL first.',
        },
        {
          selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=/${physical}/]`,
          message: 'Use logical utilities (ms/me/ps/pe/start/end/text-start) — RTL first.',
        },
      ],
    },
  },
  {
    // shared component modules (export helpers next to components), the router, providers exporting hooks
    files: ['src/components/**', 'src/app/router.tsx', 'src/features/**/*Provider.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
)
