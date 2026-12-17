# 예굼탐정단 EP.13~18 그림 프롬프트

> **스포일러 주의.** 원본 한 장에 표지와 두 결말이 함께 들어 있다. 직접 플레이할 사람은 시즌 3을 마친 뒤 읽는다.

2026-12-14에 내장 이미지 생성 도구로 제작한 원본 12장의 프롬프트다. 각 코드 블록은 해당 PNG 한 장을 만들 때 사용한 지시문이다. [기획 문서](plan-mystery-season3.md)에서 장면의 맥락을, [그림 출처 기록](asset-provenance.md)에서 파일 크기와 변환 방법을 확인할 수 있다.

| 파일 | 원본 배치 | 게임 파일 |
| --- | --- | --- |
| `roomNN.png` | 윗줄 북·동, 아랫줄 남·서. 같은 방의 네 방향을 2×2로 배치한다. | `room-north.webp`, `room-east.webp`, `room-south.webp`, `room-west.webp` |
| `wideNN.png` | 위부터 표지, 일반 엔딩, 트루 엔딩을 세로로 쌓는다. | `cover.webp`, `ending-normal.webp`, `ending-true.webp` |

`NN`은 13~18이다. 게임은 각 편의 일곱 그림을 `public/mystery/epNN/`에서 읽는다. 조사 대상은 방향마다 세 개씩 왼쪽부터 배치한다. 종이·시계·라벨의 글자와 숫자는 조사창에서 보여 준다. 단서가 되는 세부 사항은 그림만 보고 판독할 필요가 없게 한다.

## 다시 제작할 때

- 방 그림의 프롬프트에는 2048×1536을 요청했다. 실제 받은 PNG는 1448×1086이고, 표지와 결말을 묶은 PNG는 965×1629다. `scripts/prepare-mystery-s3.sh`가 현재 원본의 치수를 검사한다. 원본 크기가 달라지면 각 칸의 경계와 여백부터 다시 잰다.
- 고해상도 원화가 필요하면 방 한 방향마다 1200×900 이상을 확보한다. 네 장을 한 번에 생성한다면 2400×1800에 경계 여백까지 필요하다. 한 방향씩 만드는 경우 카메라 높이와 배경색을 통일한다.
- 다음 제작에서는 세 물건을 모두 같은 장식장에 얹는 반복을 줄인다. 실제 사용 위치에 따라 벽에 걸거나, 작업대에 놓거나, 창가에 붙인다. 작은 화면에서도 세 실루엣과 누를 영역을 구별할 수 있게 한다.
- 그림을 바꾸면 `src/mystery/episodes/epNN.public.ts`의 `BOXES`를 새 위치에 맞춘다. 4∶3 장면에서 왼쪽·위·오른쪽·아래를 백분율로 기록하며, 한 벽의 세 범위가 서로 겹치지 않는지 확인한다.

## room13.png

```text
Use case: stylized-concept. A production 2-by-2 game environment texture atlas at landscape 4:3, 2048x1536. EXACTLY FOUR equal rectangular quadrants with edges at the exact halfway marks. No separators or gutters. Each quadrant is an independent 4:3 FULL BLEED image of a different wall of the same room. Visual style of a cozy Korean point-and-click mystery: premium miniature 3D clay toy render, chubby rounded edges, smooth satin clay, rich but soft warm highlights, ambient occlusion, soft shadows, warm cream and walnut, pastel mint, honey and coral accents. No outlines. IMPORTANT art direction: minimal, super readable. Every quadrant is straight-on, the wall parallel to camera, same eye level, no side walls. Floor occupies bottom 22%. Only three big clickable subjects per panel. Distinct silhouettes separated by clear breathing space left/center/right at 18%,50%,82% across the width. Display each on individual matching small wood cabinets when needed for height. Objects LARGE to fill the middle of the frame. No extra objects, no junk, no people, NO readable letters or numbers or captions, NO UI, no gutters. All labels and pages completely blank. Cozy clubroom in evening light, warm peach plaster, wood plank floor, two amber wall downlights high in corners.
TOP LEFT panel (left to right): a coral cassette tape in clear case upright; a substantial retro mint twin cassette stereo boombox; dark navy over-ear headphones on a stand.
TOP RIGHT panel (left to right): corkboard pinned with strips of plain paper; cream desktop computer with monitor; teal tabletop fan.
BOTTOM LEFT panel (left to right): open cardboard moving box; standing framed miniature photo of cute animal friends at a puppet theater; three pastel envelopes fanned out on display.
BOTTOM RIGHT panel (left to right): red tin pencil cup full of pencils; open black spiral sketchbook propped on stand; green glass desk lamp.
```

