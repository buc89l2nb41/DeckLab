import type { Rng } from './rng';

export type StatusId =
  | 'str' // 출력: attack damage +n
  | 'dex' // 결정: block from cards +n
  | 'weak' // 둔화: deals 25% less attack damage (turns)
  | 'vuln' // 균열: takes 50% more attack damage (turns)
  | 'corrode' // 부식: loses n HP at the start of its turn, then n-1
  | 'thorns' // 가시: attackers take n damage per hit
  | 'reflux' // 순환 방벽: gain n block at the start of each turn
  | 'catalyst' // 촉매: whenever you apply 부식, apply n more
  | 'philo' // 현자의 증기: +n energy each turn
  | 'grow'; // 증식: gains n 출력 at the end of its turn

export type Statuses = Partial<Record<StatusId, number>>;

export type CardType = 'attack' | 'skill' | 'power' | 'junk';
export type Rarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'special';
export type Target = 'enemy' | 'all' | 'self';

export type Effect =
  | { k: 'dmg'; n: number; times?: number }
  | { k: 'block'; n: number }
  | { k: 'draw'; n: number }
  | { k: 'energy'; n: number }
  | { k: 'apply'; s: StatusId; n: number } // to the target (or all enemies for target 'all')
  | { k: 'self'; s: StatusId; n: number }
  | { k: 'heal'; n: number }
  | { k: 'loseHp'; n: number }
  | { k: 'dmgPer'; s: StatusId; per: number } // damage = target status * per
  | { k: 'dmgBlock'; pct: number } // damage = player block * pct / 100
  | { k: 'double'; s: StatusId }; // double target status

export interface CardDef {
  id: string;
  name: string;
  cost: number; // -1 = unplayable
  type: CardType;
  rarity: Rarity;
  target: Target;
  fx: Effect[];
  exhaust?: boolean;
  up?: { cost?: number; fx?: Effect[]; exhaust?: boolean };
  /** optional effect picture/sprite played on the target when the card is played (UI only) */
  fxArt?: PoseArt;
  /** how often it appears in rewards and shops compared with cards of the same rarity (default 1) */
  weight?: number;
  icon: string;
  art: string; // picture description (Korean)
}

export type IntentKind = 'attack' | 'defend' | 'buff' | 'debuff' | 'attackDefend' | 'attackDebuff' | 'curse';

export type EnemyEffect =
  | { k: 'atk'; n: number; times?: number }
  | { k: 'block'; n: number }
  | { k: 'blockAll'; n: number }
  | { k: 'buff'; s: StatusId; n: number }
  | { k: 'debuff'; s: StatusId; n: number }
  | { k: 'junk'; id: string; n: number }
  | { k: 'heal'; n: number };

export interface MoveDef {
  name: string;
  intent: IntentKind;
  fx: EnemyEffect[];
  /** optional effect picture/sprite for this move (UI only) */
  fxArt?: PoseArt;
}

export type EnemyAi =
  | { kind: 'cycle'; seq: string[] }
  | { kind: 'weighted'; w: Record<string, number>; noRepeat?: boolean };

export interface EnemyLook {
  body: 'blob' | 'wisp' | 'flask' | 'gear' | 'crystal' | 'moth' | 'crab' | 'snake' | 'rat' | 'owl' | 'knight' | 'crucible';
  hue: number;
  eyes: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  tier: 'normal' | 'elite' | 'boss';
  hp: [number, number];
  moves: Record<string, MoveDef>;
  first?: string;
  ai: EnemyAi;
  phase2?: { below: number; ai: EnemyAi; enter?: string };
  start?: Statuses;
  look: EnemyLook;
  art: string;
  /** optional uploaded pictures or sprite sheets (UI only) */
  images?: { idle?: PoseArt; attack?: PoseArt; hit?: PoseArt };
}

export interface EncounterDef {
  id: string;
  pool: 'easy' | 'hard' | 'elite' | 'boss';
  enemies: string[];
}

export type RelicHook =
  | { k: 'combatStartCorrodeAll'; n: number }
  | { k: 'combatStartVulnAll'; n: number }
  | { k: 'combatStartBlock'; n: number }
  | { k: 'combatStartStr'; n: number }
  | { k: 'firstTurnDraw'; n: number }
  | { k: 'healAfterCombat'; n: number }
  | { k: 'maxEnergy'; n: number; noRestHeal?: boolean }
  | { k: 'everyNthCardEnergy'; nth: number; n: number }
  | { k: 'maxHp'; n: number }
  | { k: 'goldPct'; pct: number }
  | { k: 'attackPing'; n: number }
  | { k: 'everyNthTurnEnergy'; nth: number; n: number }
  | { k: 'firstAttackBonus'; n: number };

