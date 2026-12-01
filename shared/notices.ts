/** 공지 (patch notes), shown in the notification centre's 공지 tab as posts.
 *
 * A post is written here with every game patch: what changed, in words a
 * player understands (no technical detail), newest first. Each needs a unique
 * `id` (never reused or renamed: readers' "seen" marks are kept by id), the KST
 * `date` of the patch, a short `title`, a one-line `summary` and the changes as
 * `items`. A post stays unread, and keeps the bell's badge on, until the reader
 * opens it. */
export interface Notice {
  id: string;
  /** KST date of the patch, YYYY-MM-DD. */
  date: string;
  title: string;
  summary: string;
  items: readonly { title: string; body: string }[];
}

export const NOTICES: readonly Notice[] = [
  {
    id: '2026-12-02-mystery-season2',
    date: '2026-12-02',
    title: '〈예굼탐정단〉 시즌 2 「오늘 저녁, 골목극장」이 열렸어요',
    summary: 'EP.07부터 EP.12까지 여섯 편이 새로 생기고, 조사 방법 안내에 그림이 붙었어요.',
    items: [
      { title: '시즌 2 여섯 편',
        body: '환영 행사 일주일 뒤, 사진 한 장으로 시작하는 시장 골목 이야기예요. 시즌 1 마지막 편을 어느 결말로든 클리어했다면 EP.07이 바로 열려요.' },
      { title: '범인 대신 무슨 일이 있었는지 밝히기',
        body: '시즌 2의 마지막 추리는 사람이 아니라 결론을 골라요. 몇 가지는 고르기 전에 어떻게 보일지 미리 볼 수 있고, 마지막 장면은 버튼을 눌러야 끝나서 그 전에 더 조사할 수 있어요.' },
      { title: '보상은 편마다, 처음 클리어할 때 한 번',
        body: 'EP.07·EP.08·EP.09 1,500G, EP.10·EP.11 2,000G, EP.12 2,500G예요. 시즌 1 사진 갤러리는 시즌 1 여섯 편만 세요.' },
      { title: '그림으로 보는 조사 방법',
        body: '처음 조사를 시작할 때와 목록 아래 ‘게임 방법’에 줄마다 작은 그림이 붙었어요.' },
      { title: '화면 위쪽 제목 줄이 움직이지 않아요',
        body: '전에는 화면을 내리면 제목 줄이 위로 올라붙었어요. 이제 처음부터 그 자리에 있고, 내렸을 때는 배경만 깔려요.' },
    ],
  },
  {
    id: '2026-12-01-mystery-season',
    date: '2026-12-01',
    title: '〈예굼탐정단〉 시즌 1의 여섯 사건이 모두 열렸어요',
    summary: 'EP.01에 이어 EP.02부터 EP.06까지 다섯 편이 새로 생겼어요.',
    items: [
      { title: '여섯 편으로 이어지는 시즌 1',
        body: '예굼탐정단을 열면 여섯 편의 목록이 보여요. 앞 편을 어느 결말로든 클리어하면 다음 편이 열려요. 각 편은 빈 가방으로 시작해서 따로 플레이할 수 있어요.' },
      { title: '새로운 방식의 퍼즐',
        body: '번호를 입력하는 퍼즐 말고도 여러 방식의 퍼즐이 생겼어요. 사건마다 새 장소와 새 인물을 만나요.' },
      { title: '보상은 편마다, 처음 클리어할 때 한 번',
        body: '난이도 별 하나에 500G예요. EP.02 1,000G, EP.03·EP.04 1,500G, EP.05 2,000G, EP.06 2,500G를 받아요. 리더보드와 이어하기도 편마다 따로예요.' },
      { title: '연결이 끊겨도 같은 도전을 이어서',
        body: '자유투·컬링·승부차기·산타·지하철에서 시작 응답을 놓쳤을 때 같은 도전을 다시 열 수 있어요. 지하철은 운전실을 표시할 수 있는지 먼저 확인해요.' },
      { title: '가벼워진 첫 방문과 조사 저장',
        body: '게임 그림과 운전실은 열 때 불러와요. 탐정단에서는 연이어 조사하거나 저장해도 진행 순서가 보존돼요.' },
      { title: '인형뽑기 버튼 글씨 크기',
        body: '코인 사기 버튼과 소리 버튼 글씨가 크게 보이던 문제를 고쳤어요.' },
      { title: '숨은 이야기를 모두 찾으면',
        body: '여섯 편의 숨은 결말을 모두 보면 목록 아래의 사진 한 장이 열려요.' },
      { title: '시즌 2 〈오늘 저녁, 골목극장〉 예고',
        body: '탐정단 목록 아래에 시즌 2의 여섯 편이 ‘준비 중’으로 보여요. 그림이 준비되는 대로 한 편씩 열리고, 시즌 1 마지막 편을 클리어했다면 바로 이어서 할 수 있어요.' },
      { title: 'EP.06 뒤에 이어지는 이야기',
        body: 'EP.06을 마치면 시즌 1 종료와 함께 다음 시즌으로 이어지는 짧은 이야기가 나와요. 시즌 1의 사진 갤러리는 시즌 1 여섯 편만 세요.' },
    ],
  },
  {
    id: '2026-11-30-subway',
    date: '2026-11-30',
    title: '새 게임 〈초속 0cm〉와 〈예굼탐정단〉이 열렸어요',
    summary: '지하철을 정지선에 딱 맞춰 세우는 게임과, 방을 조사해 사건을 푸는 추리 게임이 생겼어요.',
    items: [
      { title: '제동만으로 세우는 지하철',
        body: '혼자 하기에서 열어요. 운전실에서 터널을 달리다 역이 보이면 제동 핸들(N, B1~B7, EB)로 열차를 세워요. 버튼으로 조작하고, PC에서는 방향키도 돼요.' },
      { title: '정지선에 가까울수록 많은 골드',
        body: '0cm 3,000G, 10cm 이내 1,500G, 30cm 이내 1,000G, 100cm 이내 500G, 300cm 이내 100G, 그 밖에는 50G예요. 점수는 없어서 랭킹에는 들어가지 않아요.' },
      { title: '매시 정각에 새 열차',
        body: '한 시간에 한 번 운행할 수 있어요. 역과 진입 속도, 거리, 경사가 시간마다 바뀌고, 같은 시간에는 모두 같은 구간을 달려요. 제한 시간을 넘기면 비상제동이 저절로 걸려요.' },
      { title: '도전과제 5개',
        body: '첫 운행, 10cm 이내 정차, 0cm 정차처럼 한 번씩만 받을 수 있는 도전과제가 생겼어요.' },
      { title: '추리 방탈출 〈예굼탐정단〉 EP.01',
        body: '혼자 하기에서 열어요. 방의 네 방향을 둘러보며 물건을 조사하고, 가방에 모은 아이템과 수첩의 기록으로 사건을 풀고 방을 나가요. 시간 제한도 게임 오버도 없고, 막히면 힌트를 열 수 있어요.' },
      { title: '언제든 멈췄다가 이어서',
        body: '조사할 때마다 자동으로 저장되고, 화면 위의 [저장]으로 직접 저장할 수도 있어요. 게임을 꺼도, 다른 기기에서 열어도 저장한 곳에서 이어져요.' },
      { title: '처음 클리어한 기록만 리더보드에',
        body: '처음 조사를 시작한 순간부터 클리어할 때까지 걸린 시간이 리더보드에 올라가요. 게임을 꺼 둔 시간도 포함돼요. 클리어한 뒤에도 다시 할 수 있지만 기록과 보상은 바뀌지 않아요.' },
      { title: '보상은 난이도 별 하나에 500G',
        body: '에피소드를 처음 클리어하면 한 번 받아요. EP.01은 별 2개라 1,000G예요. 점수는 없어서 랭킹에는 들어가지 않아요.' },
    ],
  },
  {
    id: '2026-11-25-bingo-50-words',
    date: '2026-11-25',
    title: '빙고 단어가 50개로 늘었어요',
    summary: '주제 하나에 단어가 30개가 아니라 50개 만들어져요.',
    items: [
      { title: '단어 50개 중 25개 고르기',
        body: '리더가 주제를 정하면 AI가 단어 50개를 만들어요. 판은 그대로 25칸이라, 서로 다른 단어를 고를 여지가 커졌어요.' },
      { title: '직접 적을 때도 50개',
        body: '리더가 단어를 직접 적어서 열 때도 50개를 적어요. 이미 열려 있는 판은 처음 만든 단어 그대로 진행돼요.' },
    ],
  },
  {
    id: '2026-11-24-new-claw-dolls',
    date: '2026-11-24',
    title: '캐릭터 뽑기에 새 인형들이 들어왔어요',
    summary: '뽑기 기계 속 인형이 새 얼굴 15종으로 바뀌었어요.',
    items: [
      { title: '새 인형 15종',
        body: '간호사와 의사 차림의 인형들이 왔어요. 뽑는 방법과 보상은 그대로예요.' },
      { title: '지금 기계도 그대로',
        body: '이미 쌓여 있던 인형은 그 자리에서 새 모습으로 보여요. 인형을 다 뽑으면 다음 기계부터 15종이 섞여 나와요.' },
      { title: '남은 시간이 다시 흘러요',
        body: '기상시간·퇴근시간·행운 점수 맞히기의 마감까지 남은 시간, 주말 휴무 화면의 다음 게임까지 남은 시간, 랭킹의 남은 기간이 멈춰 보이던 문제를 고쳤어요.' },
    ],
  },
  {
    id: '2026-11-23-toilet-burst',
    date: '2026-11-23',
    title: '새 게임 「변기 폭파」가 열렸어요',
    summary: '오전·오후 한 판씩, 돌아가며 볼일을 보다가 변기가 터지는 차례인 사람이 지는 게임이에요.',
    items: [
      { title: '하루 두 판, 모두 자동 참여',
        body: '오전(0시~12시)과 오후(12시~밤 11시 50분)에 한 판씩 열려요. 오늘의 게임에서 들어갈 수 있고, 활성 플레이어는 모두 자동으로 참여해요.' },
      { title: '돌아가며 볼일 보기',
        body: '정해진 순서대로 한 명씩 볼일을 보고 물을 내려요. 첫 차례는 판마다 한 칸씩 돌아가요(1-2-3 → 2-3-1 → 3-1-2).' },
      { title: '갈수록 아슬아슬',
        body: '변기는 참가자 수 × 10번 안에(3명이면 30번) 반드시 한 번 터지고, 물을 내릴수록 다음에 터질 확률이 올라가요. 화면의 수위와 확률을 보며 마음의 준비를 하세요.' },
      { title: '점수',
        body: '터진 차례의 사람은 10점을 잃고, 나머지는 모두 5점을 받아요. 판이 끝날 때까지 안 터지면 그 판은 무효예요.' },
      { title: '자리를 비우면',
        body: '차례가 10분 넘게 멈춰 있으면 다른 사람이 대신 누를 수 있어요. 대신 누르다 터져도 원래 차례인 사람이 져요.' },
    ],
  },
  {
    id: '2026-11-23-touch-and-text',
    date: '2026-11-23',
    title: '작은 버튼이 더 잘 눌려요',
    summary: '누르기 어렵던 작은 버튼과 낱말 중간에서 끊기던 안내 글을 다듬었어요.',
    items: [
      { title: '작은 버튼을 넉넉하게',
        body: '뒤로 가기, 출석 달력의 달 넘기기, 홈의 "전체", 로또 "자동", 주식 뉴스의 종목 이름, 캐치마인드 오답 칸, 게임 방법 펼치기는 이제 주변을 눌러도 반응해요. 보이는 모양과 크기는 그대로예요.' },
      { title: '안내 글 줄바꿈',
        body: '게임 방법과 안내 글이 낱말 중간에서 끊기지 않고 낱말 단위로 줄이 바뀌어요.' },
      { title: '버튼 눌림 맞춤',
        body: '홈의 종 버튼과 게임 화면 아래 큰 버튼이 누를 때 유난히 많이 움츠러들던 것을 다른 버튼과 같게 맞췄어요.' },
      { title: '살짝만 눌리는 버튼',
        body: '작은 버튼을 누를 때 움츠러드는 정도를 조금 줄였어요.' },
      { title: '글과 사진 정돈',
        body: '안내 글 마지막 줄에 낱말 하나만 덩그러니 남지 않게 했고, 프로필 사진 가장자리에 옅은 테두리를 둘러 밝은 사진도 또렷하게 보여요.' },
      { title: '창이 부드럽게 닫혀요',
        body: '확인 창이나 아래에서 올라오는 창을 닫으면 툭 사라지지 않고 살짝 내려가며 사라져요.' },
    ],
  },
  {
    id: '2026-11-20-arcade-rules',
    date: '2026-11-20',
    title: '자유투·컬링·승부차기 규칙이 바뀌었어요',
    summary: '혼자 하기 게임 세 종의 규칙 변경과 공지 게시판, 고정된 상단 바 소식이에요.',
    items: [
      { title: '자유투 대결 — 30초 동안 마음껏',
        body: '10구 제한이 사라졌어요. 첫 공을 잡는 순간부터 30초 동안 계속 던질 수 있고, 던진 공이 날아가는 동안 다음 공이 바로 손에 들어와요. 넣은 공 1개마다 0.5점이에요(30골이면 15점). 골드는 그대로 1골마다 5G예요.' },
      { title: '컬링 — 가운데일수록 높은 점수',
        body: '이제 스톤이 놓인 자리에 따라 점수가 달라요. 빨간 원 안 10점 · 빨간 원에 걸치면 8점 · 흰 원 안 6점 · 흰 원에 걸치면 4점 · 파란 원 안 2점 · 파란 원에 걸치면 1점. 엔드가 끝났을 때 놓인 자리로 계산해요.' },
      { title: '승부차기 — 킥 10번',
        body: '한 세트가 5번에서 10번으로 늘었어요. 골키퍼도 10명이 차례로 나오고, 뒤로 갈수록 조금씩 더 잘 막아요.' },
      { title: '자유투 도전과제 조정',
        body: '30초 규칙에 맞춰 한 세트 5골·10골·20골로 바뀌었어요. 아직 받지 않은 예전 3골 보상은 자동으로 지급했어요.' },
      { title: '공지 게시판이 생겼어요',
        body: '알림 화면에서 알림 | 공지를 골라 볼 수 있어요. 업데이트 소식은 앞으로 여기에 올라와요. 읽지 않은 공지가 있으면 종 모양에 표시가 남아 있어요.' },
      { title: '상단 바가 따라다녀요',
        body: '화면을 아래로 내려도 뒤로 가기·제목·골드가 위에 붙어 있어요.' },
    ],
  },
];

const IDS: ReadonlySet<string> = new Set(NOTICES.map(notice => notice.id));
export const isNoticeId = (value: unknown): value is string => typeof value === 'string' && IDS.has(value);
/** The ids a reader has opened, from what is stored for them (unknown ids dropped). */
export function parseNoticesRead(json: string | null | undefined): string[] {
  try { const value: unknown = JSON.parse(json ?? '[]'); return Array.isArray(value) ? value.filter(isNoticeId) : []; } catch { return []; }
}
export const unreadNoticeCount = (read: readonly string[]): number => NOTICES.filter(notice => !read.includes(notice.id)).length;
/** "2026-11-20" → "2026년 11월 20일". */
export const noticeDateText = (date: string): string => { const [year, month, day] = date.split('-'); return `${year}년 ${Number(month)}월 ${Number(day)}일`; };
export interface NoticesReadInput { ids: string[] }
export interface NoticesReadResponse { noticesRead: string[] }
