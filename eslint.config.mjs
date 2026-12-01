import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // eslint-plugin-react-hooks 7 (with Next 16.4) added React-Compiler-era rules.
    // The existing pages load data with setState inside effects and define a few
    // small helper components inline; those patterns work and are not bugs.
    // Kept as warnings so new code sees them while the old pages are tidied gradually.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Standalone Node bootstrap scripts (run with `node`, CommonJS) — not app code.
    "seed-superadmin.js",
    "seed-demo.js",
  ]),
]);

export default eslintConfig;