export interface RelicDef {
  id: string;
  name: string;
  text: string;
  rarity: 'start' | 'common' | 'rare' | 'boss';
  hook: RelicHook;
  icon: string;
  art: string;
}

export interface Params {
  startHp: number;
  startGold: number;
  energy: number;
  handSize: number;
  starterDeck: string[];
  startRelic: string;
  restHealPct: number;
  removeCost: number;
  playerName: string;
  playerHue: number;
  extraRelics: string[];
  floors: number; // columns including boss
}

/** an uploaded picture: one image, or a sprite sheet of `frames` frames side by side */
export interface PoseArt {
  src: string; // data URL
  frames: number;
  fps: number;
  fw: number; // frame width / height in px (for the aspect ratio)
  fh: number;
}

/** the playable character: stats and starting deck */
export interface PlayerDef {
  name: string;
  hp: number;
  energy: number;
  handSize: number;
  gold: number;
  relic: string;
  restHealPct: number;
  hue: number; // cloak colour
  /** optional uploaded pictures or sprite sheets; the engine ignores them */
  images?: { idle?: PoseArt | string; attack?: PoseArt | string; hit?: PoseArt | string };
  deck: { id: string; n: number }[];
  /** relics given at the start on top of `relic` (used by experiments) */
  extraRelics?: string[];
}

/** user-edited content from the editor; missing parts use the built-in lists */
export interface CustomSet {
  player?: PlayerDef;
  cards?: CardDef[];
  enemies?: EnemyDef[];
  encounters?: EncounterDef[];
}

export interface Content {
  cards: Record<string, CardDef>;
  enemies: Record<string, EnemyDef>;
  encounters: EncounterDef[];
  relics: Record<string, RelicDef>;
  params: Params;
  cardIds: string[]; // stable order for stats
  enemyIds: string[];
  rewardPool: Record<'common' | 'uncommon' | 'rare', string[]>;
}

export interface CardInst {
  id: string;
  up: boolean;
}

export interface Fighter {
  hp: number;
  maxHp: number;
  block: number;
  st: Statuses;
}

export interface EnemyState extends Fighter {
  def: string;
  intent: string; // move id
  last: string;
  cycleIdx: number;
  phase2: boolean;
  dmgDealt: number;
}

export interface CombatState {
  enemies: EnemyState[];
  player: Fighter;
  energy: number;
  turn: number;
  hand: CardInst[];
  draw: CardInst[];
  discard: CardInst[];
  exhaust: CardInst[];
  cardsThisTurn: number;
  attacksThisTurn: number;
  over: 'won' | 'lost' | null;
  encounter: string;
  rng: Rng; // shuffle stream
  ai: Rng; // enemy AI stream
  log: string[] | null;
  /** what happened, in order, for the UI to animate (null in simulations) */
  events: CombatEvent[] | null;
}

export type CombatEvent =
  | { k: 'card'; id: string; target: number; all: boolean }
  | { k: 'enemy'; i: number; move: string };

export type NodeType = 'fight' | 'elite' | 'rest' | 'shop' | 'treasure' | 'boss';

export interface MapNode {
  id: number;
  col: number;
  row: number;
  type: NodeType;
  next: number[];
}

export interface MapData {
  nodes: MapNode[];
  rows: number;
  cols: number;
}

export interface ShopItem {
  kind: 'card' | 'relic';
  id: string;
  price: number;
  sold: boolean;
}

export type Phase = 'map' | 'combat' | 'reward' | 'rest' | 'shop' | 'treasure' | 'won' | 'lost';

export interface RunState {
  seed: number;
  content: Content;
  phase: Phase;
  hp: number;
  maxHp: number;
  gold: number;
  deck: CardInst[];
  relics: string[];
  map: MapData;
  node: number; // -1 before the first step
  floor: number; // column index of the current node (0-based), -1 at start
  combat: CombatState | null;
  reward: { cards: string[]; gold: number; relic: string | null } | null;
  shop: { items: ShopItem[]; removeUsed: boolean } | null;
  treasure: string | null;
  removeCost: number;
  rngMap: Rng;
  rngReward: Rng;
  rngShuffle: Rng;
  rngAi: Rng;
  rngMisc: Rng;
  turns: number; // total combat turns
  fights: { enemies: string[]; dmg: number[]; floor: number; type: NodeType }[];
  killer: string | null;
  /** node ids visited, in order */
  path: number[];
  lastEnc: string;
  offered: string[];
  picked: string[];
  bought: string[];
  log: string[] | null;
}

export type Action =
  | { t: 'travel'; node: number }
  | { t: 'play'; hand: number; target: number }
  | { t: 'end' }
  | { t: 'pick'; i: number }
  | { t: 'skip' }
  | { t: 'heal' }
  | { t: 'upgrade'; deck: number }
  | { t: 'buy'; i: number }
  | { t: 'remove'; deck: number }
  | { t: 'leave' };
