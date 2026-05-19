# daily-classic-game-2026-05-19-minesweeper-board-size-variations

<div align="center">
  Deterministic Minesweeper reinterpreted as a three-board ladder: clear the compact rookie field, survive the wider relay field, and finish the full command grid without ever losing the safe-first opening cadence.
</div>

<div align="center">
  <img src="assets/gifs/clip-01-opening-cascade.gif" alt="Opening cascade clip" width="220" />
  <img src="assets/gifs/clip-02-board-promotion.gif" alt="Board promotion clip" width="220" />
  <img src="assets/gifs/clip-03-command-grid.gif" alt="Command grid clip" width="220" />
</div>

## Quick Start
1. `pnpm install`
2. `pnpm dev`
3. Open the local URL and press `Enter` or click `Start Run`.

## How To Play
1. Left click a cell to reveal it.
2. Right click a hidden cell to flag it on desktop, or toggle `Flag Mode` and tap on mobile.
3. Press `P` to pause, `R` to restart the run, `Shift+R` to return to the title state, and `F` to toggle fullscreen.
4. Clear every safe cell on the current board to bank the round bonus and widen into the next variation automatically.

## Rules
1. The run always progresses through three deterministic boards: `Rookie Sweep` (`8x8`), `Relay Field` (`10x12`), and `Command Grid` (`12x14`).
2. The first reveal is always a guaranteed safe cascade so every run opens with immediate board information instead of a blind coin flip.
3. Flagging helps track mines, but clicking a mine ends the entire ladder immediately.
4. Clearing a board auto-flags the remaining mines, freezes the board, and rolls into the next size after a short transition.

## Scoring
1. Every safe reveal adds base points, and larger cascades add extra bonus points.
2. Each cleared board awards a size bonus, a time bonus, and an accuracy bonus based on how many flags were not wasted.
3. Later boards carry larger clear bonuses, so surviving into the bigger variations matters more than farming the opener.

## Twist
The selected twist is `board-size variations`: instead of replaying the same minefield scale repeatedly, the run widens after every clear so each round demands a different level of spatial memory and risk tolerance.

## Verification
1. `pnpm test`
2. `pnpm build`
3. `pnpm preview -- --host 127.0.0.1 --port 4173`
4. `pnpm capture`
5. The deterministic proof surface uses `window.advanceTime(ms)` and `window.render_game_to_text()` so capture and self-check runs stay stable across environments.

## Project Layout
- `src/`: deterministic game core, UI shell, and browser hooks
- `tests/`: node-native gameplay tests
- `scripts/`: self-check, build/server, and Playwright capture helpers
- `docs/plans/`: run plan plus the recorded click payload
- `artifacts/playwright/`: screenshots, JSON state dumps, and capture logs
- `assets/gifs/`: README showcase clips

## GIF Captures
- `Opening Cascade`: `assets/gifs/clip-01-opening-cascade.gif`
- `Board Promotion`: `assets/gifs/clip-02-board-promotion.gif`
- `Command Grid`: `assets/gifs/clip-03-command-grid.gif`
