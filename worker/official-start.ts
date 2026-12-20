/** Check the account and game version before any lookup. Each game checks
 * its current opening after receipt lookup so a retry can recover a set
 * still in grace without ever spending a new slot. */
export function checkOfficialStart(input: Record<string, unknown>, userId: string, engine: number,
  Failure: new (status: number, code: string, message: string) => Error) {
  if (input.expectedUserId !== undefined && input.expectedUserId !== userId)
    throw new Failure(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 화면을 새로고침해 주세요.');
  if ((input.expectedEngine !== undefined && input.expectedEngine !== engine)
    || (input.engine !== undefined && input.engine !== engine))
    throw new Failure(409, 'ENGINE_CHANGED', '게임이 업데이트됐어요. 화면을 새로고침해 주세요.');
}
