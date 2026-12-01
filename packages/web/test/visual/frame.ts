// A PIECE OF THE APP, IN A FRAME OF ITS OWN

// A picture of one piece of the app (a tile, a row, the island) is a picture
// of a frame round it: the piece's box, what it paints outside that box (a
// shadow, a record come out, a cover that stands out), and a margin, on a
// ground of one colour. Where the frame and the piece stand in it is a
// stage, written down for every picture in `pieces.ts` as plain numbers, so
// that whatever draws the piece, the app in place or the piece mounted
// alone, builds the same stage and is held to the same picture. Nothing in
// this module knows which framework drew what it frames.

/** The two screens the app is laid out for: a phone's, and a desktop's, where the player does not expand. */
export const SCREENS = {
  Phone: { width: 390, height: 844 },
  Desktop: { width: 1280, height: 800 },
} as const;

export type ScreenName = keyof typeof SCREENS;

export type Scheme = "light" | "dark";

/** A box, in CSS pixels. */
export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;

/** An edge of a picture. */
export type Edge = "top" | "right" | "bottom" | "left";

/** The tokens a piece's ground can be painted with: the page's, and the panel of the sheet or of the queue's column. */
export type Ground = "--color-canvas" | "--color-panel";

const GROUNDS: ReadonlyArray<Ground> = ["--color-canvas", "--color-panel"];

/**
 * Where a picture of a piece is taken: where it stands on the screen, how
 * large it is, where each element of the piece stands in it and how large
 * it is laid out (a row and the menu it opened are two), the colour of
 * everything round them, and the edges of the picture where that ground
 * ends short of the room the piece wants: the screen's edge, or the edge of
 * the panel the piece is on. A piece the app draws near an edge of the
 * screen (the island on a phone, the head of the player's sheet) has what
 * stands out of it cut there in the app, and its picture is cut there too,
 * with the piece as near that edge as the app has it.
 */
// NOTE: where the picture stands on the screen is part of its stage. The
// same piece drawn at another place on the screen, or at another place in
// the layer the browser draws it in, came out a few levels apart at the
// curved edges of its pictures (an artist's round picture, a row's broken
// record), though everything in it stood at the same whole pixels within
// the piece.
export type Stage = Readonly<{
  /** Where the picture's top left corner stands on the screen, in whole pixels. */
  at: Readonly<{ x: number; y: number }>;
  frame: Readonly<{ width: number; height: number }>;
  boxes: ReadonlyArray<Box>;
  ground: Ground;
  cut: ReadonlyArray<Edge>;
}>;

/** A piece where the app draws it: the elements it is drawn with, once the app is in the document, and the stage its picture is taken on. */
export type Piece = Readonly<{
  of: (root: HTMLElement) => ReadonlyArray<Element>;
  stage: Stage;
}>;

/** The room round a piece's box. What the piece paints outside its box adds to it. */
export const PIECE_MARGIN = 16;

/** The element at `selector` under `root`, or the test stops: a piece that is not there has no picture. */
export const found = (root: ParentNode, selector: string): Element => {
  const element = root.querySelector(selector);
  if (element === null) {
    throw new Error(`Nothing at ${selector} to draw`);
  }
  return element;
};

/** The element at `selector` under `root`, and the nearest one round it at `closest`. */
export const foundIn = (root: ParentNode, selector: string, closest: string): Element => {
  const element = found(root, selector).closest(closest);
  if (element === null) {
    throw new Error(`Nothing at ${closest} round ${selector}`);
  }
  return element;
};

// THE PIECE ALONE

const OUT_OF_PIECE = "data-out-of-piece";

// NOTE: what is put out of sight is hidden with everything in it, even what
// says of itself that it is visible.
const OUT_OF_PIECE_RULE = `[${OUT_OF_PIECE}], [${OUT_OF_PIECE}] * { visibility: hidden !important; }`;

/**
 * Everything the document draws but the piece is put out of sight: each
 * element beside the piece or beside one of the elements it is in. What the
 * piece is in is still drawn, so its ground is.
 */
