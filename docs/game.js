(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  // In the order Thanos collects them: Power, Space, Reality, Soul, Time, Mind.
  // The gauntlet is empty until a game starts; that adds the Power Stone and each win adds the next.
  const STONES = ["#a03be0", "#2f8bff", "#e5262f", "#ff8a1f", "#27b84a", "#ffe14d"];
  const HUES = ["#8c2f4f", "#a8452f", "#2f5d73", "#6a3b86", "#8a6420", "#2f6b58"];
  const KEYS = { gauntlet: "marvel-gauntlet-stats", survival: "marvel-gauntlet-survival-stats" };
  const DRAFT = "Pick two of the four at the front";
  const SPIN_CARDS = 20, SPIN_MS = 3200, COUNT_MS = 2200;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  // With Speedrun ticked, opponents and scores appear at once in both modes.
  const instant = () => calm.matches || $("speedrun").checked;
  // Each mode keeps its own game, so switching modes only pauses the one you leave.
  let mode = "gauntlet", game, spin, count, ignoreUntil = 0;
  const games = {};
  const survival = () => mode === "survival";
  // Kept in this browser per mode and updated when a game finishes. won is only used by the
  // gauntlet and best, the most rounds beaten in one run, only by survival. seen and picked count games per character:
  // the ones where they reached the front four, and the ones where they were picked. faced and lostTo
  // count fights per opponent: all of them, and the ones the opponent won.
  // overshoot adds up how far the team beat the opponent by, over the rounds counted in beaten.
  // fighters keeps totals over every fight per character: fights, wins, boss fights, rounds waited
  // at the front, and the scores of the opponents they were picked against. Added later, and so
  // counted over paired fights: times they were the strongest pick, and their teammates' scores.
  const blank = () => ({ played: 0, won: 0, best: 0, rounds: 0, seen: {}, picked: {}, faced: {}, lostTo: {}, fighters: {}, beaten: 0, overshoot: 0 });
  const saved = { gauntlet: blank(), survival: blank() };
  const loadStats = which => {
    try { saved[which] = { ...saved[which], ...JSON.parse(localStorage.getItem(KEYS[which])) }; } catch {}
    return saved[which];
  };

  function picture(c) {
    if (c.image) return `<img src="images/${encodeURIComponent(c.image)}" alt="" decoding="sync"${c.at ? ` style="--at:${esc(c.at)}"` : ""}>`;
    const words = c.name.replace(/\(.*|^The /g, "").trim().split(/[\s-]+/);
    const initials = words.map(w => w[0]).join("").slice(0, 2).toUpperCase();
    const hue = HUES[[...c.name].reduce((t, ch) => t + ch.charCodeAt(0), 0) % HUES.length];
    return `<span class="face" style="--h:${hue}" aria-hidden="true">${esc(initials)}</span>`;
  }
  // Scores are only written to the page once they are revealed.
  const inside = (c, shown) => `${picture(c)}<span class="n">${esc(c.name)}</span>${shown ? `<span class="p">${c.score}</span>` : ""}`;
  const UNKNOWN = `<span class="face" style="--h:#53203f" aria-hidden="true">?</span>`;
  // The gauntlet's last opponent is the boss. In survival it can be anyone strong enough.
  const isBoss = i => survival() ? !!game.opponents?.[i] && bossLevel(game.opponents[i]) : i === ROUNDS - 1;
  const roundName = i => survival() ? `Round ${i + 1}${isBoss(i) ? " boss" : ""}` : isBoss(i) ? "Boss round" : `Round ${i + 1}`;
  const rounds = n => `${n} ${n === 1 ? "round" : "rounds"}`;
  const resultOf = (h, rival) => {
    const gap = h.power - rival.score;
    return gap > 0 ? `Won by ${gap}.` : gap ? `Lost by ${-gap}.` : "Lost on a tie.";
  };
  const thumb = c => `<div class="thumb">${picture(c)}</div>`;
  const bar = (label, value, colour) =>
    `<div class="bar"><span>${label}</span><i style="--w:${Math.min(100, value / 1.26)}%;--c:${colour}"></i><b>${value || "–"}</b></div>`;

  function emptyGauntlet() {
    for (const s of $("stones").children) {
      s.style.fill = "";
      s.classList.remove("new");
    }
    $("gauntlet").setAttribute("class", "");
    $("gauntlet").setAttribute("aria-label", "Empty gauntlet");
    void $("gauntlet").getBoundingClientRect(); // so the Power Stone animates in on every new game
  }

  function tally(cleared) {
    $("tallyCount").textContent = cleared;
    $("tallyUnit").textContent = `${cleared === 1 ? "round" : "rounds"} beaten`;
    $("tallyBest").textContent = `Best: ${Math.max(cleared, loadStats("survival").best)}`;
  }

  // Each mode opens here: nothing is dealt until the player starts.
  function welcome() {
    const unknown = `<div class="card">${UNKNOWN}</div>`;
    game = { phase: "idle" };
    document.body.classList.remove("over", "bossfight");
    document.body.classList.add("idle");
    emptyGauntlet();
    $("tally").className = "";
    tally(0);
    $("foe").innerHTML = unknown;
    $("team").innerHTML = `<div class="slot">First fighter</div><div class="slot">Second fighter</div>`;
    $("bars").innerHTML = bar("Opponent", 0, "") + bar("Your team", 0, "");
    $("headline").textContent = survival() ? "How long can you last?" : "The gauntlet is empty";
    $("detail").textContent = survival() ? "Keep going until someone beats you. Any round can be a boss." : "Beat four opponents and then the boss to fill it.";
    $("go").textContent = survival() ? "Start survival run" : "Start new game";
    $("go").disabled = false;
    $("summary").hidden = true;
    $("draftTitle").textContent = DRAFT;
    $("ladder").innerHTML = Array.from({ length: survival() ? 1 : ROUNDS }, (_, i) => `<li class="${isBoss(i) ? "boss" : ""}"><div class="rung"><div class="thumb">${UNKNOWN}</div><span>${roundName(i)}</span></div></li>`).join("");
    $("lanes").innerHTML = `<div class="lane">${unknown}</div>`.repeat(LANES);
  }

  // Moves to the other mode. A run in progress waits there until the player comes back.
  function switchMode() {
    if (game.phase === "count") settle();
    if (game.phase === "reveal") land();
    games[mode] = game;
    mode = survival() ? "gauntlet" : "survival";
    document.body.classList.toggle("survival", survival());
    $("modeBtn").textContent = survival() ? "Gauntlet mode" : "Survival mode";
    if (!games[mode] || games[mode].phase === "idle") return welcome();
    game = games[mode];
    game.fresh = [];
    document.body.classList.remove("idle");
    render();
  }

  function start() {
    document.body.classList.remove("idle", "bossfight");
    emptyGauntlet();
    game = { ...(survival() ? dealSurvival : deal)(CHARACTERS), round: 0, picks: [], history: [], fresh: [0, 1, 2, 3], seen: new Set(), view: null };
    noteFront();
    reveal();
  }

  const noteFront = () => game.board.lanes.forEach(lane => game.seen.add(lane[0].name));

  const showArena = () => {
    // On a phone the arena can be scrolled out of view above the cards.
    if ($("arena").getBoundingClientRect().top < 0) $("arena").scrollIntoView({ behavior: instant() ? "auto" : "smooth" });
  };

  // Each round opens by running through characters and slowing to a stop on the opponent.
  async function reveal() {
    const mine = spin = { started: performance.now() };
    game.phase = "reveal";
    game.met = false;
    render();
    showArena();
    if (instant()) return land();

    const onScreen = new Set([...game.board.lanes.flat(), ...game.opponents.slice(0, game.round + 1).slice(-ROUNDS)]);
    const reel = CHARACTERS.filter(c => !onScreen.has(c)).sort(() => Math.random() - 0.5).slice(0, SPIN_CARDS - 1);
    reel.push(game.opponents[game.round]);
    // Wait for the pictures so the reel isn't blank, but not for long on a slow connection.
    const loaded = reel.filter(c => c.image).map(c => pictures.get(c.image).decode().catch(() => {}));
    await Promise.race([Promise.all(loaded), new Promise(r => setTimeout(r, 2500))]);
    if (spin !== mine) return;

    $("foe").innerHTML = `<div class="card reel" aria-hidden="true"><div class="strip">${reel.map(c => `<div class="card">${inside(c)}</div>`).join("")}</div></div>`;
    mine.run = $("foe").querySelector(".strip").animate(
      [{ transform: "translateY(0)" }, { transform: `translateY(-${(reel.length - 1) * 100}%)` }],
      { duration: SPIN_MS, easing: "cubic-bezier(.2,.6,.2,1)", fill: "forwards" });
    mine.run.onfinish = () => { if (spin === mine) land(); };
  }

  function land() {
    spin = null;
    game.met = true;
    game.phase = "draft";
    game.fresh = [];
    render();
    $("foe").firstElementChild.classList.add("landed");
  }

  // Looks back at a finished round. The game itself waits, with any picks kept.
  function look(i) {
    game.view = i === game.view || i === game.round ? null : i;
    game.fresh = [];
    render();
    showArena();
  }

  function pick(lane) {
    if (game.phase !== "draft" || game.view !== null) return;
    const at = game.picks.indexOf(lane);
    if (at >= 0) game.picks.splice(at, 1);
    else {
      if (game.picks.length === 2) game.picks.shift();
      game.picks.push(lane);
    }
    game.fresh = [];
    render();
  }

  function setBar(i, value, label) {
    const row = $("bars").children[i];
    row.querySelector("i").style.setProperty("--w", Math.min(100, value / 1.26) + "%");
    row.querySelector("b").textContent = label;
  }

  // Both scores climb from zero at the same pace, so the weaker side stops first.
  function fight() {
    const power = teamPower(...game.picks.map(i => game.board.lanes[i][0].score));
    const targets = [game.opponents[game.round].score, power], top = Math.max(...targets);
    const mine = count = { started: performance.now() };
    game.phase = "count";
    render();
    showArena();
    if (instant()) {
      if ($("speedrun").checked) ignoreUntil = performance.now() + 250; // so a double-click on Fight still shows the result
      return settle();
    }
    const step = now => {
      if (count !== mine) return;
      const t = Math.min(1, Math.max(0, now - mine.started) / COUNT_MS);
      const climbed = top * (1 - (1 - t) ** 2);
      targets.forEach((target, i) => {
        const value = Math.min(target, climbed);
        setBar(i, value, Math.floor(value));
      });
      if (t < 1) requestAnimationFrame(step);
      else settle();
    };
    requestAnimationFrame(step);
  }

  // The count is over: record the round and show who won.
  function settle() {
    count = null;
    const team = game.picks.map(i => game.board.lanes[i][0]);
    const power = teamPower(team[0].score, team[1].score);
    const won = power > game.opponents[game.round].score;
    game.history.push({ team, power, won, board: game.board, picks: [...game.picks] });
    if (!won) finish("lost");
    else if (!survival() && game.round === ROUNDS - 1) finish("champion");
    else game.phase = "won";
    render();
  }

  function recordFighters(fighters) {
    const since = Array(LANES).fill(0); // the round in which each lane's front fighter got there
    game.history.forEach((h, i) => h.picks.forEach((lane, k) => {
      const me = h.team[k], mate = h.team[1 - k];
      const f = fighters[me.name] = { fights: 0, won: 0, boss: 0, waited: 0, opponents: 0, paired: 0, strongest: 0, mates: 0, ...fighters[me.name] };
      f.fights++;
      f.won += h.won;
      f.boss += isBoss(i);
      f.waited += i - since[lane] + 1; // 1 if picked as soon as they reached the front
      f.opponents += game.opponents[i].score;
      f.paired++;
      f.strongest += me.score >= mate.score; // equal scores count for both
      f.mates += mate.score;
      since[lane] = i + 1;
    }));
  }

  function finish(phase) {
    spin = null;
    game.phase = phase;
    const stats = loadStats(mode); // another tab may have finished a game since
    const cleared = game.history.filter(h => h.won).length;
    stats.played++;
    if (phase === "champion") stats.won++;
    game.record = cleared > stats.best;
    stats.best = Math.max(stats.best, cleared);
    stats.rounds += cleared;
    stats.beaten += cleared;
    game.history.forEach((h, i) => { if (h.won) stats.overshoot += h.power - game.opponents[i].score; });
    for (const name of game.seen) stats.seen[name] = (stats.seen[name] || 0) + 1;
    // In a long survival run the same character can come back, but counts once.
    for (const c of new Set(game.history.flatMap(h => h.team))) stats.picked[c.name] = (stats.picked[c.name] || 0) + 1;
    game.history.forEach((h, i) => {
      const { name } = game.opponents[i];
      stats.faced[name] = (stats.faced[name] || 0) + 1;
      if (!h.won) stats.lostTo[name] = (stats.lostTo[name] || 0) + 1;
    });
    recordFighters(stats.fighters);
    try { localStorage.setItem(KEYS[mode], JSON.stringify(stats)); } catch {}
  }

  function go() {
    if (performance.now() < ignoreUntil) return;
    if (game.phase !== "idle" && game.view !== null) return look(game.view);
    if (game.phase === "count") {
      if (performance.now() - count.started > 400) {
        settle();
        ignoreUntil = performance.now() + 350; // so a double-click on Skip still shows the result
      }
      return;
    }
    if (game.phase === "reveal") {
      // Ignore the second half of a double-click on "Next round".
      if (performance.now() - spin.started > 400) land();
      return;
    }
    game.fresh = [];
    if (game.phase === "draft") {
      fight();
    } else if (game.phase === "won") {
      game.fresh = game.picks;
      if (survival()) {
        const fought = game.history.flatMap((h, i) => [...h.team, game.opponents[i]]);
        const next = nextSurvival(CHARACTERS, game.board, game.picks, game.opponents, fought);
        game.board = next.board;
        game.opponents.push(next.opponent);
      } else game.board = advance(game.board, game.picks);
      noteFront();
      game.round++;
      game.picks = [];
      reveal();
    } else start();
  }

  function showStats(which) {
    const stats = loadStats(which);
    for (const b of $("statsTabs").children) b.setAttribute("aria-pressed", b.dataset.mode === which);
    const rows = CHARACTERS.filter(c => stats.seen[c.name]).map(c => {
      const seen = stats.seen[c.name], picked = stats.picked[c.name] || 0;
      return { c, seen, picked, rate: picked / seen };
    });
    const percent = r => Math.round(r.rate * 100) + "%";
    const byPicked = [...rows].sort((a, b) => b.picked - a.picked || b.rate - a.rate);
    const byRate = rows.filter(r => r.picked).sort((a, b) => b.rate - a.rate || b.picked - a.picked);
    const top = which === "gauntlet" && byPicked[0]; // survival shows the best and worst rated instead
    const foes = CHARACTERS.filter(c => stats.faced[c.name]).map(c => {
      const faced = stats.faced[c.name], lost = stats.lostTo[c.name] || 0;
      return { c, faced, lost, rate: lost / faced };
    }).sort((a, b) => b.faced - a.faced || b.lost - a.lost);
    const fighters = CHARACTERS.filter(c => stats.fighters[c.name]).map(c => {
      const f = stats.fighters[c.name];
      return { c, ...f, rate: f.won / f.fights, wait: f.waited / f.fights, foe: f.opponents / f.fights, mate: f.mates / f.paired };
    }).sort((a, b) => b.foe - a.foe || b.fights - a.fights);
    // Fighters are rated by the average score of the opponents they were picked against.
    const best = fighters[0];
    const worst = fighters.filter(f => f !== best).sort((a, b) => a.foe - b.foe || b.fights - a.fights)[0];
    const rated = (title, f) => `<div><h3>${title}</h3><div class="card">${inside(f.c)}</div>
          <p><b>${f.foe.toFixed(1)}</b><br>Average opponent over ${f.fights} ${f.fights === 1 ? "fight" : "fights"}, winning ${percent(f)}</p></div>`;
    // A list that can be searched by name and sorted by any of its numbers. Each row is a name
    // and then numbers, or [exact number, text to show]. sorted is the column it starts sorted by.
    const table = (what, heads, sorted, rows) => `<input type="search" class="search" placeholder="Search ${what}" aria-label="Search ${what}" autocomplete="off" spellcheck="false"><p class="none" role="status"></p>
        <table><thead><tr><th>${heads[0]}</th>${heads.slice(1).map(h => `<th${h === sorted ? ` aria-sort="descending"` : ""}><button>${h}</button></th>`).join("")}</tr></thead>
        <tbody>${rows.map(([name, ...cells]) => `<tr><td>${esc(name)}</td>${cells.map(c => [c].flat()).map(([exact, text = exact]) => `<td data-value="${exact}">${text}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    const times = n => `${n} ${n === 1 ? "time" : "times"}`;
    const beaten = foes.filter(f => f.lost);
    const deadly = [...beaten].sort((a, b) => b.rate - a.rate || b.lost - a.lost)[0];
    const nemesis = [...beaten].sort((a, b) => b.lost - a.lost || b.rate - a.rate)[0];
    $("statsBody").innerHTML = !stats.played ? `<p>No finished ${which === "survival" ? "survival runs" : "games"} yet. Play one and your stats will show up here.</p>` : `
      <dl class="totals">
        <div><dt>Games played</dt><dd>${stats.played}</dd></div>
        ${which === "survival" ? `<div><dt>Most rounds cleared</dt><dd>${stats.best}</dd></div>` : `<div><dt>Games won</dt><dd>${stats.won}</dd></div>`}
        <div><dt>Average rounds cleared</dt><dd>${(stats.rounds / stats.played).toFixed(1)}</dd></div>
        <div><dt>Average overshoot</dt><dd>${stats.beaten ? (stats.overshoot / stats.beaten).toFixed(1) : "–"}</dd></div>
      </dl>
      ${top ? `<h3>Picked most often</h3>
      <div class="favourite"><div class="card">${inside(top.c)}</div><p><b>${top.picked}</b> ${top.picked === 1 ? "time" : "times"}<br>Seen in ${top.seen}, so picked ${percent(top)} of the time</p></div>
      <h3>Highest pick rate</h3>
      <ol class="rates">${byRate.slice(0, 5).map(r => `<li>${thumb(r.c)}<span>${esc(r.c.name)}<small>Picked ${r.picked} of ${r.seen}</small></span><b>${percent(r)}</b></li>`).join("")}</ol>
      <details><summary>All characters seen (${rows.length})</summary>
        ${table("characters", ["Character", "Seen", "Picked", "Rate"], "Picked", byPicked.map(r => [r.c.name, r.seen, r.picked, [r.rate, percent(r)]]))}
      </details>` : ""}
      ${which === "survival" && worst ? `<div class="foes" id="rated">
        ${rated("Highest rated", best)}
        ${rated("Lowest rated", worst)}
      </div>` : ""}
      ${fighters.length ? `<details id="fighters"><summary>Fighter records (${fighters.length})</summary>
        <p class="note">Every fight counts here. Wait is the average number of rounds at the front until picked, so 1 means picked straight away. Opponent is the average score they were picked against. Strongest is how many times they were the stronger of your two picks, with equal scores counting for both, and Teammate is the average score of the other pick.${fighters.some(f => f.paired !== f.fights) ? " Those two leave out fights from before they were added." : ""}</p>
        ${table("fighters", ["Fighter", "Fights", "Boss fights", "Stron&shy;gest", "Team&shy;mate", "Wait", "Oppo&shy;nent", "Win rate"], "Oppo&shy;nent",
          fighters.map(f => [f.c.name, f.fights, f.boss, ...(f.paired ? [f.strongest, [f.mate, f.mate.toFixed(1)]] : [["", "–"], ["", "–"]]), [f.wait, f.wait.toFixed(1)], [f.foe, f.foe.toFixed(1)], [f.rate, percent(f)]]))}
      </details>` : ""}
      ${foes.length ? `${deadly ? `<div class="foes">
        <div><h3>Most deadly opponent</h3><div class="card">${inside(deadly.c)}</div>
          <p><b>${percent(deadly)}</b> of fights<br>Beat you ${deadly.lost} of ${times(deadly.faced)}</p></div>
        <div><h3>Beat you most often</h3><div class="card">${inside(nemesis.c)}</div>
          <p><b>${nemesis.lost}</b> ${nemesis.lost === 1 ? "time" : "times"}<br>In ${nemesis.faced} ${nemesis.faced === 1 ? "fight" : "fights"}, so ${percent(nemesis)}</p></div>
      </div>` : `<h3>Most deadly opponent</h3><p>Nobody has beaten you yet.</p>`}
      <details><summary>All opponents faced (${foes.length})</summary>
        ${table("opponents", ["Opponent", "Faced", "Beat you", "Rate"], "Faced", foes.map(f => [f.c.name, f.faced, f.lost, [f.rate, percent(f)]]))}
      </details>` : ""}`;
    if (!$("stats").open) $("stats").showModal();
  }

  function render() {
    // The arena and lanes show the round being looked back at, if any. The gauntlet and
    // strip always show the game as it stands.
    const { history } = game, past = game.view === null ? null : history[game.view];
    const phase = past ? "past" : game.phase, round = past ? game.view : game.round;
    const { picks, board } = past || game;
    const foe = game.opponents[round], team = picks.map(i => board.lanes[i][0]);
    const power = team.length === 2 ? teamPower(team[0].score, team[1].score) : team[0]?.score || 0;
    const fought = history[round], revealed = !!fought; // only a fought round shows its scores
    const over = game.phase === "lost" || game.phase === "champion";
    const cleared = history.filter(h => h.won).length;
    const focused = document.activeElement?.id;

    document.body.classList.toggle("over", over && !past);
    document.body.classList.toggle("bossfight", isBoss(round));

    [...$("stones").children].forEach((s, i) => {
      const had = s.style.fill !== "";
      s.style.fill = i <= cleared ? STONES[i] : "";
      s.classList.toggle("new", i === cleared && (!had || s.classList.contains("new")));
    });
    $("gauntlet").setAttribute("class", { won: "flash", champion: "flash full", lost: "drained" }[game.phase] || "");
    $("gauntlet").setAttribute("aria-label", `Gauntlet holding ${cleared + 1} of 6 stones`);

    $("tally").className = $("gauntlet").getAttribute("class");
    if (survival()) tally(cleared);

    const beaten = fought?.won;
    $("foe").innerHTML = game.met || past ? `<div class="card${beaten ? " beaten" : ""}">${inside(foe, revealed)}</div>` : `<div class="card">${UNKNOWN}</div>`;
    $("team").innerHTML = [0, 1].map(i => team[i]
      ? `<div class="card${fought && !beaten ? " beaten" : ""}">${inside(team[i], revealed)}</div>`
      : `<div class="slot">${i ? "Second" : "First"} fighter</div>`).join("");
    $("bars").classList.toggle("counting", phase === "count");
    [[foe.score, "#ffd84a"], [power, fought?.won ? "#7fe08a" : "#fff3e6"]].forEach(([v, c], i) => {
      setBar(i, revealed ? v : 0, revealed ? v : phase === "count" ? 0 : "?");
      $("bars").children[i].querySelector("i").style.setProperty("--c", c);
    });

    const text = {
      reveal: [roundName(round), isBoss(round) ? "The boss is coming…" : "Finding your opponent…", "Skip"],
      draft: [`${roundName(round)}: ${foe.name}`, picks.length < 2 ? `Pick ${2 - picks.length} ${picks.length ? "more fighter" : "fighters"}.` : "Fight to lock in your team and reveal the power levels.", "Fight"],
      count: ["Fight!", `${foe.name} against ${team.map(c => c.name).join(" and ")}`, "Skip"],
      won: [`${foe.name} is beaten`, `Won by ${power - foe.score}. ${survival() ? "Next up could be anyone." : isBoss(round + 1) ? "Only the boss is left." : `${ROUNDS - round - 1} still to beat.`}`, !survival() && isBoss(round + 1) ? "Face the boss" : "Next round"],
      lost: [`${foe.name} wins`, `${power === foe.score ? "A tie is a loss." : `Lost by ${foe.score - power}.`} ${survival() ? `You beat ${rounds(cleared)}.${game.record ? " That is your best run yet." : ""}` : `You beat ${cleared} of 5.`}`, "Play again"],
      champion: ["The gauntlet is yours", `Won by ${power - foe.score}. You beat the boss and all five rounds.`, "Play again"],
      past: [`${roundName(round)}: ${foe.name}`, past && `${resultOf(past, foe)} You are looking back at this round.`, over ? "Back to the result" : `Back to ${survival() ? `round ${game.round + 1}` : roundName(game.round).toLowerCase()}`],
    }[phase];
    if ($("headline").textContent !== text[0]) {
      $("headline").textContent = text[0];
      $("headline").classList.remove("stamp");
      void $("headline").offsetWidth;
      if (phase !== "reveal" || isBoss(round)) $("headline").classList.add("stamp");
    }
    $("detail").textContent = text[1];
    $("go").textContent = text[2];
    $("go").disabled = phase === "draft" && picks.length < 2;

    const scrolled = $("ladder").scrollLeft;
    $("ladder").innerHTML = game.opponents.map((o, i) => {
      // Later opponents stay unknown until their round starts, even after a loss.
      if (i > game.round || (i === game.round && !game.met)) return `<li class="${i === game.round && !over ? "now" : ""}${isBoss(i) ? " boss" : ""}"><div class="rung"><div class="thumb">${UNKNOWN}</div><span>${roundName(i)}</span></div></li>`;
      const h = history[i], state = h ? (h.won ? "won" : "lost") : i === game.round && !over ? "now" : "";
      const note = h ? `${h.won ? "Beaten" : "Lost"} with ${h.power}` : roundName(i);
      const body = `${thumb(o)}<span>${esc(o.name)}<small>${note}</small></span>${h ? `<b>${o.score}</b>` : ""}`;
      const busy = game.phase === "reveal" || game.phase === "count";
      return `<li class="${state}${isBoss(i) ? " boss" : ""}${i === game.view ? " viewed" : ""}" title="${esc(o.name)}">${h
        ? `<button class="rung" id="rung${i}" aria-pressed="${i === round}" aria-label="Look back at ${roundName(i).toLowerCase()}: ${esc(o.name)}, ${note.toLowerCase()}" ${busy ? "disabled" : ""}>${body}</button>`
        // While looking back, the round still being played is the way back to it.
        : past ? `<button class="rung" id="rung${i}" aria-label="Back to ${roundName(i).toLowerCase()}: ${esc(o.name)}">${body}</button>`
        : `<div class="rung" id="rung${i}" tabindex="-1">${body}</div>`}</li>`;
    }).join("");

    // A long survival run scrolls sideways. Keep the current round in sight unless looking back.
    $("ladder").scrollLeft = past ? scrolled : $("ladder").scrollWidth;

    // Once the run is over, list every round fought.
    $("summary").hidden = !over || !!past;
    $("rounds").innerHTML = !over ? "" : history.map((h, i) => {
      const rival = game.opponents[i];
      const fighter = c => `<div class="fighter">${thumb(c)}<span>${esc(c.name)}</span><b>${c.score}</b></div>`;
      return `<li class="${h.won ? "won" : "lost"}">
        <h3>${roundName(i)}<small>${resultOf(h, rival).slice(0, -1)}</small></h3>
        <div class="side"><h4>Opponent</h4>${fighter(rival)}</div>
        <div class="side yours"><h4>Your team: <b>${h.power}</b></h4>${h.team.map(fighter).join("")}</div>
      </li>`;
    }).join("");

    $("draftTitle").textContent = past ? "The fighters you chose from" : DRAFT;
    $("lanes").innerHTML = board.lanes.map((lane, i) => `
      <div class="lane${game.fresh.includes(i) ? " fresh" : ""}">
        <button class="card" id="lane${i}" aria-pressed="${picks.includes(i)}" ${phase === "draft" ? "" : "disabled"}>${inside(lane[0], revealed && picks.includes(i))}</button>
        <ol class="queue" aria-label="Next in line">${lane.slice(1).map(c => `<li>${thumb(c)}<span>${esc(c.name)}</span></li>`).join("")}</ol>
      </div>`).join("");
    if (/^(lane|rung)/.test(focused)) $(focused)?.focus({ preventScroll: true });
  }

  // Load every picture once, up front, for the cards and the opponent reel.
  const pictures = new Map(CHARACTERS.filter(c => c.image).map(c => {
    const img = new Image();
    img.src = "images/" + encodeURIComponent(c.image);
    return [c.image, img];
  }));
  $("lanes").addEventListener("click", e => {
    const b = e.target.closest("button.card");
    if (b) pick(+b.id.slice(4));
  });
  $("ladder").addEventListener("click", e => {
    const b = e.target.closest("button.rung");
    if (b) look(+b.id.slice(4));
  });
  $("go").addEventListener("click", go);
  $("speedrun").addEventListener("change", () => {
    document.body.classList.toggle("speedrun", $("speedrun").checked);
    if (!$("speedrun").checked) return;
    if (game.phase === "reveal") land();
    if (game.phase === "count") settle();
  });
  $("modeBtn").addEventListener("click", switchMode);
  $("statsBtn").addEventListener("click", () => showStats(mode));
  // Searching a table keeps the rows whose name contains the text, whatever the case.
  $("statsBody").addEventListener("input", e => {
    if (!e.target.matches(".search")) return;
    const text = e.target.value.trim().toLowerCase(), box = e.target.closest("details");
    let found = 0;
    for (const row of box.querySelectorAll("tbody tr")) {
      row.hidden = !row.cells[0].textContent.toLowerCase().includes(text);
      if (!row.hidden) found++;
    }
    box.querySelector("table").hidden = !found;
    box.querySelector(".none").textContent = found ? "" : "No matches.";
  });
  // Sorting uses the exact values, highest first and then reversed. Ties stay as they were,
  // and rows with nothing recorded go last either way.
  $("statsBody").addEventListener("click", e => {
    const head = e.target.closest("th button")?.parentElement;
    if (!head) return;
    const rows = head.closest("table").tBodies[0], down = head.getAttribute("aria-sort") !== "descending";
    for (const th of head.parentElement.cells) th.removeAttribute("aria-sort");
    head.setAttribute("aria-sort", down ? "descending" : "ascending");
    const value = row => row.cells[head.cellIndex].dataset.value;
    rows.append(...[...rows.rows].sort((a, b) => {
      const x = value(a), y = value(b);
      return !x - !y || (down ? y - x : x - y);
    }));
  });
  $("statsTabs").addEventListener("click", e => {
    if (e.target.dataset.mode) showStats(e.target.dataset.mode);
  });
  $("infoBtn").addEventListener("click", () => $("info").showModal());
  $("helpBtn").addEventListener("click", () => $("help").showModal());
  // Clicking outside an open dialog closes it. Pressing inside and letting go outside,
  // as when selecting text, does not.
  for (const d of document.querySelectorAll("dialog")) {
    let pressedOutside = false;
    const outside = e => {
      const r = d.getBoundingClientRect();
      return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    };
    d.addEventListener("pointerdown", e => { pressedOutside = outside(e); });
    d.addEventListener("click", e => { if (pressedOutside && outside(e)) d.close(); });
  }
  welcome();
})();
