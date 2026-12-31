// Positions and lengths are in metres. North is up (smaller y).
/** The cup and ball are radii, shared by the putting view and the shot simulation. */
export const GREENWAY = { width: 360, height: 620, holes: 3, unitM: 1, cup: .54, ball: .215, edge: 6 } as const;

export type Lie = 'fairway' | 'rough' | 'sand' | 'green' | 'water' | 'tree';
export interface Spot { x: number; y: number }
export interface Oval extends Spot { rx: number; ry: number }
export interface GolfHole {
  id: number;
  name: string;
  theme: 'meadow' | 'coast' | 'blossom' | 'autumn';
  par: 3 | 4 | 5;
  tee: Spot;
  cup: Spot;
  /** The fairway is a rounded ribbon along this path. */
  path: readonly Spot[];
  width: number;
  green: Oval;
  /** Downhill grade at the centre of the green, in metres per metre. */
  slope: Spot;
  /** Control regions. The banks and scoring polygons are traced in golf-hazards. */
  sand: readonly Oval[];
  water: readonly Oval[];
  trees: readonly (Spot & { r: number })[];
}

const at = (x: number, y: number): Spot => ({ x, y });
const oval = (x: number, y: number, rx: number, ry: number): Oval => ({ x, y, rx, ry });
const grove = (...trees: [number, number, number][]) => trees.map(([x, y, r]) => ({ x, y, r }));

/** Each route starts on its tee and finishes at the centre of the green.
 * The flag may be offset, leaving a little more room on one side. */
function hole(layout: Omit<GolfHole, 'tee'>): GolfHole {
  const { path, green } = layout;
  return { ...layout, tee: path[0]!, path: [...path, at(green.x, green.y)] };
}

