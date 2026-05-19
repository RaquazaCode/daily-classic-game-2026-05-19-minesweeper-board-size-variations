import {
  ROUND_CONFIGS,
  DEFAULT_SEED,
  advanceTime,
  createGame,
  forceSolveCurrentRound,
  getCellPresentation,
  getDebugSnapshot,
  getSuggestedOpener,
  hardResetToIdle,
  renderGameToText,
  restartRun,
  revealCell,
  setFlagMode,
  startGame,
  startRoundShowcase,
  toggleFlag,
  togglePause,
} from './game-core.js';

const query = new URLSearchParams(window.location.search);
const bootRoundIndex = Math.min(
  Math.max((Number.parseInt(query.get('start_round') || '1', 10) || 1) - 1, 0),
  ROUND_CONFIGS.length - 1
);
const seed = Number.parseInt(query.get('seed') || String(DEFAULT_SEED), 10) || DEFAULT_SEED;
const manualClock = query.get('manual_clock') === '1';
const autoStart = query.get('autostart') === '1' || query.get('scripted_demo') === '1';

const game = createGame({ seed, startRoundIndex: bootRoundIndex });
const app = document.querySelector('#app');

app.innerHTML = `
  <main class="page-shell">
    <section class="intro-panel">
      <div class="intro-copy">
        <p class="eyebrow">Daily Classic Game</p>
        <h1>Minesweeper: Board-Size Variations</h1>
        <p class="copy">
          Clear a compact rookie field, a relay field, and a command grid in one deterministic run.
          Every cleared board widens the minefield, so the twist is not extra chaos, it is scale.
        </p>
      </div>
      <div class="stat-grid">
        <article class="stat-card">
          <span>Run Score</span>
          <strong id="score">0</strong>
        </article>
        <article class="stat-card">
          <span>Round</span>
          <strong id="roundLabel">Rookie Sweep</strong>
        </article>
        <article class="stat-card">
          <span>Flags</span>
          <strong id="flagsRemaining">0</strong>
        </article>
        <article class="stat-card">
          <span>Safe Cells</span>
          <strong id="safeRemaining">0</strong>
        </article>
        <article class="stat-card">
          <span>Clock</span>
          <strong id="clock">00:00.0</strong>
        </article>
        <article class="stat-card">
          <span>Cleared</span>
          <strong id="clearedRounds">0/3</strong>
        </article>
      </div>
      <div class="control-row">
        <button id="startBtn" class="primary">Start Run</button>
        <button id="pauseBtn">Pause</button>
        <button id="restartBtn">Restart</button>
        <button id="flagModeBtn">Flag Mode: Off</button>
        <button id="fullscreenBtn">Fullscreen</button>
      </div>
      <div class="rung-row" id="rungRow"></div>
    </section>

    <section class="board-panel">
      <header class="board-header">
        <div>
          <p class="eyebrow">Status</p>
          <h2 id="modeHeading">Press Start to begin</h2>
        </div>
        <p class="board-copy" id="modeCopy">
          Left click reveals. Right click flags. Press P to pause, R to restart, and Shift+R for the title reset.
        </p>
      </header>

      <div class="board-wrap">
        <div class="board" id="board"></div>
        <div class="overlay" id="overlay"></div>
      </div>

      <footer class="legend-row">
        <span>Desktop: left click reveal, right click flag.</span>
        <span>Mobile: toggle Flag Mode, then tap cells.</span>
        <span>First click is always a safe cascade.</span>
      </footer>
    </section>
  </main>
`;

const refs = {
  board: document.querySelector('#board'),
  clearedRounds: document.querySelector('#clearedRounds'),
  clock: document.querySelector('#clock'),
  flagModeBtn: document.querySelector('#flagModeBtn'),
  flagsRemaining: document.querySelector('#flagsRemaining'),
  fullscreenBtn: document.querySelector('#fullscreenBtn'),
  modeCopy: document.querySelector('#modeCopy'),
  modeHeading: document.querySelector('#modeHeading'),
  overlay: document.querySelector('#overlay'),
  pauseBtn: document.querySelector('#pauseBtn'),
  restartBtn: document.querySelector('#restartBtn'),
  roundLabel: document.querySelector('#roundLabel'),
  rungRow: document.querySelector('#rungRow'),
  safeRemaining: document.querySelector('#safeRemaining'),
  score: document.querySelector('#score'),
  startBtn: document.querySelector('#startBtn'),
};

