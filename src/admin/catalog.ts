import type { SwitchId } from "../../shared/game-switches";
import { art as escapeArt } from "../escape/pictures";
import { artSrc } from "../components/UI";
import { PREDICTION_ART } from "../prediction-art";
/** The games as the operator sees them: every one that has a switch, in the order of the 게임 tab. */
export interface OpsGame { id: SwitchId; name: string; image: string; tint: string; path: string }
const game = (id: SwitchId, name: string, image: string, tint: string, path = `/play/${id}`): OpsGame => ({ id, name, image, tint, path });
export const TOGETHER: OpsGame[] = [
  game("wake", "기상 시간 맞히기", PREDICTION_ART.wake.src, PREDICTION_ART.wake.tint, "/game/wake"), game("commute", "출근 시간 맞히기", PREDICTION_ART.commute.src, PREDICTION_ART.commute.tint, "/game/commute"),
  game("offwork", "퇴근 시간 맞히기", PREDICTION_ART.offwork.src, PREDICTION_ART.offwork.tint, "/game/offwork"), game("luck", "행운 점수 맞히기", PREDICTION_ART.luck.src, PREDICTION_ART.luck.tint, "/game/luck"),
  game("catchmind", "캐치마인드", "/characters/small/bread.webp", "#FFECCB"), game("vault", "금고 털기", "/vault/tile.webp", "#EEE8FC"), game("quiz", "벼락퀴즈대회", "/quiz/tile.webp", "#E3F1FC"),
  game("snack", "예기요", "/snack/rider.webp", "#FFE6DF"), game("bingo", "빙고 플러스", "/bingo/tile.webp", "#FFF1D6"), game("yacht", "야추다이스", "/yacht/tile.webp", "#EEE8FC"), game("toilet", "변기 폭파", "/toilet/tile.webp", "#E3F1FC"),
];
export const ALONE: OpsGame[] = [
  game("freethrow", "자유투 익스트림", "/freethrow/tile.webp", "#FFE7DF"), game("curling", "컬링", "/curling/tile.webp", "#DCECF4"), game("penalty", "승부차기", "/penalty/tile.webp", "#DDF3E2"),
  game("subway", "초속 0cm", "/subway/tile.webp", "#DCE9F7"), game("claw", "캐릭터 뽑기", "/characters/small/cat.webp", "#FFF4CC"), game("yacht-single", "야추다이스 싱글", "/yacht/tile.webp", "#EEE8FC"),
  game("escape", "예굼방탈출", escapeArt("tile"), "#EEE8FC"), game("bungeo", "붕어빵 타이쿤", "/bungeo/icon.webp", "#FFECCB"),
];
export const EVENT_GAMES: OpsGame[] = [game("olympics", "예굼 올림픽", "/olympics/cup.webp", "#FFF4CC", "/olympics")];
export const GAME_GROUPS = [["같이 하기", TOGETHER], ["혼자 하기", ALONE], ["기간 게임", EVENT_GAMES]] as const;
export const GAMES = GAME_GROUPS.flatMap(([, games]) => games);
export const PRODUCTS: OpsGame[] = [
  game("speetto", "스피또", "/shop/speetto.webp", "#FFE6DF", "/shop/speetto"), game("lotto", "데일리 로또", "/shop/lotto.webp", "#FFF4CC", "/shop/lotto"),
  game("slot", "슬롯머신", "/shop/slot.webp", "#FFE6DF", "/shop/slot"), game("tag", "별명 태그", "/shop/tag.webp", "#EEE8FC", "/shop/tag"), game("kuji", "예굼쿠지", artSrc("drop"), "#FFECCB", "/shop/kuji"),
];
