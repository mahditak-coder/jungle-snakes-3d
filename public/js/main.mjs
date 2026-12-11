import { createGame, applyRoll, rollDice, currentPlayer, movePath, fa, aiDelay, serializeGame, deserializeGame } from './logic.mjs';
import { createJungle } from './scene.mjs';
import { playSound, isMuted, toggleMute, startMusic } from './audio.mjs';

const $ = (id) => document.getElementById(id);
const els = {
  stage: $('stage'),
  turn: $('turn'),
  menu: $('menu'),
  panel: document.querySelector('.panel'),
  panelMore: $('panel-more'),
  diceValue: $('dice-value'),
  roll: $('roll'),
  log: $('log'),
  start: $('start'),
  startButton: $('start-button'),
  win: $('win'),
  winnerTitle: $('winner-title'),
  winnerText: $('winner-text'),
  again: $('again-button'),
  change: $('change-button'),
  restart: $('restart'),
  settings: $('settings'),
  sound: $('sound'),
  playersChoice: $('players-choice'),
  difficultyChoice: $('difficulty-choice'),
  resume: $('resume-button'),
  computer: $('computer')
};

const settings = { players: 2, computer: false, difficulty: 'normal' };
const SAVE_KEY = 'jungle-save';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let game = null;
let jungle = null;
let animating = false;
let autoTimer = null;

try {
  jungle = createJungle(els.stage);
} catch (error) {
  console.error('[3D] WebGL failed:', error);
  els.stage.innerHTML = '<p class="webgl-error">مرورگر شما نمایش سه‌بعدی را پشتیبانی نمی‌کند. از Chrome یا Firefox جدید استفاده کنید.</p>';
  jungle = { setCharacters() {}, setCharacterPosition() {}, hopPath: async () => {}, jumpTo: async () => {}, rollDice: async () => {}, celebrate() {}, placeAll() {}, debug: () => ({}), dispose() {} };
}

const params = new URLSearchParams(window.location.search);
const debugMode = params.get('debug') === '1';
const urlPlayers = Number(params.get('players'));
if (urlPlayers >= 2 && urlPlayers <= 4) settings.players = urlPlayers;

function writeDebug(extra = {}) {
  if (!debugMode) return;
  let output = $('debug-output');
  if (!output) {
    output = document.createElement('pre');
    output.id = 'debug-output';
    output.hidden = true;
    document.body.appendChild(output);
  }
  output.textContent = JSON.stringify({
    turn: game?.turn,
    winner: game?.winner,
    positions: game?.players.map((p) => ({ id: p.id, name: p.name, position: p.position })),
    scene: jungle.debug(),
    ...extra
  });
}

function setRollEnabled(enabled) {
  els.roll.disabled = !enabled || animating || !game || Boolean(game.winner);
}

function updateTurn() {
  const player = currentPlayer(game);
  els.turn.replaceChildren();
  const dot = document.createElement('span');
  dot.className = 'turn-dot';
  dot.style.background = player.color;
  els.turn.append(dot, player.emoji);
  els.turn.setAttribute('aria-label', `نوبت: ${player.name}`);
  els.turn.style.borderColor = player.color;
  setRollEnabled(!player.computer);
  clearTimeout(autoTimer);
  if (player.computer && !game.winner) autoTimer = setTimeout(doRoll, aiDelay(settings.difficulty));
  writeDebug({ action: 'turn' });
}

function log(message, tone = '') {
  const item = document.createElement('li');
  item.className = `log-item ${tone}`;
  item.textContent = message;
  els.log.prepend(item);
  while (els.log.children.length > 7) els.log.lastElementChild.remove();
}

async function doRoll() {
  if (!game || animating || game.winner) return;
  clearTimeout(autoTimer);
  animating = true;
  setRollEnabled(false);
  const mover = currentPlayer(game);
  const dice = rollDice();
  playSound('click');
  await jungle.rollDice(dice);
  els.diceValue.textContent = fa(dice);

  const result = applyRoll(game, dice);
  const before = game;
  game = result.game;
  await jungle.hopPath(mover.id, movePath(before.players[before.turn].position, result.landed));
  if (result.jump.type !== 'none') {
    playSound(result.jump.type);
    await jungle.jumpTo(mover.id, result.final, result.jump.type);
  } else {
    playSound('tick');
  }
  for (const player of game.players) jungle.setCharacterPosition(player.id, player.position);
  log(result.message, result.jump.type === 'snake' ? 'snake' : result.jump.type === 'ladder' ? 'ladder' : result.won ? 'win' : '');
  try {
    localStorage.setItem(SAVE_KEY, serializeGame(game));
  } catch {
    /* ignore */
  }
  animating = false;
  writeDebug({ action: 'roll', dice, result: { final: result.final, jump: result.jump.type, won: result.won } });
  if (result.won) {
    win(result.player);
    return;
  }
  updateTurn();
}