function formatClock(ms) {
  const totalTenths = Math.floor(ms / 100);
  const mins = Math.floor(totalTenths / 600)
    .toString()
    .padStart(2, '0');
  const secs = Math.floor((totalTenths % 600) / 10)
    .toString()
    .padStart(2, '0');
  return `${mins}:${secs}.${totalTenths % 10}`;
}

function readRoundLabel() {
  const round = game.rounds[game.roundIndex];
  return `${round.label} (${round.rows}x${round.cols})`;
}

function renderRungs() {
  refs.rungRow.innerHTML = '';
  game.rounds.forEach((round, index) => {
    const chip = document.createElement('div');
    const stateClass =
      index < game.clearedRounds ? 'cleared' : index === game.roundIndex ? 'active' : 'waiting';
    chip.className = `rung-chip ${stateClass}`;
    chip.innerHTML = `
      <strong>${round.label}</strong>
      <span>${round.rows}x${round.cols} · ${round.mines} mines</span>
    `;
    refs.rungRow.append(chip);
  });
}

function renderBoard() {
  const round = game.rounds[game.roundIndex];
  refs.board.style.setProperty('--cols', String(round.cols));
  refs.board.innerHTML = '';

  game.board.forEach((row) => {
    row.forEach((cell) => {
      const button = document.createElement('button');
      const presentation = getCellPresentation(game, cell.row, cell.col);
      button.type = 'button';
      button.className = `cell ${presentation.className}`;
      button.dataset.row = String(cell.row);
      button.dataset.col = String(cell.col);
      button.dataset.value = presentation.valueLabel;
      button.textContent = presentation.text;
      button.disabled = game.mode === 'round_clear';
      button.setAttribute(
        'aria-label',
        `row ${cell.row + 1}, col ${cell.col + 1}, ${presentation.ariaLabel}`
      );
      refs.board.append(button);
    });
  });
}

function renderOverlay() {
  const showOverlay = ['idle', 'paused', 'round_clear', 'lost', 'victory'].includes(game.mode);
  refs.overlay.classList.toggle('visible', showOverlay);
  refs.overlay.innerHTML = '';

  if (!showOverlay) {
    return;
  }

  const body = document.createElement('div');
  body.className = 'overlay-card';

  const heading = document.createElement('h3');
  heading.textContent = game.mode === 'victory' ? 'Variation Ladder Cleared' : readRoundLabel();
  body.append(heading);

  const text = document.createElement('p');
  const countdown =
    game.mode === 'round_clear'
      ? ` Next board in ${(game.transitionMsRemaining / 1000).toFixed(1)}s.`
      : '';
  text.textContent = `${game.message}${countdown}`;
  body.append(text);

  refs.overlay.append(body);
}

function render() {
  refs.score.textContent = String(game.score);
  refs.roundLabel.textContent = readRoundLabel();
  refs.flagsRemaining.textContent = String(game.flagsRemaining);
  refs.safeRemaining.textContent = String(game.safeCellsRemaining);
  refs.clock.textContent = formatClock(game.totalElapsedMs);
  refs.clearedRounds.textContent = `${game.clearedRounds}/${game.rounds.length}`;
  refs.modeHeading.textContent = game.message;
  refs.modeCopy.textContent =
    game.mode === 'round_clear'
      ? 'A cleared board banks a time bonus and then widens into the next variation automatically.'
      : game.mode === 'victory'
        ? 'Every board size is cleared. Press R to run the ladder again or Shift+R for the title reset.'
        : game.mode === 'lost'
          ? 'The clicked mine is exposed. Press R to replay the whole run from the opening board.'
          : game.flagMode
            ? 'Flag Mode is on. Tap cells to place or remove flags, or right click on desktop at any time.'
            : 'Left click reveals. Right click flags. Press P to pause, R to restart, and Shift+R for the title reset.';
  refs.pauseBtn.textContent = game.mode === 'paused' ? 'Resume' : 'Pause';
  refs.flagModeBtn.textContent = `Flag Mode: ${game.flagMode ? 'On' : 'Off'}`;
  refs.startBtn.textContent =
    game.mode === 'idle' ? 'Start Run' : game.mode === 'victory' ? 'Run Again' : 'Restart Run';

  renderRungs();
  renderBoard();
  renderOverlay();
}

