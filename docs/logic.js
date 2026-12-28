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
const EXPONENT = 3.5;
const teamPower = (a, b) => Math.round((a ** EXPONENT + b ** EXPONENT) ** (1 / EXPONENT));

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

// Takes one fighter out of the pool, rarely one scoring above the limit.
function draw(pool, limit, rng) {
  const weights = pool.map(c => 1 / (1 + Math.exp((c.score - limit) / CUTOFF)));
  let r = rng() * weights.reduce((a, b) => a + b, 0), i = 0;
  while (i < pool.length - 1 && (r -= weights[i]) > 0) i++;
  return pool.splice(i, 1)[0];
}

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

if (typeof module !== "undefined") module.exports = { ROUNDS, LANES, QUEUE, BANDS, LIMITS, PAIRS, teamPower, advance, solve, deal };
