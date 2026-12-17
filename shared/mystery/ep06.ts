// EP.06 — the judging side (docs/plan-mystery-season1.md §9). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep06_${name}`;
export const EP06_RULES: EpisodeRules = {
  episodeId: "ep06",
  contentVersion: "2026-11-30.1",
  startScene: "north",
  hotspots: {
    [H("north_display")]: { sceneId: "north", grants: { evidence: ["ep06_c1"] } },
    [H("north_publish")]: { sceneId: "north" },
    [H("north_schedule")]: { sceneId: "north" },
    [H("east_ledger")]: { sceneId: "east" },
    [H("east_compare")]: { sceneId: "east" },
    [H("east_terminal")]: { sceneId: "east" },
    [H("south_statements")]: { sceneId: "south" },
    // Everything this episode needs from the earlier ones is handed over here, whatever was found before.
    [H("south_archive")]: { sceneId: "south", grants: { evidence: ["ep06_summary", "ep06_origin"] } },
    [H("south_player")]: { sceneId: "south" },
    [H("west_jobs")]: { sceneId: "west" },
    [H("west_message")]: { sceneId: "west" },
    [H("west_invitation")]: { sceneId: "west" },
  },
  itemIds: [],
  clueIds: ["ep06_c1", "ep06_c2", "ep06_summary", "ep06_origin", "ep06_t"],
  suspectIds: ["gaon", "yeoul", "tori"],
  statementRequires: { inspected: [H("south_statements")] },
  puzzles: {
    p1: { kind: "choice", answers: { total: "6", source: "404" }, requires: { inspected: [H("north_display"), H("east_ledger")] }, grants: {} },
    p2: { kind: "order", sequence: ["import", "aggregate", "approve"], requires: { inspected: [H("west_jobs")] }, grants: { evidence: ["ep06_c2"] } },
    p3: { kind: "choice", answers: { file: "welcome" }, requires: { inspected: [H("west_message")] }, grants: { evidence: ["ep06_t"] } },
    p4: { kind: "deduction", suspectId: "gaon", clueIds: ["ep06_c1", "ep06_c2"], reasonId: "unchecked",
      requires: { solved: ["p1", "p2"], readClues: ["ep06_c1", "ep06_c2", "ep06_summary"], readStatements: ["gaon", "yeoul", "tori"] }, grants: {},
      feedback: [{ suspectId: "tori", text: "토리의 출고는 여섯 묶음 그대로야. 오늘 아침 보관 확인표와도 맞아." },
        { suspectId: "yeoul", text: "여울은 원본을 폐기하지 않았어. 404 원본과 인계표는 지금 이 방에 있어." }] },
    p5: { kind: "steps", steps: ["include", "recount", "publish"], requires: { solved: ["p1", "p2", "p4"] }, grants: {} },
  },
  combines: [],
  uses: [],
  hints: {
    p1: ["화면의 합계와 여섯 보관표를 비교하자.", "각 1묶음, 여섯 행 모두 원본은 404다.", "실제 6 / 빠진 원본 404"],
    p2: ["작업 카드의 시간 순서를 보자.", "설정을 가져온 뒤 집계하고 마지막에 완료했다.", "설정 가져오기 → 집계 실행 → 검수 완료"],
    p3: ["재생 지침의 제목과 길이를 함께 보자.", "테스트나 실수가 아닌 24초짜리 본편이다.", "환영 본편 00:24 선택 → 전문 읽기"],
    p4: ["0이라는 결과와 그 결과를 승인한 과정을 연결하자.", "J-06의 제외 자료와 승인 담당을 대조하자.", "가온+C1+C2 / 404 제외 후 대조 없이 완료"],
    p5: ["정정 절차를 위에서부터 진행하자.", "포함 대상을 고친 뒤 다시 세고 이유를 남겨야 한다.", "404 포함 → 6 대조 → 정정 사유 공개"],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep06_t", trueNeedsRead: true },
};

export const EP06_SECRETS: EpisodeSecrets = {
  clues: {
    ep06_c1: { name: "대조 결과", lines: ["집계 작업 J-06 / 전광판 입력 R-2 / 포함 묶음 101·202·303 / 제외 404 / 표시 합계 0."],
      more: { solved: "p1", lines: ["현재 보관 확인표 합계 6 / 물품 W1~W6 각 1 / 보관표 원본 묶음 모두 404."] } },
    ep06_c2: { name: "작업 로그",
      lines: ["J-06 / 08:10 가온: ‘폐쇄 공간 제외’ 설정을 R-2에서 가져옴", "→ 08:12 집계: 404 제외, 합계 0", "→ 08:15 가온: 경고 ‘원본 대조 미실시’를 확인하지 않고 검수 완료 선택 / 원본 대조 기록 없음."] },
    ep06_summary: { name: "사건 요약",
      lines: ["EP.01 쿠지 회수 / EP.02 안내 소포 인계 / EP.03 현장 수령 확인 / EP.04 라벨 정정·출고 6 / EP.05 404 원본 확보·R-2 누락 확인.",
        "2일 차 오전에 행사 물품 여섯 묶음을 작업실로 모았고, 16:00 정정 출고 뒤 각 협력처가 한 묶음씩 수령했다."] },
    ep06_origin: { name: "404 원본", lines: ["보관 묶음 404 / 최초 기획 하루 / 프로젝트 상태: 계속 / 물품 여섯 묶음의 협력처 인계표 첨부."] },
    ep06_t: { name: "하루의 메시지",
      lines: ["어서 와. 이름은 천천히 말해도 돼.", "나는 처음 왔을 때 문 앞에서 돌아갔어. 그래서 이번엔 누가 와도 빈 의자가 하나 보이면 좋겠다고 생각했어.",
        "우리가 준비한 건 대단한 선물이 아니야. 길을 알려 주고, 따뜻한 걸 건네고, 다음에 또 보자는 말.", "오늘 네가 처음 왔다면, 이건 네 초대장이야."],
      note: "환영 본편 · 00:24 · 작성 하루" },
  },
  items: {},
  solvedNotes: {
    p1: "화면의 0과 보관 확인표의 6. “물건이 없다는 기록이 아니라, 물건을 세지 않은 기록이야.”",
    p2: "원인에서 결과 순서로 놓자 상세 이력이 열렸다. 가온: “틀린 건 나중에 고치면 된다고 생각했어. 완료를 누르는 게 일이 끝나는 건데, 그냥 버튼이라고 생각했네.”",
    p3: "재생기가 환영 본편을 찾았다. 소리가 없어도 전문을 읽을 수 있다.",
    p4: "집계는 404를 빼고 0을 냈고, 그 결과는 원본 대조 없이 검수 완료로 확정됐다. 물품은 여섯 묶음 그대로 있다. “잘못된 표시를 고치고, 왜 잘못됐는지도 남겨 줘. 그 둘이 정정이야.”",
    p5: "정정 공지가 게시됐다. “환영 프로젝트 물품 집계에서 404 원본 묶음이 누락되어 합계가 0으로 표시되었습니다. 원본과 현재 보관 확인표를 대조한 결과 실제 수량은 여섯 묶음입니다. 최초 기획자는 하루이며, 기존 표시는 정정 이력으로 보존합니다. 확인 없이 검수 완료를 처리한 책임은 행사 담당 가온에게 있습니다. 이후 공개 전 원본 대조와 다른 담당자의 교차 확인을 진행하겠습니다.”",
  },
  endings: {
    normal: { title: "정정 공지", text: "여섯 물품과 첫 기획자의 기록이 복원됐다. 환영 행사는 예정대로 시작됐다.",
      scene: ["전광판의 0이 6으로 바뀌고, ‘최초 기획: 하루 / 함께 준비한 협력처’ 명단이 뜬다. 가온의 정정 공지도 게시된다.",
        "여울: “이름만 복구하면 끝일 줄 알았는데. 이름 아래에 어떤 일을 했는지도 적어야겠네.”",
        "모모가 여섯 물품의 역할을 차례로 설명한다. 쿠지를 받고, 길을 안내받고, 따뜻한 간식을 먹고, 자기 이름을 적고, 방문 기록을 남기고, 다음 초대장을 받는다.",
        "보리: “이번에는 설명부터 할게. 이 상자는 새로 온 사람 거야.”", "두두: “수프도 있어. 사건은 끝났어도 배는 계속 고프니까.”",
        "문을 열자 누군가 서 있다. “저… 처음 왔는데요.”", "모모: “잘 오셨어요. 이쪽에 자리 있어요.”"] },
    true: { title: "네 자리는 여기", text: "누락된 이름을 되찾고, 아직 적히지 않은 이름을 맞이했다.",
      scene: ["전광판의 0이 6으로 바뀌고, ‘최초 기획: 하루 / 함께 준비한 협력처’ 명단이 뜬다. 가온의 정정 공지도 게시된다.",
        "찾아낸 환영 본편을 행사장에서 튼다. “오늘 네가 처음 왔다면, 이건 네 초대장이야.” 마지막 문장이 끝나는 순간, 새 방문자가 문 앞에 선다.",
        "모모가 방문자를 안내하고, 보리가 빈 이름표를 내밀고, 두두가 수프를 건넨다. 테이블 위에는 나루의 길안내 카드, 소라의 수령 도장, 산타의 포장 리본, 여울의 방문 노트가 놓여 있다.",
        "404호에서 본 것과 같은 의자를 방문자 쪽으로 내준다.", "“이 자리에 앉아도 돼요?”", "{player}: “응. 처음부터 네 자리였어.”"] },
  },
  // The season ends here: no next case is announced.
  bridge: { title: "손님의 두 번째 방문",
    lines: ["환영 행사 날, 문 앞에서 “저… 처음 왔는데요”라고 말하던 손님에게 모모가 자리를 내준다.",
      "일주일 뒤 같은 손님이 다시 예굼방 문을 연다. 이번엔 갈 곳을 알고 있다. 손에는 두두와 나란히 찍은 네 컷 사진이 들려 있다.",
      "손님: “저, 이번엔 물어볼 게 있어서 왔어요.”"],
    quote: "네 번째 컷에서만, 두 사람 사이로 작은 손이 브이를 한다." },
};

