"""PokéAPI 자료로 public/dex.js의 자료 부분을 다시 만든다.

https://github.com/PokeAPI/pokeapi 의 data/v2/csv 에서 아래 파일을 한 폴더에 받은 뒤 실행한다.
pokemon_species, pokemon_species_names, pokemon, pokemon_forms, pokemon_form_names (.csv)

    python3 tools/make-dex.py <csv 폴더>
"""
import csv, re, sys

SRC, DEX, KO = sys.argv[1], 'public/dex.js', '3'
rows = lambda name: list(csv.DictReader(open('%s/%s.csv' % (SRC, name), encoding='utf-8')))
REGIONS = [('관동', 151), ('성도', 251), ('호연', 386), ('신오', 493), ('하나', 649), ('칼로스', 721), ('알로라', 809), ('가라르·히스이', 905), ('팔데아', 1025)]

names = {int(r['pokemon_species_id']): r['name'] for r in rows('pokemon_species_names') if r['local_language_id'] == KO}
species = {int(r['id']): r for r in rows('pokemon_species')}
region = lambda i: next(n for n, r in enumerate(REGIONS) if i <= r[1])
parent = {i: int(r['evolves_from_species_id'] or 0) for i, r in species.items()}
# 나중 세대에 생긴 아기 포켓몬(피츄 등)은 피카츄의 '진화 전'이 아니라 따로 만나는 포켓몬으로 둔다.
# 그래야 예전부터 볼로 만나던 피카츄와 이미 키운 레벨이 그대로 이어진다.
baby = {i: p for i, p in parent.items() if p and region(p) > region(i)}
for i in baby: parent[i] = 0
evolves = set(parent.values()) | set(baby.values())
# 1세대에서 직접 고른 희귀 포켓몬. 나머지는 잡기 어렵거나 진화하지 않으면 희귀로 본다.
RARE1 = {1, 4, 7, 83, 95, 106, 107, 108, 113, 114, 115, 122, 123, 124, 125, 126, 127, 128, 131, 132, 133, 137, 138, 140, 142, 143, 147}

def rank(i):
    r = species[i]
    if parent[i]: return 0
    if '1' in (r['is_legendary'], r['is_mythical']): return 2
    if i <= 151: return int(i in RARE1)
    return int(int(r['capture_rate']) <= 45 or i not in evolves)

