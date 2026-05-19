export const DEFAULT_SEED = 20260519;

export const ROUND_CONFIGS = [
  { id: 'rookie-sweep', label: 'Rookie Sweep', rows: 8, cols: 8, mines: 10, clearBonus: 420 },
  { id: 'relay-field', label: 'Relay Field', rows: 10, cols: 12, mines: 18, clearBonus: 760 },
  { id: 'command-grid', label: 'Command Grid', rows: 12, cols: 14, mines: 28, clearBonus: 1240 },
];

const FIRST_CLICK_RADIUS = 1;
const TRANSITION_DELAY_MS = 1400;
const REVEAL_PULSE_MS = 240;
const FLAG_PULSE_MS = 180;
const REVEAL_SCORE = 12;
const CASCADE_BONUS = 4;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function createRng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (1664525 * value + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function mixSeed(...parts) {
  let hash = 2166136261;
  for (const part of parts) {
    hash ^= Number(part) >>> 0;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createCell(row, col) {
  return {
    row,
    col,
    mine: false,
    adjacent: 0,
    revealed: false,
    flagged: false,
    exploded: false,
    pulseMs: 0,
  };
}

function createBoard(rows, cols) {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => createCell(row, col))
  );
}

function getRound(game, roundIndex = game.roundIndex) {
  return game.rounds[roundIndex];
}

function inBounds(game, row, col) {
  const round = getRound(game);
  return row >= 0 && row < round.rows && col >= 0 && col < round.cols;
}

function forEachNeighbor(game, row, col, callback) {
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) {
        continue;
      }
      const nr = row + dr;
      const nc = col + dc;
      if (!inBounds(game, nr, nc)) {
        continue;
      }
      callback(game.board[nr][nc], nr, nc);
    }
  }
}

function resetBoardMeta(game) {
  const round = getRound(game);
  game.board = createBoard(round.rows, round.cols);
  game.boardGenerated = false;
  game.mineCoords = [];
  game.flagsRemaining = round.mines;
  game.correctFlags = 0;
  game.wrongFlags = 0;
  game.safeCellsRemaining = round.rows * round.cols - round.mines;
  game.revealedSafeCells = 0;
  game.roundElapsedMs = 0;
  game.roundMoves = 0;
  game.roundScoreGained = 0;
  game.transitionMsRemaining = 0;
  game.explodedCell = null;
}

function setIdleState(game) {
  resetBoardMeta(game);
  game.mode = 'idle';
  game.message = 'Press Enter or Start to begin';
  game.lastAction = 'idle';
}

function loadRound(game, roundIndex) {
  game.roundIndex = clamp(roundIndex, 0, game.rounds.length - 1);
  resetBoardMeta(game);
  game.mode = 'running';
  game.message = `Round ${game.roundIndex + 1}/${game.rounds.length}: ${getRound(game).label}`;
  game.lastAction = 'round-start';
}

export function createGame({ seed = DEFAULT_SEED, rounds = ROUND_CONFIGS, startRoundIndex = 0 } = {}) {
  const bootRoundIndex = clamp(startRoundIndex, 0, rounds.length - 1);
  const game = {
    seed,
    rounds: rounds.map((round) => ({ ...round })),
    bootRoundIndex,
    roundIndex: bootRoundIndex,
    board: [],
    boardGenerated: false,
    mineCoords: [],
    mode: 'idle',
    message: 'Press Enter or Start to begin',
    score: 0,
    bestScore: 0,
    totalElapsedMs: 0,
    roundElapsedMs: 0,
    transitionMsRemaining: 0,
    flagsRemaining: 0,
    correctFlags: 0,
    wrongFlags: 0,
    safeCellsRemaining: 0,
    revealedSafeCells: 0,
    clearedRounds: 0,
    roundMoves: 0,
    roundScoreGained: 0,
    lastAction: 'idle',
    explodedCell: null,
    flagMode: false,
  };

  setIdleState(game);
  return game;
}

export function restartRun(game) {
  game.score = 0;
  game.totalElapsedMs = 0;
  game.clearedRounds = 0;
  loadRound(game, game.bootRoundIndex);
  return game;
}

export function hardResetToIdle(game) {
  game.score = 0;
  game.totalElapsedMs = 0;
  game.clearedRounds = 0;
  game.flagMode = false;
  game.roundIndex = game.bootRoundIndex;
  setIdleState(game);
  return game;
}

