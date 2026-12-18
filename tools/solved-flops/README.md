# Solved flops

Pre-solved heads-up flops from [RazHadas/rangelab](https://github.com/RazHadas/rangelab)
(MIT, © 2026 Raz Hadas; a different project that happens to share the name). It solved them
offline with [TexasSolver](https://github.com/bupticybee/TexasSolver); its preflop ranges come
from the same GTOpen 6-max 100 BB solve as Leaky Aces' preflop pack.

| Spot | Flops | Pot / stack (BB) |
| --- | --- | --- |
| BTN opens, BB calls | all 1,755 | 5.5 / 97.5 |
| CO opens, BB calls | 200 | 5.5 / 97.5 |
| SB opens, BB calls | 200 | 5 / 97.5 |
| BTN opens, BB 3-bets, BTN calls | 200 | 20.5 / 90 |

Tree: the preflop raiser checks or bets about 33% or 75% of the pot (the caller never leads),
check-raises and re-raises on the flop, no rake. Each flop stores every combo's strategy and the EV
loss of each action against its best one (0.05 BB steps) at every flop decision up to four actions
deep, plus the solve's exploitability (about 0.5–0.9% of the pot).

## How the app uses it (`src/solved-flops.js`)

- A dealt hand starts loading its flop for the solved spots the hero's seat can be in. The postflop
  room, which reaches the flop at once, waits up to 2.5 s for the file and deals the same seed again.
- On a solved flop, **balanced** opponents play from the solve (`villainActionMix`). Their bets use
  the app's 33% and 75% sizes; raises keep the solve's raise-to multiple. The decision record keeps
  a reference to the solved node, so the range replay (`range-recap.js`) reads exactly what was
  played, and the player's own perceived range is read the same way.
- The hero's flop decision gets a solver record (frequencies, EV relative to check or fold) through
  the solver router. A bet between 33% and 75% blends the two solved lines.
- Anything else falls back to the app's own models: other seats, limped or multiway pots, other
  stacks, stereotyped opponents, a lead by the preflop caller, bets over 1.5x pot, hands the solve's
  preflop range never holds, turn and river, or a file that hasn't loaded.

## Rebuilding

```bash
git clone --depth 1 https://github.com/RazHadas/rangelab.git /tmp/razhadas-rangelab
node tools/solved-flops/build.mjs /tmp/razhadas-rangelab "$(git -C /tmp/razhadas-rangelab rev-parse HEAD)"
```

It rewrites `data/solved-flops/`: the index, the source's license, and one JSON file per set of
distinct board ranks (`flops/AK7.json` holds every solved A-K-7 flop of every spot, `flops/K7.json`
every K-K-7 and K-7-7 flop; 377 files, 66 MB, at most 250 KB each, about a third of that when the
server compresses it). The Leaky Aces link holds at most 512 files, so keep the count well under it. Plain JSON because the Leaky Aces link
serves .json but not .gz; strategies and EV losses are packed one character per number. The source's
MIT license is kept in `data/solved-flops/LICENSE.txt`. The flop files are left out of the
source archive and the Sites Worker bundle; the static and App Store builds ship them.
