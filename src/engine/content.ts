import type { CardDef, Content, CustomSet, EncounterDef, EnemyDef, Params, PlayerDef, RelicDef } from './types';

// ---------------------------------------------------------------------------
// Cards. Theme: an apprentice alchemist in a lab that has come alive.
// ---------------------------------------------------------------------------

const CARDS: CardDef[] = [
  // starter
  { id: 'acid_shot', name: '산성탄', cost: 1, type: 'attack', rarity: 'starter', target: 'enemy', fx: [{ k: 'dmg', n: 6 }], up: { fx: [{ k: 'dmg', n: 9 }] }, icon: 'drop', art: '초록 산성 방울이 꼬리를 그리며 날아가는 작은 유리 탄환' },
  { id: 'glass_ward', name: '유리막', cost: 1, type: 'skill', rarity: 'starter', target: 'self', fx: [{ k: 'block', n: 5 }], up: { fx: [{ k: 'block', n: 8 }] }, icon: 'shield', art: '앞으로 내민 손 앞에 펼쳐진 얇은 육각 유리판' },
  { id: 'catalyst_jab', name: '촉매 주입', cost: 1, type: 'attack', rarity: 'starter', target: 'enemy', fx: [{ k: 'dmg', n: 5 }, { k: 'apply', s: 'vuln', n: 2 }], up: { fx: [{ k: 'dmg', n: 7 }, { k: 'apply', s: 'vuln', n: 3 }] }, icon: 'needle', art: '보라색 촉매가 든 주사기가 금 간 표면을 찌르는 장면' },

  // common
  { id: 'flash_burn', name: '섬광 연소', cost: 1, type: 'attack', rarity: 'common', target: 'all', fx: [{ k: 'dmg', n: 4 }], up: { fx: [{ k: 'dmg', n: 6 }] }, icon: 'flame', art: '마그네슘 띠가 하얗게 타오르며 방 전체를 비추는 섬광' },
  { id: 'double_drip', name: '이중 적하', cost: 1, type: 'attack', rarity: 'common', target: 'enemy', fx: [{ k: 'dmg', n: 3, times: 2 }], up: { fx: [{ k: 'dmg', n: 4, times: 2 }] }, icon: 'drops', art: '뷰렛 두 개에서 동시에 떨어지는 주황색 방울' },
  { id: 'heavy_flask', name: '무거운 플라스크', cost: 2, type: 'attack', rarity: 'common', target: 'enemy', fx: [{ k: 'dmg', n: 12 }, { k: 'apply', s: 'weak', n: 1 }], up: { fx: [{ k: 'dmg', n: 16 }, { k: 'apply', s: 'weak', n: 1 }] }, icon: 'flask', art: '두꺼운 바닥의 둥근 플라스크를 망치처럼 휘두르는 손' },
  { id: 'corrode_mist', name: '부식 안개', cost: 1, type: 'skill', rarity: 'common', target: 'enemy', fx: [{ k: 'apply', s: 'corrode', n: 5 }], up: { fx: [{ k: 'apply', s: 'corrode', n: 7 }] }, icon: 'mist', art: '노란빛 안개가 금속 표면을 갉아먹으며 피어오르는 모습' },
  { id: 'distill', name: '증류', cost: 1, type: 'skill', rarity: 'common', target: 'self', fx: [{ k: 'block', n: 3 }, { k: 'draw', n: 2 }], up: { fx: [{ k: 'block', n: 5 }, { k: 'draw', n: 2 }] }, icon: 'still', art: '구리 증류관을 따라 맑은 방울이 한 방울씩 모이는 장치' },
  { id: 'foam_shield', name: '거품 방패', cost: 2, type: 'skill', rarity: 'common', target: 'self', fx: [{ k: 'block', n: 12 }], up: { fx: [{ k: 'block', n: 16 }] }, icon: 'foam', art: '비커에서 부풀어 오른 단단한 흰 거품 벽' },
  { id: 'spark_chain', name: '불꽃 사슬', cost: 1, type: 'attack', rarity: 'common', target: 'enemy', fx: [{ k: 'dmg', n: 7 }, { k: 'draw', n: 1 }], up: { fx: [{ k: 'dmg', n: 9 }, { k: 'draw', n: 1 }] }, icon: 'bolt', art: '두 전극 사이를 지그재그로 잇는 푸른 불꽃' },
  { id: 'mirror_shard', name: '반사 유리', cost: 1, type: 'skill', rarity: 'common', target: 'enemy', fx: [{ k: 'block', n: 4 }, { k: 'apply', s: 'weak', n: 2 }], up: { fx: [{ k: 'block', n: 6 }, { k: 'apply', s: 'weak', n: 2 }] }, icon: 'prism', art: '빛을 꺾어 적의 눈을 부시게 하는 삼각 프리즘 조각' },
  { id: 'quick_mix', name: '급속 배합', cost: 0, type: 'attack', rarity: 'common', target: 'enemy', fx: [{ k: 'dmg', n: 4 }], up: { fx: [{ k: 'dmg', n: 6 }] }, icon: 'swirl', art: '시험관을 빠르게 흔들어 소용돌이치는 두 색 액체' },
  { id: 'pipette', name: '피펫 찌르기', cost: 1, type: 'attack', rarity: 'common', target: 'enemy', fx: [{ k: 'dmg', n: 4 }, { k: 'apply', s: 'corrode', n: 3 }], up: { fx: [{ k: 'dmg', n: 5 }, { k: 'apply', s: 'corrode', n: 4 }] }, icon: 'needle', art: '가느다란 유리 피펫 끝에 맺힌 노란 부식액' },
  { id: 'salt_wall', name: '소금 벽', cost: 1, type: 'skill', rarity: 'common', target: 'self', fx: [{ k: 'block', n: 7 }], up: { fx: [{ k: 'block', n: 10 }] }, icon: 'cube', art: '하얀 소금 결정이 벽돌처럼 쌓여 올라간 낮은 벽' },
  { id: 'boil_over', name: '끓어 넘침', cost: 1, type: 'attack', rarity: 'common', target: 'all', fx: [{ k: 'dmg', n: 2 }, { k: 'apply', s: 'corrode', n: 2 }], up: { fx: [{ k: 'dmg', n: 3 }, { k: 'apply', s: 'corrode', n: 3 }] }, icon: 'bubble', art: '끓어 넘친 냄비에서 사방으로 튀는 거품 방울' },
  { id: 'crack_hammer', name: '균열 망치', cost: 2, type: 'attack', rarity: 'common', target: 'enemy', fx: [{ k: 'dmg', n: 9 }, { k: 'apply', s: 'vuln', n: 2 }], up: { fx: [{ k: 'dmg', n: 12 }, { k: 'apply', s: 'vuln', n: 3 }] }, icon: 'hammer', art: '작은 놋쇠 망치가 결정에 거미줄 금을 내는 순간' },

  // uncommon
  { id: 'chain_reaction', name: '연쇄 반응', cost: 1, type: 'attack', rarity: 'uncommon', target: 'enemy', fx: [{ k: 'dmg', n: 3 }, { k: 'dmgPer', s: 'corrode', per: 2 }], up: { fx: [{ k: 'dmg', n: 3 }, { k: 'dmgPer', s: 'corrode', per: 3 }] }, icon: 'atom', art: '부식된 자리마다 차례로 번져 나가는 작은 폭발' },
  { id: 'alembic_guard', name: '증류관 방벽', cost: 1, type: 'power', rarity: 'uncommon', target: 'self', fx: [{ k: 'self', s: 'reflux', n: 3 }], up: { fx: [{ k: 'self', s: 'reflux', n: 5 }] }, icon: 'ring', art: '몸 둘레를 천천히 도는 유리관 고리와 그 안의 맑은 액체' },
  { id: 'concentrate', name: '농축', cost: 1, type: 'power', rarity: 'uncommon', target: 'self', fx: [{ k: 'self', s: 'str', n: 2 }], up: { fx: [{ k: 'self', s: 'str', n: 3 }] }, icon: 'gem', art: '진하게 졸아든 붉은 용액이 담긴 작은 약병' },
  { id: 'crystal_form', name: '결정화', cost: 1, type: 'power', rarity: 'uncommon', target: 'self', fx: [{ k: 'self', s: 'dex', n: 2 }], up: { fx: [{ k: 'self', s: 'dex', n: 3 }] }, icon: 'crystal', art: '팔을 따라 자라나는 푸른 석영 결정' },
  { id: 'overclock', name: '과부하', cost: 0, type: 'skill', rarity: 'uncommon', target: 'self', fx: [{ k: 'energy', n: 2 }, { k: 'loseHp', n: 3 }], exhaust: true, up: { fx: [{ k: 'energy', n: 2 }, { k: 'loseHp', n: 1 }] }, icon: 'bolt', art: '한계 눈금을 넘어 붉게 떨리는 압력계 바늘' },
  { id: 'shatter', name: '산산조각', cost: 1, type: 'attack', rarity: 'uncommon', target: 'enemy', fx: [{ k: 'dmgBlock', pct: 100 }], up: { cost: 0 }, icon: 'shard', art: '쌓아 둔 유리 방패를 통째로 적에게 던져 깨뜨리는 장면' },
  { id: 'volatile', name: '휘발 폭발', cost: 2, type: 'attack', rarity: 'uncommon', target: 'all', fx: [{ k: 'dmg', n: 10 }], exhaust: true, up: { fx: [{ k: 'dmg', n: 14 }] }, icon: 'burst', art: '마개가 튕겨 나가며 터지는 휘발성 용액 병' },
  { id: 'titrate', name: '적정', cost: 1, type: 'skill', rarity: 'uncommon', target: 'enemy', fx: [{ k: 'double', s: 'corrode' }], exhaust: true, up: { cost: 0 }, icon: 'drops', art: '눈금 실린더에 정확히 한 방울을 더해 색이 확 바뀌는 순간' },
  { id: 'catalyst_core', name: '촉매 핵', cost: 2, type: 'power', rarity: 'uncommon', target: 'self', fx: [{ k: 'self', s: 'catalyst', n: 1 }], up: { cost: 1 }, icon: 'atom', art: '공중에 뜬 채 천천히 맥동하는 보라색 촉매 구슬' },
  { id: 'siphon', name: '흡입관', cost: 1, type: 'attack', rarity: 'uncommon', target: 'enemy', fx: [{ k: 'dmg', n: 6 }, { k: 'heal', n: 2 }], up: { fx: [{ k: 'dmg', n: 8 }, { k: 'heal', n: 3 }] }, icon: 'tube', art: '구부러진 유리관으로 적의 기운을 빨아들여 플라스크에 모으는 모습' },

  // rare
  { id: 'philosopher', name: '현자의 증기', cost: 3, type: 'power', rarity: 'rare', target: 'self', fx: [{ k: 'self', s: 'philo', n: 1 }], up: { cost: 2 }, icon: 'sun', art: '금빛 증기가 왕관 모양으로 피어오르는 작은 도가니' },
  { id: 'meltdown', name: '노심 융해', cost: 3, type: 'attack', rarity: 'rare', target: 'enemy', fx: [{ k: 'dmg', n: 28 }], up: { fx: [{ k: 'dmg', n: 38 }] }, icon: 'core', art: '녹아내리는 금속 구가 하얗게 빛나며 바닥을 뚫는 장면' },
  { id: 'loop_still', name: '순환 증류', cost: 1, type: 'skill', rarity: 'rare', target: 'self', fx: [{ k: 'draw', n: 3 }, { k: 'energy', n: 1 }], exhaust: true, up: { cost: 0 }, icon: 'loop', art: '끝과 끝이 이어진 고리 모양 증류관 속을 끝없이 도는 액체' },
  { id: 'mirror_flask', name: '거울 플라스크', cost: 2, type: 'skill', rarity: 'rare', target: 'self', fx: [{ k: 'block', n: 14 }, { k: 'self', s: 'thorns', n: 3 }], up: { fx: [{ k: 'block', n: 18 }, { k: 'self', s: 'thorns', n: 4 }] }, icon: 'mirror', art: '표면이 거울처럼 매끈한 플라스크에 적의 모습이 비치는 모습' },
  { id: 'elixir', name: '생명의 영약', cost: 1, type: 'skill', rarity: 'rare', target: 'self', fx: [{ k: 'heal', n: 8 }], exhaust: true, up: { fx: [{ k: 'heal', n: 12 }] }, icon: 'heart', art: '분홍빛으로 은은하게 빛나는 하트 모양 약병' },

  // junk added by enemies
  { id: 'sludge', name: '슬러지', cost: -1, type: 'junk', rarity: 'special', target: 'self', fx: [], icon: 'sludge', art: '손에 들러붙어 떨어지지 않는 회색 찌꺼기 덩어리' },
];

