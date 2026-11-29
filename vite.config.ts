import foldkit from "@foldkit/oxlint-plugin/recommended.json" with { type: "json" };
import { defineConfig } from "vite-plus";

// The workspace's own config for Vite+, read by `vp lint`, `vp fmt` and `vp
// check` wherever they run in it. The app's Vite and each package's Vitest are
// configured beside them, in `packages/*/vite.config.ts` and
// `packages/*/vitest.config.ts`; this one builds and serves nothing.

const WEB = "packages/web/";

// What JSON says of a rule is a string to TypeScript; each is read as the
// level it names, so that a level the linter does not know fails here.
const LEVELS = ["off", "warn", "error"] as const;
type Level = (typeof LEVELS)[number];
const levelOf = (level: string): Level => {
  const known = LEVELS.find((each) => each === level);
  if (known === undefined) {
    throw new Error(`Foldkit's recommended lint rules name an unknown level: ${level}`);
  }
  return known;
};
const levels = (rules: Partial<Record<string, string>>): Record<string, Level> =>
  Object.fromEntries(
    Object.entries(rules).flatMap(([rule, level]) =>
      level === undefined ? [] : [[rule, levelOf(level)]],
    ),
  );

/** The same rules, each of them off. */
const allOff = (rules: Partial<Record<string, string>>): Record<string, Level> =>
  Object.fromEntries(Object.keys(rules).map((rule) => [rule, "off"]));

export default defineConfig({
  lint: {
    // `vp check` checks the types too, with tsrs (TypeScript 7 in Rust) over
    // every tsconfig of the workspace, in the same pass as the rules.
    options: { typeAware: true, typeCheck: true },
    plugins: ["typescript"],
    categories: { correctness: "off" },
    ignorePatterns: [
      "**/dist/**",
      "**/dist-ui/**",
      "**/node_modules/**",
      "**/*.d.ts",
      "packages/web/public/**",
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
    overrides: [
      // Foldkit's own rules (`packages/web/FOLDKIT.md`), as the plugin
      // recommends them, for the app alone: its overrides name files by
      // patterns such as `**/server/**`, so each is kept to the app's folder.
      { files: [`${WEB}**`], jsPlugins: foldkit.jsPlugins, rules: levels(foldkit.rules) },
      ...foldkit.overrides.map(({ files, excludeFiles, rules }) => ({
        files: files.map((pattern) => `${WEB}${pattern}`),
        excludeFiles,
        rules: levels(rules),
      })),
      {
        files: [`${WEB}test/**/*.ts`],
        rules: {
          "foldkit/no-child-message-construction-in-root": "off",
          "foldkit/no-disabling-dev-guardrails": "off",
        },
      },
      // The fence round the Effect UI app until the Foldkit app is deleted
      // (`packages/web/EFFECT_UI_MIGRATION.md`): every rule of Foldkit's that
      // is set above is off there, and Foldkit is not imported.
      //
      // NOTE: where two of these set the same rule the later one wins, so
      // this stays the last.
      {
        files: [`${WEB}src/ui/**/*.ts`, `${WEB}test/ui/**/*.ts`],
        rules: {
          ...allOff(foldkit.rules),
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["foldkit", "foldkit/*", "@foldkit/*"],
                  message:
                    "The Effect UI app (src/ui, test/ui) does not import Foldkit: see EFFECT_UI_MIGRATION.md.",
                },
                {
                  group: ["@alchemy.run/domain/Foldkit"],
                  message:
                    "Alchemy's Foldkit bridge is the Foldkit app's: the Effect UI app reaches the catalog through src/ui/queries.",
                },
              ],
            },
          ],
        },
      },
    ],
  },
  fmt: {
    printWidth: 100,
    ignorePatterns: [".agents/**", ".claude/**", "CLAUDE.md", "skills-lock.json"],
  },
});
