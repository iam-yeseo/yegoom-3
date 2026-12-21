import type { Adventure, Episode, Phase } from '../../shared/escape';
import type { RoomId, Station } from './model';

type Location = { title: string; hook: string; cover: string; front: string; back: string;
  rooms: Record<RoomId, string>; intro: string; first: string; };
export const catalog: Record<Episode, Location> = {
  1: { title: '달빛 우체국', hook: '마지막 편지 한 통, 오늘 보낼 수 있을까?', intro: '첫 번째 밤',
    cover: 'cover', front: 'front', back: 'back', rooms: { front: '접수실', back: '별빛 작업실' }, first: '접수 책상의 수첩 살펴보기' },
  2: { title: '구름 온실', hook: '비를 주문했는데 씨앗이 도착했다.', intro: '아침 배송',
    cover: 'gardenCover', front: 'gardenFront', back: 'gardenBack', rooms: { front: '온실', back: '구름방' }, first: '노란 조명 아래 관찰 일지 읽기' },
  3: { title: '산호 방송국', hook: '바닷속에서 내 이름을 부른 건 누구지?', intro: '물속의 목소리',
    cover: 'tideCover', front: 'tideFront', back: 'tideBack', rooms: { front: '방송국', back: '녹음실' }, first: '조개등 아래 방송 일지 읽기' },
  4: { title: '눈꽃 막차', hook: '세상에서 가장 짧은 기차 여행이 시작된다.', intro: '마지막 승객',
    cover: 'railCover', front: 'railFront', back: 'railBack', rooms: { front: '매표소', back: '운전실' }, first: '매표대의 좌석표 살펴보기' },
  5: {title:'자정의 빵집',hook:'문은 닫았는데 주문서가 한 장 더 왔다.',intro:'마지막 주문',cover:'ep5',front:'s1-oven',back:'s1-oven',rooms:{front:'빵집',back:'빵집'},first:'마지막 케이크 만들기'},
  6: {title:'안개 등대',hook:'아무도 없는 바다에 불빛 하나가 깜박인다.',intro:'푸른 조난 신호',cover:'ep6',front:'s1-harbor',back:'s1-beacon',rooms:{front:'선실',back:'등실'},first:'배를 항구로 안내하기'},
  7: {title:'풍선 항로',hook:'오늘 배달 주소는 지상 3천 미터.',intro:'떠다니는 주소',cover:'ep7',front:'s1-sky',back:'s1-sky',rooms:{front:'갑판',back:'갑판'},first:'안전하게 착륙하기'},
  8: {title:'시간 수선집',hook:'누군가 하루에서 1분을 잘라 갔다.',intro:'분실물 1분',cover:'ep8',front:'s1-clock',back:'s1-tower',rooms:{front:'수선집',back:'종탑'},first:'사라진 1분 돌려주기'},
  9: {title:'빈 객석',hook:'막이 내린 뒤에도 박수가 멈추지 않아.',intro:'마지막 관객',cover:'ep9',front:'s1-theater',back:'s1-theater',rooms:{front:'극장',back:'극장'},first:'마지막 공연 올리기'},
  10:{title:'달의 서고',hook:'첫 번째 배달이 아직 끝나지 않았다.',intro:'반송 불가',cover:'ep10',front:'s1-archive',back:'s1-moon',rooms:{front:'서고',back:'천문관'},first:'마지막 봉투 봉하기'},
};

type Frame = [icon: string, title: string, text: string];
type Item = [icon: string, label: string];
interface Script {
  opening: [Frame, Frame, Frame];
  ending: [icon: string, title: string, line: string, message: string, end: string];
  spots: Record<Station, Item>;
  tasks: Record<Phase, string>;
  rewards: Record<Phase, Frame>;
  combine: [label: string, action: string];
  collected: Item;
  finished: Item;
  extra: [string, string];
  pending: string;
}