// ---------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------

const ENEMIES: EnemyDef[] = [
  {
    id: 'beaker_ooze', name: '비커 점액', tier: 'normal', hp: [27, 32],
    moves: { spit: { name: '침 뱉기', intent: 'attack', fx: [{ k: 'atk', n: 8 }] }, harden: { name: '굳기', intent: 'attackDefend', fx: [{ k: 'block', n: 5 }, { k: 'atk', n: 3 }] } },
    ai: { kind: 'weighted', w: { spit: 55, harden: 45 }, noRepeat: true },
    look: { body: 'blob', hue: 140, eyes: 2 }, art: '깨진 비커에서 흘러나와 눈 두 개가 생긴 초록 점액',
  },
  {
    id: 'ember_moth', name: '불씨 나방', tier: 'normal', hp: [15, 20],
    moves: { flutter: { name: '날갯짓', intent: 'attack', fx: [{ k: 'atk', n: 4, times: 2 }] }, ash: { name: '재 뿌리기', intent: 'attackDebuff', fx: [{ k: 'atk', n: 2 }, { k: 'debuff', s: 'weak', n: 1 }] } },
    ai: { kind: 'weighted', w: { flutter: 60, ash: 40 }, noRepeat: true },
    look: { body: 'moth', hue: 22, eyes: 2 }, art: '날개 끝이 불씨처럼 타오르는 주황색 나방',
  },
  {
    id: 'rust_golem', name: '녹슨 골렘', tier: 'normal', hp: [50, 56],
    moves: { brace: { name: '버티기', intent: 'defend', fx: [{ k: 'block', n: 9 }] }, smash: { name: '내려치기', intent: 'attack', fx: [{ k: 'atk', n: 15 }] }, grind: { name: '갈아내기', intent: 'attackDebuff', fx: [{ k: 'atk', n: 5 }, { k: 'debuff', s: 'vuln', n: 1 }] } },
    ai: { kind: 'cycle', seq: ['brace', 'smash', 'grind'] },
    look: { body: 'gear', hue: 28, eyes: 1 }, art: '톱니바퀴와 녹슨 파이프로 이루어진 둔한 골렘, 가슴에 붉은 눈 하나',
  },
  {
    id: 'glass_spider', name: '유리 거미', tier: 'normal', hp: [28, 34],
    moves: { bite: { name: '물기', intent: 'attack', fx: [{ k: 'atk', n: 5, times: 2 }] }, web: { name: '유리실', intent: 'debuff', fx: [{ k: 'debuff', s: 'weak', n: 2 }] } },
    first: 'web',
    ai: { kind: 'weighted', w: { bite: 70, web: 30 }, noRepeat: true },
    look: { body: 'crystal', hue: 190, eyes: 4 }, art: '투명한 유리 다리 여덟 개와 푸른 눈 네 개를 가진 거미',
  },
  {
    id: 'fume_wisp', name: '증기 정령', tier: 'normal', hp: [22, 27],
    moves: { choke: { name: '질식', intent: 'debuff', fx: [{ k: 'debuff', s: 'corrode', n: 5 }] }, lash: { name: '채찍질', intent: 'attack', fx: [{ k: 'atk', n: 7 }] } },
    ai: { kind: 'cycle', seq: ['choke', 'lash', 'lash'] },
    look: { body: 'wisp', hue: 270, eyes: 2 }, art: '보랏빛 연기가 사람 상반신 모양으로 뭉친 정령',
  },
  {
    id: 'salt_crab', name: '소금 게', tier: 'normal', hp: [38, 43],
    moves: { shell: { name: '껍데기', intent: 'attackDefend', fx: [{ k: 'block', n: 10 }, { k: 'atk', n: 4 }] }, pinch: { name: '집게', intent: 'attack', fx: [{ k: 'atk', n: 11 }] } },
    ai: { kind: 'weighted', w: { shell: 45, pinch: 55 }, noRepeat: true },
    look: { body: 'crab', hue: 40, eyes: 2 }, art: '등껍질이 소금 결정으로 뒤덮인 하얀 게',
  },
  {
    id: 'mercury_snake', name: '수은 뱀', tier: 'normal', hp: [39, 45],
    moves: { coil: { name: '똬리', intent: 'buff', fx: [{ k: 'buff', s: 'str', n: 3 }, { k: 'block', n: 6 }] }, strike: { name: '물어뜯기', intent: 'attack', fx: [{ k: 'atk', n: 9 }] } },
    first: 'coil',
    ai: { kind: 'cycle', seq: ['strike', 'strike', 'coil'] },
    look: { body: 'snake', hue: 210, eyes: 2 }, art: '은빛 액체 금속으로 된 매끈한 뱀, 몸에 방 안이 비침',
  },
  {
    id: 'lab_rat', name: '실험쥐', tier: 'normal', hp: [11, 15],
    moves: { nibble: { name: '갉기', intent: 'attack', fx: [{ k: 'atk', n: 4 }] }, squeak: { name: '찍찍', intent: 'buff', fx: [{ k: 'buff', s: 'str', n: 1 }] } },
    ai: { kind: 'weighted', w: { nibble: 70, squeak: 30 }, noRepeat: true },
    look: { body: 'rat', hue: 330, eyes: 2 }, art: '귀에 번호표를 단 분홍 눈의 작은 흰 쥐',
  },
  {
    id: 'clock_owl', name: '태엽 부엉이', tier: 'normal', hp: [34, 38],
    moves: { peck: { name: '쪼기', intent: 'attack', fx: [{ k: 'atk', n: 10 }] }, jam: { name: '톱니 끼우기', intent: 'curse', fx: [{ k: 'junk', id: 'sludge', n: 2 }] } },
    ai: { kind: 'cycle', seq: ['jam', 'peck', 'peck'] },
    look: { body: 'owl', hue: 48, eyes: 2 }, art: '놋쇠 깃털과 등에 태엽 열쇠가 꽂힌 둥근 부엉이',
  },
  // elites
  {
    id: 'furnace_knight', name: '화로 기사', tier: 'elite', hp: [74, 78],
    moves: { stoke: { name: '불 지피기', intent: 'buff', fx: [{ k: 'buff', s: 'str', n: 2 }, { k: 'block', n: 10 }] }, cleave: { name: '베기', intent: 'attack', fx: [{ k: 'atk', n: 13 }] }, flurry: { name: '연속 베기', intent: 'attack', fx: [{ k: 'atk', n: 5, times: 2 }] } },
    first: 'stoke',
    ai: { kind: 'cycle', seq: ['cleave', 'flurry', 'stoke'] },
    look: { body: 'knight', hue: 12, eyes: 1 }, art: '가슴이 화로처럼 열려 불이 타는 무쇠 갑옷 기사',
  },
  {
    id: 'homunculus', name: '호문쿨루스', tier: 'elite', hp: [58, 62],
    moves: { gaze: { name: '응시', intent: 'debuff', fx: [{ k: 'debuff', s: 'vuln', n: 2 }, { k: 'debuff', s: 'weak', n: 2 }] }, claw: { name: '할퀴기', intent: 'attack', fx: [{ k: 'atk', n: 10 }] }, frenzy: { name: '난타', intent: 'attack', fx: [{ k: 'atk', n: 3, times: 3 }] } },
    first: 'gaze',
    start: { grow: 1 },
    ai: { kind: 'weighted', w: { claw: 50, frenzy: 35, gaze: 15 }, noRepeat: true },
    look: { body: 'flask', hue: 300, eyes: 3 }, art: '커다란 플라스크 속에 떠 있는, 눈이 세 개인 작은 인공 생명체',
  },
  // boss
  {
    id: 'crucible', name: '대도가니', tier: 'boss', hp: [170, 170],
    moves: {
      heat: { name: '가열', intent: 'buff', fx: [{ k: 'buff', s: 'str', n: 2 }, { k: 'block', n: 14 }] },
      pour: { name: '쇳물 붓기', intent: 'attack', fx: [{ k: 'atk', n: 8, times: 2 }] },
      slag: { name: '찌꺼기', intent: 'attackDebuff', fx: [{ k: 'atk', n: 7 }, { k: 'junk', id: 'sludge', n: 2 }] },
      slam: { name: '내리찍기', intent: 'attack', fx: [{ k: 'atk', n: 20 }] },
      boil: { name: '끓어오름', intent: 'buff', fx: [{ k: 'buff', s: 'str', n: 3 }, { k: 'heal', n: 10 }] },
    },
    first: 'heat',
    ai: { kind: 'cycle', seq: ['pour', 'slag', 'slam', 'heat'] },
    phase2: { below: 0.5, enter: 'boil', ai: { kind: 'cycle', seq: ['slam', 'pour', 'slag'] } },
    look: { body: 'crucible', hue: 18, eyes: 2 }, art: '다리 네 개로 걷는 거대한 무쇠 도가니, 가장자리로 쇳물이 넘쳐흐름',
  },
];

