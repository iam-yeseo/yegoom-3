import type { SubwayRoute } from '../../shared/subway-engine';

export const SUBWAY_ART = {
  tile: '/subway/tile.webp',
  resultPerfect: '/subway/result-perfect.webp',
  resultGood: '/subway/result-good.webp',
  resultOops: '/subway/result-oops.webp',
} as const;
export const routeImage = (id: SubwayRoute['id']) => `/subway/routes/${id}.webp`;

export const STAGE = { width: 360, height: 540 } as const;
export const LINE_COLORS = ['#cc5934', '#2766b0', '#138b87', '#ca8427', '#895aba', '#278168'] as const;
