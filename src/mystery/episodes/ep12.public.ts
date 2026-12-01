// EP.12 — what the screens show (docs/plan-mystery-season2.md, EP.12).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[8, 27, 33, 77], [40, 28, 64, 78], [72, 31, 91, 78]],
  east: [[8, 33, 30, 72], [37, 39, 61, 72], [65, 49, 95, 72]],
  south: [[8, 37, 34, 70], [40, 29, 59, 75], [66, 37, 93, 62]],
  west: [[7, 39, 36, 64], [42, 38, 59, 64], [69, 39, 90, 67]],
};

const PLACES = [{ id: "side", label: "빵집 옆" }, { id: "corner", label: "세탁소 모퉁이" }, { id: "yard", label: "골목 건너 작은 마당" }];
const DIRECTIONS = [{ id: "bakery", label: "빵집 쪽" }, { id: "studio", label: "사진관 쪽" }, { id: "laundry", label: "세탁소 쪽" }];
/** What each candidate place looks like from a given height, with the roof window taken off. */
const SIGHT: Record<string, Record<string, string>> = {
  adult: { side: "토끼의 두 귀와 빵집 간판 윗부분이 보인다. 발은 수레 틀에 걸려 확인하기 어렵다.", corner: "토끼 귀와 몸통이 보인다. 간판은 차양 너머로 반쯤.", yard: "토끼 귀와 둥근 간판이 보인다. 앞줄 아이 머리에 토끼 발이 가린다." },
  child: { side: "가까운 지붕 뒤로 달(간판)이 숨는다. 토끼 발은 보인다.", corner: "차양 끝이 달(간판) 반쪽을 가린다. 토끼 발은 보인다.", yard: "가게 간판의 둥근 테두리가 전부 보이고, 토끼의 두 발도 앞줄 아래 시야에 들어온다." },
  stage: { side: "무대 위에서는 객석의 뒤통수만 보인다.", corner: "무대 위에서는 객석의 뒤통수만 보인다.", yard: "무대 위에서는 객석의 뒤통수만 보인다." },
};
const sightFrames = Object.fromEntries(Object.entries(SIGHT).flatMap(([height, row]) => Object.entries(row).map(([place, text]) => [`${height}|${place}`, text])));
/** The final rehearsal from the children's front row. */
const WINDOW: Record<string, string> = { bakery: "지붕 창 안에 작은 홈이 있는 둥근 달이 꼭 찬다.", studio: "지붕 창 안에 네모난 필름 간판이 들어온다.", laundry: "지붕 창 안에 집게 간판이 들어온다." };
const PLACE_VIEW: Record<string, string> = { side: "가까운 지붕이 창을 가려 달이 보이지 않는다.", corner: "차양 끝이 창 반쪽을 가린다.", yard: "" };
const stageFrames = Object.fromEntries(PLACES.flatMap(place => DIRECTIONS.map(direction => [`${place.id}|${direction.id}`,
  place.id === "yard" ? `${WINDOW[direction.id]} 토끼의 두 귀와 두 발이 함께 보인다.` : `${PLACE_VIEW[place.id]} 토끼 발은 보인다.`])));