## room14.png

```text
Use case: stylized-concept. A production 2-by-2 game environment texture atlas at landscape 4:3, 2048x1536. EXACTLY FOUR equal rectangular quadrants with edges at the exact halfway marks. No separators or gutters. Each quadrant is an independent 4:3 FULL BLEED image of a different wall of the same room. Visual style of a cozy Korean point-and-click mystery: premium miniature 3D clay toy render, chubby rounded edges, smooth satin clay, rich but soft warm highlights, ambient occlusion, soft shadows, warm cream and walnut, pastel mint, honey and coral accents. No outlines. IMPORTANT art direction: minimal, super readable. Every quadrant is straight-on, the wall parallel to camera, same eye level, no side walls. Floor occupies bottom 22%. Only three big clickable subjects per panel. Distinct silhouettes separated by clear breathing space left/center/right at 18%,50%,82% across the width. Display each on individual matching small wood cabinets when needed for height. Objects LARGE to fill the middle of the frame. No extra objects, no junk, no people, NO readable letters or numbers or captions, NO UI, no gutters. All labels and pages completely blank. Clock repair workshop, honey oak paneled walls, brass corner lamps and walnut floor. Clock faces have blank cream dials, no hands or numbers.
TOP LEFT panel (left to right): tall wood grandfather clock; exposed brass clockwork gears under a glass bell dome; walnut chest of tool drawers.
TOP RIGHT panel (left to right): open window looking into a sunlit market alley; old coral portable cassette recorder; a row of three little bicycle bells in brass on one display stand.
BOTTOM LEFT panel (left to right): paper slips hanging from wooden pegs; an open ledger on a wooden reading stand; leather mail pouch with cream envelopes.
BOTTOM RIGHT panel (left to right): small mint wind-up alarm clock; large brass magnifying glass on a stand; closed wooden box.
```

## room15.png

```text
Use case: stylized-concept. A production 2-by-2 game environment texture atlas at landscape 4:3, 2048x1536. EXACTLY FOUR equal rectangular quadrants with edges at the exact halfway marks. No separators or gutters. Each quadrant is an independent 4:3 FULL BLEED image of a different wall of the same room. Visual style of a cozy Korean point-and-click mystery: premium miniature 3D clay toy render, chubby rounded edges, smooth satin clay, rich but soft warm highlights, ambient occlusion, soft shadows, warm cream and walnut, pastel mint, honey and coral accents. No outlines. IMPORTANT art direction: minimal, super readable. Every quadrant is straight-on, the wall parallel to camera, same eye level, no side walls. Floor occupies bottom 22%. Only three big clickable subjects per panel. Distinct silhouettes separated by clear breathing space left/center/right at 18%,50%,82% across the width. Display each on individual matching small wood cabinets when needed for height. Objects LARGE to fill the middle of the frame. No extra objects, no junk, no people, NO readable letters or numbers or captions, NO UI, no gutters. All labels and pages completely blank. Bright nostalgic bicycle workshop. Muted seafoam painted wall, warm sun from one side, light wood floor and honey colored furniture.
TOP LEFT panel (left to right): wicker bike basket attached to silver handlebars; a small parcel with a drink bottle and cassette recorder grouped together on a plinth; a short wood work bench with a long yellow ruler on it.
TOP RIGHT panel (left to right): a city map with pastel roads pinned on wall; red magnetic board with a few round magnets; standing flip calendar with an unmarked grid of empty squares.
BOTTOM LEFT panel (left to right): an open repair ledger on a stand; exactly three pastel note cards hanging in a group; a vintage brown leather bicycle saddle bag.
BOTTOM RIGHT panel (left to right): a brass bicycle bell on a short handlebar; a coral bike helmet; a teal cassette player.
```

## room16.png