const ENCOUNTERS: EncounterDef[] = [
  { id: 'e_ooze', pool: 'easy', enemies: ['beaker_ooze'] },
  { id: 'e_moths', pool: 'easy', enemies: ['ember_moth', 'ember_moth'] },
  { id: 'e_rats', pool: 'easy', enemies: ['lab_rat', 'lab_rat', 'lab_rat'] },
  { id: 'e_wisp', pool: 'easy', enemies: ['fume_wisp'] },
  { id: 'e_spider', pool: 'easy', enemies: ['glass_spider'] },
  { id: 'h_golem', pool: 'hard', enemies: ['rust_golem'] },
  { id: 'h_crab_wisp', pool: 'hard', enemies: ['salt_crab', 'fume_wisp'] },
  { id: 'h_snake', pool: 'hard', enemies: ['mercury_snake'] },
  { id: 'h_owl_moth', pool: 'hard', enemies: ['clock_owl', 'ember_moth'] },
  { id: 'h_spider_ooze', pool: 'hard', enemies: ['glass_spider', 'beaker_ooze'] },
  { id: 'h_crab', pool: 'hard', enemies: ['salt_crab', 'lab_rat'] },
  { id: 'x_knight', pool: 'elite', enemies: ['furnace_knight'] },
  { id: 'x_homun', pool: 'elite', enemies: ['homunculus'] },
  { id: 'b_crucible', pool: 'boss', enemies: ['crucible'] },
];

