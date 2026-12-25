"""docs/plan-escape-season1.md의 논리 퍼즐을 전부 대입해 확인한다. 실행: python3 docs/escape-concept/verify.py"""
from itertools import permutations, product, combinations
from collections import deque

# ---------- EP1: who arrived first? ----------
# shoes: boots dry / loafers wet / sneakers wet; rain began 23:20; guest book: 예서 23:25, 민지 23:40, no line for 시원
people = ['시원', '민지', '예서']
answers = []
for order in permutations(people):
    for start in product(['before', 'after'], repeat=3):           # before / after the rain
        when = dict(zip(people, start))
        if any((when[a], when[b]) == ('after', 'before') for a, b in combinations(order, 2)): continue
        if when != {'시원': 'before', '민지': 'after', '예서': 'after'}: continue   # dry boots have onion skin on the sole
        if order.index('예서') > order.index('민지'): continue       # guest book
        answers.append(order)
print('EP1 orders', answers); assert answers == [('시원', '예서', '민지')]

# ---------- EP2: two lights at most, and he walks to the one lit last ----------
# rooms: M machine room, W wreath store (no lights of their own), C cold room, S shipping room, L loading bay, B corridor
# he sees nothing in the dark, so only a lit room with him in it is dangerous. With every light off he stays put.
def nexts(s):
    room, on, him, paper, ready = s        # on: lit rooms, oldest first. paper: a blank form. ready: signed, with the big box
    danger = lambda r, lit, at: r in lit and at == r
    if room != 'B':                        # a wall phone in every room, none in the corridor
        for c in 'BCSL':
            new = tuple(x for x in on if x != c) if c in on else on + (c,)
            at = new[-1] if new else him
            if len(new) <= 2 and not danger(room, new, at):
                yield ('끄기 ' if c in on else '켜기 ') + c, (room, new, at, paper, ready)
    for v in ('MWCSL' if room == 'B' else 'B'):
        if not danger(v, on, him): yield '이동 ' + v, (v, on, him, paper, ready)
    if room == 'S' and 'S' in on and not paper: yield '반출증 용지', (room, on, him, True, ready)
    if room == 'C' and 'C' in on and paper and not ready: yield '서명과 상자', (room, on, him, paper, True)
start = ('M', ('B',), 'B', False, False)   # they have followed him round the ring to the breakers
q, seen, end = deque([start]), {start: None}, None
while q:
    s = q.popleft()
    if end is None and s[0] == 'S' and s[4]: end = s
    for label, t in nexts(s):
        if t not in seen: seen[t] = (s, label); q.append(t)
path, s = [], end
while seen[s]: s, label = seen[s]; path.append(label)
print('EP2', len(path), '수:', ' → '.join(reversed(path)))
# reading and signing need their own light first and the lure second, never the other way round
for room, done in (('S', 3), ('C', 4)):
    works = {on for r, on, him, *flags in seen if r == room and room in on}
    assert works and all(len(on) == 2 and on[0] == room for on in works), works
# the belt (S) and the shutter (L) take both lights, so no lure is left: he comes to one end of the belt or the other
last = {(on, on[-1]) for on in (('S', 'L'), ('L', 'S'))}
assert {him for _, him in last} == {'S', 'L'}
print('EP2 마지막 두 불', last)
# the form. Three refused forms of the tenant in drawer 17 teach one rule a year
living = {'모루', '배달부', '곰'}; senders = ['모루', '시원', '민지', '예서', '오한기', '오래오']
trucks = {'꽃시장': '화환', '고인 자택': '유품', '소각장': '폐기물'}
forms = [f for f in product(['모루', '배달부', '곰', '곰 인형'], senders, trucks, ['선불', '착불'])
    if f[0] not in living                  # year 1: people are not luggage; year 2: neither is anything alive
    and f[1] == '시원'                      # year 3: only the chief mourner sends belongings, and episode 1 settled who that is
    and trucks[f[2]] == '유품'              # timetable
    and (f[3] == '착불' or 2000 >= 30000)]  # the sender has 2,000 won left
print('EP2 반출증', forms); assert forms == [('곰 인형', '시원', '고인 자택', '착불')]

