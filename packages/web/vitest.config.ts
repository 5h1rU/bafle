import { resolve } from "node:path";
import { defineConfig, mergeConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import app from "./vite.config.ts";

// Every test runs in a real browser, the one the app is drawn in: there is no
// stand-in for a document. The app is built for the tests as it is built to
// run, with its plugins and its style sheet, so the tests that look at it
// (`test/visual`) see what a listener would, and compare it with a picture
// kept beside them (`toMatchScreenshot`).
export default mergeConfig(
  app,
  defineConfig({
    // NOTE: what only a test imports is not found as Vite starts with nothing
    // bundled yet, as in CI. Found while the tests run, it is bundled then and
    // the page is reloaded under them, and `@effect/ui/testing` goes on with
    // another copy of it: `Story.check` could then generate nothing.
    optimizeDeps: { include: ["effect/Arbitrary"] },
    test: {
      // NOTE: the name heads this package's report in the summary of a CI
      // run, where every package's tests write one.
      name: "web",
      include: ["test/**/*.test.ts"],
      browser: {
        enabled: true,
        headless: true,
        // NOTE: the browser rasterises the page in squares of its own (its
        // raster tiles, which have nothing to do with the app's tiles), and
        // where a square is drawn already it draws again only the part of it
        // that changed, over what it drew before. A picture drawn that way
        // can differ from one drawn whole: the edge of a cover set at a
        // fraction of a pixel came out up to twenty levels apart in the part
        // drawn again. What a picture is taken of is changed after it is
        // first drawn (a piece's frame hides what is round it, `frame.ts`),
        // and whether the browser then drew the part or the whole square
        // went by its timing, so the same test drew one picture on one run
        // and the other on the next. Here every square is drawn whole, as it
        // is the first time.
        provider: playwright({ launchOptions: { args: ["--disable-partial-raster"] } }),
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
                testFileDirectory,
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
