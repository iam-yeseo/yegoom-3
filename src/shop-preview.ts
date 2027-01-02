import { KUJI_RULES, LAUNCH_GIFT, LOTTO_RULES, MAX_TICKET_BATCH, NICKNAME_TAG_RULES, SHOP_HISTORY_DAYS, TAG_EVOLUTION_RULES, SPEETTO_RULES, SLOT_RULES, attendanceTickets, lottoDrawAt, type DailyFreeKind, lottoPrize, lottoRank } from '../shared/balance';
import type { KujiDraw,
  Inventory, KujiCell, KujiGrade, KujiPurchase, KujiPurchaseInput, KujiResponse,
  LedgerEntry, LottoNotice, LottoPurchaseInput, LottoResponse, LottoTicket, ShopKind, ShopPayment,
  ShopState, SpeettoPurchaseInput, SpeettoResponse, SpeettoSymbol, SpeettoTicket, SlotSpin, SlotSpinInput, SlotResponse,
  NicknameTag, NicknameTagState, TagDrawInput, TagEvolution, TagEvolveInput, TagResponse,
} from '../shared/types';
import { drawNicknameTag, evolutionChance, nextTagGrade } from '../shared/nickname-tags';
import { slotResult } from '../shared/slot';
import { lottoLines, ticketRequestId } from '../shared/tickets';
import { kujiSize, nextKujiTemplate } from '../shared/kuji';
import { dailyFree, dayLimits, outsideHours, shopPrice } from '../shared/shop-rules';