const RELICS: RelicDef[] = [
  { id: 'notebook', name: '실험 노트', text: '전투가 끝나면 HP를 3 회복합니다.', rarity: 'start', hook: { k: 'healAfterCombat', n: 3 }, icon: 'book', art: '얼룩진 가죽 표지에 공식이 빼곡한 낡은 노트' },
  { id: 'burner', name: '휴대용 버너', text: '전투 시작 시 모든 적에게 부식 2.', rarity: 'common', hook: { k: 'combatStartCorrodeAll', n: 2 }, icon: 'flame', art: '손바닥만 한 놋쇠 버너와 파란 불꽃' },
  { id: 'lens', name: '확대경', text: '첫 턴에 카드를 2장 더 뽑습니다.', rarity: 'common', hook: { k: 'firstTurnDraw', n: 2 }, icon: 'lens', art: '손잡이가 뼈로 된 둥근 확대경' },
  { id: 'cork', name: '코르크 마개', text: '전투 시작 시 방어막 8.', rarity: 'common', hook: { k: 'combatStartBlock', n: 8 }, icon: 'cork', art: '두툼한 코르크 마개에 감긴 붉은 실' },
  { id: 'whetstone', name: '숫돌', text: '전투 시작 시 출력 1.', rarity: 'common', hook: { k: 'combatStartStr', n: 1 }, icon: 'stone', art: '물에 젖어 반짝이는 회색 숫돌' },
  { id: 'ink_vial', name: '잉크병', text: '얻을 때 최대 HP +10.', rarity: 'common', hook: { k: 'maxHp', n: 10 }, icon: 'vial', art: '검붉은 잉크가 반쯤 찬 사각 유리병' },
  { id: 'gold_leaf', name: '금박', text: '전투 보상 골드 +50%.', rarity: 'common', hook: { k: 'goldPct', pct: 50 }, icon: 'coin', art: '얇게 편 금박 한 장이 접혀 있는 모습' },
  { id: 'scale', name: '황동 저울', text: '매 턴 처음 내는 공격 카드의 피해 +4.', rarity: 'common', hook: { k: 'firstAttackBonus', n: 4 }, icon: 'scale', art: '접시 두 개가 달린 작은 황동 저울' },
  { id: 'tongs', name: '집게', text: '한 턴에 3번째 카드를 낼 때마다 에너지 1.', rarity: 'rare', hook: { k: 'everyNthCardEnergy', nth: 3, n: 1 }, icon: 'tongs', art: '끝이 휘어진 길쭉한 쇠 집게' },
  { id: 'ember_core', name: '불씨 핵', text: '공격 카드를 낼 때마다 무작위 적에게 1 피해.', rarity: 'rare', hook: { k: 'attackPing', n: 1 }, icon: 'core', art: '유리구 속에서 꺼지지 않는 작은 불씨' },
  { id: 'shard', name: '균열 조각', text: '전투 시작 시 모든 적에게 균열 1.', rarity: 'common', hook: { k: 'combatStartVulnAll', n: 1 }, icon: 'shard', art: '번개 모양으로 금이 간 검은 유리 조각' },
  { id: 'hourglass', name: '모래시계', text: '3턴마다 에너지 +2.', rarity: 'rare', hook: { k: 'everyNthTurnEnergy', nth: 3, n: 2 }, icon: 'hourglass', art: '모래 대신 은빛 수은이 흐르는 모래시계' },
  { id: 'flask_rack', name: '플라스크 거치대', text: '최대 에너지 +1. 휴식에서 회복할 수 없습니다.', rarity: 'boss', hook: { k: 'maxEnergy', n: 1, noRestHeal: true }, icon: 'rack', art: '플라스크 여섯 개가 꽂힌 나무 거치대' },
];

