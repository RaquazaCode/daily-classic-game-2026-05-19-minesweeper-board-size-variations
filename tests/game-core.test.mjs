import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceTime,
  createGame,
  forceSolveCurrentRound,
  forceSolveRun,
  getDebugSnapshot,
  getSuggestedOpener,
  renderGameToText,
  restartRun,
  revealCell,
  toggleFlag,
  togglePause,
} from '../src/game-core.js';

test('first reveal is always a safe zero cascade', () => {
  const game = createGame();
  restartRun(game);
  const opener = getSuggestedOpener(game);
  revealCell(game, opener.row, opener.col);

  assert.equal(game.board[opener.row][opener.col].mine, false);
  assert.equal(game.board[opener.row][opener.col].adjacent, 0);
  assert.equal(game.mode, 'running');
  assert(game.revealedSafeCells >= 6);
});

test('flagging consumes and restores the flag pool', () => {
  const game = createGame();
  restartRun(game);
  const opener = getSuggestedOpener(game);
  revealCell(game, opener.row, opener.col);

  const debug = getDebugSnapshot(game);
  const mine = debug.cells.flat().find((cell) => cell.mine);
  assert(mine, 'expected at least one mine');

  toggleFlag(game, mine.row, mine.col);
  assert.equal(game.flagsRemaining, debug.round.mines - 1);

  toggleFlag(game, mine.row, mine.col);
  assert.equal(game.flagsRemaining, debug.round.mines);
});

test('pause freezes time and round solving advances the ladder', () => {
  const game = createGame();
  restartRun(game);
  const opener = getSuggestedOpener(game);
  revealCell(game, opener.row, opener.col);

  advanceTime(game, 800);
  const beforePause = game.totalElapsedMs;
  togglePause(game);
  advanceTime(game, 1200);
  assert.equal(game.totalElapsedMs, beforePause);
  togglePause(game);
  advanceTime(game, 500);
  assert.equal(game.totalElapsedMs > beforePause, true);

  forceSolveCurrentRound(game);
  assert(['round_clear', 'victory'].includes(game.mode));
});

test('deterministic solve reaches victory and text output reflects the command grid', () => {
  const game = createGame();
  restartRun(game);
  const solved = forceSolveRun(game);
  assert.equal(solved, true);
  assert.equal(game.mode, 'victory');
  assert.equal(game.clearedRounds, 3);

  const rendered = JSON.parse(renderGameToText(game));
  assert.equal(rendered.round.rows, 12);
  assert.equal(rendered.round.cols, 14);
  assert.equal(rendered.mode, 'victory');
});
