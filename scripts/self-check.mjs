import assert from 'node:assert/strict';
import {
  createGame,
  forceSolveRun,
  getSuggestedOpener,
  restartRun,
  revealCell,
  renderGameToText,
} from '../src/game-core.js';

const game = createGame();
restartRun(game);

const opener = getSuggestedOpener(game);
revealCell(game, opener.row, opener.col);

assert.equal(game.mode, 'running', 'opening reveal should keep the run active');
assert.equal(game.board[opener.row][opener.col].mine, false, 'opening cell must be safe');
assert.equal(game.board[opener.row][opener.col].adjacent, 0, 'opening cell should be a zero cascade');
assert(game.revealedSafeCells >= 6, 'opening cascade should reveal a meaningful pocket');

const solved = forceSolveRun(game);
assert.equal(solved, true, 'self-check should clear the full three-board ladder');
assert.equal(game.mode, 'victory', 'solved run should reach victory');
assert.equal(game.clearedRounds, 3, 'all three board-size variations should be cleared');
assert(game.score >= 4500, 'score should accumulate across the full run');

console.log(renderGameToText(game));
console.log('self-check ok');
