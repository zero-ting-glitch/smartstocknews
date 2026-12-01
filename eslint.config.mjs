import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // 历史采集脚本和解析器使用第三方动态载荷；逐步收敛，不让旧债掩盖页面错误。
    files: ["scripts/**/*.ts", "scripts/**/*.js", "src/lib/collector/**/*.ts", "src/lib/static-data.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".reference/**",
    "Docker/**",
    "personal-memory-source/**",
  ]),
]);

export default eslintConfig;
