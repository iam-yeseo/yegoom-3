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

# ---------- EP2: two live circuits, one patrol that walks toward the light ----------
# rooms: M machine room, B corridor, D cold room, E wreath store, F loading bay
# circuits: 1 corridor light, 2 cold-room door, 3 conveyor (has a lamp), 4 shutter
def patrol(on): return 'B' if 1 in on else 'E' if 3 in on else 'D' if 2 in on else '-'
def legal(room, cart, on): return patrol(on) != room
def nexts(s):
    room, on, cart = s                                            # cart: D, with you, E, F
    # ask your friend at the breakers over the wall phone: swap or switch one circuit
    for c in (1, 2, 3, 4):
        new = on ^ {c}
        if len(new) <= 2:
            t = (room, frozenset(new), 'F' if cart == 'E' and 3 in new else cart)
            if legal(room, cart, new): yield ('전화:' + ('끄기' if c in on else '켜기') + str(c), t)
    doors = {('M', 'B'): None, ('B', 'D'): 2, ('B', 'E'): None, ('E', 'F'): 4}
    for (a, b), need in doors.items():
        for u, v in ((a, b), (b, a)):
            if room == u and (need is None or need in on) and patrol(on) != v:
                yield ('이동:' + v, (v, on, cart))
    if room == 'D' and cart == 'D': yield ('카트 잡기', (room, on, 'you'))
    if room == 'E' and cart == 'you': yield ('카트를 컨베이어에', (room, on, 'F' if 3 in on else 'E'))
# the stairs from EP1 end in the machine room; the corridor light is on, so the patrol is one door away
start = ('M', frozenset({1}), 'D')
q, seen = deque([start]), {start: None}
end = None
while q:
    s = q.popleft()
    if s[0] == 'F' and s[2] == 'F': end = s; break
    for label, t in nexts(s):
        if t not in seen: seen[t] = (s, label); q.append(t)
path = []
while seen[end]: end, label = seen[end]; path.append(label)
print('EP2', len(path), '수:', ' → '.join(reversed(path)))

# ---------- EP4: which counter first? ----------
docs = {   # result: alternatives of what the counter takes
    '생존확인서': [{'신분증', '체온표'}, {'임시 신분증', '체온표'}],
    '신분증': [{'생존확인서'}],
    '임시 신분증': [{'얼굴 사진', '보증 서명'}],
    '체온표': [set()], '얼굴 사진': [{'영정'}], '보증 서명': [{'예서'}],
    '취소 신청서': [{'생존확인서', '신고인 동의'}], '신고인 동의': [{'임시 신분증'}, {'신분증'}],
}
def reach(have, rules):
    have = set(have); order = []
    while True:
        new = [d for d, alts in rules.items() if d not in have and any(a <= have for a in alts)]
        if not new: return order, have
        order += [sorted(new)]; have |= set(new)
print('EP4', reach({'영정', '예서'}, docs)[0])
blocked = {k: v for k, v in docs.items() if k != '임시 신분증'}
assert '취소 신청서' not in reach({'영정', '예서'}, blocked)[1], 'the ordinary route must loop'
# guarantor: not chief mourner, balance of at least 30,000, has not taken a ticket for someone else tonight
friends = {'시원': (True, 27000, False), '민지': (False, 412000, True), '예서': (False, 38000, False)}
ok = [n for n, (m, won, proxy) in friends.items() if not m and won >= 30000 and not proxy]
print('EP4 보증인', ok); assert ok == ['예서']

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