/** Stable hole numbers. Each session draws a par three, a par four and a par five. */
export const COURSE: readonly GolfHole[] = [
  // An iron carries the winding brook. The gap between the two banks leads straight to the flag.
  hole({
    id: 1, name: '징검다리', theme: 'meadow', par: 3, width: 56,
    path: [at(178, 557), at(173, 513)],
    green: oval(188, 440, 21, 18), cup: at(191, 438), slope: at(.024, -.009),
    sand: [oval(166, 454, 11, 6), oval(160, 446, 6, 9), oval(214, 429, 7, 12)],
    water: [
      oval(108, 490, 44, 21), oval(144, 495, 32, 14), oval(178, 488, 30, 11), oval(215, 479, 28, 10),
      oval(248, 481, 32, 18), oval(270, 469, 22, 20),
    ],
    trees: grove(
      [140, 546, 4], [125, 538, 6], [118, 552, 4], [228, 536, 5], [235, 548, 4], [141, 421, 6],
      [128, 429, 4], [123, 411, 5], [234, 443, 4], [247, 432, 6], [215, 390, 5], [194, 395, 4],
      [165, 391, 6],
    ),
  }),
  // Stay left of the cove for a clear second shot, or cut the inside corner over water.
  hole({
    id: 2, name: '반달 포구', theme: 'coast', par: 4, width: 58,
    path: [at(180, 560), at(146, 464), at(137, 383), at(163, 327)],
    green: oval(248, 260, 22, 18), cup: at(252, 258), slope: at(-.026, -.012),
    sand: [
      oval(270, 271, 8, 13), oval(259, 281, 10, 6), oval(222, 243, 13, 7), oval(102, 413, 13, 21),
      oval(113, 400, 11, 9),
    ],
    water: [
      oval(301, 417, 56, 129), oval(247, 382, 54, 73), oval(219, 362, 46, 49), oval(212, 415, 31, 37),
      oval(283, 314, 45, 24),
    ],
    trees: grove(
      [137, 551, 5], [133, 538, 4], [212, 516, 6], [203, 504, 3], [98, 480, 6], [88, 470, 5],
      [98, 453, 4], [102, 340, 5], [119, 324, 7], [140, 310, 4], [156, 267, 6], [169, 267, 4],
      [179, 252, 5], [272, 228, 5], [292, 256, 4],
    ),
  }),
  // An S-shaped fairway between two ponds. The second landing area opens left of the blossom grove.
  hole({
    id: 3, name: '벚꽃 고개', theme: 'blossom', par: 5, width: 54,
    path: [at(173, 560), at(221, 465), at(218, 367), at(191, 289), at(123, 228), at(110, 157)],
    green: oval(124, 95, 18, 22), cup: at(124, 94), slope: at(.009, .027),
    sand: [
      oval(96, 105, 10, 12), oval(103, 120, 10, 6), oval(142, 76, 13, 7), oval(227, 275, 12, 19),
      oval(218, 260, 14, 9), oval(253, 404, 15, 21), oval(167, 205, 12, 10),
    ],
    water: [
      oval(119, 396, 39, 67), oval(146, 359, 32, 39), oval(93, 346, 35, 52), oval(224, 152, 44, 54),
      oval(181, 165, 27, 29), oval(241, 203, 34, 25),
    ],
    trees: grove(
      [148, 518, 4], [138, 513, 5], [132, 497, 6], [233, 506, 5], [243, 496, 5], [263, 464, 5],
      [273, 452, 6], [263, 340, 5], [255, 323, 4], [249, 333, 4], [114, 287, 5], [136, 298, 6],
      [124, 286, 4], [92, 253, 4], [79, 247, 6], [73, 179, 6], [79, 158, 4], [92, 64, 4],
      [105, 56, 5], [160, 102, 5],
    ),
  }),
  // Carry the inlet directly or follow the narrow strip of land up the left bank.
  hole({
    id: 4, name: '파란 곶', theme: 'coast', par: 3, width: 48,
    path: [at(176, 558), at(164, 502), at(178, 455)],
    green: oval(217, 412, 19, 20), cup: at(220, 410), slope: at(-.031, .007),
    sand: [oval(192, 411, 8, 16), oval(189, 398, 12, 7), oval(240, 396, 10, 8), oval(140, 477, 8, 14)],
    water: [
      oval(290, 478, 67, 82), oval(240, 478, 46, 42), oval(216, 462, 25, 20), oval(269, 423, 26, 31),
      oval(301, 358, 50, 70), oval(239, 366, 39, 18),
    ],
    trees: grove(
      [133, 545, 5], [125, 534, 4], [134, 517, 4], [102, 462, 6], [117, 443, 5], [121, 454, 3],
      [150, 418, 4], [148, 406, 6], [162, 395, 5], [229, 332, 5], [181, 365, 4], [193, 358, 6],
    ),
  }),
  // Flowering trees frame a long drive. Find the landing strip on the right before turning left.
  hole({
    id: 5, name: '꽃비 터널', theme: 'blossom', par: 4, width: 50,
    path: [at(188, 562), at(206, 443), at(197, 365), at(163, 310)],
    green: oval(111, 235, 20, 19), cup: at(110, 232), slope: at(.015, -.029),
    sand: [
      oval(127, 252, 9, 11), oval(142, 247, 11, 9), oval(97, 215, 12, 6), oval(175, 413, 10, 17),
      oval(212, 325, 12, 14),
    ],
    water: [oval(104, 378, 36, 84), oval(134, 352, 27, 47), oval(112, 306, 35, 26), oval(73, 416, 26, 41)],
    trees: grove(
      [150, 547, 6], [144, 535, 4], [156, 518, 5], [225, 533, 4], [233, 516, 6], [233, 492, 5],
      [242, 477, 4], [249, 459, 6], [233, 440, 5], [156, 482, 4], [163, 464, 6], [246, 379, 6],
      [234, 369, 4], [228, 306, 5], [212, 293, 7], [188, 270, 5], [69, 249, 6], [79, 235, 4],
      [146, 209, 5], [155, 221, 3],
    ),
  }),
  // Long three-shot ridge. Take the first drive left and approach from the sunlit side of the lake.
  hole({
    id: 6, name: '노을 능선', theme: 'autumn', par: 5, width: 62,
    path: [at(182, 566), at(151, 440), at(139, 340), at(187, 216), at(219, 149)],
    green: oval(223, 65, 22, 18), cup: at(223, 61), slope: at(-.023, .021),
    sand: [
      oval(197, 53, 11, 7), oval(242, 88, 10, 12), oval(249, 75, 9, 13), oval(105, 358, 16, 24),
      oval(118, 335, 12, 12), oval(146, 231, 15, 24), oval(182, 163, 13, 18), oval(181, 177, 8, 14),
    ],
    water: [
      oval(249, 306, 62, 67), oval(217, 320, 36, 40), oval(276, 259, 35, 48), oval(239, 385, 49, 35),
      oval(91, 132, 48, 54), oval(125, 121, 34, 26),
    ],
    trees: grove(
      [220, 545, 6], [229, 529, 5], [116, 494, 7], [101, 476, 5], [121, 456, 5], [201, 445, 6],
      [216, 439, 4], [83, 402, 4], [76, 389, 6], [91, 300, 6], [108, 282, 4], [132, 265, 5],
      [261, 186, 6], [272, 177, 4], [252, 156, 5], [161, 83, 4], [169, 62, 6], [277, 72, 6],
      [268, 58, 5],
    ),
  }),
  // Flower-shaped bunkers guard the green beyond two small lakes.
  hole({
    id: 7, name: '꽃잎 연못', theme: 'blossom', par: 3, width: 50,
    path: [at(179, 558), at(157, 506)],
    green: oval(155, 435, 18, 21), cup: at(152, 431), slope: at(.019, .019),
    sand: [
      oval(133, 455, 10, 8), oval(145, 459, 7, 6), oval(179, 439, 8, 14), oval(176, 425, 6, 9),
      oval(165, 411, 11, 5),
    ],
    water: [
      oval(97, 492, 37, 35), oval(115, 482, 21, 17), oval(77, 458, 24, 25), oval(227, 494, 40, 28),
      oval(192, 486, 19, 17), oval(237, 461, 24, 29),
    ],
    trees: grove(
      [142, 543, 4], [125, 536, 6], [207, 543, 5], [218, 535, 4], [96, 537, 4], [123, 427, 6],
      [112, 418, 5], [106, 431, 4], [198, 432, 5], [201, 413, 6], [217, 418, 4], [139, 388, 5],
      [160, 382, 6], [172, 392, 4],
    ),
  }),
  // A line of ginkgos guides the turn. Avoid the paired bunkers at the far end of the avenue.
  hole({
    id: 8, name: '은행나무 길', theme: 'autumn', par: 4, width: 52,
    path: [at(182, 558), at(201, 454), at(252, 351), at(263, 285)],
    green: oval(260, 222, 17, 23), cup: at(262, 219), slope: at(-.029, -.014),
    sand: [
      oval(278, 234, 11, 17), oval(246, 192, 12, 8), oval(216, 347, 15, 18), oval(207, 360, 16, 9),
      oval(275, 397, 17, 11),
    ],
    water: [
      oval(174, 289, 43, 42), oval(194, 305, 28, 18), oval(176, 251, 26, 39), oval(136, 312, 28, 44),
      oval(294, 479, 42, 51), oval(258, 490, 24, 25),
    ],
    trees: grove(
      [146, 537, 4], [141, 517, 5], [147, 500, 6], [153, 479, 4], [161, 458, 6], [177, 429, 5],
      [188, 407, 4], [207, 387, 6], [222, 528, 5], [225, 505, 4], [210, 221, 5], [217, 246, 5],
      [226, 225, 7], [303, 340, 7], [311, 325, 5], [301, 311, 6], [306, 269, 5], [297, 254, 4],
      [263, 169, 4], [275, 167, 6],
    ),
  }),
  // A broad drive opens into a sweeping left turn between the millponds.
  hole({
    id: 9, name: '풍차 들판', theme: 'meadow', par: 5, width: 60,
    path: [at(190, 566), at(198, 478), at(176, 387), at(110, 305), at(88, 191)],
    green: oval(110, 86, 22, 19), cup: at(108, 82), slope: at(.033, .003),
    sand: [
      oval(128, 103, 13, 7), oval(137, 94, 7, 12), oval(86, 68, 10, 8), oval(84, 275, 13, 17),
      oval(78, 293, 11, 9), oval(206, 349, 13, 17), oval(172, 446, 11, 12),
    ],
    water: [
      oval(83, 405, 37, 72), oval(125, 379, 26, 39), oval(124, 418, 27, 25), oval(203, 210, 59, 46),
      oval(161, 190, 35, 42), oval(226, 168, 35, 36), oval(248, 234, 33, 22),
    ],
    trees: grove(
      [147, 547, 4], [137, 534, 6], [240, 512, 6], [249, 498, 5], [233, 476, 5], [236, 421, 6],
      [256, 408, 4], [198, 290, 6], [189, 277, 4], [178, 281, 5], [60, 329, 6], [54, 306, 4],
      [49, 186, 5], [61, 164, 4], [69, 131, 6], [159, 119, 5], [169, 109, 6], [145, 57, 5],
      [114, 43, 4],
    ),
  }),
  // A full wood risks the back bunker. Carry the stream to the open front edge.
  hole({
    id: 10, name: '단풍 여울', theme: 'autumn', par: 3, width: 56,
    path: [at(189, 561), at(171, 498), at(157, 435)],
    green: oval(148, 396, 21, 18), cup: at(147, 392), slope: at(-.017, -.018),
    sand: [
      oval(134, 414, 11, 7), oval(127, 406, 7, 9), oval(164, 379, 12, 7), oval(182, 393, 10, 13),
      oval(163, 523, 12, 8),
    ],
    water: [
      oval(93, 448, 59, 26), oval(132, 462, 40, 16), oval(169, 469, 43, 19), oval(215, 469, 32, 28),
      oval(239, 449, 25, 24), oval(262, 436, 35, 15),
    ],
    trees: grove(
      [147, 551, 5], [137, 535, 4], [230, 544, 5], [245, 534, 6], [230, 519, 4], [101, 397, 6],
      [97, 382, 4], [111, 370, 5], [140, 355, 4], [159, 346, 6], [178, 356, 5], [208, 414, 7],
      [215, 401, 4], [229, 398, 6],
    ),
  }),
  // Driving directly over the pond leaves a short approach. Two irons along the left are a safer line.
  hole({
    id: 11, name: '토끼 굴', theme: 'meadow', par: 4, width: 58,
    path: [at(168, 557), at(125, 477), at(118, 405), at(164, 348)],
    green: oval(209, 270, 19, 22), cup: at(209, 267), slope: at(.007, .032),
    sand: [
      oval(184, 267, 8, 13), oval(225, 250, 12, 10), oval(240, 255, 9, 6), oval(90, 433, 15, 13),
      oval(103, 451, 8, 12), oval(161, 319, 11, 9),
    ],
    water: [oval(247, 397, 49, 34), oval(199, 402, 22, 26), oval(219, 429, 35, 17), oval(286, 418, 35, 22)],
    trees: grove(
      [139, 569, 4], [128, 554, 6], [204, 538, 5], [200, 521, 6], [182, 510, 4], [98, 500, 5],
      [88, 483, 4], [163, 382, 5], [154, 395, 4], [77, 384, 6], [99, 354, 4], [84, 352, 5],
      [144, 287, 6], [158, 275, 4], [258, 301, 5], [267, 290, 4], [219, 219, 6], [196, 224, 4],
    ),
  }),
  // Leave the headland via the centre ridge, then turn left to a green overlooking the bay.
  hole({
    id: 12, name: '등대 바깥길', theme: 'coast', par: 5, width: 50,
    path: [at(192, 567), at(161, 444), at(170, 320), at(127, 211), at(85, 144)],
    green: oval(81, 76, 19, 20), cup: at(79, 71), slope: at(.022, -.025),
    sand: [
      oval(56, 86, 10, 13), oval(73, 51, 12, 8), oval(105, 90, 11, 12), oval(154, 188, 13, 22),
      oval(167, 196, 9, 11), oval(148, 366, 12, 18), oval(198, 315, 10, 16), oval(192, 469, 10, 16),
    ],
    water: [
      oval(65, 303, 57, 117), oval(94, 320, 38, 83), oval(62, 433, 48, 64), oval(71, 197, 46, 37),
      oval(251, 166, 80, 77), oval(208, 133, 60, 38), oval(199, 76, 59, 45),
    ],
    trees: grove(
      [155, 547, 5], [145, 538, 4], [227, 526, 6], [224, 502, 5], [242, 476, 4], [116, 493, 6],
      [130, 460, 4], [167, 244, 5], [220, 401, 4], [231, 384, 5], [227, 268, 6], [209, 266, 4],
      [181, 226, 6], [57, 149, 5], [50, 134, 6], [45, 115, 4], [114, 53, 5], [124, 75, 4],
    ),
  }),
  // A ring of water encloses an island. Leave a short putt by aiming at the wider middle.
  hole({
    id: 13, name: '구름섬', theme: 'meadow', par: 3, width: 54,
    path: [at(172, 560), at(177, 503)],
    green: oval(218, 411, 23, 21), cup: at(220, 407), slope: at(-.012, .025),
    sand: [oval(196, 396, 8, 6), oval(237, 426, 5, 6), oval(144, 501, 9, 14), oval(150, 484, 16, 7)],
    water: [
      oval(143, 411, 39, 44), oval(175, 445, 40, 25), oval(219, 449, 47, 16), oval(264, 433, 22, 28),
      oval(275, 389, 30, 37), oval(218, 367, 58, 18), oval(164, 375, 35, 27),
    ],
    trees: grove(
      [133, 554, 5], [120, 535, 4], [205, 538, 6], [217, 527, 4], [230, 532, 5], [261, 484, 6],
      [278, 472, 4], [305, 437, 6], [92, 433, 5], [88, 416, 4], [101, 377, 5], [176, 328, 5],
      [186, 315, 5], [202, 326, 7], [253, 334, 6], [271, 342, 4],
    ),
  }),
  // Take the sheltered fairway right or fly the jagged waterline for a shorter second shot.
  hole({
    id: 14, name: '파도 계단', theme: 'coast', par: 4, width: 52,
    path: [at(174, 560), at(226, 468), at(243, 375), at(212, 304)],
    green: oval(167, 247, 21, 17), cup: at(164, 244), slope: at(.029, .014),
    sand: [
      oval(139, 252, 9, 11), oval(180, 226, 13, 6), oval(199, 254, 14, 8), oval(261, 325, 14, 12),
      oval(253, 311, 12, 9), oval(180, 446, 12, 16),
    ],
    water: [
      oval(76, 397, 68, 136), oval(140, 414, 26, 50), oval(160, 345, 39, 37), oval(183, 365, 17, 18),
      oval(43, 260, 35, 54), oval(109, 304, 28, 43),
    ],
    trees: grove(
      [136, 542, 6], [126, 552, 5], [207, 561, 5], [225, 545, 4], [236, 517, 5], [269, 473, 6],
      [276, 452, 5], [261, 445, 4], [286, 381, 5], [296, 358, 6], [158, 296, 4], [178, 303, 6],
      [147, 289, 4], [119, 251, 4], [107, 227, 6], [135, 198, 6], [162, 202, 4], [223, 236, 4],
      [235, 230, 5],
    ),
  }),
  // On this short par five, the daring line crosses the reeds. A double bend offers three dry landings.
  hole({
    id: 15, name: '갈대 미로', theme: 'autumn', par: 5, width: 48,
    path: [at(177, 560), at(131, 434), at(107, 359), at(150, 280), at(208, 203)],
    green: oval(218, 120, 22, 19), cup: at(221, 117), slope: at(-.034, -.006),
    sand: [
      oval(196, 107, 10, 12), oval(207, 97, 12, 7), oval(247, 131, 10, 13), oval(179, 207, 12, 12),
      oval(122, 301, 13, 13), oval(89, 388, 12, 23),
    ],
    water: [
      oval(234, 367, 69, 45), oval(174, 375, 32, 31), oval(169, 332, 33, 28), oval(256, 316, 39, 38),
      oval(72, 185, 48, 55), oval(113, 210, 37, 29), oval(122, 175, 20, 20),
    ],
    trees: grove(
      [149, 551, 5], [124, 527, 6], [116, 514, 4], [204, 507, 6], [216, 495, 4], [195, 460, 6],
      [207, 442, 4], [95, 457, 5], [77, 438, 6], [61, 356, 5], [74, 314, 4], [97, 270, 6],
      [129, 266, 4], [141, 239, 5], [242, 227, 6], [263, 199, 4], [245, 181, 5], [173, 150, 6],
      [155, 121, 4], [165, 103, 6], [241, 76, 6], [250, 87, 4],
    ),
  }),
  // Two slipper-shaped traps hug a tiny green. Leave the driver in the bag.
  hole({
    id: 16, name: '꽃신 벙커', theme: 'blossom', par: 3, width: 46,
    path: [at(179, 559), at(158, 513)],
    green: oval(179, 453, 18, 17), cup: at(183, 449), slope: at(.026, -.022),
    sand: [
      oval(156, 451, 9, 14), oval(161, 436, 12, 8), oval(205, 451, 8, 15), oval(199, 438, 12, 7),
      oval(184, 426, 8, 5),
    ],
    water: [
      oval(230, 528, 22, 31), oval(226, 499, 32, 21), oval(258, 482, 23, 24), oval(108, 469, 28, 23),
      oval(118, 494, 23, 21),
    ],
    trees: grove(
      [146, 557, 5], [137, 548, 4], [118, 526, 6], [145, 480, 4], [133, 435, 6], [141, 418, 7],
      [158, 410, 4], [178, 395, 6], [195, 398, 4], [216, 414, 5], [231, 429, 6], [239, 441, 4],
      [218, 571, 5], [258, 559, 4],
    ),
  }),
  // Land outside the chestnut grove and approach on a diagonal between two sand traps.
  hole({
    id: 17, name: '밤송이 골짜기', theme: 'autumn', par: 4, width: 56,
    path: [at(171, 555), at(131, 457), at(141, 351), at(191, 285)],
    green: oval(232, 249, 19, 22), cup: at(235, 248), slope: at(-.016, .030),
    sand: [
      oval(212, 261, 11, 9), oval(204, 245, 10, 12), oval(246, 226, 12, 9), oval(256, 244, 8, 11),
      oval(109, 351, 12, 23), oval(165, 408, 14, 11), oval(171, 408, 8, 9),
    ],
    water: [oval(250, 407, 48, 71), oval(199, 383, 23, 34), oval(226, 354, 32, 33), oval(281, 353, 34, 40)],
    trees: grove(
      [134, 563, 5], [120, 547, 6], [199, 526, 6], [213, 518, 4], [178, 476, 5], [168, 457, 4],
      [98, 495, 5], [87, 454, 6], [98, 431, 4], [84, 391, 5], [116, 302, 7], [137, 288, 5],
      [153, 262, 6], [187, 239, 4], [191, 208, 6], [221, 209, 5], [274, 281, 6], [287, 264, 4],
      [293, 294, 5],
    ),
  }),
  // Two opposed bays form a narrow breakwater. A long first shot brings a short iron finish into play.
  hole({
    id: 18, name: '해질녘 방파제', theme: 'coast', par: 5, width: 58,
    path: [at(184, 560), at(228, 472), at(249, 361), at(196, 265), at(157, 183)],
    green: oval(167, 79, 23, 17), cup: at(168, 75), slope: at(.031, -.014),
    sand: [
      oval(138, 84, 11, 10), oval(151, 99, 11, 6), oval(184, 58, 13, 6), oval(185, 166, 11, 15),
      oval(163, 273, 10, 21), oval(221, 367, 11, 16), oval(249, 431, 12, 17),
    ],
    water: [
      oval(77, 369, 71, 110), oval(141, 396, 45, 52), oval(175, 364, 33, 31), oval(97, 482, 34, 46),
      oval(285, 148, 68, 124), oval(237, 197, 43, 59), oval(225, 105, 26, 40),
    ],
    trees: grove(
      [155, 551, 6], [146, 539, 4], [115, 550, 5], [227, 545, 5], [241, 532, 4], [257, 513, 6],
      [289, 439, 5], [304, 420, 4], [297, 394, 5], [298, 354, 7], [276, 317, 6], [260, 301, 4],
      [122, 248, 6], [109, 222, 4], [121, 202, 5], [96, 155, 6], [111, 137, 4], [119, 77, 6],
      [142, 49, 4], [186, 37, 5],
    ),
  }),
];