const hideAllBut = (pieces: ReadonlyArray<Element>): void => {
  const isOfPiece = (element: Element): boolean => pieces.some((piece) => piece.contains(element));
  const isRoundPiece = (element: Element): boolean =>
    pieces.some((piece) => element.contains(piece));

  for (const piece of pieces) {
    let node: Element = piece;
    while (node.parentElement !== null && node !== document.body) {
      for (const beside of node.parentElement.children) {
        if (beside !== node && !isOfPiece(beside) && !isRoundPiece(beside)) {
          beside.setAttribute(OUT_OF_PIECE, "");
        }
      }
      node = node.parentElement;
    }
  }

  const rule = document.createElement("style");
  rule.textContent = OUT_OF_PIECE_RULE;
  document.body.append(rule);
};

// WHAT A PIECE PAINTS

type Sides = Readonly<{ left: number; top: number; right: number; bottom: number }>;

const sidesOf = (box: DOMRect): Sides => ({
  left: box.left,
  top: box.top,
  right: box.right,
  bottom: box.bottom,
});

const union = (a: Sides, b: Sides): Sides => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

const within = (a: Sides, clip: Sides | undefined): Sides | undefined => {
  if (clip === undefined) {
    return a;
  }
  const cut = {
    left: Math.max(a.left, clip.left),
    top: Math.max(a.top, clip.top),
    right: Math.min(a.right, clip.right),
    bottom: Math.min(a.bottom, clip.bottom),
  };
  return cut.right > cut.left && cut.bottom > cut.top ? cut : undefined;
};

/** The parts of a list written with commas, leaving alone the commas inside a colour's parentheses. */
const partsOf = (list: string): ReadonlyArray<string> => {
  const parts: Array<string> = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index += 1) {
    const character = list[index];
    depth += character === "(" ? 1 : character === ")" ? -1 : 0;
    if (character === "," && depth === 0) {
      parts.push(list.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(list.slice(start));
  return parts;
};

/** The lengths a shadow is written with, without its colour. */
const lengthsOf = (shadow: string): ReadonlyArray<number> =>
  shadow
    .replace(/[a-z-]+\([^)]*\)/g, "")
    .match(/-?[\d.]+px/g)
    ?.map((length) => Number.parseFloat(length)) ?? [];

/**
 * How far a shadow reaches past each side of the box it is cast by. A blur
 * fades over three of its standard deviations: a box shadow's blur is two of
 * them, a drop shadow's is one.
 */
const shadowReach = (
  [x = 0, y = 0, blur = 0, spread = 0]: ReadonlyArray<number>,
  deviationsInBlur: number,
): Sides => {
  const fade = (3 * blur) / deviationsInBlur;
  return {
    left: Math.max(0, spread + fade - x),
    top: Math.max(0, spread + fade - y),
    right: Math.max(0, spread + fade + x),
    bottom: Math.max(0, spread + fade + y),
  };
};

const NO_REACH: Sides = { left: 0, top: 0, right: 0, bottom: 0 };

const furthest = (a: Sides, b: Sides): Sides => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

/** How far what an element casts (its box shadows, its drop shadows and blurs) reaches past its box. */
const reachOf = (style: CSSStyleDeclaration): Sides => {
  const shadows =
    style.boxShadow === "none"
      ? []
      : partsOf(style.boxShadow)
          .filter((shadow) => !shadow.includes("inset"))
          .map((shadow) => shadowReach(lengthsOf(shadow), 2));
  const filters =
    style.filter === "none"
      ? []
      : [...style.filter.matchAll(/(drop-shadow|blur)\(((?:[^()]|\([^)]*\))*)\)/g)].map(
          ([, kind, lengths = ""]) =>
            kind === "blur"
              ? shadowReach([0, 0, ...lengthsOf(lengths)], 1)
              : shadowReach(lengthsOf(lengths), 1),
        );
  return [...shadows, ...filters].reduce(furthest, NO_REACH);
};

const clipsWhatIsIn = (style: CSSStyleDeclaration): boolean =>
  style.overflowX !== "visible" || style.overflowY !== "visible" || style.clipPath !== "none";

const roomRound = (sides: Sides): Sides => ({
  left: sides.left - PIECE_MARGIN,
  top: sides.top - PIECE_MARGIN,
  right: sides.right + PIECE_MARGIN,
  bottom: sides.bottom + PIECE_MARGIN,
});

