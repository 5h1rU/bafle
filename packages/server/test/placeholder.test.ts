import { expect, it } from "@effect/vitest";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { thumbHashToAverageRGBA } from "thumbhash";
import {
  AUDIUS_PICTURES,
  toArtwork as audiusArtwork,
  likenessSourceOf as audiusLikenessSourceOf,
} from "../src/Audius/translate.ts";
import { DeezerMusicCatalog } from "../src/Deezer/DeezerMusicCatalog.ts";
import { likenessSourceOf, toArtwork } from "../src/Deezer/translate.ts";
import { KeptRepliesInMemory } from "../src/Kept/KeptReplies.ts";
import { artworksIn, withPlaceholders } from "../src/Placeholder/artworks.ts";
import {
  type Picture,
  PicturePlaceholders,
  isPng,
  likenessOf,
  smallPngOf,
} from "../src/Placeholder/PicturePlaceholders.ts";
import { PngUnreadable, decodePng } from "../src/Placeholder/png.ts";
import { MusicCatalog } from "@bafle/domain/Catalog/MusicCatalog.external";
import { fakeDeezer, stocked } from "./deezer.ts";

// A PNG written here, row by row, with the filter each row asks for, so that the decoder is
// checked against pixels it did not write.

type Filter = 0 | 1 | 2 | 3 | 4;

const FILTERS: ReadonlyArray<Filter> = [0, 1, 2, 3, 4];

const paeth = (left: number, up: number, upLeft: number): number => {
  const estimate = left + up - upLeft;
  const [toLeft, toUp, toUpLeft] = [left, up, upLeft].map((value) => Math.abs(estimate - value));
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
};

const deflate = async (data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> => {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

const chunk = (type: string, body: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + body.length);
  new DataView(out.buffer).setUint32(0, body.length);
  out.set(
    [...type].map((letter) => letter.charCodeAt(0)),
    4,
  );
  out.set(body, 8);
  // The checksum is not read: four bytes of nothing stand in for it.
  return out;
};

const writePng = async (
  width: number,
  height: number,
  channels: 3 | 4,
  pixel: (x: number, y: number) => ReadonlyArray<number>,
  filterOf: (row: number) => Filter,
  colourType: number = channels === 3 ? 2 : 6,
): Promise<Uint8Array> => {
  const stride = width * channels;
  const raw = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * stride + x * channels);
  const filtered = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const filter = filterOf(y);
    filtered[y * (stride + 1)] = filter;
    for (let i = 0; i < stride; i++) {
      const at = y * stride + i;
      const left = i >= channels ? raw[at - channels] : 0;
      const up = y > 0 ? raw[at - stride] : 0;
      const upLeft = y > 0 && i >= channels ? raw[at - stride - channels] : 0;
      const base = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter];
      filtered[y * (stride + 1) + 1 + i] = (raw[at] - base) & 0xff;
    }
  }
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, height);
  header.set([8, colourType, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", await deflate(filtered)),
    chunk("IEND", new Uint8Array()),
  ];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((offset, part) => (png.set(part, offset), offset + part.length), 0);
  return png;
};

const gradient = (x: number, y: number) => [x * 7, y * 5, (x * y) % 256];

it.effect("a PNG is read whatever filters its rows were written with", () =>
  Effect.gen(function* () {
    const png = yield* Effect.promise(() =>
      writePng(9, 10, 3, gradient, (row) => FILTERS[row % 5] ?? 0),
    );
    const pixels = yield* decodePng(png);
    expect([pixels.width, pixels.height]).toEqual([9, 10]);
    expect(Array.from(pixels.rgba.subarray(0, 4))).toEqual([0, 0, 0, 255]);
    const at = (5 * 9 + 4) * 4;
    expect(Array.from(pixels.rgba.subarray(at, at + 4))).toEqual([...gradient(4, 5), 255]);
  }),
);

it.effect("a PNG with an opacity of its own keeps it", () =>
  Effect.gen(function* () {
    const png = yield* Effect.promise(() =>
      writePng(
        4,
        4,
        4,
        (x, y) => [...gradient(x, y), 40 * x],
        () => 4,
      ),
    );
    const pixels = yield* decodePng(png);
    expect(Array.from(pixels.rgba.subarray(12, 16))).toEqual([...gradient(3, 0), 120]);
  }),
);