function ensureRunningRound(cellRow, cellCol) {
  if (game.mode === 'idle') {
    startGame(game, { roundIndex: game.bootRoundIndex });
  }

  if (game.flagMode) {
    toggleFlag(game, cellRow, cellCol);
  } else {
    revealCell(game, cellRow, cellCol);
  }

  render();
}

function handleCellEvent(row, col, useFlag) {
  if (game.mode === 'idle') {
    startGame(game, { roundIndex: game.bootRoundIndex });
  }

  if (useFlag) {
    toggleFlag(game, row, col);
  } else {
    revealCell(game, row, col);
  }

  render();
}

refs.board.addEventListener('click', (event) => {
  const target = event.target.closest('button[data-row]');
  if (!target) {
    return;
  }
  const row = Number.parseInt(target.dataset.row || '-1', 10);
  const col = Number.parseInt(target.dataset.col || '-1', 10);
  ensureRunningRound(row, col);
});

refs.board.addEventListener('contextmenu', (event) => {
  const target = event.target.closest('button[data-row]');
  if (!target) {
    return;
  }
  event.preventDefault();
  const row = Number.parseInt(target.dataset.row || '-1', 10);
  const col = Number.parseInt(target.dataset.col || '-1', 10);
  handleCellEvent(row, col, true);
});

refs.startBtn.addEventListener('click', () => {
  restartRun(game);
  render();
});

refs.pauseBtn.addEventListener('click', () => {
  togglePause(game);
  render();
});

refs.restartBtn.addEventListener('click', () => {
  restartRun(game);
  render();
});

refs.flagModeBtn.addEventListener('click', () => {
  setFlagMode(game, !game.flagMode);
  render();
});

async function toggleFullscreen() {
  const root = document.documentElement;
  if (!document.fullscreenElement) {
    await root.requestFullscreen();
  } else {
    await document.exitFullscreen();
  }
}

refs.fullscreenBtn.addEventListener('click', () => {
  toggleFullscreen().catch(() => {});
});

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();

  if (event.key === 'Enter' && game.mode === 'idle') {
    restartRun(game);
    render();
    return;
  }

  if (key === 'p') {
    togglePause(game);
    render();
    return;
  }

  if (key === 'f') {
    toggleFullscreen().catch(() => {});
    return;
  }

  if (key === 'g') {
    setFlagMode(game, !game.flagMode);
    render();
    return;
  }

  if (key === 'r' && event.shiftKey) {
    hardResetToIdle(game);
    render();
    return;
  }

  if (key === 'r') {
    restartRun(game);
    render();
  }
});

if (!manualClock) {
  window.setInterval(() => {
    advanceTime(game, 100);
    render();
  }, 100);
}

window.advanceTime = (ms) => {
  advanceTime(game, ms);
  render();
  return game.totalElapsedMs;
};

window.render_game_to_text = () => renderGameToText(game);

window.__dailyClassicGame = {
  getDebugSnapshot: () => getDebugSnapshot(game),
  getSuggestedOpener: () => getSuggestedOpener(game),
  getCellCenter: (row, col) => {
    const button = refs.board.querySelector(`button[data-row="${row}"][data-col="${col}"]`);
    if (!button) {
      return null;
    }
    const rect = button.getBoundingClientRect();
    return {
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
    };
  },
  revealCell: (row, col) => {
    revealCell(game, row, col);
    render();
    return getDebugSnapshot(game);
  },
  toggleFlag: (row, col) => {
    toggleFlag(game, row, col);
    render();
    return getDebugSnapshot(game);
  },
  solveCurrentRound: () => {
    forceSolveCurrentRound(game);
    render();
    return getDebugSnapshot(game);
  },
  startRoundShowcase: (roundIndex) => {
    startRoundShowcase(game, roundIndex);
    render();
    return getDebugSnapshot(game);
  },
};

if (autoStart) {
  startRoundShowcase(game, bootRoundIndex);
}

render();
