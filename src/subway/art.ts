// Artwork for 초속 0cm. Transparent illustrations are used in the UI and
// edge-to-edge textures wrap the train and station panels in the 3D scene.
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
  tile: "/art/tiles/subway.svg",
  resultPerfect: "/art/subway/result-perfect.svg", resultGood: "/art/subway/result-good.svg", resultOops: "/art/subway/result-oops.svg",
  cab: "/art/subway/cab.svg",
  trainFront: "/art/subway/train-front.svg", trainSide: "/art/subway/train-side.svg",
  ads: ["/art/subway/ad-1.svg", "/art/subway/ad-2.svg", "/art/subway/ad-3.svg"],
};

/** Logical stage size; the canvas keeps this shape. */
export const STAGE = { width: 360, height: 540 } as const;
export const LINE_COLORS = ["#4f8fd6", "#3aa76d", "#f08a3c", "#8b6fd1", "#e0644e", "#c9a227"] as const;