/**
 * A PNG written byte by byte: its header, the chunks given before its image
 * data (`PLTE`, `tRNS`), and each row as the bytes it is written with, after
 * its filter's byte (none, unless `filters` says which).
 */
const pngOf = async ({
  width,
  height,
  colourType,
  bitDepth,
  rows,
  chunks = [],
  filters = [],
  interlace = 0,
}: {
  width: number;
  height: number;
  colourType: number;
  bitDepth: number;
  rows: ReadonlyArray<ReadonlyArray<number>>;
  chunks?: ReadonlyArray<readonly [string, ReadonlyArray<number>]>;
  filters?: ReadonlyArray<Filter>;
  interlace?: number;
}): Promise<Uint8Array> => {
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, height);
  header.set([bitDepth, colourType, 0, 0, interlace], 8);
  const data = Uint8Array.from(rows.flatMap((row, index) => [filters[index] ?? 0, ...row]));
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    ...chunks.map(([type, body]) => chunk(type, Uint8Array.from(body))),
    chunk("IDAT", await deflate(data)),
    chunk("IEND", new Uint8Array()),
  ];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((offset, part) => (png.set(part, offset), offset + part.length), 0);
  return png;
};

/** The pixels of a PNG, four values each. */
const pixelsOf = (png: Uint8Array) =>
  decodePng(png).pipe(
    Effect.map(({ width, height, rgba }) => ({
      width,
      height,
      pixels: Array.from({ length: width * height }, (_, at) =>
        Array.from(rgba.subarray(at * 4, at * 4 + 4)),
      ),
    })),
  );

it.effect("a grey PNG is read as grey, at any depth, and a grey tRNS names is clear", () =>
  Effect.gen(function* () {
    const eight = yield* Effect.promise(() =>
      pngOf({
        width: 3,
        height: 1,
        colourType: 0,
        bitDepth: 8,
        rows: [[0, 128, 255]],
        chunks: [["tRNS", [0, 128]]],
      }),
    );
    expect((yield* pixelsOf(eight)).pixels).toEqual([
      [0, 0, 0, 255],
      [128, 128, 128, 0],
      [255, 255, 255, 255],
    ]);

    // Four greys of 2 bits in one byte, 0b00_01_10_11, brought to the whole range.
    const two = yield* Effect.promise(() =>
      pngOf({ width: 4, height: 1, colourType: 0, bitDepth: 2, rows: [[0b00011011]] }),
    );
    expect((yield* pixelsOf(two)).pixels).toEqual([
      [0, 0, 0, 255],
      [85, 85, 85, 255],
      [170, 170, 170, 255],
      [255, 255, 255, 255],
    ]);

    const withOpacity = yield* Effect.promise(() =>
      pngOf({ width: 2, height: 1, colourType: 4, bitDepth: 8, rows: [[40, 200, 90, 10]] }),
    );
    expect((yield* pixelsOf(withOpacity)).pixels).toEqual([
      [40, 40, 40, 200],
      [90, 90, 90, 10],
    ]);
  }),
);

it.effect("a palette PNG takes each colour from its palette, and its opacity from tRNS", () =>
  Effect.gen(function* () {
    const palette = [
      ["PLTE", [255, 0, 0, 0, 255, 0, 0, 0, 255]],
      // The third colour says nothing of its opacity: it is whole.
      ["tRNS", [255, 64]],
    ] as const;
    const eight = yield* Effect.promise(() =>
      pngOf({
        width: 3,
        height: 1,
        colourType: 3,
        bitDepth: 8,
        rows: [[2, 1, 0]],
        chunks: palette,
      }),
    );
    expect((yield* pixelsOf(eight)).pixels).toEqual([
      [0, 0, 255, 255],
      [0, 255, 0, 64],
      [255, 0, 0, 255],
    ]);

    // A bit an index, nine to a row, so two bytes with seven bits left over.
    // The second row is written with the filter that takes each byte from the
    // one to its left, which is a whole byte back when a pixel is less than
    // one: its second byte is written as what it differs by from the first.
    const second = [0b01000000, 0b00000000];
    const one = yield* Effect.promise(() =>
      pngOf({
        width: 9,
        height: 2,
        colourType: 3,
        bitDepth: 1,
        rows: [
          [0b10100000, 0b10000000],
          [second[0]!, (second[1]! - second[0]!) & 0xff],
        ],
        filters: [0, 1],
        chunks: [["PLTE", [0, 0, 0, 255, 255, 255]]],
      }),
    );
    const read = yield* pixelsOf(one);
    expect([read.width, read.height]).toEqual([9, 2]);
    expect(read.pixels.map(([red]) => (red === 255 ? 1 : 0))).toEqual([
      ...[1, 0, 1, 0, 0, 0, 0, 0, 1],
      ...[0, 1, 0, 0, 0, 0, 0, 0, 0],
    ]);
  }),
);