# 모자나 옷만 다른 피카츄, 싸움 중 잠깐 바뀌는 모습처럼 차이가 작은 폼은 뺀다.
SKIP = re.compile('totem|-cap$|-starter|-build$|-mode$|battle-bond|own-tempo|power-construct|-meteor$|cosplay|rock-star|belle|pop-star|phd|libre|-busted|gulping|gorging|three-segment|family-of|gimmighoul-roaming|pumpkaboo|gourgeist')
# PokéAPI에 한국어 이름이 없거나, 포켓몬 이름 없이는 알아보기 어려운 폼
NAME = {
    'greninja-ash': '지우개굴닌자', 'hoopa-unbound': '굴레를 벗어난 후파', 'groudon-primal': '원시그란돈', 'kyogre-primal': '원시가이오가', 'eternatus-eternamax': '무한다이맥스 무한다이노',
    'darmanitan-galar-standard': '가라르 불비달마', 'darmanitan-galar-zen': '가라르 불비달마 (달마모드)', 'dialga-origin': '디아루가 (오리진폼)', 'palkia-origin': '펄기아 (오리진폼)',
    'basculin-white-striped': '배쓰나이 (백색근의 모습)', 'basculegion-female': '대쓰여너 (암컷의 모습)', 'enamorus-therian': '러브로스 (영물폼)',
    'tauros-paldea-combat-breed': '팔데아 켄타로스 (컴뱃종)', 'tauros-paldea-blaze-breed': '팔데아 켄타로스 (블레이즈종)', 'tauros-paldea-aqua-breed': '팔데아 켄타로스 (워터종)', 'wooper-paldea': '팔데아 우파',
    'oinkologne-female': '퍼퓨돈 (암컷의 모습)', 'palafin-hero': '돌핀맨 (마이티폼)', 'tatsugiri-droopy': '싸리용 (늘어진 모습)', 'tatsugiri-stretchy': '싸리용 (뻗은 모습)',
    'squawkabilly-blue-plumage': '시비꼬 (파란 깃털)', 'squawkabilly-yellow-plumage': '시비꼬 (노란 깃털)', 'squawkabilly-white-plumage': '시비꼬 (하얀 깃털)',
    'ogerpon-wellspring-mask': '오거폰 (우물의 가면)', 'ogerpon-hearthflame-mask': '오거폰 (화덕의 가면)', 'ogerpon-cornerstone-mask': '오거폰 (주춧돌의 가면)',
    'terapagos-terastal': '테라파고스 (테라스탈폼)', 'terapagos-stellar': '테라파고스 (스텔라폼)', 'magearna-original-mega': '메가마기아나 (500년 전의 색)',
    'meowstic-male-mega': '메가냐오닉스 (수컷)', 'meowstic-female-mega': '메가냐오닉스 (암컷)', 'zarude-dada': '자루도 (아빠)',
    'tatsugiri-curly-mega': '메가싸리용 (젖힌 모습)', 'tatsugiri-droopy-mega': '메가싸리용 (늘어진 모습)', 'tatsugiri-stretchy-mega': '메가싸리용 (뻗은 모습)',
}
AREA = {'alola': '알로라', 'galar': '가라르', 'hisui': '히스이', 'paldea': '팔데아'}
formNames = {r['pokemon_form_id']: r['form_name'] for r in rows('pokemon_form_names') if r['local_language_id'] == KO}
speciesOf = {r['id']: int(r['species_id']) for r in rows('pokemon')}
forms = {'region': [], 'form': [], 'mega': [], 'gmax': []}
for r in rows('pokemon_forms'):
    key, pid = r['identifier'], int(r['pokemon_id'])
    if pid < 10000 or SKIP.search(key): continue
    base = speciesOf[r['pokemon_id']]
    own, area = names[base], re.search('-(alola|galar|hisui|paldea)(-|$)', key)
    kind = 'mega' if re.search('-mega(-|$)|-primal$', key) else 'gmax' if re.search('-gmax$|-eternamax$', key) else 'region' if area else 'form'
    said = formNames.get(r['id'], '')
    if key in NAME: name = NAME[key]
    elif kind == 'region': name = '%s %s' % (AREA[area.group(1)], own)
    elif kind == 'mega': name = '메가' + own + (re.search('-mega-([xyz])$', key) or [0, ''])[1].upper()
    elif kind == 'gmax': name = '거다이맥스 ' + own + (' (일격의 태세)' if key == 'urshifu-single-strike-gmax' else ' (연격의 태세)' if key == 'urshifu-rapid-strike-gmax' else ' (하이한 모습)' if key == 'toxtricity-amped-gmax' else ' (로우한 모습)' if key == 'toxtricity-low-key-gmax' else '')
    elif own in said: name = said
    elif said: name = '%s (%s)' % (own, said)
    else: sys.exit('이름을 정해 주세요: ' + key)
    forms[kind].append((pid, base, name))

out, start = ['  var REGIONS = ['], 1
for name, end in REGIONS:
    cells = ['%s,%d,%d' % (names[i], parent[i], rank(i)) for i in range(start, end + 1)]
    lines = ['|'.join(cells[k:k + 12]) for k in range(0, len(cells), 12)]
    out.append("    ['%s', %d, '%s']," % (name, start, "|' +\n      '".join(lines)))
    start = end + 1
out[-1] = out[-1][:-1]
out += ['  ];', '  // 아기 포켓몬: {진화한 번호: 아기 번호}', '  var BABY = {' + ', '.join('%d: %d' % x for x in sorted(baby.items())) + '};',
        '  // 특별한 모습: 이미지 번호,원래 포켓몬 번호,이름', '  var FORMS = {']
for kind, items in forms.items():
    cells = ['%d,%d,%s' % x for x in items]
    out.append("    %s: '%s'," % (kind, "|' +\n      '".join('|'.join(cells[k:k + 6]) for k in range(0, len(cells), 6))))
out[-1] = out[-1][:-1]
out.append('  };')
# 이름은 밖에서 받은 자료이고 그대로 코드와 화면에 들어가므로, 따옴표나 태그, 구분 글자(, |)가 섞이면 쓰기 전에 멈춘다.
all_names = list(names.values()) + [x[2] for v in forms.values() for x in v]
bad = [n for n in all_names if not re.fullmatch('[가-힣A-Za-z0-9 :.♀♂()%·-]+', n)]
if bad: sys.exit('쓸 수 없는 글자가 든 이름: %r' % bad)
if len(set(all_names)) != len(all_names): sys.exit('겹치는 이름: %r' % sorted({n for n in all_names if all_names.count(n) > 1}))
text = open(DEX, encoding='utf-8').read()
a, b = '  // <자료: tools/make-dex.py>\n', '  // </자료>\n'
head, rest = text.split(a); _, tail = rest.split(b)
open(DEX, 'w', encoding='utf-8').write(head + a + '\n'.join(out) + '\n' + b + tail)
print({k: len(v) for k, v in forms.items()}, 'baby', len(baby))
