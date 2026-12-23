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

# ---------- EP9: three proofs with no other explanation ----------
proofs = {  # evidence: (claim, still has an innocent explanation)
    '7년째 뜯지 않은 생신 화환': ('얼굴을 본 사람이 없다', True), '승강기 운행 기록 0회': ('얼굴을 본 사람이 없다', False),
    '모두 똑같은 결재 서명': ('서명은 기계가 했다', True), '잉크를 갈아 끼운 서명기': ('서명은 기계가 했다', False),
    '멈춘 달력': ('7년 전에 별세했다', True), '의사가 남긴 왕진 기록': ('7년 전에 별세했다', False),
    '식은 도시락': ('얼굴을 본 사람이 없다', True)}
need = {c for c, _ in proofs.values()}
good = [t for t in combinations(proofs, 3) if {proofs[e][0] for e in t} == need and not any(proofs[e][1] for e in t)]
print('EP9', good); assert len(good) == 1