it.effect("bytes that are no PNG, or a PNG of another kind, cannot be read, and say why", () =>
  Effect.gen(function* () {
    const reasonOf = (bytes: Uint8Array) =>
      decodePng(bytes).pipe(
        Effect.flip,
        Effect.map((error) => (error instanceof PngUnreadable ? error.reason : "Other")),
      );
    expect(yield* reasonOf(new Uint8Array([1, 2, 3]))).toBe("NotPng");

    const deep = yield* Effect.promise(() =>
      pngOf({ width: 1, height: 1, colourType: 2, bitDepth: 16, rows: [[0, 0, 0, 0, 0, 0]] }),
    );
    expect(yield* reasonOf(deep)).toBe("Unsupported");
    const interlaced = yield* Effect.promise(() =>
      pngOf({ width: 1, height: 1, colourType: 0, bitDepth: 8, rows: [[0]], interlace: 1 }),
    );
    expect(yield* reasonOf(interlaced)).toBe("Unsupported");

    const noPalette = yield* Effect.promise(() =>
      pngOf({ width: 1, height: 1, colourType: 3, bitDepth: 8, rows: [[0]] }),
    );
    expect(yield* reasonOf(noPalette)).toBe("Corrupt");
    const pastThePalette = yield* Effect.promise(() =>
      pngOf({
        width: 1,
        height: 1,
        colourType: 3,
        bitDepth: 8,
        rows: [[1]],
        chunks: [["PLTE", [10, 20, 30]]],
      }),
    );
    expect(yield* reasonOf(pastThePalette)).toBe("Corrupt");

    const whole = yield* Effect.promise(() => writePng(4, 4, 3, gradient, () => 0));
    expect(yield* reasonOf(whole.subarray(0, 40))).toBe("Truncated");
  }),
);

it.effect("a likeness keeps the colour of the picture it is of", () =>
  Effect.gen(function* () {
    const terracotta = [200, 90, 60];
    const png = yield* Effect.promise(() =>
      writePng(
        32,
        32,
        3,
        () => terracotta,
        () => 1,
      ),
    );
    const likeness = yield* likenessOf(png);
    // A ThumbHash of a few dozen bytes, in base64.
    expect(likeness.length).toBeLessThan(64);
    const average = thumbHashToAverageRGBA(
      Uint8Array.from(atob(likeness), (letter) => letter.charCodeAt(0)),
    );
    const drawn = [average.r, average.g, average.b].map((value) => Math.round(value * 255));
    drawn.forEach((value, channel) =>
      expect(Math.abs(value - (terracotta[channel] ?? 0))).toBeLessThanOrEqual(3),
    );
  }),
);

/** The first bytes of a JPEG, which is all Audius draws. */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

it.effect("a PNG is read as it comes, and any other picture is drawn small as one first", () =>
  Effect.gen(function* () {
    const png = yield* Effect.promise(() => writePng(4, 4, 3, gradient, () => 0));
    const drawn: Array<Uint8Array> = [];
    const drawSmall = (bytes: Uint8Array) =>
      Effect.sync(() => {
        drawn.push(bytes);
        return png;
      });
    expect([isPng(png), isPng(JPEG), isPng(new Uint8Array())]).toEqual([true, false, false]);

    expect(yield* smallPngOf(png, drawSmall)).toBe(png);
    expect(drawn).toEqual([]);

    const fromJpeg = yield* smallPngOf(JPEG, drawSmall);
    expect(drawn).toEqual([JPEG]);
    expect((yield* likenessOf(fromJpeg)).length).toBeGreaterThan(0);
  }),
);