export const BASE_PARAMS: Params = {
  startHp: 64,
  startGold: 90,
  energy: 3,
  handSize: 5,
  starterDeck: [], // filled from the player definition
  startRelic: 'notebook',
  restHealPct: 30,
  removeCost: 70,
  playerName: '견습 연금술사',
  playerHue: 190,
  extraRelics: [],
  floors: 13,
};

// ---------------------------------------------------------------------------
// Patches: small numeric edits applied on a copy of the base content.
// path examples: ['cards','philosopher','cost'], ['enemies','crucible','moves','slam','fx',0,'n']
// ---------------------------------------------------------------------------

export interface PatchEdit {
  path: (string | number)[];
  value: number;
}

export type Patch = PatchEdit[];

function index<T extends { id: string }>(items: T[]) {
  const out: Record<string, T> = {};
  for (const it of items) out[it.id] = it;
  return out;
}

const PLAYER: PlayerDef = {
  name: BASE_PARAMS.playerName,
  hp: BASE_PARAMS.startHp,
  energy: BASE_PARAMS.energy,
  handSize: BASE_PARAMS.handSize,
  gold: BASE_PARAMS.startGold,
  relic: BASE_PARAMS.startRelic,
  restHealPct: BASE_PARAMS.restHealPct,
  hue: BASE_PARAMS.playerHue,
  deck: [
    { id: 'acid_shot', n: 5 },
    { id: 'glass_ward', n: 4 },
    { id: 'catalyst_jab', n: 1 },
  ],
};

