// Rules-engine tests: card effects, turn order, relics, determinism.
import { attackDamage, endTurn, playCard, startCombat } from '../../src/engine/combat';
import { buildContent } from '../../src/engine/content';
import { act, newRun } from '../../src/engine/run';
import type { CombatState, RunState } from '../../src/engine/types';
import { emptyAgg, mergeAgg, playRun, simulate } from '../../src/sim/sim';

export interface TestResult {
  group: string;
  name: string;
  pass: boolean;
  detail: string;
}

const results: TestResult[] = [];
let group = '';

function check(name: string, cond: boolean, detail = '') {
  results.push({ group, name, pass: cond, detail });
}

function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  check(name, g === w, g === w ? `= ${g}` : `got ${g}, want ${w}`);
}

const content = buildContent();

/** a run in combat with one enemy, a chosen hand and an empty draw pile */
function setup(enc = 'e_ooze', hand: string[] = [], relics: string[] = []): { run: RunState; c: CombatState } {
  const run = newRun(1, content);
  run.relics = relics.slice();
  run.deck = hand.map((id) => ({ id, up: false }));
  const c = startCombat(run, enc);
  c.hand = hand.map((id) => ({ id, up: false }));
  c.draw = [];
  c.discard = [];
  c.energy = 3;
  for (const e of c.enemies) {
    e.hp = e.maxHp = 100;
    e.block = 0;
    e.st = {};
  }
  c.player.block = 0;
  run.combat = c;
  run.phase = 'combat';
  return { run, c };
}