/**
 * What an element and everything in it need of the frame: the margin round
 * each box that paints, and as far as each shadow reaches, all cut by
 * whatever they are in that cuts what is in it. What cannot be seen (no
 * size, nothing to see through) needs nothing.
 */
// NOTE: what is in the top layer is drawn apart from what it is written in,
// over everything (a menu's box, and its backdrop over the whole screen,
// written in the row that opens it): a piece needs nothing of the frame for
// it. What of it is pictured is a piece of its own.
//
// What is only heard (`sr-only`) is in the document with a box of a pixel,
// cut down to nothing: it paints nothing either, wherever in a piece it is
// written.
const isOnlyHeard = (style: CSSStyleDeclaration): boolean =>
  style.position === "absolute" && style.clipPath === "inset(50%)";

const neededBy = (element: Element, clip: Sides | undefined): Sides | undefined => {
  const style = getComputedStyle(element);
  if (
    style.display === "none" ||
    style.opacity === "0" ||
    isOnlyHeard(style) ||
    element.matches(":popover-open")
  ) {
    return undefined;
  }
  const box = element.getBoundingClientRect();
  const hasSize = box.width > 0 && box.height > 0;
  const seen = hasSize && style.visibility !== "hidden" ? within(sidesOf(box), clip) : undefined;
  const reach = reachOf(style);
  const shadow =
    seen === undefined
      ? undefined
      : within(
          {
            left: box.left - reach.left,
            top: box.top - reach.top,
            right: box.right + reach.right,
            bottom: box.bottom + reach.bottom,
          },
          clip,
        );
  const own = seen === undefined ? undefined : union(roomRound(seen), shadow ?? seen);
  const inner = hasSize && clipsWhatIsIn(style) ? within(sidesOf(box), clip) : clip;
  if (hasSize && clipsWhatIsIn(style) && inner === undefined) {
    return own;
  }
  return [...element.children].reduce<Sides | undefined>((needed, child) => {
    const ofChild = neededBy(child, inner);
    return needed === undefined ? ofChild : ofChild === undefined ? needed : union(needed, ofChild);
  }, own);
};

// THE GROUND

const isClear = (colour: string): boolean =>
  colour === "transparent" || /\/\s*0\)$|,\s*0\)$/.test(colour);

/** The colour a token paints a box with, as the document writes it. */
const colourOf = (token: Ground): string => {
  const probe = document.createElement("div");
  probe.style.backgroundColor = `var(${token})`;
  document.body.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
};

/**
 * The nearest element round the piece that paints a ground, the token it is
 * painted with, and where it ends on the screen, in the whole pixels within
 * it.
 */
const groundOf = (piece: Element): Readonly<{ ground: Ground; ends: Sides }> => {
  for (let node = piece.parentElement; node !== null; node = node.parentElement) {
    const colour = getComputedStyle(node).backgroundColor;
    if (!isClear(colour)) {
      const ground = GROUNDS.find((token) => colourOf(token) === colour);
      if (ground === undefined) {
        throw new Error(`The piece stands on ${colour}, which is no ground of the app's`);
      }
      // NOTE: the ground is what is inside the element's borders and its
      // scrollbar, which are drawn in colours of their own.
      const box = node.getBoundingClientRect();
      const left = box.left + node.clientLeft;
      const top = box.top + node.clientTop;
      return {
        ground,
        ends: {
          left: Math.max(0, Math.ceil(left)),
          top: Math.max(0, Math.ceil(top)),
          right: Math.min(window.innerWidth, Math.floor(left + node.clientWidth)),
          bottom: Math.min(window.innerHeight, Math.floor(top + node.clientHeight)),
        },
      };
    }
  }
  throw new Error("The piece stands on nothing");
};

// THE STAGE

const toHundredths = (length: number): number => Math.round(length * 100) / 100;

/**
 * The stage the piece stands on where it is drawn: the frame round it, in
 * whole pixels and cut where its ground ends (the screen's edge, or the
 * edge of the panel it is on), and each of its elements in that frame.
 */