export function defaultPlayer(): PlayerDef {
  return JSON.parse(JSON.stringify(PLAYER));
}

/** a copy of a custom set without uploaded pictures (simulation workers do not need them) */
export function stripArt(set: CustomSet): CustomSet {
  const out: CustomSet = { ...set };
  if (set.player?.images) out.player = { ...set.player, images: undefined };
  if (set.cards?.some((c) => c.fxArt)) out.cards = set.cards.map((c) => (c.fxArt ? { ...c, fxArt: undefined } : c));
  if (set.enemies?.some((e) => e.images || Object.values(e.moves).some((m) => m.fxArt)))
    out.enemies = set.enemies.map((e) => ({ ...e, images: undefined, moves: Object.fromEntries(Object.entries(e.moves).map(([k, m]) => [k, m.fxArt ? { ...m, fxArt: undefined } : m])) }));
  return out;
}

function checkArt(v: unknown, label: string, errs: string[]) {
  if (!v) return;
  const a = v as { src?: string; frames?: number; fps?: number };
  const src = typeof v === 'string' ? v : a.src ?? '';
  if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(src) || src.length > 2_000_000) errs.push(`${label}: 그림이 올바르지 않거나 너무 큽니다`);
  if (typeof v !== 'string' && !((a.frames ?? 0) >= 1 && (a.frames ?? 0) <= 64 && (a.fps ?? 0) >= 1 && (a.fps ?? 0) <= 60)) errs.push(`${label}: 스프라이트의 프레임 수(1~64)나 fps(1~60)가 올바르지 않습니다`);
}

