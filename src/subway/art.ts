// Pictures for 초속 0cm. Every slot is empty (null) until its drawing arrives
// (docs/subway-image-prompts.md): the screens then leave the spot blank and the
// 3D scene paints a plain surface instead. To fill a slot, put the file under
// public/subway/ and write its path here.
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
  tile: null,
  resultPerfect: null, resultGood: null, resultOops: null,
  cab: null,
  trainFront: null, trainSide: null,
  ads: [null, null, null],
};
