import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypeScript,
  { rules: { curly: ["error", "multi-line"] } },
  globalIgnores([".next/**", "playwright-report/**", "test-results/**"]),
]);
