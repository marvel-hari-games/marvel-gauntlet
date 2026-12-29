// Game rules with no page code, so they can also be tested in Node.
const ROUNDS = 5, LANES = 4, QUEUE = 3;
// Opponent score range for each round. Ranges overlap, so an opponent can be weaker than the last.
const BANDS = [[28, 46], [40, 58], [55, 72], [65, 83], [84, 100]];
// How strong fighters can comfortably be at each place in a lane: the front, the three
// queued behind it, then newcomers who join the back. Fighters well below the limit are
// all equally likely, the odds halve at the limit and quickly fall to almost nothing above
// it. CUTOFF sets how sharp that fall is; smaller is sharper.
const LIMITS = [60, 70, 82, 100, 140], CUTOFF = 2;
const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

// The stronger fighter dominates and the partner adds a boost. A higher exponent makes the boost smaller.
// Rounding up means a team wins exactly when its power is above the opponent's, so a tie fell just short.
const EXPONENT = 3.5;
const teamPower = (a, b) => Math.ceil((a ** EXPONENT + b ** EXPONENT) ** (1 / EXPONENT));

function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Picked fighters leave, their queue moves up, and a new one joins the back.
function advance(board, picks) {
  const lanes = board.lanes.map(l => [...l]), deck = [...board.deck];
  for (const i of [...picks].sort((a, b) => a - b)) {
    lanes[i].shift();
    lanes[i].push(deck.shift());
  }
  return { lanes, deck };
}

// Returns one winning set of picks for the remaining opponents, or null.
function solve(board, opponents) {
  if (!opponents.length) return [];
  const options = PAIRS
    .map(p => ({ p, power: teamPower(board.lanes[p[0]][0].score, board.lanes[p[1]][0].score) }))
    .filter(o => o.power > opponents[0].score)
    .sort((a, b) => a.power - b.power);
  for (const { p } of options) {
    const rest = opponents.length === 1 ? [] : solve(advance(board, p), opponents.slice(1));
    if (rest) return [p, ...rest];
  }
  return null;
}

// Takes one character out of the pool. The higher the weight, the likelier.
function take(pool, weight, rng) {
  const weights = pool.map(weight);
  let r = rng() * weights.reduce((a, b) => a + b, 0), i = 0;
  while (i < pool.length - 1 && (r -= weights[i]) > 0) i++;
  return pool.splice(i, 1)[0];
}

// Takes one fighter out of the pool, rarely one scoring above the limit.
const draw = (pool, limit, rng) => take(pool, c => 1 / (1 + Math.exp((c.score - limit) / CUTOFF)), rng);

// Deals until the game can be won with perfect drafting.
function deal(characters, rng = Math.random, limits = LIMITS) {
  for (;;) {
    const pool = shuffle(characters, rng);
    const opponents = BANDS.map(([lo, hi]) =>
      pool.splice(pool.findIndex(c => c.score >= lo && c.score <= hi), 1)[0]);
    const lanes = Array.from({ length: LANES }, () => []);
    for (let place = 0; place <= QUEUE; place++)
      for (const lane of lanes) lane.push(draw(pool, limits[place], rng));
    const deck = Array.from({ length: 2 * ROUNDS }, () => draw(pool, limits[QUEUE + 1], rng));
    const board = { lanes, deck };
    const solution = solve(board, opponents);
    if (solution) return { board, opponents, solution };
  }
}

// Survival mode: rounds keep coming until one is lost, and nothing is checked in advance.
// A boss is anyone scoring bossFrom or more. The odds of meeting one, in percent, start at
// bossOdds and climb by bossClimb after every other round. The climb itself grows by 1 for
// every climbEvery rounds played, bosses included. After a boss the odds halve or fall
// by bossDrop, whichever leaves them higher, but never below bossFloor. Everyone else scores
// from low up to bossFrom, on a bell curve around middle; a smaller spread keeps them closer
// to it. Whoever fights sits out the next few rounds.
const SURVIVAL = { bossOdds: 10, bossClimb: 3, climbEvery: 10, bossDrop: 25, bossFloor: 10, bossFrom: 80, low: 25, middle: 52, spread: 14, rest: 5 };
const bossLevel = c => c.score >= SURVIVAL.bossFrom;

// Fighters are dealt on a bell curve too, the same at every place in a lane. A score of peak
// is likeliest, and each side falls so that the given score is that fraction as likely.
const DRAFT_CURVE = { peak: 50, below: { score: 20, odds: 1 / 2 }, above: { score: 100, odds: 1 / 3 } };
function draftOdds(score) {
  const { peak, below, above } = DRAFT_CURVE, side = score < peak ? below : above;
  return side.odds ** (((score - peak) / (side.score - peak)) ** 2);
}
const recruit = (pool, rng) => take(pool, c => draftOdds(c.score), rng);

// The odds for the round after the given opponents.
const nextBossOdds = opponents => opponents.reduce((odds, c, i) => bossLevel(c)
  ? Math.max(SURVIVAL.bossFloor, odds / 2, odds - SURVIVAL.bossDrop)
  : Math.min(100, odds + SURVIVAL.bossClimb + Math.floor(i / SURVIVAL.climbEvery)), SURVIVAL.bossOdds);

function challenger(characters, busy, odds, rng) {
  const boss = rng() * 100 < odds;
  const level = characters.filter(c => boss ? bossLevel(c) : c.score >= SURVIVAL.low && !bossLevel(c));
  const free = level.filter(c => !busy.has(c));
  return take(free.length ? free : level,
    c => boss ? 1 : Math.exp(-(((c.score - SURVIVAL.middle) / SURVIVAL.spread) ** 2) / 2), rng);
}

function dealSurvival(characters, rng = Math.random) {
  const pool = [...characters];
  const lanes = Array.from({ length: LANES }, () => Array.from({ length: QUEUE + 1 }, () => recruit(pool, rng)));
  return { board: { lanes, deck: [] }, opponents: [challenger(characters, new Set(lanes.flat()), nextBossOdds([]), rng)] };
}

// opponents lists those met so far, and fought everyone who has fought, three a round, latest last.
function nextSurvival(characters, board, picks, opponents, fought, rng = Math.random) {
  const busy = new Set([...board.lanes.flat(), ...fought.slice(-3 * SURVIVAL.rest)]);
  const pool = characters.filter(c => !busy.has(c));
  const deck = picks.map(() => recruit(pool, rng));
  deck.forEach(c => busy.add(c));
  return { board: advance({ lanes: board.lanes, deck }, picks), opponent: challenger(characters, busy, nextBossOdds(opponents), rng) };
}

if (typeof module !== "undefined") module.exports = { SURVIVAL, DRAFT_CURVE, draftOdds, bossLevel, nextBossOdds, dealSurvival, nextSurvival, ROUNDS, LANES, QUEUE, BANDS, LIMITS, PAIRS, teamPower, advance, solve, deal };
