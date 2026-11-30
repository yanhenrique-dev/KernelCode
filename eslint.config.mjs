import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "build", "host/build", "target", "src-tauri/target"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      // The compiler rules in the plugin's recommended set flag patterns this
      // codebase uses on purpose. Keep the two that catch real bugs.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // TypeScript resolves globals; the base rule cannot see them.
      "no-undef": "off",
      // Underscore marks bindings kept for signature compatibility.
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      // Empty catches are deliberate: a failed probe must not break the UI.
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  {
    files: ["src/**/*.test.{ts,tsx}"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  // Dependency Rule, rule 1 of docs/ARCHITECTURE.md: `shared/` is the
  // innermost layer and depends on nothing above it. A helper that needs the
  // bridge belongs in `platform/` or in a feature, not in `shared/`.
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "**/platform/**",
                "**/features/**",
                "**/app/**",
                "**/integrations/**",
                "@/platform/**",
                "@/features/**",
                "@/app/**",
                "@/integrations/**",
              ],
              message:
                "shared/ is the innermost layer: it may not import platform, features, app or integrations. Move the pure helper into shared/ instead.",
            },
          ],
        },
      ],
    },
  },
);
