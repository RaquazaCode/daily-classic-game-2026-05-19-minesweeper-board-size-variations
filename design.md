# Design Notes

- Base inspiration: `Minesweeper`
- Twist: `board-size variations`
- Direction: build a deterministic three-board progression that scales from a compact opener into larger minefields while keeping reveal / flag input crisp and the proof hooks stable enough for unattended runs.
- Board ladder: `Rookie Sweep` (`8x8`, 10 mines) -> `Relay Field` (`10x12`, 18 mines) -> `Command Grid` (`12x14`, 28 mines).
- Core scoring: safe reveals grant steady value, cascades add bonus points, and every cleared board banks a size bonus plus time and accuracy bonuses.
- Presentation: teal instrument-panel framing with warm flag highlights and pale cell faces so screenshots stay legible even when the board grows.
- Required proof surfaces: `window.advanceTime(ms)`, `window.render_game_to_text()`, node tests, self-check, and Playwright capture with the standard mouse payload format.
