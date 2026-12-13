// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,// 识别node全局变量: process, __dirname
        ...globals.jest,// 识别jest全局变量: it, expect, describe
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',// 允许使用 any 类型
      '@typescript-eslint/no-floating-promises': 'warn',// 警告未处理的 Promise
      // 存量代码 any 风格较多：no-unsafe-* 系列降为警告（不阻断 CI 门禁），新代码应逐步类型化
      '@typescript-eslint/no-unsafe-argument': 'warn',// 警告不安全的参数
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      // 「接口签名一致性的 async」是合法形态（如 storage 接口实现、passport 策略），降为警告
      '@typescript-eslint/require-await': 'warn',
      // _ 前缀豁免：解构剥离字段 / 预留参数的主流约定（_password、_recipientId）
      '@typescript-eslint/no-unused-vars': [
        'error',
        { varsIgnorePattern: '^_', argsIgnorePattern: '^_' },
      ],
      // declare global { namespace Express } 类型增强是 passport 社区标准写法，仅放行声明式 namespace
      '@typescript-eslint/no-namespace': ['error', { allowDeclarations: true }],
      // interface User extends JwtPayload {} 是扩展 Express.User 的标准形态
      '@typescript-eslint/no-empty-object-type': [
        'error',
        { allowInterfaces: 'with-single-extends' },
      ],
      'prettier/prettier': 'error',// Prettier格式不满足时，ESLint直接报error（阻断lint）
    },
  },
);
