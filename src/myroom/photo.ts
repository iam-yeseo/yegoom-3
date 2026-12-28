import { ROOM_PHOTO } from '../../shared/myroom';
import { encodePhoto, loadPhoto, photoCanvas, type DecodedPhoto } from '../image-processing';

// Fitting a photo into the frame. Everything is measured in widths of the paper in the frame.

/** How much wider than high that paper is (`paper` in Scene.tsx). */
export const RATIO = 95.6 / 79.8;
const HEIGHT = 1 / RATIO;
export const LARGEST = 4;
export interface Point { x: number; y: number }
/** `fit` shows the whole photo with paper around it. Otherwise it fills the paper, and x and y are its top left corner. */
export interface Crop extends Point { fit: boolean; zoom: number }
type Size = Pick<DecodedPhoto, 'width' | 'height'>;

const scaleOf = ({ width, height }: Size, { fit, zoom }: Crop) =>
  fit ? Math.min(1 / width, HEIGHT / height) : zoom * Math.max(1 / width, HEIGHT / height);
/** Where the photo lies on the paper. */
export function lay(photo: Size, crop: Crop) {
  const scale = scaleOf(photo, crop), width = photo.width * scale, height = photo.height * scale;
  // It never comes away from the edge that it fills.
  const inside = (at: number, long: number, paper: number) => crop.fit ? (paper - long) / 2 : Math.min(0, Math.max(paper - long, at));
  return { x: inside(crop.x, width, 1), y: inside(crop.y, height, HEIGHT), width, height };
}
/** Fills the paper with the middle of the photo. */
export function filled(photo: Size): Crop {
  const crop = { fit: false, zoom: 1, x: 0, y: 0 }, { width, height } = lay(photo, crop);
  return { ...crop, x: (1 - width) / 2, y: (HEIGHT - height) / 2 };
}
export function slide(photo: Size, crop: Crop, by: Point): Crop {
  const { x, y } = lay(photo, { ...crop, x: crop.x + by.x, y: crop.y + by.y });
  return crop.fit ? crop : { ...crop, x, y };
}
/** Larger or smaller, with the point under the fingers staying under them. */
export function enlarge(photo: Size, crop: Crop, to: number, around: Point = { x: .5, y: HEIGHT / 2 }): Crop {
  if (crop.fit) return crop;
  const zoom = Math.min(LARGEST, Math.max(1, to)), ratio = zoom / crop.zoom;
  const next = { ...crop, zoom, x: around.x - (around.x - crop.x) * ratio, y: around.y - (around.y - crop.y) * ratio };
  const { x, y } = lay(photo, next);
  return { ...next, x, y };
}
export function draw(context: CanvasRenderingContext2D, photo: DecodedPhoto, crop: Crop) {
  const { width, height } = context.canvas, at = lay(photo, crop);
  context.fillStyle = '#FFF9EE';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(photo.image, at.x * width, at.y * width, at.width * width, at.height * width);
}
/** The picture that is sent: as large as the photo has pixels for it, and nothing else that was in the file. */
export function develop(photo: DecodedPhoto, crop: Crop): string {
  const width = Math.round(Math.min(ROOM_PHOTO.maxSide, Math.max(320, 1 / scaleOf(photo, crop))));
  const { canvas, context } = photoCanvas(width, Math.round(width / RATIO));
  draw(context, photo, crop);
  return encodePhoto(canvas, ROOM_PHOTO.maxBytes);
}

/** What can be hung. A photo from an iPhone (HEIC) can be on the devices that are able to open one. */
export const ACCEPT = 'image/jpeg,image/png,image/webp';
export async function open(file: File): Promise<DecodedPhoto> {
  if (file.size > ROOM_PHOTO.pickMaxBytes || !/^image\/(jpeg|png|webp|hei[cf])$/.test(file.type)) throw new Error('unusable');
  return loadPhoto(file);
}