# ---------- EP3: whose is it? ----------
# small things in the company's own photographs that are gone from the rooms now, with the weights on the appraisal sheet
gone = {'다락 열쇠': 35, '고무 오리': 28, '병따개': 19, '알람 시계': 46, '손톱깎이': 12}
clocked_in, now = 120, 202                 # the foreman's own weigh-in, and the bathroom scale on air
full = [set(c) for r in range(len(gone) + 1) for c in combinations(gone, r) if sum(gone[x] for x in c) == now - clocked_in]
print('EP3 볼주머니', full); assert full == [{'다락 열쇠', '고무 오리', '병따개'}]
# he tips over unless what he gives back is replaced by the same weight, and only one thing in the bag is the player's to give
bag = {'번진 봉투': (6, '배송 중'), '손난로': (35, '사후 취득'), '업체 사진': (9, '업체'), '빌린 휴대폰': (180, '시원')}
swap = [k for k, (w, owner) in bag.items() if w == gone['다락 열쇠'] and owner == '사후 취득']
print('EP3 맞바꿀 것', swap); assert swap == ['손난로']
# five things in the house were never his. Each friend remembers lending one, without saying to whom
marks = {'우산': {'손잡이에 양파 껍질'}, '만두 찜기': {'바닥에 3,800원 딱지', '먹는 것'}, '마이크': {'큐 카드 반쪽', '작년 그날'},
    '도서관 책': {'도서관 도장'}, '화분': {'옆집 호수'}}
lent = {'시원': {'손잡이에 양파 껍질'}, '민지': {'바닥에 3,800원 딱지', '먹는 것'}, '예서': {'큐 카드 반쪽', '작년 그날'}}
owners = [t for t in permutations(marks, 3) if all(lent[f] <= marks[x] for f, x in zip(lent, t))]
print('EP3 빌린 물건', owners); assert owners == [('우산', '만두 찜기', '마이크')]
# the money: 2,000 won left after episode 2, the return postage, then the night's wage. Episode 4 needs this number
assert 2000 - 2000 + 27000 == 27000

# ---------- EP4: the counter that is not there ----------
# what each counter takes, and what it gives. Counter 2 takes either kind of card
counters = {
    1: ([{'생존확인서', '얼굴 사진'}], '신분증'),
    2: ([{'신분증', '체온표'}, {'임시 신분증', '체온표'}], '생존확인서'),
    3: ([set()], '체온표'),
    4: ([{'체온표', '얼굴 사진', '보증 서명'}], '임시 신분증'),        # for the dead, who are never asked who they are
    5: ([{'신분증', '생존확인서', '신고인 동의'}], '접수증'),
}
def works(order):
    have = {'얼굴 사진', '보증 서명', '신고인 동의'}                 # all that can be had without a counter
    for c in order:
        takes, gives = counters[c]
        if not any(need <= have for need in takes): return False
        have.add(gives)
    return '접수증' in have
known = [o for o in permutations([1, 2, 3, 5]) if works(o)]
every = [o for o in permutations(counters) if works(o)]
print('EP4 창구 순서', len(known), every); assert not known and every == [(3, 4, 2, 1, 5)]
# the guarantor: not chief mourner, holds 30,000 won, has taken no one else's ticket, and did not report the death
room = {'시원': (True, 27000, False, True), '민지': (False, 412000, True, True), '예서': (False, 38000, False, True), '고이 실장': (False, 60000, False, False)}
seen_ok = [n for n, (m, won, proxy, _) in room.items() if not m and won >= 30000 and not proxy]      # the fourth line is behind a flowerpot
all_ok = [n for n in seen_ok if not room[n][3]]
print('EP4 보증인', seen_ok, '→', all_ok); assert [n for n in seen_ok if n in people] == ['예서'] and all_ok == ['고이 실장']

# the waiting line: 6 by 4 spots. Between two spots the belt is always open '.', always shut '#', or open while one ticket button is on
# a = for myself, b = for somebody else, c = for the dead. A friend at the machine presses; everyone may walk while it is lit
RIGHT, DOWN = ['cc#cb', 'abaaa', '.c.a.', 'b#aaa'], ['cc##ba', 'cca.c.', 'babc.b']
IN, FOUR, CHIEF = (0, 3), (3, 0), (5, 3)
def reachable(at, lit):
    seen, todo = {at}, [at]
    while todo:
        x, y = todo.pop()
        for (nx, ny), belt in (((x + 1, y), RIGHT[y][x] if x < 5 else '#'), ((x - 1, y), RIGHT[y][x - 1] if x else '#'),
                               ((x, y + 1), DOWN[y][x] if y < 3 else '#'), ((x, y - 1), DOWN[y - 1][x] if y else '#')):
            if belt in ('.', lit) and (nx, ny) not in seen: seen.add((nx, ny)); todo.append((nx, ny))
    return seen
def shortest(at, lit, stops):                                       # stops: where this person may stand after a press
    q, seen, wins = deque([(at, lit, lit)]), {(at, lit)}, []
    if FOUR in reachable(at, lit): return [lit]
    q = deque((s, lit, lit) for s in stops(at, lit))
    while q:
        at, lit, path = q.popleft()
        if wins and len(path) > len(wins[0]): break
        if at == FOUR: wins.append(path); continue
        for n in 'abc':
            if n != lit:
                for s in stops(at, n):
                    if (s, n) not in seen: seen.add((s, n)); q.append((s, n, path + n))
    return sorted(set(wins))