export function runTests() {
  // -------------------------------------------------------------------------
  group = '카드 효과';
  {
    const { run, c } = setup('e_ooze', ['acid_shot']);
    playCard(run, c, 0, 0);
    eq('산성탄: 6 피해', 100 - c.enemies[0].hp, 6);
    eq('산성탄: 에너지 1 사용', c.energy, 2);
    eq('산성탄: 버린 카드로 이동', c.discard.map((d) => d.id), ['acid_shot']);
  }
  {
    const { run, c } = setup('e_ooze', ['catalyst_jab', 'acid_shot']);
    playCard(run, c, 0, 0);
    eq('촉매 주입: 5 피해 + 균열 2', [100 - c.enemies[0].hp, c.enemies[0].st.vuln], [5, 2]);
    playCard(run, c, 0, 0);
    eq('균열 상태에서 산성탄 6 → 9 피해 (50% 증가, 내림)', 100 - 5 - c.enemies[0].hp, 9);
  }
  {
    const { run, c } = setup('e_ooze', ['glass_ward']);
    playCard(run, c, 0, -1);
    eq('유리막: 방어막 5', c.player.block, 5);
  }
  {
    const { run, c } = setup('e_ooze', ['concentrate', 'acid_shot']);
    playCard(run, c, 0, -1);
    eq('농축: 출력 2, 능력 카드는 버린 더미로 가지 않음', [c.player.st.str, c.discard.length], [2, 0]);
    playCard(run, c, 0, 0);
    eq('출력 2 상태에서 산성탄 8 피해', 100 - c.enemies[0].hp, 8);
  }
  {
    const { run, c } = setup('e_ooze', ['crystal_form', 'glass_ward']);
    playCard(run, c, 0, -1);
    playCard(run, c, 0, -1);
    eq('결정 2 상태에서 유리막 방어막 7', c.player.block, 7);
  }
  {
    const { run, c } = setup('e_rats', ['flash_burn']);
    playCard(run, c, 0, -1);
    eq('섬광 연소: 모든 적에게 4 피해', c.enemies.map((e) => 100 - e.hp), [4, 4, 4]);
  }
  {
    const { run, c } = setup('e_ooze', ['double_drip']);
    c.enemies[0].block = 4;
    playCard(run, c, 0, 0);
    eq('이중 적하 3×2: 방어막 4가 먼저 깎이고 HP 2 감소', [c.enemies[0].block, 100 - c.enemies[0].hp], [0, 2]);
  }
  {
    const { run, c } = setup('e_ooze', ['corrode_mist', 'titrate', 'chain_reaction']);
    playCard(run, c, 0, 0);
    eq('부식 안개: 부식 5', c.enemies[0].st.corrode, 5);
    playCard(run, c, 0, 0);
    eq('적정: 부식 두 배(10), 소멸', [c.enemies[0].st.corrode, c.exhaust.map((d) => d.id)], [10, ['titrate']]);
    playCard(run, c, 0, 0);
    eq('연쇄 반응: 3 + 부식 10×2 = 23 피해', 100 - c.enemies[0].hp, 23);
  }
  {
    const { run, c } = setup('e_ooze', ['catalyst_core', 'pipette']);
    playCard(run, c, 0, -1);
    playCard(run, c, 0, 0);
    eq('촉매 핵: 피펫 찌르기 부식 3 → 4', c.enemies[0].st.corrode, 4);
  }
  {
    const { run, c } = setup('e_ooze', ['salt_wall', 'salt_wall', 'shatter']);
    playCard(run, c, 0, -1);
    playCard(run, c, 0, -1);
    c.energy = 1;
    playCard(run, c, 0, 0);
    eq('산산조각: 방어막 14만큼 피해', 100 - c.enemies[0].hp, 14);
  }
  {
    const { run, c } = setup('e_ooze', ['overclock', 'distill', 'acid_shot', 'acid_shot']);
    c.draw = [{ id: 'acid_shot', up: false }, { id: 'glass_ward', up: false }];
    c.hand = [{ id: 'overclock', up: false }, { id: 'distill', up: false }];
    playCard(run, c, 0, -1);
    eq('과부하: 에너지 +2, HP 3 잃음, 소멸', [c.energy, c.player.maxHp - c.player.hp, c.exhaust.length], [5, 3, 1]);
    playCard(run, c, 0, -1);
    eq('증류: 방어막 3 + 2장 뽑기', [c.player.block, c.hand.length], [3, 2]);
  }
  {
    const { run, c } = setup('e_ooze', ['meltdown']);
    c.energy = 2;
    eq('에너지가 모자라면 낼 수 없음 (3 비용, 에너지 2)', playCard(run, c, 0, 0), false);
    eq('못 낸 카드는 손에 남음', c.hand.length, 1);
  }
  {
    const { run, c } = setup('e_ooze', ['acid_shot']);
    c.hand = [{ id: 'acid_shot', up: true }];
    playCard(run, c, 0, 0);
    eq('강화된 산성탄+: 9 피해', 100 - c.enemies[0].hp, 9);
  }
  {
    const p = { hp: 10, maxHp: 10, block: 0, st: { str: 2, weak: 1 } };
    const e = { hp: 10, maxHp: 10, block: 0, st: { vuln: 1 } };
    eq('피해 공식: (6+2)×0.75=6 → ×1.5=9', attackDamage(6, p, e), 9);
  }

  // -------------------------------------------------------------------------
  group = '턴 순서';
  {
    const { run, c } = setup('e_ooze', []);
    const deck = Array.from({ length: 12 }, () => ({ id: 'acid_shot', up: false }));
    c.draw = deck.slice();
    c.hand = [];
    c.enemies[0].intent = 'spit';
    c.player.block = 3;
    const hpBefore = c.player.hp;
    endTurn(run, c);
    eq('적 행동: 침 뱉기 8 피해 중 방어막 3이 막고 5 피해', hpBefore - c.player.hp, 5);
    eq('새 턴: 2턴, 에너지 3, 5장 뽑기, 내 방어막 초기화', [c.turn, c.energy, c.hand.length, c.player.block], [2, 3, 5, 0]);
    check('다음 의도를 새로 고름', c.enemies[0].intent === 'spit' || c.enemies[0].intent === 'harden', c.enemies[0].intent);
  }
  {
    const { run, c } = setup('e_ooze', []);
    c.enemies[0].intent = 'harden';
    c.enemies[0].block = 7;
    c.hand = [{ id: 'acid_shot', up: false }];
    c.draw = Array.from({ length: 5 }, () => ({ id: 'glass_ward', up: false }));
    endTurn(run, c);
    eq('적의 방어막은 적 턴 시작에 사라지고 새로 5를 얻음', c.enemies[0].block, 5);
    eq('턴 종료 시 손패는 버린 더미로', c.discard.some((d) => d.id === 'acid_shot'), true);
  }
  {
    const { run, c } = setup('e_ooze', []);
    c.enemies[0].st.corrode = 3;
    c.enemies[0].intent = 'harden';
    endTurn(run, c);
    eq('부식: 적 턴 시작에 3 피해 후 2로 줄어듦', [100 - c.enemies[0].hp, c.enemies[0].st.corrode], [3, 2]);
  }
  {
    const { run, c } = setup('e_ooze', []);
    c.player.st.weak = 1;
    c.enemies[0].st.vuln = 2;
    c.enemies[0].intent = 'harden';
    endTurn(run, c);
    eq('지속 상태: 내 둔화 1 → 사라짐, 적 균열 2 → 1', [c.player.st.weak ?? 0, c.enemies[0].st.vuln], [0, 1]);
  }
  {
    const { run, c } = setup('e_ooze', []);
    c.hand = [];
    c.draw = [{ id: 'glass_ward', up: false }];
    c.discard = Array.from({ length: 6 }, () => ({ id: 'acid_shot', up: false }));
    c.enemies[0].intent = 'harden';
    endTurn(run, c);
    eq('뽑을 카드가 모자라면 버린 더미를 섞어 채움', [c.hand.length, c.draw.length + c.hand.length + c.discard.length], [5, 7]);
  }
  {
    const { run, c } = setup('e_ooze', []);
    c.enemies[0].hp = 3;
    c.enemies[0].st.corrode = 5;
    c.enemies[0].intent = 'spit';
    const hp = c.player.hp;
    endTurn(run, c);
    eq('부식으로 적이 쓰러지면 행동하지 않고 전투 승리', [c.over, c.player.hp], ['won', hp]);
  }
  {
    const { run, c } = setup('b_crucible', []);
    c.enemies[0].hp = 80;
    c.enemies[0].maxHp = 170;
    c.enemies[0].intent = 'heat';
    endTurn(run, c);
    eq('보스: HP 50% 이하가 되면 다음 의도는 끓어오름', c.enemies[0].intent, 'boil');
  }
  {
    const { run, c } = setup('e_ooze', ['mirror_flask']);
    c.energy = 2;
    playCard(run, c, 0, -1);
    c.enemies[0].intent = 'spit';
    endTurn(run, c);
    eq('가시 3: 공격한 적이 3 피해를 받음', 100 - c.enemies[0].hp, 3);
  }

  // -------------------------------------------------------------------------
  group = '유물';
  {
    const run = newRun(1, content);
    run.relics = ['cork', 'whetstone', 'burner'];
    const cc = startCombat(run, 'e_ooze');
    eq('코르크 마개·숫돌·휴대용 버너: 전투 시작 방어막 8, 출력 1, 적 부식 2', [cc.player.block, cc.player.st.str, cc.enemies[0].st.corrode], [8, 1, 2]);
  }
  {
    const { run, c } = setup('e_ooze', ['quick_mix', 'quick_mix', 'quick_mix'], ['tongs']);
    c.energy = 0;
    playCard(run, c, 0, 0);
    playCard(run, c, 0, 0);
    playCard(run, c, 0, 0);
    eq('집게: 3번째 카드를 내면 에너지 1', c.energy, 1);
  }
  {
    const run = newRun(1, content);
    const m = run.maxHp;
    run.phase = 'treasure';
    run.treasure = 'ink_vial';
    act(run, { t: 'leave' });
    eq('잉크병: 보물에서 얻으면 최대 HP +10', run.maxHp - m, 10);
  }

  // -------------------------------------------------------------------------
  group = '결정성';
  {
    const hashes = (bot: 'greedy' | 'random', seed: number) => {
      const r = playRun(content, seed, bot, true);
      return JSON.stringify({ log: r.log, hp: r.hp, deck: r.deck, phase: r.phase, turns: r.turns, floor: r.floor });
    };
    let same = 0;
    let diff = 0;
    for (let s = 1; s <= 200; s++) {
      if (hashes('greedy', s) === hashes('greedy', s) && hashes('random', s) === hashes('random', s)) same++;
      if (hashes('greedy', s) !== hashes('greedy', s + 1000)) diff++;
    }
    eq('같은 시드 200개 × 봇 2종: 전체 행동 기록이 두 번 모두 같음', same, 200);
    check('다른 시드는 다른 판이 나옴', diff >= 195, `${diff}/200 다름`);
    const a = simulate([], 'greedy', 1, 1000);
    const parts = emptyAgg(content);
    for (let k = 0; k < 10; k++) mergeAgg(parts, simulate([], 'greedy', 1 + k * 100, 100));
    const strip = (x: typeof a) => JSON.stringify({ ...x, ms: 0 });
    eq('1,000판을 한 번에 돌린 결과 = 100판씩 10조각을 합친 결과 (워커 분할과 무관)', strip(a) === strip(parts), true);
    const r1 = newRun(42, content);
    const r2 = newRun(42, buildContent([{ path: ['cards', 'acid_shot', 'fx', 0, 'n'], value: 7 }]));
    eq('수치를 바꿔도 같은 시드의 지도는 같음 (용도별 RNG 스트림)', JSON.stringify(r1.map) === JSON.stringify(r2.map), true);
  }
  return results;
}
