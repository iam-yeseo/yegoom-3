import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { reasonIcon } from "../src/components/HistoryRow";

it.each([
  ["도전과제 · 출석 체크의 달인", "/art/ledger/achievement.svg"],
  ["주식 매수 · 행운의 신 1주", "/art/ledger/stock.svg"],
  ["별명 태그 뽑기", "/art/ledger/tag.svg"],
  ["뽑기 코인 구매", "/art/admin/claw.svg"],
  ["출석 체크", "/art/ledger/attendance.svg"],
])("uses the transaction source as the icon for %s", async (reason, path) => {
  expect(reasonIcon(reason, "gold")).toBe(path);
  expect(await readFile(new URL(`../public${path}`, import.meta.url), "utf8")).toMatch(/^<svg\b/);
});

it("keeps a currency icon for old and unfamiliar ledger descriptions", () => {
  expect(reasonIcon("운영 지급", "gold")).toBe("/art/ledger/gold.svg");
  expect(reasonIcon("기타 기록", "score")).toBe("/art/ledger/score.svg");
});