nearest = lambda at, lit: [min(reachable(at, lit), key=lambda p: (abs(p[0] - FOUR[0]) + abs(p[1] - FOUR[1]), p[1], p[0]))]
mine, his = shortest(IN, 'a', lambda at, lit: sorted(reachable(at, lit))), shortest(CHIEF, 'c', nearest)
print('EP4 대기선 모루', mine, '고이 실장', his); assert mine == ['abcabc'] and his == ['cbcbc']

# ---------- EP5: three people, three hours, three places ----------
places = ['빵집', '사진관', '행사 창구']; hours = [19, 20, 21]
sols = []
for rows in product(permutations(places), repeat=3):
    at = {p: dict(zip(hours, r)) for p, r in zip(people, rows)}
    if any(len({at[p][h] for p in people}) < 3 for h in hours): continue      # never two in one place
    when = lambda p, x: next(h for h in hours if at[p][h] == x)
    if when('민지', '빵집') != 19: continue                                   # bakery receipt
    if not when('시원', '사진관') < when('시원', '행사 창구'): continue        # photo already in the envelope
    if when('민지', '행사 창구') != 21: continue                              # the counter stamped it '마감'
    sols.append(at)
print('EP5', len(sols), sols); assert len(sols) == 1
order = sorted(people, key=lambda p: next(h for h in hours if sols[0][p][h] == '행사 창구'))
print('EP5 창구 순서', order)

# the carbon copy sits one line too low: pushed up by one, every tick lands on a line that can be ticked
form5 = ['1', '결혼', '생일', '장례', '2', '비밀로 합니다', '알릴 방법이 없습니다', '3', '초', '향', '4', '뒷정리', '유품 정리']
ticks = [3, 6, 9, 12]
fits = [d for d in (-3, -2, -1, 0, 1) if all(0 <= t + d < len(form5) and not form5[t + d].isdigit() for t in ticks)]
print('EP5 먹지', [(d, [form5[t + d] for t in ticks]) for d in fits]); assert fits == [-1, 0]     # 0 is how it was filed: a funeral
# coffee: 8, 5 and 3 cups without a mark, into four and four
def pour(now, a, b):
    size, k = (8, 5, 3), min(now[a], (8, 5, 3)[b] - now[b]); out = list(now); out[a] -= k; out[b] += k; return tuple(out)
q, steps = deque([(8, 0, 0)]), {(8, 0, 0): 0}
while q:
    now = q.popleft()
    for a, b in permutations(range(3), 2):
        t = pour(now, a, b)
        if t not in steps: steps[t] = steps[now] + 1; q.append(t)
print('EP5 커피', steps[(4, 4, 0)], '번'); assert steps[(4, 4, 0)] == 7

# ---------- EP6: three questions made of noes ----------
# every 않·없·아니·그만두 turns the sentence over once
asks = ['해지를 원하지 않으시는 것이 아닙니다', '해지를 그만두지 않으실 생각이 없으십니다', '해지하지 않으시는 것을 원하지 않으신다는 말씀이 아닌 것이 아니십니다']
noes = [sum(a.count(w) for w in ('않', '없', '아닙', '아닌', '아니', '그만두')) for a in asks]
print('EP6 확인 멘트', noes, ['네' if n % 2 == 0 else '아니요' for n in noes]); assert [n % 2 for n in noes] == [0, 1, 0]

# ---------- EP7: rail shelves ----------
# three rows with one gap each, four aisles, pillars that cut aisles 1 and 2. A row is pushed from the aisle beside its gap
pillars, slots = [[], [4], [1, 4], []], 6
part = lambda aisle, slot: sum(cut <= slot for cut in pillars[aisle])
def moves(state):
    aisle, at, gaps = state
    for row in (aisle - 1, aisle):
        if not 0 <= row < 3: continue
        gap = gaps[row]
        if part(aisle, gap) == at: to = aisle - 1 if row < aisle else aisle + 1; yield 0, (to, part(to, gap), gaps)       # walk through
        for to in (gap - 1, gap + 1):
            if 0 <= to < slots and part(aisle, to) == at: yield 1, (aisle, at, gaps[:row] + (to,) + gaps[row + 1:])       # push
def pushes_to(start, goal):                                         # fewest pushes, walking is free
    best, q = {start: 0}, deque([start])
    while q:
        s = q.popleft()
        for cost, t in moves(s):
            if best[s] + cost < best.get(t, 99): best[t] = best[s] + cost; (q.append if cost else q.appendleft)(t)
    return min(best[s] for s in best if s[:2] == goal), best