```text
Use case: stylized-concept. A production 2-by-2 game environment texture atlas at landscape 4:3, 2048x1536. EXACTLY FOUR equal rectangular quadrants with edges at the exact halfway marks. No separators or gutters. Each quadrant is an independent 4:3 FULL BLEED image of a different wall of the same room. Visual style of a cozy Korean point-and-click mystery: premium miniature 3D clay toy render, chubby rounded edges, smooth satin clay, rich but soft warm highlights, ambient occlusion, soft shadows, warm cream and walnut, pastel mint, honey and coral accents. No outlines. IMPORTANT art direction: minimal, super readable. Every quadrant is straight-on, the wall parallel to camera, same eye level, no side walls. Floor occupies bottom 22%. Only three big clickable subjects per panel. Distinct silhouettes separated by clear breathing space left/center/right at 18%,50%,82% across the width. Display each on individual matching small wood cabinets when needed for height. Objects LARGE to fill the middle of the frame. No extra objects, no junk, no people, NO readable letters or numbers or captions, NO UI, no gutters. All labels and pages completely blank. An open-air ROOFTOP vegetable garden bathed in soft afternoon sunlight. Head-on against a waist high brick parapet. Distant soft bokeh pastel market rooftops and pale blue sky. Plank deck. Rustic wooden crates as stands.
TOP LEFT panel (left to right): a potted tomato vine heavy with bright tomatoes; large galvanized silver watering can; round wooden water barrel.
TOP RIGHT panel (left to right): a rolled bamboo shade hanging down; delicate hanging glass wind chime with paper tail; vintage coral tape recorder on a crate.
BOTTOM LEFT panel (left to right): pair of green gardening gloves; tray of tiny seedlings; green apron hanging from a hook on a post.
BOTTOM RIGHT panel (left to right): open gardening journal propped up; clipboard with a few pastel notes; a little red mailbox on a post.
```

## room17.png

```text
Use case: stylized-concept. A production 2-by-2 game environment texture atlas at landscape 4:3, 2048x1536. EXACTLY FOUR equal rectangular quadrants with edges at the exact halfway marks. No separators or gutters. Each quadrant is an independent 4:3 FULL BLEED image of a different wall of the same room. Visual style of a cozy Korean point-and-click mystery: premium miniature 3D clay toy render, chubby rounded edges, smooth satin clay, rich but soft warm highlights, ambient occlusion, soft shadows, warm cream and walnut, pastel mint, honey and coral accents. No outlines. IMPORTANT art direction: minimal, super readable. Every quadrant is straight-on, the wall parallel to camera, same eye level, no side walls. Floor occupies bottom 22%. Only three big clickable subjects per panel. Distinct silhouettes separated by clear breathing space left/center/right at 18%,50%,82% across the width. Display each on individual matching small wood cabinets when needed for height. Objects LARGE to fill the middle of the frame. No extra objects, no junk, no people, NO readable letters or numbers or captions, NO UI, no gutters. All labels and pages completely blank. Small vintage community radio archive. Dark warm jade acoustic wall panels with walnut wood trim, oak plank floor, high amber downlights.
TOP LEFT panel (left to right): pinned strips of paper on a corkboard; large cream reel-to-reel tape recorder with two reels; chunky red vintage dial telephone.
TOP RIGHT panel (left to right): pair of headphones hanging on a stand; compact mint audio mixing console with sliders; large hanging broadcast microphone.
BOTTOM LEFT panel (left to right): framed picture of rooftops; three pastel letters displayed standing upright; closed leather briefcase.
BOTTOM RIGHT panel (left to right): a cabinet of small drawers; orange bobbin of ribbon; desktop green shaded lamp.
```

## room18.png

```text
Use case: stylized-concept. A production 2-by-2 game environment texture atlas at landscape 4:3, 2048x1536. EXACTLY FOUR equal rectangular quadrants with edges at the exact halfway marks. No separators or gutters. Each quadrant is an independent 4:3 FULL BLEED image of a different wall of the same room. Visual style of a cozy Korean point-and-click mystery: premium miniature 3D clay toy render, chubby rounded edges, smooth satin clay, rich but soft warm highlights, ambient occlusion, soft shadows, warm cream and walnut, pastel mint, honey and coral accents. No outlines. IMPORTANT art direction: minimal, super readable. Every quadrant is straight-on, the wall parallel to camera, same eye level, no side walls. Floor occupies bottom 22%. Only three big clickable subjects per panel. Distinct silhouettes separated by clear breathing space left/center/right at 18%,50%,82% across the width. Display each on individual matching small wood cabinets when needed for height. Objects LARGE to fill the middle of the frame. No extra objects, no junk, no people, NO readable letters or numbers or captions, NO UI, no gutters. All labels and pages completely blank. Charming live radio booth at sunset, apricot acoustic panel walls, warm wood plank floor, peach-gold sunset glow.
TOP LEFT panel (left to right): large silver vintage broadcast microphone on a stand; deep teal mixing desk with colored knobs and sliders; glowing red rectangular studio lamp on stand, completely blank.
TOP RIGHT panel (left to right): three pastel cards pinned to a corkboard; wide open double window looking out on glowing market rooftops; large wooden radio speaker cabinet.
BOTTOM LEFT panel (left to right): a mint tape player; open spiral notebook on a stand; small brass hotel desk bell.
BOTTOM RIGHT panel (left to right): wooden stool with lavender cushion; brown mail slot box with loose letters; yellow over-ear headphones hanging on a hook.
```

