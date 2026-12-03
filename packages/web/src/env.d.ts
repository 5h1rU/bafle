/** What the build writes into the app besides Vite's own (`vite.config.ts`). */
interface ImportMetaEnv {
  /** The release the build is of (`v0.1.0`), or empty when none was named. */
  readonly BAFLE_RELEASE: string;
}