export function startGame(game, { roundIndex = game.bootRoundIndex } = {}) {
  game.score = 0;
  game.totalElapsedMs = 0;
  game.clearedRounds = 0;
  loadRound(game, roundIndex);
  return game;
}

export function startRoundShowcase(game, roundIndex) {
  game.score = 0;
  game.totalElapsedMs = 0;
  game.clearedRounds = clamp(roundIndex, 0, game.rounds.length - 1);
  loadRound(game, roundIndex);
  return game;
}

export function togglePause(game) {
  if (game.mode === 'running') {
    game.mode = 'paused';
    game.message = 'Paused';
    game.lastAction = 'pause';
    return true;
  }

  if (game.mode === 'paused') {
    game.mode = 'running';
    game.message = `Round ${game.roundIndex + 1}/${game.rounds.length}: ${getRound(game).label}`;
    game.lastAction = 'resume';
    return true;
  }

  return false;
}

export function setFlagMode(game, enabled) {
  game.flagMode = Boolean(enabled);
  return game.flagMode;
}

export function getSuggestedOpener(game) {
  const round = getRound(game);
  return {
    row: Math.floor(round.rows / 2),
    col: Math.floor(round.cols / 2),
  };
}

function generateBoard(game, safeRow, safeCol) {
  const round = getRound(game);
  const excluded = new Set();

  for (let dr = -FIRST_CLICK_RADIUS; dr <= FIRST_CLICK_RADIUS; dr += 1) {
    for (let dc = -FIRST_CLICK_RADIUS; dc <= FIRST_CLICK_RADIUS; dc += 1) {
      const row = safeRow + dr;
      const col = safeCol + dc;
      if (inBounds(game, row, col)) {
        excluded.add(`${row},${col}`);
      }
    }
  }

  const candidates = [];
  for (let row = 0; row < round.rows; row += 1) {
    for (let col = 0; col < round.cols; col += 1) {
      if (!excluded.has(`${row},${col}`)) {
        candidates.push({ row, col });
      }
    }
  }

  const rng = createRng(mixSeed(game.seed, round.rows, round.cols, round.mines, game.roundIndex, safeRow, safeCol));

  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [candidates[index], candidates[swapIndex]] = [candidates[swapIndex], candidates[index]];
  }

  game.mineCoords = candidates.slice(0, round.mines);
  for (const mine of game.mineCoords) {
    game.board[mine.row][mine.col].mine = true;
  }

  for (let row = 0; row < round.rows; row += 1) {
    for (let col = 0; col < round.cols; col += 1) {
      const cell = game.board[row][col];
      if (cell.mine) {
        continue;
      }

      let adjacent = 0;
      forEachNeighbor(game, row, col, (neighbor) => {
        if (neighbor.mine) {
          adjacent += 1;
        }
      });
      cell.adjacent = adjacent;
    }
  }

  game.boardGenerated = true;
}

function stepPulses(game, ms) {
  const delta = Math.max(0, Math.floor(ms));
  if (delta === 0) {
    return;
  }

  for (const row of game.board) {
    for (const cell of row) {
      if (cell.pulseMs > 0) {
        cell.pulseMs = Math.max(0, cell.pulseMs - delta);
      }
    }
  }
}

