import * as Cloudflare from "@alchemy.run/cloudflare";
import * as DomainCloudflare from "@alchemy.run/domain/Cloudflare";
import { Bafle, BafleHandlers } from "@bafle/domain/Bafle.model";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import { AudiusMusicCatalog } from "./Audius/AudiusMusicCatalog.ts";
import { KeptRepliesKV } from "./Kept/KeptReplies.ts";
import { PicturePlaceholdersKV } from "./Placeholder/PicturePlaceholders.ts";
import { release } from "./Release.ts";
import { AxiomTelemetry, RELAY_PATH, relayed } from "./Telemetry/AxiomTelemetry.ts";

/**
 * Which provider the catalog is read from. To change provider, write another
 * `MusicCatalog.toLayer(...)` and name it here: nothing else changes.
 * (`DeezerMusicCatalog` is the other one there is, and plays a preview of 30
 * seconds of each track. It stood in for Audius on 2026-12-02, while every
 * one of Audius's content nodes refused its audio and its pictures.)
 */
const Catalog = AudiusMusicCatalog.pipe(
  Layer.provide(Layer.mergeAll(PicturePlaceholdersKV, KeptRepliesKV)),
  Layer.provide(
    Layer.mergeAll(
      FetchHttpClient.layer,
      Cloudflare.KV.ReadWriteNamespaceBinding,
      Cloudflare.Images.ImagesBinding,
    ),
  ),
);

/**
 * Everything the Worker serves: Bafle hosted on Cloudflare, reading its
 * catalog, and where its traces and logs go (`Telemetry/AxiomTelemetry.ts`).
 */
const BafleLive = Layer.mergeAll(
  Bafle.layer(BafleHandlers).pipe(
    Layer.provide(Layer.mergeAll(DomainCloudflare.layerDurableObjects(), Catalog)),
  ),
  AxiomTelemetry,
);

export default class BafleWorker extends Cloudflare.Worker<BafleWorker>()(
  "BafleWorker",
  // The version Cloudflare keeps of each upload is named after the release
  // the deploy ships (`Release.ts`).
  release.pipe(Effect.map((version) => ({ main: import.meta.url, version }))),
  Effect.gen(function* () {
    const listenerApi = yield* ListenerApi;
    return {
      // The player reaches /api through its own Worker, on its own origin.
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const path = new URL(request.url, "http://localhost").pathname;
        // The app's own traces and logs, sent on with the Worker's token.
        if (path.startsWith(RELAY_PATH)) return yield* relayed;
        if (path.startsWith("/api")) return yield* listenerApi.fetch;
        return HttpServerResponse.text("Not Found", { status: 404 });
      }),
    };
  }).pipe(Effect.provide(BafleLive)),
) {}
