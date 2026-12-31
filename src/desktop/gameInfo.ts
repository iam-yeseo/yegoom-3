import { createContext } from "react";
import { OLYMPICS } from "../../shared/olympics/rules";

export type GameInfo = readonly [hint: string, badge: string];
/** The same Toolbar is also used outside the arcade and in compact dialogs. */
export const DesktopGameInfo = createContext<GameInfo | undefined>(undefined);

const info: Record<string, GameInfo> = {
  wake: ["기상 시각을 예측해요", "같이 하기"],
  commute: ["출근 시각을 예측해요", "같이 하기"],
  offwork: ["퇴근 시각을 예측해요", "같이 하기"],
  luck: ["오늘의 행운 점수를 맞혀요", "같이 하기"],
  catchmind: ["그림을 보고 정답을 맞혀요", "같이 하기"],
  vault: ["가져갈 금액을 정해요", "같이 하기"],
  bingo: ["주제와 목표를 골라요", "같이 하기"],
  yacht: ["남길 주사위와 족보를 골라요", "같이 하기"],
  "yacht-single": ["한 판 최고 점수에 도전해요", "혼자 하기"],
  toilet: ["내 차례에 물을 내려요", "같이 하기"],
  quiz: ["오늘의 문제에 도전해요", "같이 하기"],
  olympics: [`${OLYMPICS.dates.length}일 동안 날마다 여덟 종목을 겨뤄요`, "올림픽"],
  freethrow: ["슛을 던져 오늘의 기록에 도전해요", "혼자 하기"],
  curling: ["스톤을 밀고 빙판을 쓸어요", "혼자 하기"],
  penalty: ["골대를 향해 슛을 날려요", "혼자 하기"],
  santa: ["선물을 배달하고 기록을 남겨요", "시즌 이벤트"],
  subway: ["정지선에 가까울수록 좋아요", "혼자 하기"],
  bungeo: ["오늘의 반죽과 화력을 골라요", "영업 준비"],
  escape: ["플레이할 편을 선택해요", "시즌 1"],
  claw: ["원하는 인형 위에서 집게를 내려요", "혼자 하기"],
  lotto: ["추첨할 번호 다섯 개를 골라요", "상점"],
  speetto: ["표를 긁어 당첨을 확인해요", "상점"],
  slot: ["세 칸에 7을 모아요", "상점"],
  tag: ["내 이름 옆에 붙일 태그를 뽑아요", "상점"],
  kuji: ["노란 쿠지를 골라요", "상점"],
  stock: ["보유 현황과 종목별 시세", "혼자 하기"],
};

export function gameInfo(game: string, path: string): GameInfo | undefined {
  if (game === "stock" && path !== "/stock") return [path === "/stock/news" ? "날짜별로 모아 봐요" : "현재가와 보유 수량", "주식 시장"];
  if (game === "catchmind" && path.endsWith("/gallery")) return ["지난 판의 그림과 정답을 모아 봐요", "캐치마인드"];
  return info[game];
}
