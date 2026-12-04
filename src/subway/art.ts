// Pictures for 초속 0cm, made by scripts/prepare-subway-art.py from the drawings
// (docs/subway-image-prompts.md, docs/asset-provenance.md). A slot may be null:
// the screens then leave the spot blank and the 3D scene paints a plain surface
// instead, as it also does when a picture fails to load.
export const SUBWAY_ART: {
  /** Home tile icon and the lobby picture. */
  tile: string | null;
  /** Result pictures: on the mark, a little off, far off or ran through. */
  resultPerfect: string | null; resultGood: string | null; resultOops: string | null;
  /** The driver's desk along the bottom of the cab view (transparent above it). */
  cab: string | null;
  /** The train seen from outside once it has stopped: its front face and one car's side. */
  trainFront: string | null; trainSide: string | null;
  /** Lit advertising panels on the wall across the track. */
  ads: readonly (string | null)[];
} = {
  tile: "/subway/tile.webp",
  resultPerfect: "/subway/result-perfect.webp", resultGood: "/subway/result-good.webp", resultOops: "/subway/result-oops.webp",
  cab: "/subway/cab.webp",
  trainFront: "/subway/train-front.webp", trainSide: "/subway/train-side.webp",
  ads: ["/subway/ad-1.webp", "/subway/ad-2.webp", "/subway/ad-3.webp"],
};

/** Logical stage size; the canvas keeps this shape. */
export const STAGE = { width: 360, height: 540 } as const;
export const LINE_COLORS = ["#4f8fd6", "#3aa76d", "#f08a3c", "#8b6fd1", "#e0644e", "#c9a227"] as const;
