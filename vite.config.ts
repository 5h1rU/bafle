import { defineConfig } from "vite-plus";

// The workspace's own config for Vite+, read by `vp lint`, `vp fmt` and `vp
// check` wherever they run in it. The app's Vite and each package's Vitest are
// configured beside them, in `packages/*/vite.config.ts` and
// `packages/*/vitest.config.ts`; this one builds and serves nothing.

export default defineConfig({
  lint: {
    // `vp check` checks the types too, with tsrs (TypeScript 7 in Rust) over
    // every tsconfig of the workspace, in the same pass as the rules.
    options: { typeAware: true, typeCheck: true },
    plugins: ["typescript"],
    categories: { correctness: "off" },
    ignorePatterns: [
      "**/dist/**",
      "**/node_modules/**",
      "**/*.d.ts",
      "packages/web/public/**",
      "blog/site/**",
      ".agents/**",
      ".claude/**",
    ],
    rules: {
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
      "typescript/no-explicit-any": "error",
      "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "sort-imports": ["error", { ignoreDeclarationSort: true, ignoreCase: false }],
    },
  },
  fmt: {
    printWidth: 100,
    // An article is published as it was written (`blog/site`).
    ignorePatterns: [".agents/**", ".claude/**", "CLAUDE.md", "skills-lock.json", "blog/site/**"],
  },
});
