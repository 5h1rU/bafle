import { resolve } from "node:path";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";
import app from "./vite.config.ts";

/** Where the pictures a test is held to are kept: beside it, or, for the app drawn by Effect UI, beside the Foldkit app's test of the same name. */
const picturesOf = (testFileDirectory: string, testFileName: string): string =>
  testFileDirectory === "test/ui" && testFileName.endsWith(".visual.test.ts")
    ? "test/visual"
    : testFileDirectory;

// Every test runs in a real browser, the one the app is drawn in: there is no
// stand-in for a document. The app is built for the tests as it is built to
// run, with its plugins and its style sheet, so the tests that look at it
// (`test/visual`) see what a listener would, and compare it with a picture
// kept beside them (`toMatchScreenshot`).
export default mergeConfig(
  app,
  defineConfig({
    test: {
      // NOTE: the name heads this package's report in the summary of a CI
      // run, where every package's tests write one.
      name: "web",
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/vitest-setup.ts"],
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium" }],
        screenshotFailures: false,
        // NOTE: the comparison's own allowance for a pixel's colour, a
        // tenth, lets a ground go from one tone to the next unnoticed, which
        // is the very thing these pictures are kept to notice. A hundredth
        // is what a browser's rounding comes to: the same colour written
        // another way (a share of a token in place of `rgb()`) is drawn a
        // level or two apart in a letter's edge, and nothing a listener
        // could see is as near as that. No pixel may be further off.
        //
        // The pictures kept are CI's, drawn in GitHub Actions, beside each
        // test. Any other machine draws the same page a few levels of colour
        // apart, so it compares with pictures of its own, in a folder git
        // leaves out (`local`): a Linux machine's would otherwise bear the
        // very names of CI's and be drawn over them.
        //
        // NOTE: a test that looks at the app under `test/ui` (the app drawn
        // by Effect UI) is held to the pictures of the same name under
        // `test/visual`: the two drivers of the move share one folder of
        // pictures, and the second compares with what the first drew.
        expect: {
          toMatchScreenshot: {
            comparatorName: "pixelmatch",
            comparatorOptions: { threshold: 0.01, allowedMismatchedPixels: 0 },
            resolveScreenshotPath: ({
              arg,
              ext,
              root,
              testFileDirectory,
              screenshotDirectory,
              testFileName,
              browserName,
              platform,
            }) =>
              resolve(
                root,
                picturesOf(testFileDirectory, testFileName),
                screenshotDirectory,
                process.env.GITHUB_ACTIONS === "true" ? "" : "local",
                testFileName,
                `${arg}-${browserName}-${platform}${ext}`,
              ),
          },
        },
      },
    },
  }),
);