const DAY = 86_400_000;
const kstDate = (now: Date) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
const nextDate = (date: string, days = 1) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const shuffled = <T,>(values: readonly T[]): T[] => {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
const drawNumbers = () => shuffled(Array.from({ length: LOTTO_RULES.maxNumber }, (_, i) => i + 1))
  .slice(0, LOTTO_RULES.pickCount).sort((a, b) => a - b);
function checkCost(cost: number, maxGold?: number) {
  if (maxGold === undefined) return;
  if (!Number.isSafeInteger(maxGold) || maxGold < 0) throw new Error('결제할 골드를 확인해 주세요.');
  if (cost > maxGold) throw new Error('골드 가격을 확인하고 다시 눌러 주세요.');
}

function ticketReceipt<T>(purchases?: T[]) {
  if (!purchases) return {};
  return purchases.length > 1 ? { purchase: purchases[0], purchases } : { purchase: purchases[0] };
}

/** A single offline preview visit owns its purchases. Nothing is sent to an API
 * or imported into a real account; the shared economy rules still apply. */
export function createShopPreview(initialGold: number, initialAttendanceBonus = 0, initialAttendanceDate = kstDate(new Date())) {
  let attendanceBonus = initialAttendanceBonus;
  let attendanceDate = initialAttendanceDate;
  let gold = initialGold + attendanceBonus;
  let gameGoldBonus = 0;
  let score = 0;
  const inventory: Inventory = { lottoTickets: 2, speettoTickets: 2, tagTickets: NICKNAME_TAG_RULES.welcomeTickets };
  const attendanceTicketDays = new Set<string>();
  function grantAttendanceTickets(amount: number, date: string) {
    if (amount <= 0 || attendanceTicketDays.has(date)) return;
    const tickets = attendanceTickets(date);
    inventory.lottoTickets += tickets.lottoTickets;
    inventory.speettoTickets += tickets.speettoTickets;
    attendanceTicketDays.add(date);
  }
  grantAttendanceTickets(initialAttendanceBonus, initialAttendanceDate);
  let launchGiftClaimed = false;
  const ledger: LedgerEntry[] = [];
  let boardId = 1;
  let rewards = nextKujiTemplate();
  let layout: KujiGrade[] = [];
  let cells: KujiCell[] = [];
  let purchaseDate = kstDate(new Date());
  let purchasedToday = 4;
  const lottoTickets: LottoTicket[] = [];
  const speettoTickets: SpeettoTicket[] = [];
  const slotSpins: SlotSpin[] = [];
  // Slot receipts have their own table/request namespace on the server too.
  const slotReceipts = new Map<string, SlotSpin>();
  // Nickname tags drawn in this preview visit only.
  type PreviewTag = NicknameTag & { date: string; discarded?: boolean };
  const tags: PreviewTag[] = [];
  const tagReceipts = new Map<string, PreviewTag[]>();
  const tagView = ({ date: _date, discarded: _discarded, ...tag }: PreviewTag) => tag;
  const evolutions: (TagEvolution & { date: string })[] = [];
  const GRADE_RANK = { S: 0, A: 1, B: 2, C: 3 } as const;
  const draws = new Map<string, number[]>();
  const receipts = new Map<string, {
    kind: ShopKind; payload: string; purchase: KujiPurchase | LottoTicket[] | SpeettoTicket[];
  }>();

  function makeBoard(seed = false) {
    rewards = nextKujiTemplate();
    layout = shuffled(rewards.grades.flatMap(rule => Array<KujiGrade>(rule.count).fill(rule.grade)));
    const sold = seed ? shuffled(Array.from({ length: kujiSize(rewards) }, (_, i) => i)).slice(0, 37) : [];
    cells = layout.map((grade, position) => {
      const index = sold.indexOf(position);
      return { position, grade: index < 0 ? null : grade, buyerId: index < 0 ? null : index < 4 ? 'preview' : index % 2 ? 'min' : 'siwon' };
    });
  }
  makeBoard(true);
  // Recent draws on the sample board: the sold cells, grouped by buyer, newest first.
  let draws_: KujiDraw[] = [];
  function seedDraws() {
    const sold = cells.filter(cell => cell.buyerId !== null);
    const byBuyer = new Map<string, typeof sold>();
    for (const cell of sold) byBuyer.set(cell.buyerId!, [...(byBuyer.get(cell.buyerId!) ?? []), cell]);
    draws_ = [...byBuyer.entries()].flatMap(([buyer, owned], index) => {
      const chunks: KujiDraw[] = [];
      for (let start = 0; start < owned.length; start += 5) {
        chunks.push({ id: `preview-draw-${buyer}-${start}`, userId: buyer, lastOne: false,
          createdAt: new Date(Date.now() - (index * 5 + start) * 37 * 60_000).toISOString(),
          cells: owned.slice(start, start + 5).map(cell => ({ position: cell.position, grade: cell.grade! })) });
      }
      return chunks;
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  seedDraws();

  // A published previous draw gives the result screen an example before the
  // visitor buys a ticket. Its historical prize is already in the sample gold.
  const yesterday = nextDate(purchaseDate, -1);
  const sampleWinning = [3, 7, 12, 18, 24];
  const sampleNumbers = [3, 7, 12, 18, 25];
  const sampleMatches = sampleNumbers.filter(number => sampleWinning.includes(number)).length;
  draws.set(yesterday, sampleWinning);
  lottoTickets.push({ id: 'preview-lotto-history', requestId: 'preview-lotto-history', drawDate: yesterday,
    purchaseDate: yesterday, createdAt: `${yesterday}T12:00:00+09:00`,
    numbers: sampleNumbers, payment: 'gold', cost: LOTTO_RULES.price, winningNumbers: sampleWinning,
    matches: sampleMatches, rank: lottoRank(sampleMatches), prize: lottoPrize(sampleMatches) });
  // An evening visit can demonstrate the home notice without buying a real
  // ticket. As with yesterday's example, its prize is already in sample gold.
  if (Date.now() >= lottoDrawAt(purchaseDate)) {
    draws.set(purchaseDate, sampleWinning);
    lottoTickets.unshift({ id: 'preview-lotto-today', requestId: 'preview-lotto-today', drawDate: purchaseDate,
      purchaseDate, createdAt: `${purchaseDate}T16:00:00+09:00`, numbers: sampleNumbers,
      payment: 'gold', cost: LOTTO_RULES.price, winningNumbers: sampleWinning,
      matches: sampleMatches, rank: lottoRank(sampleMatches), prize: lottoPrize(sampleMatches) });
  }

  function record(currency: 'gold' | 'score', amount: number, reason: string, now: Date) {
    if (!amount) return;
    ledger.unshift({ id: crypto.randomUUID(), currency, amount, reason, createdAt: now.toISOString() });
    if (currency === 'gold') gold += amount;
    else score += amount;
  }
  function settle(now: Date) {
    const today = kstDate(now);
    if (purchaseDate !== today) { purchaseDate = today; purchasedToday = 0; }
    if (now.getTime() >= lottoDrawAt(today) && !draws.has(today)) draws.set(today, drawNumbers());
    for (const ticket of lottoTickets) {
      if (ticket.prize !== null || now.getTime() < lottoDrawAt(ticket.drawDate)) continue;
      if (!draws.has(ticket.drawDate)) draws.set(ticket.drawDate, drawNumbers());
      const winning = draws.get(ticket.drawDate)!;
      ticket.winningNumbers = winning;
      ticket.matches = ticket.numbers.filter(number => winning.includes(number)).length;
      ticket.rank = lottoRank(ticket.matches, ticket.createdAt);
      ticket.prize = lottoPrize(ticket.matches, ticket.createdAt);
      record('gold', ticket.prize, `데일리 로또 ${ticket.rank}등`, now);
    }
  }
  function begin(now: Date) {
    settle(now);
    if (cells.every(cell => cell.buyerId !== null)) { boardId += 1; makeBoard(); draws_ = []; }
  }
  /** Free uses spent per item, keyed by KST date (counts reset each day). */
  const freeUsed = new Map<string, number>();
  const freeKey = (kind: DailyFreeKind, now: Date) => `${kstDate(now)}:${kind}`;
  const freeOf = (now: Date) => dailyFree(Math.floor((now.getTime() + 9 * 3_600_000) / 86_400_000) * 86_400_000 - 9 * 3_600_000);
  const freeLeft = (kind: DailyFreeKind, now: Date) => Math.max(0, freeOf(now)[kind] - (freeUsed.get(freeKey(kind, now)) ?? 0));
  function useFree(kind: DailyFreeKind, now: Date, quantity = 1) {
    if (freeLeft(kind, now) < quantity) throw new Error('오늘 받은 이용권을 모두 썼어요.');
    freeUsed.set(freeKey(kind, now), (freeUsed.get(freeKey(kind, now)) ?? 0) + quantity);
  }
  function state(now: Date): ShopState {
    return { gold, inventory: { ...inventory }, canPurchase: true, serverTime: now.toISOString(),
      freeLimits: freeOf(now), free: { lotto: freeLeft('lotto', now), speetto: freeLeft('speetto', now), slot: freeLeft('slot', now), tag: freeLeft('tag', now) } };
  }
  function kuji(now: Date, purchase?: KujiPurchase): KujiResponse {
    const remainingByGrade = Object.fromEntries(rewards.grades.map(rule => [rule.grade, 0])) as Record<KujiGrade, number>;
    for (const cell of cells) if (cell.buyerId === null) remainingByGrade[layout[cell.position]] += 1;
    return structuredClone({ ...state(now), kuji: { boardId, cells, rewards, remaining: cells.filter(cell => cell.buyerId === null).length,
      remainingByGrade, purchasedToday, nextPrice: shopPrice('kuji'), recent: draws_.slice(0, KUJI_RULES.historyLimit) }, ...(purchase ? { purchase } : {}) });
  }
  function lotto(now: Date, purchases?: LottoTicket[]): LottoResponse {
    const today = kstDate(now);
    const cutoff = nextDate(today, -(SHOP_HISTORY_DAYS - 1));
    return structuredClone({ ...state(now), lotto: {
      targetDrawDate: now.getTime() < lottoDrawAt(today) ? today : nextDate(today),
      todayDraw: { date: today, numbers: draws.get(today) ?? null }, tickets: lottoTickets.filter(ticket => ticket.purchaseDate >= cutoff),
    }, ...ticketReceipt(purchases) });
  }
  function speetto(now: Date, purchases?: SpeettoTicket[]): SpeettoResponse {
    const today = kstDate(now);
    return structuredClone({ ...state(now), speetto: { tickets: speettoTickets.filter(ticket => ticket.purchaseDate === today) }, ...ticketReceipt(purchases) });
  }
  function slot(now: Date, spin?: SlotSpin): SlotResponse {
    const cutoff = nextDate(kstDate(now), -(SHOP_HISTORY_DAYS - 1));
    const recent = slotSpins.filter(entry => entry.date >= cutoff)
      .sort((left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id))
      .slice(0, SLOT_RULES.historyLimit);
    return structuredClone({ ...state(now), slot: { recent }, ...(spin ? { spin } : {}) });
  }
  function tagState(now: Date): NicknameTagState {
    const today = kstDate(now);
    const list = tags.filter(tag => !tag.discarded).sort((left, right) => Number(right.equipped) - Number(left.equipped)
      || GRADE_RANK[left.grade] - GRADE_RANK[right.grade] || right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id))
      .map(tagView);
    return { tags: list, equipped: list.find(tag => tag.equipped) ?? null,
      drawsToday: tags.filter(tag => tag.date === today).length, dailyLimit: NICKNAME_TAG_RULES.dailyLimit, price: shopPrice('tag'),
      evolvesToday: evolutions.filter(entry => entry.date === today).length };
  }
  function tagResponse(now: Date, receipt?: PreviewTag[], evolution?: TagEvolution): TagResponse {
    const draws = receipt?.map(tagView);
    return structuredClone({ ...state(now), tags: tagState(now), ...(draws ? { draw: draws[0] } : {}),
      ...(draws && draws.length > 1 ? { draws } : {}), ...(evolution ? { evolution } : {}) });
  }
  function lottoNotice(now = new Date()): LottoNotice | null {
    settle(now);
    const today = kstDate(now);
    if (now.getTime() < lottoDrawAt(today)) return null;
    const tickets = lottoTickets.filter(ticket => ticket.drawDate === today);
    return tickets.length ? { drawDate: today, tickets: tickets.length,
      winners: tickets.filter(ticket => (ticket.prize ?? 0) > 0).length,
      prize: tickets.reduce((sum, ticket) => sum + (ticket.prize ?? 0), 0) } : null;
  }
  function replay(kind: ShopKind, requestId: string, payload: string) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(requestId)) throw new Error('구매 요청을 다시 시도해 주세요.');
    const previous = receipts.get(requestId);
    if (previous && (previous.kind !== kind || previous.payload !== payload)) throw new Error('다른 구매에 사용한 요청 번호예요. 다시 선택해 주세요.');
    return previous?.purchase;
  }
  const paidToday = (kind: 'lotto' | 'speetto' | 'tag' | 'slot', now: Date) => {
    const today = kstDate(now), paid = (entry: { payment?: string }) => entry.payment === 'gold';
    return kind === 'lotto' ? lottoTickets.filter(ticket => ticket.purchaseDate === today && paid(ticket)).length
      : kind === 'speetto' ? speettoTickets.filter(ticket => ticket.purchaseDate === today && paid(ticket)).length
      : kind === 'tag' ? tags.filter(tag => tag.date === today && paid(tag)).length : slotSpins.filter(spin => spin.date === today && !spin.free).length;
  };
  /** The hours and the day's limits, as the server applies them (this visitor is everybody here). */
  function sell(kind: ShopKind, now: Date, sold: number, quantity: number) {
    const closed = outsideHours(kind, now.getTime());
    if (closed) throw new Error(closed);
    const limits = dayLimits(kind), max = Math.min(limits.mine || Infinity, limits.all || Infinity);
    if (quantity && sold + quantity > max) throw new Error('오늘 살 수 있는 수량을 넘었어요.');
  }
  /** Check the entire order before spending any free or owned tickets. */
  function pay(kind: 'lotto' | 'speetto' | 'tag', payment: ShopPayment, reason: string, now: Date, quantity = 1): ShopPayment[] {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKET_BATCH || (quantity > 1 && payment !== 'ticket')) {
      throw new Error('이용권 수량을 확인해 주세요.');
    }
    const price = shopPrice(kind);
    sell(kind, now, payment === 'gold' ? paidToday(kind, now) : 0, payment === 'gold' ? 1 : 0);
    if (payment === 'gold') {
      if (gold < price) throw new Error('골드가 부족해요.');
      record('gold', -price, reason, now);
      return ['gold'];
    }
    if (payment === 'free') { useFree(kind, now); return ['free']; }
    if (payment !== 'ticket') throw new Error('결제 방법을 확인해 주세요.');
    const item = `${kind}Tickets` as const;
    const daily = Math.min(quantity, freeLeft(kind, now));
    const owned = quantity - daily;
    if (inventory[item] < owned) throw new Error('이용권이 부족해요.');
    if (daily) useFree(kind, now, daily);
    inventory[item] -= owned;
    return Array.from({ length: quantity }, (_, index) => index < daily ? 'free' : 'ticket');
  }
  function read(): ShopState;
  function read(kind: 'kuji'): KujiResponse;
  function read(kind: 'lotto'): LottoResponse;
  function read(kind: 'speetto'): SpeettoResponse;
  function read(kind: 'slot'): SlotResponse;
  function read(kind: 'tag'): TagResponse;
  function read(kind: ShopKind): KujiResponse | LottoResponse | SpeettoResponse | SlotResponse | TagResponse;
  function read(kind?: ShopKind): ShopState | KujiResponse | LottoResponse | SpeettoResponse | SlotResponse | TagResponse;
  function read(kind?: ShopKind): ShopState | KujiResponse | LottoResponse | SpeettoResponse | SlotResponse | TagResponse {
    const now = new Date();
    begin(now);
    return kind === 'kuji' ? kuji(now) : kind === 'lotto' ? lotto(now) : kind === 'speetto' ? speetto(now) : kind === 'slot' ? slot(now)
      : kind === 'tag' ? tagResponse(now) : state(now);
  }
  function buyKuji(input: KujiPurchaseInput): KujiResponse {
    const now = new Date();
    begin(now);
    const positions = [...input.positions].sort((a, b) => a - b);
    const payload = JSON.stringify({ boardId: input.boardId, positions });
    const previous = replay('kuji', input.requestId, payload);
    if (previous) return kuji(now, previous as KujiPurchase);
    if (!positions.length || positions.length > cells.length || new Set(positions).size !== positions.length ||
      positions.some(position => !Number.isInteger(position) || position < 0 || position >= cells.length)) throw new Error('살 쿠지를 다시 골라 주세요.');
    if (input.boardId !== boardId) throw new Error('새 쿠지판이 열렸어요. 다시 골라 주세요.');
    if (positions.some(position => cells[position].buyerId !== null)) throw new Error('이미 팔린 쿠지가 포함되어 있어요. 다시 골라 주세요.');
    sell('kuji', now, purchasedToday, positions.length);
    if (KUJI_RULES.orderMax && positions.length > KUJI_RULES.orderMax) throw new Error(`한 번에 ${KUJI_RULES.orderMax}장까지 뽑을 수 있어요.`);
    const cost = positions.length * shopPrice('kuji');
    if (input.expectedCost !== cost) throw new Error('쿠지 가격이 바뀌었어요. 새로고침 후 다시 골라 주세요.');
    if (gold < cost) throw new Error('골드가 부족해요.');
    const reward = { gold: 0, score: 0, lottoTickets: 0, speettoTickets: 0, tagTickets: 0 };
    const won = positions.map(position => {
      const grade = layout[position];
      const rule = rewards.grades.find(rule => rule.grade === grade)!;
      reward.gold += rule.gold;
      reward.score += rule.score;
      reward.lottoTickets += rule.lottoTickets;
      reward.speettoTickets += rule.speettoTickets;
      reward.tagTickets += rule.tagTickets ?? 0;
      return { position, grade };
    });
    record('gold', -cost, `예굼쿠지 ${positions.length}장`, now);
    for (const cell of won) cells[cell.position] = { ...cell, buyerId: 'preview' };
    purchasedToday += positions.length;
    const lastOne = cells.every(cell => cell.buyerId !== null);
    record('gold', reward.gold, '예굼쿠지 보상', now);
    const lastOneGold = lastOne ? rewards.lastOneGold : 0;
    if (lastOneGold) { reward.gold += lastOneGold; record('gold', lastOneGold, '예굼쿠지 라스트원', now); }
    record('score', reward.score, '예굼쿠지 점수', now);
    const lastOneScore = lastOne ? rewards.lastOneScore : 0;
    if (lastOneScore) { reward.score += lastOneScore; record('score', lastOneScore, '예굼쿠지 라스트원', now); }
    inventory.lottoTickets += reward.lottoTickets;
    inventory.speettoTickets += reward.speettoTickets;
    inventory.tagTickets += reward.tagTickets;
    const purchase: KujiPurchase = { requestId: input.requestId, boardId, cells: won, cost, reward, lastOne, lastOneGold, lastOneScore };
    draws_.unshift({ id: input.requestId, userId: 'preview', createdAt: now.toISOString(), cells: won, lastOne });
    receipts.set(input.requestId, { kind: 'kuji', payload, purchase });
    return kuji(now, purchase);
  }
  function buyLotto(input: LottoPurchaseInput): LottoResponse {
    const now = new Date();
    begin(now);
    const { requestId, payment, quantity = 1 } = input;
    const numbers = [...input.numbers].sort((a, b) => a - b);
    const payload = JSON.stringify({ numbers, payment, quantity });
    const previous = replay('lotto', requestId, payload);
    if (previous) return lotto(now, previous as LottoTicket[]);
    if (numbers.length !== LOTTO_RULES.pickCount || new Set(numbers).size !== LOTTO_RULES.pickCount ||
      numbers.some(number => !Number.isInteger(number) || number < 1 || number > LOTTO_RULES.maxNumber)) throw new Error('서로 다른 숫자를 골라 주세요.');
    const payments = pay('lotto', payment, '데일리 로또 구매', now, quantity);
    const today = kstDate(now);
    const drawDate = now.getTime() < lottoDrawAt(today) ? today : nextDate(today);
    const lines = lottoLines(numbers, quantity, max => Math.floor(Math.random() * max));
    const id = crypto.randomUUID();
    const purchases: LottoTicket[] = lines.map((line, index) => ({
      id: ticketRequestId(id, index), requestId: ticketRequestId(requestId, index),
      purchaseDate: today, createdAt: now.toISOString(), drawDate, numbers: line, payment: payments[index],
      cost: payment === 'gold' ? shopPrice('lotto') : 0, winningNumbers: null, matches: null, rank: null, prize: null,
    }));
    lottoTickets.unshift(...purchases);
    receipts.set(requestId, { kind: 'lotto', payload, purchase: purchases });
    return lotto(now, purchases);
  }
  function buySpeetto(input: SpeettoPurchaseInput): SpeettoResponse {
    const now = new Date();
    begin(now);
    const { requestId, payment, quantity = 1, reveal = false } = input;
    if (typeof reveal !== 'boolean' || (reveal && payment !== 'ticket')) throw new Error('긁을 스피또를 확인해 주세요.');
    const payload = JSON.stringify({ payment, quantity, reveal });
    const previous = replay('speetto', requestId, payload);
    if (previous) return speetto(now, previous as SpeettoTicket[]);
    const payments = pay('speetto', payment, '스피또 구매', now, quantity);
    const id = crypto.randomUUID();
    const purchases: SpeettoTicket[] = payments.map((method, index) => {
      const roll = Math.random() * 100, triple = roll < SPEETTO_RULES.winPercent, pair = !triple && roll < SPEETTO_RULES.winPercent + SPEETTO_RULES.pairPercent;
      const symbols = shuffled(SPEETTO_RULES.characters), won = triple || pair;
      const resultCells: SpeettoSymbol[] = triple ? [symbols[0], symbols[0], symbols[0]] : pair ? shuffled([symbols[0], symbols[0], symbols[1]]) : symbols.slice(0, 3);
      return { id: ticketRequestId(id, index), requestId: ticketRequestId(requestId, index), cells: resultCells, won,
        purchaseDate: kstDate(now), prize: triple ? SPEETTO_RULES.prize : pair ? SPEETTO_RULES.pairPrize : 0, payment: method,
        cost: method === 'gold' ? shopPrice('speetto') : 0, createdAt: now.toISOString(), revealed: reveal };
    });
    for (const purchase of purchases) record('gold', purchase.prize, '스피또 당첨', now);
    speettoTickets.unshift(...purchases);
    receipts.set(requestId, { kind: 'speetto', payload, purchase: purchases });
    return speetto(now, purchases);
  }
  function spinSlot(input: SlotSpinInput): SlotResponse {
    const now = new Date();
    begin(now);
    if (typeof input.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.requestId)) throw new Error('구매 요청을 다시 시도해 주세요.');
    const previous = slotReceipts.get(input.requestId);
    if (previous) return slot(now, previous);
    // Today's 이용권 first, then gold (as the server).
    const free = input.free === true || freeLeft('slot', now) > 0;
    sell('slot', now, free ? 0 : paidToday('slot', now), free ? 0 : 1);
    const price = shopPrice('slot');
    checkCost(free ? 0 : price, input.maxGold);
    if (!free && gold < price) throw new Error('이용권과 골드가 부족해요');
    if (free) useFree('slot', now);
    const result = slotResult(max => Math.floor(Math.random() * max));
    const spin: SlotSpin = { id: crypto.randomUUID(), requestId: input.requestId, ...result,
      cost: free ? 0 : price, date: kstDate(now), createdAt: now.toISOString(), free };
    if (!free) record('gold', -spin.cost, '슬롯머신', now);
    record('gold', spin.prize, '슬롯머신 당첨', now);
    slotSpins.unshift(spin);
    slotReceipts.set(input.requestId, spin);
    return slot(now, spin);
  }
  function drawTag(input: TagDrawInput): TagResponse {
    const now = new Date();
    begin(now);
    if (typeof input.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.requestId)) throw new Error('구매 요청을 다시 시도해 주세요.');
    const { quantity = 1, free = false } = input;
    if (typeof free !== 'boolean' || !Number.isInteger(quantity) || quantity < 1 || quantity > NICKNAME_TAG_RULES.dailyLimit || (free && quantity > 1)) {
      throw new Error('별명 뽑기권 수량을 확인해 주세요.');
    }
    if (input.ticketOnly !== undefined && typeof input.ticketOnly !== 'boolean') throw new Error('뽑기권 사용 여부를 확인해 주세요.');
    const ticketOnly = input.ticketOnly === true || input.quantity !== undefined;
    const previous = tagReceipts.get(input.requestId);
    if (previous) {
      if (previous.length !== quantity || (ticketOnly && previous[0].payment === 'gold') || (free && previous[0].payment !== 'free')) {
        throw new Error('다른 구매에 사용한 요청 번호예요. 다시 선택해 주세요.');
      }
      return tagResponse(now, previous);
    }
    const today = kstDate(now);
    if (tags.filter(tag => tag.date === today).length + quantity > NICKNAME_TAG_RULES.dailyLimit) {
      throw new Error(`별명 태그는 하루 ${NICKNAME_TAG_RULES.dailyLimit}번까지 뽑을 수 있어요.`);
    }
    // Only a single draw without a specified quantity or payment may spend gold.
    const hasTicket = freeLeft('tag', now) + inventory.tagTickets > 0;
    if (!free && input.ticketOnly && quantity === 1 && !hasTicket) throw new Error('남은 뽑기권이 없어요. 골드는 사용하지 않았어요.');
    const payment = free ? 'free' : ticketOnly || hasTicket ? 'ticket' : 'gold';
    checkCost(payment === 'gold' ? shopPrice('tag') : 0, input.maxGold);
    const payments = pay('tag', payment, '별명 태그 뽑기', now, quantity);
    const id = crypto.randomUUID();
    const receipt = payments.map((method, index) => ({
      id: ticketRequestId(id, index), ...drawNicknameTag(max => Math.floor(Math.random() * max)),
      equipped: false, createdAt: now.toISOString(), date: today, payment: method,
    }));
    tags.push(...receipt);
    tagReceipts.set(input.requestId, receipt);
    return tagResponse(now, receipt);
  }
  function equipTag(tagId: string | null): TagResponse {
    const now = new Date();
    if (tagId !== null && !tags.some(tag => tag.id === tagId && !tag.discarded)) throw new Error('내가 모은 별명 태그가 아니에요.');
    for (const tag of tags) tag.equipped = tag.id === tagId;
    return tagResponse(now);
  }
  function discardTag(tagId: string): TagResponse {
    const now = new Date();
    const tag = tags.find(entry => entry.id === tagId && !entry.discarded);
    if (!tag) throw new Error('내가 모은 별명 태그가 아니에요.');
    if (tag.equipped) throw new Error('달고 있는 별명 태그는 먼저 떼고 버려 주세요.');
    tag.discarded = true;
    return tagResponse(now);
  }
  function revealSpeetto(input: string | string[]) {
    const ids = Array.isArray(input) ? input : [input];
    const selected = new Set(ids);
    if (!ids.length || ids.length > MAX_TICKET_BATCH || ids.length !== selected.size ||
      ids.some(id => typeof id !== 'string' || !id || id.length > 128)) throw new Error('긁을 스피또를 확인해 주세요.');
    const tickets = speettoTickets.filter(ticket => selected.has(ticket.id));
    if (tickets.length !== ids.length) throw new Error('내가 산 스피또가 아니에요.');
    for (const ticket of tickets) ticket.revealed = true;
  }
  /** The server's evolution rules, with this visit's tags (shared/balance.ts). */
  function evolveTag(input: TagEvolveInput): TagResponse {
    const now = new Date();
    begin(now);
    if (typeof input.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.requestId)) throw new Error('진화 요청을 다시 시도해 주세요.');
    const previous = evolutions.find(entry => entry.requestId === input.requestId);
    if (previous) { const { date: _date, ...evolution } = previous; return tagResponse(now, undefined, evolution); }
    const base = tags.find(tag => tag.id === input.tagId && !tag.discarded);
    const material = tags.find(tag => tag.id === input.materialId && !tag.discarded);
    if (!base || !material || base === material) throw new Error('내가 모은 별명 태그가 아니에요.');
    if (base.text !== material.text) throw new Error('같은 별명끼리만 진화할 수 있어요.');
    if (material.equipped) throw new Error('달고 있는 별명 태그는 재료로 쓸 수 없어요. 먼저 떼어 주세요.');
    const target = nextTagGrade(base.grade);
    const chance = evolutionChance(base.grade, material.grade, TAG_EVOLUTION_RULES);
    if (!target || !chance) throw new Error('S등급 별명 태그는 더 진화하지 않아요.');
    const today = kstDate(now);
    const cost = evolutions.filter(entry => entry.date === today).length < TAG_EVOLUTION_RULES.dailyFree ? 0 : TAG_EVOLUTION_RULES.price;
    checkCost(cost, input.maxGold);
    if (gold < cost) throw new Error('골드가 부족해요');
    record('gold', -cost, '별명 태그 진화', now);
    const success = Math.random() * 100 < chance.total;
    const materialLost = success || Math.random() * 100 < TAG_EVOLUTION_RULES.loseOnFailPercent;
    const fromGrade = base.grade, materialGrade = material.grade;
    if (success) base.grade = target;
    if (materialLost) material.discarded = true;
    const { date: _date, discarded: _discarded, ...tag } = base;
    const evolution: TagEvolution = { requestId: input.requestId, tag, text: base.text, fromGrade, toGrade: target, materialGrade,
      chance: chance.total, success, materialLost, cost };
    evolutions.push({ ...evolution, date: today });
    return tagResponse(now, undefined, evolution);
  }
  return { read, buyKuji, buyLotto, buySpeetto, spinSlot, drawTag, equipTag, discardTag, evolveTag, revealSpeetto, lottoNotice,
    get equippedTag() { const tag = tags.find(entry => entry.equipped); return tag ? { grade: tag.grade, text: tag.text } : null; },
    claimLaunchGift() {
      const now = new Date();
      if (kstDate(now) !== LAUNCH_GIFT.date) throw new Error('런칭 선물은 오픈 당일에만 받을 수 있어요.');
      if (attendanceDate !== LAUNCH_GIFT.date || attendanceBonus <= 0) throw new Error('오늘 출석 체크를 먼저 해 주세요.');
      const awarded = !launchGiftClaimed;
      if (awarded) {
        inventory.lottoTickets += LAUNCH_GIFT.lottoTickets;
        inventory.speettoTickets += LAUNCH_GIFT.speettoTickets;
        launchGiftClaimed = true;
      }
      return { state: state(now), awarded };
    },
    setGameGoldBonus(next: number) {
      gold += next - gameGoldBonus;
      gameGoldBonus = next;
    },
    // Attendance owns its preview record. Reconcile its rewards here so
    // claiming attendance after a purchase never resets or duplicates spending.
    setAttendanceBonus(next: number, date: string) {
      grantAttendanceTickets(next, date);
      if (date !== attendanceDate) { attendanceDate = date; attendanceBonus = 0; }
      // A new day may earn another reward; it must not revoke money already
      // received (and possibly spent) on the previous day.
      if (next > attendanceBonus) { gold += next - attendanceBonus; attendanceBonus = next; }
    },
    get ledger() { return structuredClone(ledger); },
    get score() { return score; },
  };
}
