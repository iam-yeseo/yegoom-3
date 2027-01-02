/** 신고: what a player tells the operators about, besides the photo in a frame (shared/myroom.ts). */
export const REPORT_KINDS = { chat: '수다방', guestbook: '방명록' } as const;
export type ReportKind = keyof typeof REPORT_KINDS;
export const REPORT_REASONS = { privacy: '개인정보가 들어 있어요', upsetting: '보기 불편한 내용이에요', other: '다른 문제가 있어요' } as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export const isReportReason = (value: unknown): value is ReportReason => typeof value === 'string' && Object.hasOwn(REPORT_REASONS, value);
/** How long something that was hidden stays in the operator's list, where it can be shown again. */
export const HIDDEN_LISTED_DAYS = 30;
/** What stands in the place of a hidden message, and of its words where somebody answered it. */
export const HIDDEN_MESSAGE = '운영자가 가린 메시지예요', HIDDEN_QUOTE = '가려진 메시지';

/** Who told is never sent. `text` is null for a photo that has gone by itself. */
export interface Report {
  kind: ReportKind; id: number; name: string; text: string | null; photo: boolean;
  people: number; reasons: ReportReason[]; firstAt: number; hiddenAt: number | null;
}
export type ReportAction = 'hide' | 'keep' | 'show';
