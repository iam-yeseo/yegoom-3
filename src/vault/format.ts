import { kstParts } from "../sample";

export const gold = (amount: number) => `${amount.toLocaleString("ko-KR")}G`;
export const clock = (at: string) => `${kstParts(new Date(at)).hour}시`;
export const vaultDate = (at: string) => {
  const { month, day, hour } = kstParts(new Date(at));
  return `${month}월 ${day}일 ${hour}시`;
};
export const countdown = (seconds: number) =>
  [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