## wide13.png

```text
Use case: illustration-story. Create one production game art triptych, portrait ratio 16:27. Three independent wide landscape 16:9 cinematic story frames STACKED VERTICALLY. Each occupies exactly one third of height, full width. Edge to edge with NO borders, gutters, dividers or caption spaces. All three are different compositions. Cozy Korean point-and-click game. Beautiful premium 3D clay diorama, cute chubby rounded shapes, smooth satin matte material, no outlines, warm amber light, soft golden rim highlights and delicate bloom, tactile, peach cream walnut mint coral, cinematic bokeh depth of field, inviting, warm and curious. Every subject centered vertically within its panel. Absolutely NO typography, no letters, logos, numbers, UI or legible marks, all labels blank. No humans.
TOP THIRD: Extreme close up of a little coral cassette tape with ivory label in a clear plastic case sitting at a slight angle on a walnut tabletop in a cozy clubhouse at dusk, glint of reflected sunset, mint tape player behind.
MIDDLE THIRD: Medium shot, mint green cassette deck on the left, on right an open notebook with pencil drawings of two little bells and a fat red pencil. Night outside, golden lamplight.
BOTTOM THIRD: Top-down intimate closeup: a tiny instant photo of smiling round mint bear, orange hamster and lavender puppy friends waving together tucked inside a clear plastic cassette case on a wood table, next to the coral tape.
```

## wide14.png

```text
Use case: illustration-story. Create one production game art triptych, portrait ratio 16:27. Three independent wide landscape 16:9 cinematic story frames STACKED VERTICALLY. Each occupies exactly one third of height, full width. Edge to edge with NO borders, gutters, dividers or caption spaces. All three are different compositions. Cozy Korean point-and-click game. Beautiful premium 3D clay diorama, cute chubby rounded shapes, smooth satin matte material, no outlines, warm amber light, soft golden rim highlights and delicate bloom, tactile, peach cream walnut mint coral, cinematic bokeh depth of field, inviting, warm and curious. Every subject centered vertically within its panel. Absolutely NO typography, no letters, logos, numbers, UI or legible marks, all labels blank. No humans.
TOP THIRD: Extreme macro close-up of sunlit meshing little brass gears in the workings of an antique clock; blurred honey wood and teal in background, sunlight through window.
MIDDLE THIRD: Still life closeup in clockmaker’s workshop, a blank cream repair slip with a stubby pencil right beside a golden vintage bicycle bell with a tiny lever; distant shopfronts through window.
BOTTOM THIRD: An open walnut keepsake box lined in blue velvet cradling a tiny mint green alarm clock beside a golden bicycle bell on a velvet cushion. Gentle sparkle. Blank dials.
```

## wide15.png

```text
Use case: illustration-story. Create one production game art triptych, portrait ratio 16:27. Three independent wide landscape 16:9 cinematic story frames STACKED VERTICALLY. Each occupies exactly one third of height, full width. Edge to edge with NO borders, gutters, dividers or caption spaces. All three are different compositions. Cozy Korean point-and-click game. Beautiful premium 3D clay diorama, cute chubby rounded shapes, smooth satin matte material, no outlines, warm amber light, soft golden rim highlights and delicate bloom, tactile, peach cream walnut mint coral, cinematic bokeh depth of field, inviting, warm and curious. Every subject centered vertically within its panel. Absolutely NO typography, no letters, logos, numbers, UI or legible marks, all labels blank. No humans.
TOP THIRD: Adorable mint vintage bicycle with wicker front basket parked outside a market bike shop on a sunny flagstone street; a glint on the handlebar.
MIDDLE THIRD: Close-up looking into the bicycle's front wicker basket. A chunky handheld coral cassette recorder with strap is nestled inside. A single green tomato plant leaf caught in the strap.
BOTTOM THIRD: Macro: a tiny coral bicycle helmet charm dangling from the same wicker basket beside a fresh green tomato leaf. Sparkling spokes, warm golden breeze.
```

