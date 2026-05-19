import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';

const root = process.cwd();
const outDir = path.join(root, 'artifacts', 'playwright');
const gifDir = path.join(root, 'assets', 'gifs');

mkdirSync(outDir, { recursive: true });
mkdirSync(gifDir, { recursive: true });

const server = spawn('pnpm', ['dev', '--host', '127.0.0.1', '--port', '4173'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});

let ready = false;
const logs = [];

function collect(chunk) {
  const text = chunk.toString();
  logs.push(text);
  if (text.includes('http://127.0.0.1:4173')) {
    ready = true;
  }
}

server.stdout.on('data', collect);
server.stderr.on('data', collect);

async function waitReady(timeoutMs = 30000) {
  const startedAt = Date.now();
  while (!ready) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('dev server did not become ready in time');
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

function writeJson(fileName, payload) {
  writeFileSync(path.join(outDir, fileName), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

async function getTextState(page) {
  return JSON.parse(await page.evaluate(() => window.render_game_to_text()));
}

async function getDebug(page) {
  return page.evaluate(() => window.__dailyClassicGame.getDebugSnapshot());
}

async function advance(page, ms) {
  await page.evaluate((delta) => {
    window.advanceTime(delta);
  }, ms);
}

async function cellCenter(page, row, col) {
  return page.evaluate(
    ([targetRow, targetCol]) => window.__dailyClassicGame.getCellCenter(targetRow, targetCol),
    [row, col]
  );
}

function findFlagTarget(snapshot) {
  const revealed = new Set(
    snapshot.cells.flat().filter((cell) => cell.revealed).map((cell) => `${cell.row},${cell.col}`)
  );

  return snapshot.cells
    .flat()
    .find((cell) =>
      cell.mine &&
      [
        [cell.row - 1, cell.col],
        [cell.row + 1, cell.col],
        [cell.row, cell.col - 1],
        [cell.row, cell.col + 1],
      ].some(([row, col]) => revealed.has(`${row},${col}`))
    );
}

function findSafeTargets(snapshot, count = 3) {
  return snapshot.cells
    .flat()
    .filter((cell) => !cell.mine && !cell.revealed)
    .sort((left, right) => {
      const byAdjacent = left.adjacent - right.adjacent;
      if (byAdjacent !== 0) {
        return byAdjacent;
      }
      return left.row - right.row || left.col - right.col;
    })
    .slice(0, count);
}

function createGif(framesDir, outputFile) {
  const result = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      '7',
      '-i',
      path.join(framesDir, 'frame-%02d.png'),
      '-vf',
      'scale=1100:-1:flags=lanczos',
      outputFile,
    ],
    { encoding: 'utf8' }
  );

  if (result.status !== 0) {
    throw new Error(`ffmpeg failed for ${outputFile}: ${result.stderr || result.stdout}`);
  }
}

async function captureFrames(page, clipName, steps) {
  const framesDir = path.join(outDir, `frames-${clipName}`);
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });

  for (let index = 0; index < steps.length; index += 1) {
    await steps[index]();
    await page.screenshot({
      path: path.join(framesDir, `frame-${String(index).padStart(2, '0')}.png`),
      fullPage: true,
    });
  }

  return framesDir;
}

async function clickBoardCell(page, row, col, payload, button = 'left') {
  const center = await cellCenter(page, row, col);
  if (!center) {
    throw new Error(`missing cell center for ${row},${col}`);
  }
  await page.mouse.click(center.x, center.y, { button });
  payload.push({
    buttons: [button === 'right' ? 'right_mouse_button' : 'left_mouse_button'],
    mouse_x: center.x,
    mouse_y: center.y,
    frames: 4,
  });
  await advance(page, 120);
  return center;
}

