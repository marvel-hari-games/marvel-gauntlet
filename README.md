# Marvel gauntlet

A browser game. Beat five opponents in a row, getting tougher as the rounds go on, by drafting two fighters a round from four lanes.

## Rules

- Four fighters stand at the front, with three more queued behind each.
- Each round, pick two of the four. They fight once, then leave. The next in each queue moves up and a new fighter joins the back.
- Finished rounds can be clicked in the strip of opponents to look back at them. Clicking the current round returns to it.
- Each opponent is revealed only when its round starts. The fifth and last is the boss round.
- Power levels are hidden during the draft. Pressing **Fight** locks the team in and reveals the scores of the opponent, the two fighters and the team. Nothing else is revealed, even when the run ends.
- Strong fighters almost never start at the front. They get much more common further back in the queues.
- Team power is `(a^3.5 + b^3.5)^(1/3.5)`, rounded up. It must be higher than the opponent's score, so a tie means the team fell just short. One loss ends the run.
- Every gauntlet deal is checked before it is shown, so it can always be won.
- Ticking **Speedrun** skips the opponent and score animations in both modes. It is off each time the page loads.
- The **Stats** button shows games played, games won, average rounds cleared, average overshoot (how far the team beat the opponent by, in rounds won), pick counts and opponent records. Fighter records cover every fight: boss fights, times as the strongest of the two picks, average teammate score, average wait at the front until picked, average opponent score and win rate. Each list of characters, fighters or opponents can be searched by name, and sorted by any of its numbers by clicking the heading. They are kept in the player's own browser (`localStorage`), so each browser has its own.

### Survival mode

The **Survival mode** button in the header switches to it, and back again. Switching pauses a run. Drafting, team power and hidden scores work as above, with these differences:

- Rounds keep coming until one is lost. There are no stones; the arena counts the rounds beaten.
- Any round can be a boss scoring 80 or more. The chance starts at 10%, climbs by 3 points after every round without one (4 from round 11, 5 from round 21, and so on), and after a boss at x% resets to the highest of 10, x/2 and x - 25.
- Other opponents score 25 to 79, on a bell curve around the middle.
- Fighters are drawn on a bell curve that peaks at a score of 50, whatever their place in the queue. A 20 is half as likely as a 50, and a 100 a third as likely.
- Nothing is checked in advance, so some rounds cannot be won.
- Everyone who fights sits out at least five rounds before they can come back.
- It has its own stats, with most rounds cleared in place of games won. In place of pick counts it shows the highest and lowest rated fighters, by the average score of the opponents they were picked against.

## Play it locally

Open `docs/index.html` in a browser. There is nothing to install or build.

## Publish on GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository, go to **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then branch `main` and folder `/docs`. Save.

The site appears at `https://<username>.github.io/<repository>/` after a minute or two.

## Files

| Path | What it is |
|---|---|
| `docs/` | The whole website |
| `docs/logic.js` | Rules, team power and opponent score ranges (`BANDS`) and draft odds (`LIMITS`), and the survival settings (`SURVIVAL` and `DRAFT_CURVE`) |
| `docs/images/SOURCES.csv` | Where each picture came from |
| `removed_characters.txt` | Characters kept out of the game, one per line |
| `images_removed/` | Pictures of those characters |
| `images_to_fix/` | Blurry pictures left out of the game for now |
| `build_csv.py` | Turns a VS Battles Wiki export into the two score files |
| `build_site.py` | Adds characters that now have a picture to `docs/characters.js`; never changes the ones already there |

Only characters with a clear picture are in the game. To add one, save its picture as `docs/images/<name>.jpg` and run `python3 build_site.py`, which lists the file names it is looking for. Scores can be edited by hand in `docs/characters.js`; the script leaves them alone.

## Credits

Fan-made, and not affiliated with or endorsed by Marvel or Disney. Power tiers come from the [VS Battles Wiki](https://vsbattles.fandom.com/wiki/Marvel_Cinematic_Universe). Film and series stills come from Wikipedia and belong to their copyright owners.
