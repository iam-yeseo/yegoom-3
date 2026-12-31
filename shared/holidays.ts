/** Statutory fixed-date public holidays (MM-DD). */
const FIXED: Record<string, string> = {
  '01-01': '신정', '03-01': '삼일절', '05-01': '노동절', '05-05': '어린이날', '06-06': '현충일',
  '07-17': '제헌절', '08-15': '광복절', '10-03': '개천절', '10-09': '한글날', '12-25': '성탄절',
};
// 2027 월력요항 https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=431
// Update lunar and substitute holidays each year. Market-only closures stay separate.
const BY_DATE: Record<string, string> = {
  '2027-02-06': '설날 연휴', '2027-02-07': '설날', '2027-02-08': '설날 연휴', '2027-02-09': '설날 대체공휴일',
  '2027-05-03': '노동절 대체공휴일', '2027-05-13': '부처님오신날', '2027-07-19': '제헌절 대체공휴일',
  '2027-08-16': '광복절 대체공휴일',
  '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
  '2027-10-04': '개천절 대체공휴일', '2027-10-11': '한글날 대체공휴일', '2027-12-27': '성탄절 대체공휴일',
};

export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
export const isWeekend = (date: string) => { const day = weekdayOf(date); return day === 0 || day === 6; };
/** Holiday name for a KST date, or null. `extra` are administrator-added market holidays. */
export function holidayName(date: string, extra: ReadonlyMap<string, string> = new Map()): string | null {
  return extra.get(date) ?? BY_DATE[date] ?? FIXED[date.slice(5)] ?? null;
}