## wide16.png

```text
Use case: illustration-story. Create one production game art triptych, portrait ratio 16:27. Three independent wide landscape 16:9 cinematic story frames STACKED VERTICALLY. Each occupies exactly one third of height, full width. Edge to edge with NO borders, gutters, dividers or caption spaces. All three are different compositions. Cozy Korean point-and-click game. Beautiful premium 3D clay diorama, cute chubby rounded shapes, smooth satin matte material, no outlines, warm amber light, soft golden rim highlights and delicate bloom, tactile, peach cream walnut mint coral, cinematic bokeh depth of field, inviting, warm and curious. Every subject centered vertically within its panel. Absolutely NO typography, no letters, logos, numbers, UI or legible marks, all labels blank. No humans.
TOP THIRD: An inviting lush rooftop garden with ripe golden-red cherry tomatoes on vines, angled looking over tiny distant pastel market rooftops, cotton candy clouds in blue sky.
MIDDLE THIRD: Close-up of ivory envelope with a round coral seal embossed with a tiny microphone, on wood below a red mailbox in a rooftop garden, galvanized watering can nearby.
BOTTOM THIRD: A fresh tiny tomato seedling sprouting in a little tin cup beside the cream envelope and coral seal. Water droplet on leaf glows in the afternoon sun. Rooftops beyond.
```

## wide17.png

```text
Use case: illustration-story. Create one production game art triptych, portrait ratio 16:27. Three independent wide landscape 16:9 cinematic story frames STACKED VERTICALLY. Each occupies exactly one third of height, full width. Edge to edge with NO borders, gutters, dividers or caption spaces. All three are different compositions. Cozy Korean point-and-click game. Beautiful premium 3D clay diorama, cute chubby rounded shapes, smooth satin matte material, no outlines, warm amber light, soft golden rim highlights and delicate bloom, tactile, peach cream walnut mint coral, cinematic bokeh depth of field, inviting, warm and curious. Every subject centered vertically within its panel. Absolutely NO typography, no letters, logos, numbers, UI or legible marks, all labels blank. No humans.
TOP THIRD: Nostalgic radio sound archive at dusk, extreme closeup of a pair of large ivory reels on a vintage tape machine, jade acoustic panels, soft orange glow.
MIDDLE THIRD: Cozy studio seen from behind a small pastel pink floppy-eared rabbit with round gold glasses wearing large headphones. A tape machine and mixing desk glowing. Sunset over a market through glass.
BOTTOM THIRD: Intimate macro shot of a big spool of apricot ribbon, a small bow tied around a glass case holding a single dark tape reel and a little cream envelope under a green reading lamp, cubby drawers behind.
```

## wide18.png

```text
Use case: illustration-story. Create one production game art triptych, portrait ratio 16:27. Three independent wide landscape 16:9 cinematic story frames STACKED VERTICALLY. Each occupies exactly one third of height, full width. Edge to edge with NO borders, gutters, dividers or caption spaces. All three are different compositions. Cozy Korean point-and-click game. Beautiful premium 3D clay diorama, cute chubby rounded shapes, smooth satin matte material, no outlines, warm amber light, soft golden rim highlights and delicate bloom, tactile, peach cream walnut mint coral, cinematic bokeh depth of field, inviting, warm and curious. Every subject centered vertically within its panel. Absolutely NO typography, no letters, logos, numbers, UI or legible marks, all labels blank. No humans.
TOP THIRD: Vintage silver broadcast microphone with a deep red lamp in a small wood radio booth at sunset, glowing peach sky and panorama of the little old market roofs with warm light in windows, magical.
MIDDLE THIRD: A cute round smiling light green turtle in a buttercream knit beanie and a mint bear with a cookie stand at a mixing desk by an open studio window. They look out at glowing market rooftops under a lavender dusk sky, strands of twinkling market lights.
BOTTOM THIRD: Delicate night epilogue: same tiny adorable light green turtle in a buttercream knitted beanie, wearing big honey yellow headphones and smiling with eyes shut, both hands resting on its heart. A small warm glowing brass desk bell by its side, a lavender cushion, glowing city lights through studio window, midnight blue and warm gold.
```