export const EP12: EpisodePublic = {
  episodeId: "ep12",
  number: "EP.12",
  title: "달토끼가 집에 가는 길",
  tagline: "골목이 달라진 올해, 마지막 막은 어디에서 올려야 할까?",
  estimate: "18~25분",
  goal: "앞줄 아이에게 토끼와 둥근 달이 함께 보이는 자리와 방향을 찾아, 올해의 마지막 막을 올리자.",
  intro: [
    { title: "토요일 오후, 시장 마당",
      lines: ["옛 수레가 섰던 빵집 앞 자리에 금잔화가 피었다. 그 옆에서 손님이 키 작은 아이와 함께 쪼그려 앉는다.",
        "어른에게 보이던 달과 토끼가 아이의 눈높이에서는 화단 뒤로 사라진다.",
        "손님: “여기요, 제 옆에 앉아 봐요. 선생님이 보던 토끼랑 제가 보던 토끼가 달라요.”",
        "단추: “앉아 보니까 귀만 있네. 발 없는 토끼로 공연할 순 없지.”"] },
    { title: "이번에는 연출",
      lines: ["사진관과 세탁소를 지나는 1·2막은 예정대로 한다. 3막만 새 자리가 필요하다.",
        "단추가 토끼를 들어 묻는다. “옛날엔 여기서 집에 갔대. 올해는 어디로 갈까?”",
        "옛 길 요약과 8편의 달 포스터는 이 방에 있다. 지난 편의 기록이 없어도 된다."],
      quote: "후보: 빵집 옆 · 세탁소 모퉁이 · 골목 건너 작은 마당" },
  ],
  scenes: scenes({ north: "포스터 판 쪽", east: "뷰파인더 쪽", south: "종이 지붕 쪽", west: "작은 무대 쪽" }),
  ...places("ep12", {
    north: [
      ["poster", "오늘의 포스터 판", { lines: ["옛 경로가 그려진 포스터 판. 1막 사진관, 2막 세탁소, 3막 빵집 앞. 3막 자리에는 지금 화단이 생겼다는 메모가 붙었다. 옛 지도를 수첩에 적었다."] }],
      ["map", "세 후보지 지도", { lines: ["빵집 옆, 세탁소 모퉁이, 골목 건너 작은 마당. 세 곳 모두 수레가 들어간다. 지도에는 지금의 관객 표시선도 그려져 있다."],
        table: { caption: "후보지", head: ["후보지", "주변"], rows: [["빵집 옆", "가까이 빵집 지붕"], ["세탁소 모퉁이", "세탁소 물결 차양"], ["골목 건너 작은 마당", "빵집 간판이 건너다보이는 빈 마당"]] } }],
      ["start", "공연 시작 손잡이", { lines: ["올해 마지막 막의 배치를 정하는 손잡이. 지도에서 3막 정차지를 고르고, 지붕 창 방향을 정하고, 마지막 리허설을 볼 자리를 고른다. 실행 전에는 몇 번이든 바꿀 수 있다."],
        widget: { kind: "choice", puzzleId: "p5", submit: "마지막 리허설 보기", fields: [
          { id: "place", label: "① 올해 3막 정차지", options: PLACES },
          { id: "direction", label: "② 지붕 창 방향", options: DIRECTIONS },
          { id: "check", label: "③ 리허설을 볼 자리", options: [{ id: "adult", label: "어른 키로 확인" }, { id: "child", label: "어린이 앞줄로 확인" }, { id: "stage", label: "무대 뒤에서 확인" }] }],
          preview: { fields: ["place", "direction"], label: "어린이 앞줄에서 본 마지막 장면", frames: stageFrames } },
        exit: { confirm: "공연 시작", unlocked: ["리허설이 끝났다. ‘공연 시작’을 누르면 막이 오르고 조사가 끝난다."] } }],
    ],
    east: [
      ["viewfinder", "두 높이의 뷰파인더", { lines: ["어른 눈높이와 어린이 눈높이로 바꿔 볼 수 있는 뷰파인더. 첫 줄 의자에 앉은 아이의 눈은 어른이 서서 본 높이보다 한참 낮다."] }],
      ["sight", "세 후보지 시야대", { lines: ["지도와 뷰파인더를 겹친 시야대. 기준 높이를 정하고, 세 후보지를 그 높이에서 하나씩 보자. 지붕 창은 치운 상태다."],
        widget: { kind: "choice", puzzleId: "p1", submit: "이 자리로 정하기", wrong: "토끼의 두 발과 달의 둥근 테두리가 함께 보여야 해.", fields: [
          { id: "height", label: "공연 기준 높이", options: [{ id: "adult", label: "어른" }, { id: "child", label: "어린이" }, { id: "stage", label: "무대 위" }] },
          { id: "place", label: "후보지", options: PLACES }],
          preview: { fields: ["height", "place"], label: "시야", frames: sightFrames } } }],
      ["rope", "첫 줄 표시끈", { lines: ["의자 첫 줄이 수레의 어느 쪽인지 표시한 끈. 꼬리표가 달려 있다."], quotes: ["눈높이는 첫 줄에 앉은 아이 기준. 토끼 귀·발과 달 테두리가 모두 보여야 해요."] }],
    ],
    south: [
      ["roof", "종이 지붕 회전 받침", { lines: ["작은 마당 시점으로 맞춘 시험 모형. 큰 지붕판은 고정이고, 둥근 구멍이 뚫린 작은 지붕 창만 돌아간다."],
        widget: { kind: "choice", puzzleId: "p2", submit: "이 방향으로 고정", wrong: "포스터 달 한 귀에 찍힌 작은 홈까지 같은가?", fields: [
          { id: "direction", label: "지붕 창 방향", options: [
            { id: "bakery", label: "빵집 쪽", note: "창 안에 둥근 간판. 7시 방향에 작은 홈 하나." },
            { id: "studio", label: "사진관 쪽", note: "창 안에 네모난 필름 간판." },
            { id: "laundry", label: "세탁소 쪽", note: "창 안에 집게 모양 간판." }] }] } }],
      ["poster8", "관객의 달 포스터", { lines: ["관객이 들고 온 옛 포스터. 지붕 아래 선 토끼와 그 위의 둥근 달.", "달의 둥근 윤곽 7시 방향에 작은 홈이 하나 있다."] }],
      ["notes", "준비 쪽지", { lines: ["단추·손님·빵집 주인이 남긴 준비 쪽지. 눌러서 읽어 보자."], widget: { kind: "statements" } }],
    ],
    west: [
      ["mini", "뒤풀이용 작은 무대", { lines: ["낮은 창을 단 작은 종이집, 나무토끼, 빵집 불 모형. 실제 무대와는 따로인 모형이다. 동작 두 개를 골라 리허설해 보자."],
        widget: { kind: "choice", puzzleId: "p3", submit: "모형으로 리허설", wrong: "카드에 적힌 순서와 맞지 않아.", fields: [
          { id: "first", label: "먼저 할 동작", options: [{ id: "lay", label: "토끼를 작은 집에 눕힌다" }, { id: "dim", label: "빵집 불 모형을 어둡게 한다" }, { id: "stand", label: "토끼를 객석 쪽으로 세운다" }] },
          { id: "second", label: "그다음 동작", options: [{ id: "lay", label: "토끼를 작은 집에 눕힌다" }, { id: "dim", label: "빵집 불 모형을 어둡게 한다" }, { id: "stand", label: "토끼를 객석 쪽으로 세운다" }] }] } }],
      ["card", "빵집의 양면 카드", { lines: ["작은 집 뒤에 놓인 양면 카드. 뒤집어서 양쪽을 읽었다."], quotes: ["앞면: 빵집 문을 닫을 때", "뒷면: 작은 무대의 마지막 배우가 누우면 불을 꺼 주세요"] }],
      ["book", "연출 수첩", { lines: ["올해 마지막 장면의 배치를 적고 증거 두 개를 붙이는 수첩. 아래 [추리] 버튼으로 연다."] }],
    ],
  }, BOXES),
  suspects: [
    person("danchu", "여기 세 군데 다 수레는 들어가. 그런데 앞줄 친구가 토끼의 양발하고 달의 둥근 테두리를 함께 볼 수 있어야 해. 둘 중 하나만 보이면 마지막 장면이 달라져."),
    person("guest", "서서 보면 화단 너머로 귀가 보여요. 첫 줄에 앉아서 보니 토끼가 걸어가는 발이 꽃에 가려져요. 이 친구 자리에 한 번 앉아 보세요.", "카메라를 든 손님"),
    person("bakery_owner", "우리 가게 간판에는 반죽 칼이 잘못 닿은 것처럼 작은 홈이 있어. 옛날 그림에도 그 홈을 그렸더라고. 마지막 막까지 불은 켜 둘게."),
  ],
  deduction: { question: "올해 토끼는 어디에서, 어느 쪽을 보고 집에 가야 할까?", wrong: "배치와 두 기록이 서로 맞지 않아. 장소는 시야표로, 방향은 회전 시험으로 입증해 보자.",
    claims: [{ id: "side_bakery", label: "빵집 옆에 세우고 지붕 창은 빵집 방향" }, { id: "yard_studio", label: "작은 마당에 세우고 지붕 창은 사진관 방향" },
      { id: "yard_bakery", label: "작은 마당에 세우고 지붕 창은 빵집 방향" }, { id: "corner_bakery", label: "세탁소 모퉁이에 세우고 지붕 창은 빵집 방향" }] },
  exitLocked: "올해의 배치를 먼저 입증해 주세요",
  leaveNotice: "아직 리허설하지 않은 작은 무대가 있어요. 지금 공연을 시작해도 사건 해결은 완료돼요.",
  hintTopics: { p1: "아이의 자리", p2: "지붕 창 방향", p3: "숨은 흔적", p4: "최종 추리", p5: "마지막 막 올리기" },
};
