// Game rules with no page code, so they can also be tested in Node.
const ROUNDS = 5, LANES = 4, QUEUE = 3;
// Opponent score range for each round, lowest to highest.
const BANDS = [[26, 39], [41, 50], [53, 60], [63, 73], [84, 100]];
const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

// Cube-root-of-cubes: the stronger fighter dominates, the partner adds a boost.
const teamPower = (a, b) => Math.round(Math.cbrt(a ** 3 + b ** 3));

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

// Deals until the game can be won with perfect drafting.
function deal(characters, rng = Math.random) {
  for (;;) {
    const pool = shuffle(characters, rng);
    const opponents = BANDS.map(([lo, hi]) =>
      pool.splice(pool.findIndex(c => c.score >= lo && c.score <= hi), 1)[0]);
    const lanes = Array.from({ length: LANES }, () => pool.splice(0, QUEUE + 1));
    const board = { lanes, deck: pool.splice(0, 2 * ROUNDS) };
    const solution = solve(board, opponents);
    if (solution) return { board, opponents, solution };
  }
}

if (typeof module !== "undefined") module.exports = { ROUNDS, LANES, QUEUE, BANDS, PAIRS, teamPower, advance, solve, deal };