export const scripts: Record<Adventure, Script> = {
  2: {
    opening: [
      ['courier0', '구름 위 첫 출근', '오늘 모루의 배달지는 한 달째 비 한 방울 오지 않은 온실이야. 유리문이 닫히자 손바닥만 한 구름이 내려왔어.'],
      ['cloud', '“소나기 한 송이, 부탁해요.”', '소나기를 송이로 센다고? 빈 화분에 붙은 쪽지를 뒤집었더니 작은 글씨로 적혀 있어. “꽃이 피면 문도 열립니다.”'],
      ['journal', '비가 자라는 법', '노란 조명 아래 펼쳐진 관찰 일지를 읽어 보자. 꽃을 키운 기록이 있을 거야.'],
    ],
    ending: ['rainbow', '무지개 너머', '문을 여니 작은 구름이 모루의 모자 위에 털썩 앉았다. 화분은 여전히 뽀송했다.',
      '배송지 정정 요청\n온실 아래, 운동장 오른쪽 웅덩이\n\n개구리 합창단이 목을 축일 시간입니다.',
      '모루가 모자를 기울이자 운동장에 소나기가 쏟아졌다. 첫 곡은 빗소리였다.'],
    spots: {
      desk: ['journal', '관찰 일지'], gate: ['leaf', '잎사귀 문'], slip: ['tulip', '창가 화분'], post: ['can', '물뿌리개'],
      chest: ['seeds', '씨앗 상자'], plant: ['sun', '레몬 바구니'], basket: ['sunflower', '해바라기'],
      clock: ['mill', '풍차'], scope: ['bud', '유리 종'], press: ['rain', '구름 기계'], parcels: ['sunflower', '꽃 선반'],
      exit: ['rainbow', '무지개 문'], atlas: ['journal', '식물 도감'], plane: ['mill', '바람 자루'], return: ['leaf', '온실로'],
    },
    tasks: { chest: '오른쪽 씨앗 상자 열기', gate: '물뿌리개를 챙겨 잎사귀 문 열기', press: '두 방의 꽃을 살펴 구름 기계 채우기',
      clock: '바람 방향에 맞춰 풍차 돌리기', stamp: '가방에서 씨앗에 물 주기', exit: '유리 종을 살펴 무지개 문 열기', done: '소나기 배달 완료' },
    rewards: {
      chest: ['sprout', '조그만 싹이 고개를 내밀었다!', '“저도 데려가요!” 왼쪽 수도꼭지 옆에서 물뿌리개가 달그락거린다. 창가 화분의 이름표도 읽어 두자.'],
      gate: ['rain', '구름을 만드는 방', '오른쪽 위 구름 기계에 물이 부족하다. 온실의 창가 화분과 이곳의 꽃 선반을 대조해 보자.'],
      press: ['drop', '첫 빗방울!', '구름 기계에서 맑은 물이 떨어졌다. 씨앗을 깨울 바람이 필요하다. 아래쪽 양 끝에 단서가 보인다.'],
      clock: ['mill', '잠꾸러기 씨앗이 깼다!', '새싹이 물뿌리개를 향해 두 잎을 활짝 벌렸다. 가방을 열어 보자.'],
      stamp: ['tulip', '한 송이 소나기', '화분으로 옮긴 새싹이 순식간에 자랐다. 유리 종 안쪽에 이슬이 맺힌다.'],
      exit: ['rainbow', '무지개가 떴다!', ''], done: ['rainbow', '탈출 성공!', ''],
    },
    collected: ['can', '물뿌리개'], finished: ['tulip', '소나기 꽃'], combine: ['씨앗에 물 주기', 'water'],
    extra: ['레몬 하나하나에 작은 우산이 꽂혀 있다. 비를 맞으면 레모네이드가 되는 걸까?', '햇빛이 움직이면 해바라기도 따라 돈다. 모루가 앞을 가리자 슬쩍 고개를 빼꼼 내민다.'],
    pending: '유리 속 꽃봉오리가 잠들어 있다. 구름 기계와 풍차를 움직이고 새싹에 물을 줘야 해.',
  },
  3: {
    opening: [
      ['radio', '한밤의 신청곡', '잠수 우편선에서 깜빡 잠이 든 모루. 낡은 라디오에서 “모… 루…” 하는 소리가 흘러나왔어.'],
      ['mic', '바닷속 생방송', '방송국에 들어서자 문이 잠겼어. 잠수함은 방송이 끝날 때까지 떠오를 수 없대. 그런데 진행자 자리가 비어 있어!'],
      ['headset', '오늘의 임시 진행자', '조개등 아래 방송 일지에서 주파수를 찾아보자. 소리를 꺼도 모든 신호를 눈으로 확인할 수 있어.'],
    ],
    ending: ['whale', '바다가 답장을 보냈다', '닻 문이 열리자 둥근 물방울이 하나 떠올랐다. 안쪽에 작은 자막이 흘렀다.',
      '“모오오… 루우우…”\n\n고래말 사전 첫 장\n아주 멀리 있어도 잘 들려요.',
      '내 이름은 고래말로 인사였구나. 모루는 물 밖으로 나오기 전, 처음으로 자기 이름을 길게 불러 봤다.'],
    spots: {
      desk: ['journal', '방송 일지'], gate: ['lock', '잠수함 문'], slip: ['shell', '조개 표본'], post: ['mic', '금빛 마이크'],
      chest: ['radio', '주파수 라디오'], plant: ['coral', '붉은 산호'], basket: ['fish', '잠수모'],
      clock: ['gramophone', '축음기'], scope: ['whale', '바다 창'], press: ['mixer', '소리 믹서'], parcels: ['pearl', '소리 선반'],
      exit: ['open', '닻 문'], atlas: ['journal', '악보'], plane: ['tape', '녹음기'], return: ['radio', '방송국으로'],
    },
    tasks: { chest: '오른쪽 라디오 주파수 맞추기', gate: '마이크를 챙겨 잠수함 문 열기', press: '두 방의 표본을 대조해 믹서 연결하기',
      clock: '축음기로 멜로디 연주하기', stamp: '가방에서 답가 녹음하기', exit: '바다 창의 신호로 닻 문 열기', done: '생방송 종료' },
    rewards: {
      chest: ['headset', '방송이 잡혔다!', '치직… “왼쪽 마이크를 들고 들어오세요.” 창가의 조개 표본에도 진행자들의 이름이 적혀 있다.'],
      gate: ['mixer', '생방송까지 잠시 후', '녹음실 안의 소리 선반에서 표본과 짝을 이루는 그림을 찾아 오른쪽 믹서에 연결하자.'],
      press: ['tape', '빈 테이프가 나왔다!', '첫 신청곡은 바닷속 자장가. 왼쪽 아래 악보와 오른쪽 아래 녹음기를 이어서 들어 보자.'],
      clock: ['gramophone', '바다가 조용해졌다', '마지막 음이 사라지자 창 너머로 커다란 눈동자가 보인다. 가방 속 테이프에 답가를 담아 보자.'],
      stamp: ['tape', '답가를 보냈다!', '아까 그 목소리가 들려온다. 바다 창 너머에서 작은 거품들이 리듬에 맞춰 올라온다.'],
      exit: ['whale', '닻이 올라간다!', ''], done: ['whale', '탈출 성공!', ''],
    },
    collected: ['mic', '금빛 마이크'], finished: ['tape', '답가 테이프'], combine: ['답가 녹음하기', 'record'],
    extra: ['산호 사이로 작은 물고기가 입을 뻐끔거린다. 이 친구도 신청곡이 있는 모양이다.', '커다란 잠수모를 써 보니 숨소리가 동굴처럼 울린다. “하나, 둘… 마이크 테스트!”'],
    pending: '아직 바다 창에 아무 신호도 없어. 축음기로 연주하고 답가를 녹음해 보자.',
  },
  4: {
    opening: [
      ['train', '막차가 오지 않는 역', '배달을 마친 모루가 역에 도착하자 기다렸다는 듯 출입문이 닫혔어. 창밖엔 눈 위로 길게 뻗은 기찻길뿐이야.'],
      ['ticket', '승객 한 명, 기관사 한 명', '안내문에는 “승객이 곧 기관사입니다”라고 적혀 있어. 운전이라곤 썰매를 밀어 본 게 전부인데!'],
      ['case', '일단 짐부터 챙기자', '매표대의 좌석표와 발권기 안에 든 승차권을 찾아봐. 바퀴 소리가 가방 안에서 들려.'],
    ],
    ending: ['train', '한 바퀴의 끝', '열차는 눈 덮인 산을 지나고, 별 아래를 달리고, 솔숲을 돌아 처음 그 자리에 멈췄다.',
      '분실물 보관소에서 안내드립니다.\n\n오늘의 분실물은 첫눈을 바라볼 여유.\n주인에게 무사히 돌려드렸습니다.',
      '열린 문 너머로 다시 눈이 내렸다. 이번에는 모루도 발걸음을 멈추고 첫눈을 받았다.'],
    spots: {
      desk: ['journal', '좌석표'], gate: ['train', '기관차 문'], slip: ['case', '줄무늬 가방'], post: ['ticket', '발권기'],
      chest: ['case', '빨간 여행 가방'], plant: ['pine', '작은 전나무'], basket: ['snow', '목도리 바구니'],
      clock: ['lever', '신호 제어대'], scope: ['peak', '앞 유리창'], press: ['train', '모형 열차'], parcels: ['case', '짐표'],
      exit: ['snow', '눈꽃 문'], atlas: ['journal', '노선도'], plane: ['lantern', '신호등'], return: ['ticket', '매표소로'],
    },
    tasks: { chest: '오른쪽 빨간 여행 가방 열기', gate: '승차권을 들고 기관차 문 열기', press: '두 방의 짐을 대조해 객차 잇기',
      clock: '왼쪽 제어대의 신호 맞추기', stamp: '가방에서 왕복 표 만들기', exit: '앞 유리창을 살펴 선로 잇기', done: '막차 도착' },
    rewards: {
      chest: ['ticket', '돌아오는 표를 찾았다!', '표의 절반뿐이다. 왼쪽 초록 발권기에서 나머지를 찾자. 줄무늬 가방 주인들의 순서도 기억해 두자.'],
      gate: ['train', '운전실에 들어왔다!', '오른쪽 모형 열차의 객차 순서가 엉켜 있다. 매표소의 줄무늬 가방과 왼쪽 짐표가 열쇠다.'],
      press: ['lantern', '객차가 이어졌다!', '아래쪽 노선도랑 신호등에 제어대 손잡이를 움직이는 방법이 적혀 있다.'],
      clock: ['lever', '출발 신호가 들어왔다!', '조각난 표 두 장의 눈꽃이 꼭 맞는다. 가방을 열어 하나로 만들자.'],
      stamp: ['ticket', '왕복 표 한 장', '성에가 사르르 녹았다. 앞 유리창 너머로 기찻길이 보인다.'],
      exit: ['snow', '막차가 출발한다!', ''], done: ['train', '탈출 성공!', ''],
    },
    collected: ['ticket', '가는 표'], finished: ['ticket', '왕복 표'], combine: ['왕복 표 만들기', 'punch'],
    extra: ['나뭇가지에 매달린 방울 안에서 모형 열차가 계속 원을 그린다.', '털실로 짠 기찻길처럼 긴 목도리. 반대쪽 끝은 어디로 갔을까?'],
    pending: '성에가 가득해 앞이 보이지 않아. 출발 신호를 맞추고 가방에서 왕복 표를 만들자.',
  },
};