function revealFlood(game, startRow, startCol) {
  const queue = [[startRow, startCol]];
  const visited = new Set();
  const revealed = [];

  while (queue.length > 0) {
    const [row, col] = queue.shift();
    const key = `${row},${col}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);

    const cell = game.board[row][col];
    if (cell.revealed || cell.flagged || cell.mine) {
      continue;
    }

    cell.revealed = true;
    cell.pulseMs = REVEAL_PULSE_MS;
    revealed.push(cell);
    game.safeCellsRemaining -= 1;
    game.revealedSafeCells += 1;

    if (cell.adjacent === 0) {
      forEachNeighbor(game, row, col, (neighbor) => {
        if (!neighbor.mine && !neighbor.revealed && !neighbor.flagged) {
          queue.push([neighbor.row, neighbor.col]);
        }
      });
    }
  }

  return revealed;
}

function autoFlagHiddenMines(game) {
  for (const { row, col } of game.mineCoords) {
    const cell = game.board[row][col];
    if (!cell.flagged) {
      cell.flagged = true;
      cell.pulseMs = FLAG_PULSE_MS;
      game.correctFlags += 1;
    }
  }
  game.flagsRemaining = 0;
}

function finishRound(game) {
  const round = getRound(game);
  autoFlagHiddenMines(game);
  const timeBonus = Math.max(120, 900 - Math.floor(game.roundElapsedMs / 110));
  const accuracyBonus = Math.max(0, round.mines - game.wrongFlags) * 18;
  const boardBonus = round.rows * round.cols * 2;
  const roundBonus = round.clearBonus + timeBonus + accuracyBonus + boardBonus;

  game.score += roundBonus;
  game.bestScore = Math.max(game.bestScore, game.score);
  game.clearedRounds = Math.max(game.clearedRounds, game.roundIndex + 1);
  game.roundScoreGained += roundBonus;
  game.lastAction = 'round-clear';

  if (game.roundIndex === game.rounds.length - 1) {
    game.mode = 'victory';
    game.message = 'All board-size variations cleared';
    return;
  }

  game.mode = 'round_clear';
  game.transitionMsRemaining = TRANSITION_DELAY_MS;
  game.message = `${round.label} cleared`;
}

function endRunOnMine(game, cell) {
  cell.revealed = true;
  cell.exploded = true;
  cell.pulseMs = REVEAL_PULSE_MS;
  game.explodedCell = { row: cell.row, col: cell.col };
  game.mode = 'lost';
  game.message = 'Mine detonated';
  game.lastAction = 'mine-hit';
}

export function revealCell(game, row, col) {
  if (!inBounds(game, row, col)) {
    return false;
  }

  if (game.mode !== 'running' && game.mode !== 'idle') {
    return false;
  }

  if (game.mode === 'idle') {
    restartRun(game);
  }

  const cell = game.board[row][col];
  if (cell.revealed || cell.flagged) {
    return false;
  }

  if (!game.boardGenerated) {
    generateBoard(game, row, col);
  }

  game.roundMoves += 1;

  if (cell.mine) {
    endRunOnMine(game, cell);
    return true;
  }

  const revealed = revealFlood(game, row, col);
  const cascadeGain = Math.max(0, revealed.length - 1) * CASCADE_BONUS;
  const revealGain = revealed.length * REVEAL_SCORE + cascadeGain;
  game.score += revealGain;
  game.bestScore = Math.max(game.bestScore, game.score);
  game.roundScoreGained += revealGain;
  game.lastAction = `reveal:${row},${col}`;

  if (game.safeCellsRemaining === 0) {
    finishRound(game);
  }

  return revealed.length > 0;
}

export function toggleFlag(game, row, col) {
  if (!inBounds(game, row, col)) {
    return false;
  }

  if (game.mode !== 'running' && game.mode !== 'idle') {
    return false;
  }

  if (game.mode === 'idle') {
    restartRun(game);
  }

  const cell = game.board[row][col];
  if (cell.revealed) {
    return false;
  }

  if (cell.flagged) {
    cell.flagged = false;
    cell.pulseMs = FLAG_PULSE_MS;
    game.flagsRemaining += 1;
    if (cell.mine) {
      game.correctFlags -= 1;
    } else {
      game.wrongFlags -= 1;
    }
  } else {
    if (game.flagsRemaining <= 0) {
      return false;
    }
    cell.flagged = true;
    cell.pulseMs = FLAG_PULSE_MS;
    game.flagsRemaining -= 1;
    if (cell.mine) {
      game.correctFlags += 1;
    } else {
      game.wrongFlags += 1;
    }
  }

  game.roundMoves += 1;
  game.lastAction = `flag:${row},${col}`;
  return true;
}

function advanceTransition(game, ms) {
  if (game.mode !== 'round_clear') {
    return;
  }

  game.transitionMsRemaining = Math.max(0, game.transitionMsRemaining - Math.max(0, Math.floor(ms)));
  if (game.transitionMsRemaining === 0) {
    loadRound(game, game.roundIndex + 1);
  }
}

export function advanceTime(game, ms) {
  const delta = Math.max(0, Math.floor(ms));
  stepPulses(game, delta);

  if (game.mode === 'running') {
    game.totalElapsedMs += delta;
    game.roundElapsedMs += delta;
    return game.totalElapsedMs;
  }

  if (game.mode === 'round_clear') {
    advanceTransition(game, delta);
  }

  return game.totalElapsedMs;
}

function tokenForCell(game, cell) {
  if (cell.exploded) {
    return 'X';
  }

  if (cell.revealed) {
    return cell.adjacent === 0 ? '0' : String(cell.adjacent);
  }

  if (cell.flagged) {
    if (game.mode === 'lost' && !cell.mine) {
      return '!';
    }
    return 'F';
  }

  if (game.mode === 'lost' && cell.mine) {
    return 'M';
  }

  return 'H';
}

export function renderGameToText(game) {
  const round = getRound(game);
  return JSON.stringify({
    mode: game.mode,
    message: game.message,
    score: game.score,
    flags_remaining: game.flagsRemaining,
    safe_cells_remaining: game.safeCellsRemaining,
    cleared_rounds: game.clearedRounds,
    round: {
      index: game.roundIndex + 1,
      total: game.rounds.length,
      label: round.label,
      rows: round.rows,
      cols: round.cols,
      mines: round.mines,
    },
    board_origin: 'row 0 is top, col 0 is left',
    total_time_seconds: Number((game.totalElapsedMs / 1000).toFixed(1)),
    round_time_seconds: Number((game.roundElapsedMs / 1000).toFixed(1)),
    transition_seconds_remaining:
      game.mode === 'round_clear' ? Number((game.transitionMsRemaining / 1000).toFixed(1)) : 0,
    flag_mode: game.flagMode,
    board: game.board.map((row) => row.map((cell) => tokenForCell(game, cell))),
  });
}

export function getDebugSnapshot(game) {
  return {
    mode: game.mode,
    roundIndex: game.roundIndex,
    round: { ...getRound(game) },
    score: game.score,
    flagsRemaining: game.flagsRemaining,
    safeCellsRemaining: game.safeCellsRemaining,
    suggestedOpener: getSuggestedOpener(game),
    cells: game.board.map((row) =>
      row.map((cell) => ({
        row: cell.row,
        col: cell.col,
        mine: cell.mine,
        adjacent: cell.adjacent,
        revealed: cell.revealed,
        flagged: cell.flagged,
        exploded: cell.exploded,
      }))
    ),
  };
}

export function getCellPresentation(game, row, col) {
  const cell = game.board[row][col];
  let text = '';
  let className = 'hidden';
  let ariaLabel = 'hidden cell';
  let valueLabel = 'hidden';

  if (cell.exploded) {
    text = 'X';
    className = 'exploded pulsing';
    ariaLabel = 'exploded mine';
    valueLabel = 'mine';
  } else if (cell.revealed) {
    text = cell.adjacent === 0 ? '' : String(cell.adjacent);
    className = `revealed${cell.pulseMs > 0 ? ' pulsing' : ''}`;
    ariaLabel = cell.adjacent === 0 ? 'revealed empty cell' : `revealed ${cell.adjacent}`;
    valueLabel = cell.adjacent === 0 ? '0' : String(cell.adjacent);
  } else if (cell.flagged) {
    text = game.mode === 'lost' && !cell.mine ? '!' : 'F';
    className = `${game.mode === 'lost' && !cell.mine ? 'incorrect-flag' : 'flagged'}${
      cell.pulseMs > 0 ? ' pulsing' : ''
    }`;
    ariaLabel = game.mode === 'lost' && !cell.mine ? 'incorrect flag' : 'flagged cell';
    valueLabel = 'flag';
  } else if (game.mode === 'lost' && cell.mine) {
    text = '*';
    className = 'mine';
    ariaLabel = 'mine';
    valueLabel = 'mine';
  }

  return { text, className, ariaLabel, valueLabel };
}

export function forceSolveCurrentRound(game) {
  if (game.mode === 'idle') {
    restartRun(game);
  }

  if (game.mode !== 'running') {
    return false;
  }

  if (!game.boardGenerated) {
    const opener = getSuggestedOpener(game);
    revealCell(game, opener.row, opener.col);
  }

  for (let row = 0; row < game.board.length; row += 1) {
    for (let col = 0; col < game.board[row].length; col += 1) {
      const cell = game.board[row][col];
      if (game.mode !== 'running') {
        return true;
      }
      if (!cell.mine && !cell.revealed) {
        revealCell(game, row, col);
      }
    }
  }

  return true;
}

export function forceSolveRun(game) {
  if (game.mode === 'idle') {
    restartRun(game);
  }

  let guard = 0;
  while (game.mode !== 'victory' && guard < game.rounds.length * 3) {
    if (game.mode === 'running') {
      forceSolveCurrentRound(game);
    } else if (game.mode === 'round_clear') {
      advanceTime(game, TRANSITION_DELAY_MS);
    } else {
      break;
    }
    guard += 1;
  }

  return game.mode === 'victory';
}