function win(playerId) {
  const player = game.players.find((p) => p.id === playerId);
  jungle.celebrate(playerId);
  els.winnerTitle.textContent = `🎉 ${player.emoji} ${player.name} برنده شد!`;
  els.winnerText.textContent = 'به قهرمان جنگل رسید! می‌توانی دوباره بازی کنی یا بازیکن‌ها را عوض کنی.';
  els.win.hidden = false;
  playSound('win');
  setRollEnabled(false);
}

function startGame() {
  clearTimeout(autoTimer);
  animating = false;
  els.start.hidden = true;
  els.win.hidden = true;
  els.log.replaceChildren();
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
  game = createGame(settings);
  jungle.setCharacters(game.players.map((p, index) => ({ id: p.id, animal: index })));
  for (const player of game.players) jungle.setCharacterPosition(player.id, 0);
  els.diceValue.textContent = '؟';
  updateTurn();
  startMusic();
  log('ماجراجویی شروع شد! تاس بریز 🎲');
}

els.roll.addEventListener('click', doRoll);
els.menu.addEventListener('click', () => {
  const open = els.panel.classList.toggle('is-open');
  els.menu.setAttribute('aria-expanded', String(open));
  els.panelMore.hidden = !open;
});
els.startButton.addEventListener('click', startGame);
els.again.addEventListener('click', startGame);
els.change.addEventListener('click', () => {
  clearTimeout(autoTimer);
  els.win.hidden = true;
  els.start.hidden = false;
});
els.restart.addEventListener('click', startGame);
els.settings.addEventListener('click', () => {
  clearTimeout(autoTimer);
  els.start.hidden = false;
  els.win.hidden = true;
});
els.sound.addEventListener('click', () => {
  const muted = toggleMute();
  els.sound.textContent = muted ? '🔇' : '🔊';
  els.sound.setAttribute('aria-pressed', String(muted));
});
els.computer.addEventListener('change', () => {
  settings.computer = els.computer.checked;
});
els.difficultyChoice.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-difficulty]');
  if (!button) return;
  settings.difficulty = button.dataset.difficulty;
  for (const chip of els.difficultyChoice.querySelectorAll('button')) chip.setAttribute('aria-pressed', String(chip === button));
});

els.resume.addEventListener('click', () => {
  let saved = null;
  try {
    saved = deserializeGame(localStorage.getItem(SAVE_KEY) || '');
  } catch {
    saved = null;
  }
  if (!saved) return;
  game = saved;
  els.start.hidden = true;
  jungle.setCharacters(game.players.map((player, index) => ({ id: player.id, animal: index })));
  for (const player of game.players) jungle.setCharacterPosition(player.id, player.position);
  updateTurn();
});

els.playersChoice.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-players]');
  if (!button) return;
  settings.players = Number(button.dataset.players);
  for (const chip of els.playersChoice.querySelectorAll('button')) {
    chip.setAttribute('aria-pressed', String(chip === button));
  }
});

document.getElementById('quality')?.addEventListener('click', () => {
  const current = localStorage.getItem('jungle-quality') || 'high';
  localStorage.setItem('jungle-quality', current === 'high' ? 'low' : 'high');
  window.location.reload();
});

els.sound.textContent = isMuted() ? '🔇' : '🔊';
els.sound.setAttribute('aria-pressed', String(isMuted()));
els.turn.textContent = 'برای شروع، دکمه شروع ماجراجویی را بزن';

if (params.get('auto') === '1') {
  startGame();
  setTimeout(doRoll, 600);
}
await sleep(0);

try {
  if (deserializeGame(localStorage.getItem(SAVE_KEY) || '')) els.resume.hidden = false;
} catch {
  /* ignore */
}