/** relics a player may start with */
export function relicList() {
  return RELICS.map((r) => ({ id: r.id, name: r.name, text: r.text }));
}

/** problems in a player definition, given the card list it will be used with */
export function validatePlayer(p: PlayerDef, cards: CardDef[]): string[] {
  const errs: string[] = [];
  if (!p.name.trim()) errs.push('플레이어: 이름이 비어 있습니다');
  if (!(p.hp >= 1 && p.hp <= 999)) errs.push('플레이어: HP는 1~999입니다');
  if (!(p.energy >= 1 && p.energy <= 10)) errs.push('플레이어: 에너지는 1~10입니다');
  if (!(p.handSize >= 1 && p.handSize <= 10)) errs.push('플레이어: 뽑는 카드 수는 1~10입니다');
  if (!(p.gold >= 0 && p.gold <= 9999)) errs.push('플레이어: 시작 골드는 0~9999입니다');
  if (!(p.restHealPct >= 0 && p.restHealPct <= 100)) errs.push('플레이어: 휴식 회복은 0~100%입니다');
  if (p.relic && !RELICS.some((r) => r.id === p.relic)) errs.push(`플레이어: 없는 유물(${p.relic})입니다`);
  const ids = new Set(cards.map((c) => c.id));
  for (const d of p.deck) if (!ids.has(d.id)) errs.push(`플레이어: 시작 덱의 카드(${d.id})가 카드 목록에 없습니다 — 그 카드를 함께 가져오거나 시작 덱에서 뺍니다`);
  for (const [k, v] of Object.entries(p.images ?? {})) checkArt(v, `플레이어 ${k}`, errs);
  const total = p.deck.reduce((n, d) => n + (ids.has(d.id) ? d.n : 0), 0);
  if (total < 5) errs.push(`플레이어: 시작 덱이 ${total}장입니다. 최소 5장이 필요합니다`);
  return errs;
}

/** a fresh copy of the built-in card list (the card editor starts from this) */
export function defaultCards(): CardDef[] {
  return JSON.parse(JSON.stringify(CARDS));
}

/** cards that enemies add to your deck; the editor keeps them */
export const LOCKED_CARDS = new Set(CARDS.filter((c) => c.rarity === 'special').map((c) => c.id));

/** problems that would make a card list unplayable (empty list = fine) */
export function validateCards(cards: CardDef[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const c of cards) {
    if (!/^[a-z0-9_]{1,40}$/.test(c.id)) errs.push(`${c.name || c.id}: id는 영문 소문자·숫자·_만 씁니다`);
    if (ids.has(c.id)) errs.push(`${c.name}: 같은 id가 두 번 있습니다 (${c.id})`);
    ids.add(c.id);
    if (!c.name.trim()) errs.push(`${c.id}: 이름이 비어 있습니다`);
    if (c.type !== 'junk' && (c.cost < 0 || c.cost > 9)) errs.push(`${c.name}: 비용은 0~9입니다`);
    if (c.type !== 'junk' && c.fx.length === 0) errs.push(`${c.name}: 효과가 하나도 없습니다`);
    const needsTarget = [...c.fx, ...(c.up?.fx ?? [])].some((f) => f.k === 'dmg' || f.k === 'apply' || f.k === 'dmgPer' || f.k === 'dmgBlock' || f.k === 'double');
    checkArt(c.fxArt, `${c.name} 이펙트`, errs);
    if (needsTarget && c.target === 'self') errs.push(`${c.name}: 피해·상태 걸기 효과가 있으면 대상이 '적 하나'나 '모든 적'이어야 합니다`);
  }
  const pool = cards.filter((c) => c.rarity === 'common' || c.rarity === 'uncommon' || c.rarity === 'rare');
  for (const r of ['common', 'uncommon', 'rare'] as const) if (!pool.some((c) => c.rarity === r)) errs.push(`보상에 나올 ${r === 'common' ? '일반' : r === 'uncommon' ? '고급' : '희귀'} 카드가 하나도 없습니다`);
  return errs;
}

export function defaultEnemies(): EnemyDef[] {
  return JSON.parse(JSON.stringify(ENEMIES));
}

export function defaultEncounters(): EncounterDef[] {
  return JSON.parse(JSON.stringify(ENCOUNTERS));
}

