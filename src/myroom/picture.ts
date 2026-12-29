import { useEffect, useState } from 'react';
import { isPhoto } from '../../shared/myroom';
import type { CatchmindGalleryResponse, CatchmindGalleryRound } from '../../shared/types';
import { api, ApiFailure } from '../api';

/** What can hang in the frame: a drawing from 캐치마인드, or a photo and since when it has been hanging. */
export type Picture = Pick<CatchmindGalleryRound, 'id' | 'answer' | 'image'> & Partial<Pick<CatchmindGalleryRound, 'number' | 'endReason'>>
  & { photo?: { at: number | null } };
export type Gallery = (before?: number, roundId?: string) => Promise<CatchmindGalleryResponse>;
/** Looks one up by what the room remembers of it. null: it is not this player's to show any more. */
export type FindPicture = (id: string) => Promise<Picture | null>;

export const finder = (owner: string | null, gallery: Gallery | undefined): FindPicture | undefined => (owner !== null || gallery) ? async id => {
  if (owner !== null && isPhoto(id)) return photoOf(owner, id, '내 사진');
  return (await gallery?.(undefined, id))?.rounds.find(round => round.id === id) ?? null;
} : undefined;
/** A photo is only ever in the memory of this page. */
export async function photoOf(viewer: string, id: string, answer: string): Promise<Picture | null> {
  try {
    const { blob, at } = await api.roomPhoto(viewer, id);
    return { id, answer, image: URL.createObjectURL(blob), photo: { at } };
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 404) return null;
    throw error;
  }
}
export function release(picture: Picture | null) { if (picture?.image.startsWith('blob:')) URL.revokeObjectURL(picture.image); }

/** What hangs in the frame, in words. It may not be known here yet what it is. */
export const hungName = (id: string | null, picture: Picture | null) =>
  id === null ? '기본 그림' : isPhoto(id) ? '내 사진' : picture ? `${picture.answer} 그림` : '내 그림';
/** A picture that is not hanging in the room on the screen, only in one of the rooms to choose from. */
export function usePicture(id: string | null, find: FindPicture | undefined): Picture | null {
  const [found, setFound] = useState<Picture | null>(null);
  useEffect(() => {
    if (!id || !find) return;
    let active = true, mine: Picture | null = null;
    find(id).then(picture => { if (active) setFound(mine = picture); else release(picture); }, () => { /* Then only its place is shown. */ });
    return () => { active = false; release(mine); };
  }, [id, find]);
  return found?.id === id ? found : null;
}