(async () => {
  let browser;
  try {
    await waitReady();

    browser = await chromium.launch({ headless: true });
    const payload = [];

    const page = await browser.newPage({ viewport: { width: 1510, height: 1280 } });
    await page.goto('http://127.0.0.1:4173/?manual_clock=1', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => typeof window.advanceTime === 'function');
    await page.waitForFunction(() => typeof window.render_game_to_text === 'function');

    await page.getByRole('button', { name: 'Start Run' }).click();
    const opener = await page.evaluate(() => window.__dailyClassicGame.getSuggestedOpener());
    await clickBoardCell(page, opener.row, opener.col, payload, 'left');

    const openingDebug = await getDebug(page);
    const flagTarget = findFlagTarget(openingDebug);
    if (flagTarget) {
      await clickBoardCell(page, flagTarget.row, flagTarget.col, payload, 'right');
    }

    const safeTargets = findSafeTargets(await getDebug(page), 2);
    for (const target of safeTargets) {
      await clickBoardCell(page, target.row, target.col, payload, 'left');
    }

    const openingFrames = await captureFrames(page, 'opening-cascade', [
      async () => {},
      async () => {
        await advance(page, 120);
      },
      async () => {
        const extraSafe = findSafeTargets(await getDebug(page), 1)[0];
        if (extraSafe) {
          await clickBoardCell(page, extraSafe.row, extraSafe.col, payload, 'left');
        }
      },
      async () => {
        await advance(page, 160);
      },
    ]);

    const openingState = await getTextState(page);
    await page.screenshot({ path: path.join(outDir, 'shot-0-opening-cascade.png'), fullPage: true });
    writeJson('state-0-opening-cascade.json', openingState);

    await page.evaluate(() => {
      window.__dailyClassicGame.solveCurrentRound();
    });

    const promotionFrames = await captureFrames(page, 'board-promotion', [
      async () => {},
      async () => {
        await advance(page, 280);
      },
      async () => {
        await advance(page, 280);
      },
      async () => {
        await advance(page, 280);
      },
      async () => {
        await advance(page, 280);
      },
      async () => {
        await advance(page, 280);
      },
    ]);

    const relayState = await getTextState(page);
    await page.screenshot({ path: path.join(outDir, 'shot-1-board-promotion.png'), fullPage: true });
    writeJson('state-1-board-promotion.json', relayState);

    await page.keyboard.press('KeyP');
    const pausedBefore = await getTextState(page);
    await advance(page, 1200);
    const pausedAfter = await getTextState(page);
    await page.screenshot({ path: path.join(outDir, 'shot-2-paused-proof.png'), fullPage: true });
    writeJson('state-2-paused-proof.json', { pausedBefore, pausedAfter });
    await page.keyboard.press('KeyP');
    await page.close();

    const commandPage = await browser.newPage({ viewport: { width: 1510, height: 1280 } });
    await commandPage.goto('http://127.0.0.1:4173/?manual_clock=1&autostart=1&start_round=3', {
      waitUntil: 'networkidle',
    });
    await commandPage.waitForFunction(() => typeof window.advanceTime === 'function');

    const commandOpener = await commandPage.evaluate(() => window.__dailyClassicGame.getSuggestedOpener());
    await clickBoardCell(commandPage, commandOpener.row, commandOpener.col, payload, 'left');

    const commandFlag = findFlagTarget(await getDebug(commandPage));
    if (commandFlag) {
      await clickBoardCell(commandPage, commandFlag.row, commandFlag.col, payload, 'right');
    }

    const commandFrames = await captureFrames(commandPage, 'command-grid', [
      async () => {},
      async () => {
        const nextSafe = findSafeTargets(await getDebug(commandPage), 1)[0];
        if (nextSafe) {
          await clickBoardCell(commandPage, nextSafe.row, nextSafe.col, payload, 'left');
        }
      },
      async () => {
        await advance(commandPage, 160);
      },
      async () => {
        const nextSafe = findSafeTargets(await getDebug(commandPage), 1)[0];
        if (nextSafe) {
          await clickBoardCell(commandPage, nextSafe.row, nextSafe.col, payload, 'left');
        }
      },
      async () => {
        await advance(commandPage, 160);
      },
    ]);

    const commandState = await getTextState(commandPage);
    await commandPage.screenshot({ path: path.join(outDir, 'shot-3-command-grid.png'), fullPage: true });
    writeJson('state-3-command-grid.json', commandState);

    await commandPage.evaluate(() => {
      window.__dailyClassicGame.solveCurrentRound();
    });
    const victoryState = await getTextState(commandPage);
    await commandPage.screenshot({ path: path.join(outDir, 'shot-4-victory.png'), fullPage: true });
    writeJson('state-4-victory.json', victoryState);
    writeFileSync(path.join(outDir, 'render_game_to_text.txt'), `${JSON.stringify(victoryState, null, 2)}\n`, 'utf8');

    createGif(openingFrames, path.join(gifDir, 'clip-01-opening-cascade.gif'));
    createGif(promotionFrames, path.join(gifDir, 'clip-02-board-promotion.gif'));
    createGif(commandFrames, path.join(gifDir, 'clip-03-command-grid.gif'));

    [openingFrames, promotionFrames, commandFrames].forEach((directory) => {
      rmSync(directory, { recursive: true, force: true });
    });

    writeJson('action_payload.json', payload);
    writeFileSync(
      path.join(root, 'docs', 'plans', 'playwright-actions.json'),
      `${JSON.stringify(payload, null, 2)}\n`,
      'utf8'
    );
    writeFileSync(path.join(outDir, 'dev-server.log'), logs.join(''), 'utf8');

    await commandPage.close();
    await browser.close();
    server.kill('SIGTERM');
    console.log('playwright capture complete');
  } catch (error) {
    writeFileSync(path.join(outDir, 'dev-server.log'), logs.join(''), 'utf8');
    if (browser) {
      await browser.close();
    }
    server.kill('SIGTERM');
    console.error(error);
    process.exit(1);
  }
})();