type Story = Pick<Script,'opening'|'ending'>;
const endings: Record<5|6|7|8|9|10,Story> = {
  5:{opening:[
    ['s-cake','상자가 가벼워','분명 케이크를 받아 왔는데, 포장을 풀자 달콤한 냄새만 남아 있다.'],
    ['s-berry','상자 안의 영수증','“상상 속 케이크 1개. 진짜로 드시려면 직접 만들어 주세요.”'],
    ['s-scale','오늘만 파티시에','저울과 시럽 선반부터 살펴보자. 주문 장부에 손님들이 고른 맛이 적혀 있을 거야.']],
    ending:['s-cake','촛불 하나','완성한 케이크에서 아주 작은 소리가 났다. “후!”','첫 생일을 축하합니다.\n받는 곳은 이 빵집입니다.','문 위의 숫자가 1에서 2로 바뀌었다. 처음으로 자기 생일을 챙긴 가게가 문을 활짝 열어 줬다.']},
  6:{opening:[
    ['s-beacon','안개가 걷힌다면','해질 무렵, 모루에게 빈 유리병이 배달됐다. 바다 쪽으로 기울이자 병이 파랗게 빛났다.'],
    ['s-compass','유리병에 새겨진 글','“가장 멀리 간 배가 집에 돌아오도록 등대에 길 하나를 걸어 주세요.”'],
    ['s-helm','두 층을 오가는 일','여기는 등대 아래 선실이야. 해도를 챙기고 닻을 감으면 위층으로 갈 수 있어.']],
    ending:['s-beacon','병 안의 바다','안개 속에서 돛이 하나 나타났다. 배가 가까이 올수록 점점 작아졌다.','도착지 · 유리병 안\n항해 기간 · 7년 3일','쏙. 병마개를 닫자 작은 선장이 모자를 벗어 인사했다. 모루는 병을 창가에 눕혀 두었다.']},
  7:{opening:[
    ['s-balloon','하늘로 간 엘리베이터','승강기 문이 열리자 거실 대신 비행선이 떠 있었다. 모루가 발을 들이자마자 밧줄이 풀렸다.'],
    ['letter','도착지가 움직인다','편지에는 번지는 잉크로 주소 한 줄이 적혀 있다. “오늘 가장 먼저 눈이 내리는 곳.”'],
    ['s-helm','바람의 길','짐의 무게와 증기부터 확인하자. 항해 일지와 지도를 보면 길이 보일 거야.']],
    ending:['snow','발밑의 첫눈','발을 딛자마자 눈 한 송이가 모루의 코 위에 내려앉았다. 편지 속 잉크도 그제야 멈췄다.','바닥에 흰 종이를 한 장 내려둘 것.','종이 위에는 눈송이 한 개의 정교한 모양이 찍혔다. 세상에서 가장 작은 겨울 지도가 완성됐다.']},
  8:{opening:[
    ['s-sand','조금 짧은 하루','오늘은 온 마을의 시계가 딱 1분씩 빠르다. 이상하게도 모두 같은 순간을 잊고 있었다.'],
    ['s-chime','기억을 돌려주세요','문틈에 끼인 쪽지에는 똑같은 말이 열두 번 쓰여 있다. “종이 마지막으로 울렸을 때.”'],
    ['s-gearwheel','수선 의뢰','위층과 아래층의 장치들이 연결돼 있어. 작업대의 톱니와 수리 수첩을 찾아봐.']],
    ending:['s-sand','돌아온 60초','열두 번째 종이 울리자 모루의 발밑에서 잊었던 1분이 재생됐다.','마을 사람들이 모두 하늘을 바라보며\n숨을 죽이고 있던 1분.','하늘 가득 별똥별이 쏟아졌다. 다들 소원을 비느라 바빠서 기억해 둘 틈이 없었나 보다.']},
  9:{opening:[
    ['s-stage','불 꺼진 극장','매번 빈자리에 배달되는 공연 초대장. 오늘은 그 자리에 모루의 가방이 놓여 있다.'],
    ['s-projector','빈 가방의 요구','“표는 잘 받았습니다. 그런데 주인과 한 번도 같이 공연을 본 적이 없네요.”'],
    ['gramophone','두 자리 남았습니다','밧줄과 영사기는 따로 만질 수 있어. 공연 순서표를 읽고 객석의 손님을 위해 막을 올려 줘.']],
    ending:['bag','나란히 두 자리','무대에는 모루가 바쁘게 뛰는 동안 등 뒤로 지나친 풍경이 펼쳐졌다.','제작 · 우편 가방\n촬영 · 단추 구멍 하나','모루는 처음으로 가방을 무릎에 앉히고 공연을 끝까지 봤다. 박수 소리는 이번엔 둘이었다.']},
  10:{opening:[
    ['s-book','열 번째 배달','서고에는 모루가 보낸 모든 편지가 한 권씩 꽂혀 있다. 책등마다 금빛으로 도착이라는 글자가 반짝인다.'],
    ['s-globe','첫 장의 빈칸','맨 첫 책에만 아무것도 쓰여 있지 않다. 주소도 우표도 없는 봉투가 천천히 펼쳐졌다.'],
    ['moon','마지막 근무','두 방은 한밤의 하늘로 이어져 있어. 서고에서 잃어버린 소인과 별자리를 복원해 줘.']],
    ending:['letter','열 번째 밤, 첫 번째 아침','낯익은 글씨였다. 일을 시작하기 전날, 겁이 나서 모루가 써 둔 편지였다.','한 번쯤 길을 잃더라도\n돌아오는 길에 만난 것들을 들려줘.\n― 어제의 나','모루는 아홉 권의 책을 봉투에 넣었다. 마지막 칸에 처음으로 발신인과 수신인이 같았다.\n\n시즌 1 · 배달 완료']},
};
export function story(id:Exclude<Episode,1>): Story {
  return id<=4?scripts[id as Adventure]:endings[id as keyof typeof endings];
}