/** problems in an enemy/encounter list (empty list = fine) */
export function validateEnemies(enemies: EnemyDef[], encounters: EncounterDef[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const e of enemies) {
    if (!/^[a-z0-9_]{1,40}$/.test(e.id)) errs.push(`${e.name || e.id}: id는 영문 소문자·숫자·_만 씁니다`);
    if (ids.has(e.id)) errs.push(`${e.name}: 같은 id가 두 번 있습니다 (${e.id})`);
    ids.add(e.id);
    if (!e.name.trim()) errs.push(`${e.id}: 이름이 비어 있습니다`);
    if (!(e.hp[0] >= 1 && e.hp[1] >= e.hp[0] && e.hp[1] <= 9999)) errs.push(`${e.name}: HP 범위가 올바르지 않습니다 (1 이상, 최소 ≤ 최대)`);
    const moves = Object.keys(e.moves);
    if (!moves.length) errs.push(`${e.name}: 행동이 하나도 없습니다`);
    const aiMoves = (ai: EnemyDef['ai']) => (ai.kind === 'cycle' ? ai.seq : Object.keys(ai.w));
    for (const m of [...aiMoves(e.ai), ...(e.phase2 ? aiMoves(e.phase2.ai) : []), ...(e.first ? [e.first] : [])])
      if (!e.moves[m]) errs.push(`${e.name}: 없는 행동(${m})을 씁니다`);
    for (const [k, v] of Object.entries(e.images ?? {})) checkArt(v, `${e.name} ${k}`, errs);
    for (const m of Object.values(e.moves)) checkArt(m.fxArt, `${e.name} ${m.name} 이펙트`, errs);
    if (e.ai.kind === 'cycle' && !e.ai.seq.length) errs.push(`${e.name}: 행동 순서가 비어 있습니다`);
    if (e.ai.kind === 'weighted' && !Object.values(e.ai.w).some((w) => w > 0)) errs.push(`${e.name}: 행동 확률이 모두 0입니다`);
  }
  for (const enc of encounters) {
    if (!enc.enemies.length) errs.push(`조우 ${enc.id}: 적이 없습니다`);
    if (enc.enemies.length > 3) errs.push(`조우 ${enc.id}: 적은 3마리까지입니다`);
    for (const id of enc.enemies) if (!ids.has(id)) errs.push(`조우 ${enc.id}: 없는 적(${id})이 들어 있습니다`);
  }
  for (const pool of ['easy', 'hard', 'elite', 'boss'] as const)
    if (!encounters.some((x) => x.pool === pool)) errs.push(`${{ easy: '초반 전투', hard: '후반 전투', elite: '엘리트', boss: '보스' }[pool]} 조우가 하나도 없습니다`);
  return errs;
}

export function buildContent(patch: Patch = [], set: CustomSet = {}): Content {
  const list = (set.cards ?? CARDS).slice();
  for (const c of CARDS) if (LOCKED_CARDS.has(c.id) && !list.some((x) => x.id === c.id)) list.push(c);
  const enemyList = set.enemies ?? ENEMIES;
  const encounters = set.encounters ?? ENCOUNTERS;
  const raw = JSON.parse(JSON.stringify({ cards: index(list), enemies: index(enemyList), relics: index(RELICS), params: BASE_PARAMS, encounters }));
  const player = set.player ?? PLAYER;
  Object.assign(raw.params, {
    startHp: player.hp,
    energy: player.energy,
    handSize: player.handSize,
    startGold: player.gold,
    startRelic: player.relic,
    restHealPct: player.restHealPct,
    playerName: player.name,
    playerHue: player.hue,
    starterDeck: player.deck.filter((d) => raw.cards[d.id]).flatMap((d) => Array.from({ length: d.n }, () => d.id)),
    extraRelics: (player.extraRelics ?? []).filter((id) => raw.relics[id]),
  });
  // every card has a weight so patches can change it
  for (const c of Object.values(raw.cards as Record<string, CardDef>)) if (c.weight === undefined) c.weight = 1;
  for (const edit of patch) {
    let obj = raw as Record<string | number, unknown>;
    for (let i = 0; i < edit.path.length - 1; i++) {
      const next = obj[edit.path[i]];
      if (next === undefined || next === null || typeof next !== 'object') throw new Error(`bad patch path ${edit.path.join('.')}`);
      obj = next as Record<string | number, unknown>;
    }
    const last = edit.path[edit.path.length - 1];
    if (typeof obj[last] !== 'number') throw new Error(`patch target is not a number: ${edit.path.join('.')}`);
    obj[last] = edit.value;
  }
  const cards = raw.cards as Record<string, CardDef>;
  const cardIds = list.map((c) => c.id);
  const rewardPool = { common: [] as string[], uncommon: [] as string[], rare: [] as string[] };
  for (const id of cardIds) {
    const r = cards[id].rarity;
    if (r === 'common' || r === 'uncommon' || r === 'rare') rewardPool[r].push(id);
  }
  return {
    cards,
    enemies: raw.enemies,
    relics: raw.relics,
    encounters: raw.encounters,
    params: raw.params,
    cardIds,
    enemyIds: enemyList.map((e) => e.id),
    rewardPool,
  };
}

export function getPatchValue(content: Content, path: (string | number)[]): number {
  let obj: unknown = content;
  for (const p of path) obj = (obj as Record<string | number, unknown>)[p];
  return obj as number;
}