it("an Audius picture's likeness is worked out from its smallest JPEG, on Audius's own node", () => {
  const picture = (node: string) =>
    audiusArtwork({
      "150x150": `${node}/content/cid/150x150.jpg`,
      "480x480": `${node}/content/cid/480x480.jpg`,
      "1000x1000": `${node}/content/cid/1000x1000.jpg`,
    });
  const onAnyNode = picture("https://node-9.audius.test");
  expect(onAnyNode && audiusLikenessSourceOf(onAnyNode)).toBe(
    `${AUDIUS_PICTURES}/content/cid/150x150.jpg`,
  );
  expect(
    audiusLikenessSourceOf({
      small: "https://elsewhere.test/cover.jpg",
      medium: "https://elsewhere.test/cover.jpg",
      large: "https://elsewhere.test/cover.jpg",
      placeholder: null,
    }),
  ).toBeNull();
});

it("a Deezer picture's likeness is worked out from the same picture, 32 pixels a side, as a PNG", () => {
  const cover = (size: number, extension: string) =>
    `https://cdn-images.dzcdn.net/images/cover/22e3ab6a96c843e538a8a4ba6ad4debe/${size}x${size}-000000-80-0-0.${extension}`;
  const artwork = toArtwork(cover(250, "jpg"), cover(500, "jpg"), cover(1000, "jpg"));
  expect(artwork && likenessSourceOf(artwork)).toBe(cover(32, "png"));
  expect(
    likenessSourceOf({
      small: "https://cdn.test/1/250.jpg",
      medium: "",
      large: "",
      placeholder: null,
    }),
  ).toBeNull();
});

it("every picture of a reply is found, in the order its page draws them, and given its likeness", () => {
  const picture = (name: string) => ({
    small: `https://img.test/${name}/small`,
    medium: `https://img.test/${name}/medium`,
    large: `https://img.test/${name}/large`,
    placeholder: null,
  });
  const reply = {
    picture: picture("genre"),
    topTracks: [
      { title: "One", album: { cover: picture("one") } },
      { title: "Two", album: { cover: null } },
    ],
    albums: [{ title: "Three", cover: picture("three") }],
  };
  expect(artworksIn(reply).map((artwork) => artwork.small)).toEqual([
    "https://img.test/genre/small",
    "https://img.test/one/small",
    "https://img.test/three/small",
  ]);

  const pictured = withPlaceholders(
    reply,
    new Map([["https://img.test/one/small", "1QcSHQRnh493V4dIh4eXh1h4kJUI"]]),
  );
  expect(pictured.topTracks[0]?.album.cover?.placeholder).toBe("1QcSHQRnh493V4dIh4eXh1h4kJUI");
  expect(pictured.picture.placeholder).toBeNull();
  expect(pictured.topTracks[1]).toEqual(reply.topTracks[1]);
});

it.effect(
  "every reply of the catalog carries the likenesses that are known, asked for in the order of its page",
  () => {
    const asked: Array<ReadonlyArray<Picture>> = [];
    const Likenesses = Layer.succeed(PicturePlaceholders, {
      likenesses: (pictures) =>
        Effect.sync(() => {
          asked.push(pictures);
          return new Map(pictures.slice(0, 1).map((picture) => [picture.key, "known"] as const));
        }),
    });
    // Deezer's pictures, at addresses of the shape its image server has: a likeness has a source.
    const deezer = fakeDeezer(
      JSON.parse(
        JSON.stringify(stocked).replaceAll(
          /https:\/\/cdn\.test\/(\d+)\/(\d+)\.jpg/g,
          "https://cdn-images.dzcdn.net/images/cover/$1/$2x$2-000000-80-0-0.jpg",
        ),
      ),
    );
    const layer = DeezerMusicCatalog.pipe(
      Layer.provide(Layer.mergeAll(deezer.layer, Likenesses, KeptRepliesInMemory)),
      Layer.merge(RuntimeContext.phantom),
    );

    return Effect.gen(function* () {
      const catalog = yield* MusicCatalog;
      const featured = yield* catalog.featured();
      expect(asked).toHaveLength(1);
      const first = artworksIn(featured)[0];
      expect(first?.placeholder).toBe("known");
      expect(asked[0]?.[0]?.key).toBe(first?.small);
      expect(asked[0]?.[0]?.source).toMatch(/\/32x32-000000-80-0-0\.png$/);
      // Only the first was known: the others are drawn as they always were.
      expect(
        artworksIn(featured)
          .slice(1)
          .every((artwork) => artwork.placeholder === null),
      ).toBe(true);
    }).pipe(Effect.provide(layer));
  },
);