start = (0, 0, (0, 3, 3)); rooms7 = {'금고방': (3, 0), '열람실': (2, 0), '서류방': (1, 1)}
need = {name: pushes_to(start, goal)[0] for name, goal in rooms7.items()}
print('EP7 책장', need); assert need['열람실'] > 0 and need['서류방'] > 0
assert all(pushes_to(s, goal)[0] < 99 for s in pushes_to(start, (3, 0))[1] for goal in [*rooms7.values(), (0, 0)])         # never stuck

# ---------- EP8: the model and the room ----------
# five by five squares, six walls that turn on their middles, four that do not
pivots = [(3, 1), (1, 1), (4, 2), (2, 2), (4, 4), (2, 4)]; fixed = {('R', 1, 0), ('D', 0, 2), ('D', 1, 2), ('R', 0, 3)}
DOOR, NICHE, LIFT = (0, 4), (1, 0), (4, 0)
def shut(walls): return fixed | {e for (c, r), up in zip(pivots, walls) for e in ((('R', c - 1, r - 1), ('R', c - 1, r)) if up else (('D', c - 1, r - 1), ('D', c, r - 1)))}
def open_from(walls, at):
    no, seen, todo = shut(walls), {at}, [at]
    while todo:
        c, r = todo.pop()
        for t, e in (((c + 1, r), ('R', c, r)), ((c - 1, r), ('R', c - 1, r)), ((c, r + 1), ('D', c, r)), ((c, r - 1), ('D', c, r - 1))):
            if 0 <= t[0] < 5 and 0 <= t[1] < 5 and e not in no and t not in seen: seen.add(t); todo.append(t)
    return seen
sun = lambda walls: not {('R', c, 1) for c in range(4)} & shut(walls) and ('D', 4, 0) not in shut(walls)      # straight along row 1, then up the mirror
every8 = list(product((0, 1), repeat=6)); way = {w: open_from(w, DOOR) for w in every8}
niche = [w for w in every8 if NICHE in way[w]]; final = [w for w in every8 if sun(w) and LIFT in way[w]]
print('EP8 로열층', len(niche), '햇빛과 승강기', final)
assert (1, 1, 0, 1, 0, 1) not in niche + final and (0, 1, 1, 0, 1, 0) in niche and (0, 0, 0, 0, 1, 0) in final and not set(niche) & set(final)

# ---------- EP9: four things he says, and what leaves no other explanation ----------
claims = ['매일 출근', '매주 새로 녹음', '손수 결재', '지금 주무심']
proofs = {  # evidence: (what it speaks about, whether something else could explain it)
    '승강기 운행 장부': (0, False), '도시락 일곱 개': (0, True), '녹음 원본': (1, False), '서명 기계의 잉크': (2, False),
    '왕진 기록': (3, False), '안 뜯은 화환': (3, True), '멈춘 달력': (3, True)}
good = [[p for p, (c, other) in proofs.items() if c == i and not other] for i in range(4)]
print('EP9', dict(zip(claims, good))); assert all(len(g) == 1 for g in good)
# four people, three floors, a lift for one, and no floor left empty: every job can always be reached
def rides(at):
    for i in range(4):
        if sum(x == at[i] for x in at) > 1:
            for f in (1, 2, 3):
                if f != at[i]: yield at[:i] + (f,) + at[i + 1:]
seen9, todo = {(3, 3, 1, 2)}, [(3, 3, 1, 2)]                          # moru, 시원, 민지, 예서
while todo:
    for t in rides(todo.pop()):
        if t not in seen9: seen9.add(t); todo.append(t)
jobs = [(1, 1), (2, 2), (3, 3), (0, 2), (0, 3)]                       # 시원 1층, 민지 2층, 예서 3층, then moru on 2 and back on 3
print('EP9 승강기', len(seen9), '자리'); assert all(any(at[i] == f for at in seen9) for i, f in jobs)

# ---------- EP10: who is the envelope for, and who holds which door ----------
# (was here seven years ago, dead on paper, complaints a day)
oh = {'오늘만': (False, False, 0), '오한기': (False, True, 0), '오래오': (True, False, 0), '오지마': (True, False, 3)}
who = [n for n, (then, dead, letters) in oh.items() if then and not dead and not letters]
print('EP10 받는 분', who); assert who == ['오래오']
doors = {'현관문': {'안서둘'}, '휴게실': {'남향이'}, '사무실': {'문서팔'}, '지하 계단': {'오한기'}, '식당': {'한입만'}, '신발장': {'다담아'}}   # slow / never stops talking / no exceptions / dead on paper / never leaves the soup / cheeks
guards = ['남향이', '안서둘', '다담아', '문서팔', '한입만', '오한기']
posts = [t for t in permutations(guards) if all(g in doors[d] for d, g in zip(doors, t))]
print('EP10 문', posts); assert len(posts) == 1