const stageOf = (pieces: ReadonlyArray<Element>): Stage => {
  const boxes = pieces.map((piece) => piece.getBoundingClientRect());
  const painted = pieces
    .map((piece) => neededBy(piece, undefined))
    .reduce<Sides>(
      (all, each) => (each === undefined ? all : union(all, each)),
      boxes.map((box) => roomRound(sidesOf(box))).reduce(union),
    );
  const wanted = {
    left: Math.floor(painted.left),
    top: Math.floor(painted.top),
    right: Math.ceil(painted.right),
    bottom: Math.ceil(painted.bottom),
  };
  const [first] = pieces;
  if (first === undefined) {
    throw new Error("The piece is drawn with nothing");
  }
  const { ground, ends } = groundOf(first);
  const at = {
    left: Math.max(ends.left, wanted.left),
    top: Math.max(ends.top, wanted.top),
    right: Math.min(ends.right, wanted.right),
    bottom: Math.min(ends.bottom, wanted.bottom),
  };
  const cut: ReadonlyArray<Edge> = [
    ...(at.top > wanted.top ? (["top"] as const) : []),
    ...(at.right < wanted.right ? (["right"] as const) : []),
    ...(at.bottom < wanted.bottom ? (["bottom"] as const) : []),
    ...(at.left > wanted.left ? (["left"] as const) : []),
  ];
  if (at.right <= at.left || at.bottom <= at.top) {
    throw new Error("The piece is drawn nowhere on the screen");
  }

  return {
    at: { x: at.left, y: at.top },
    frame: { width: at.right - at.left, height: at.bottom - at.top },
    boxes: boxes.map((box) => ({
      x: toHundredths(box.left - at.left),
      y: toHundredths(box.top - at.top),
      width: toHundredths(box.width),
      height: toHundredths(box.height),
    })),
    ground,
    cut,
  };
};

const isNear = (a: number, b: number): boolean => Math.abs(a - b) <= 0.02;

const isSameStage = (a: Stage, b: Stage): boolean =>
  a.at.x === b.at.x &&
  a.at.y === b.at.y &&
  a.frame.width === b.frame.width &&
  a.frame.height === b.frame.height &&
  a.ground === b.ground &&
  a.cut.length === b.cut.length &&
  a.cut.every((edge) => b.cut.includes(edge)) &&
  a.boxes.length === b.boxes.length &&
  a.boxes.every((box, index) => {
    const other = b.boxes[index];
    return (
      other !== undefined &&
      isNear(box.x, other.x) &&
      isNear(box.y, other.y) &&
      isNear(box.width, other.width) &&
      isNear(box.height, other.height)
    );
  });

/**
 * Whether the piece is on the screen already, from top to foot. The room
 * round it may not be: a piece at the top of the screen, or at its foot,
 * has its frame cut there, as it is seen.
 */
const isOnScreen = (pieces: ReadonlyArray<Element>): boolean =>
  pieces.every((piece) => {
    const box = piece.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight;
  });

const frameDrawn = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/**
 * The piece drawn where it stands, alone, and the frame its picture is taken
 * of: an element of its own over the piece, clear and out of reach, so that
 * the picture of it is a picture of what is drawn under it. A piece further
 * down its page than the screen goes is brought onto it first, as a
 * listener would scroll to it. The stage it stands on must be the one
 * written down for its picture, or the test stops and says what it is.
 */
export const framed = async (piece: Piece, root: HTMLElement): Promise<HTMLElement> => {
  const pieces = piece.of(root);
  const [first] = pieces;
  if (first === undefined) {
    throw new Error("The piece is drawn with nothing");
  }
  if (!isOnScreen(pieces)) {
    first.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" });
    await frameDrawn();
  }
  hideAllBut(pieces);
  await frameDrawn();

  const seen = stageOf(pieces);
  if (!isSameStage(seen, piece.stage)) {
    throw new Error(
      `The piece stands on another stage than its picture's: ${JSON.stringify(seen)}`,
    );
  }

  const frame = document.createElement("div");
  frame.setAttribute("data-piece-frame", "");
  Object.assign(frame.style, {
    position: "fixed",
    left: `${seen.at.x}px`,
    top: `${seen.at.y}px`,
    width: `${seen.frame.width}px`,
    height: `${seen.frame.height}px`,
    pointerEvents: "none",
  });
  document.body.append(frame);
  await frameDrawn();

  return frame;
};
