/**
 * منطق خالص مار و پله: بدون DOM، قابل تست با node:test.
 * شماره خانه از ۱ تا ۱۰۰؛ برای بردن باید دقیقاً روی ۱۰۰ فرود بیایی.
 */

export const BOARD_LAST = 100;

export const SNAKES = {
  16: 6,
  46: 25,
  49: 11,
  62: 19,
  64: 60,
  74: 53,
  89: 68,
  92: 88,
  95: 75,
  99: 80
};

export const LADDERS = {
  2: 38,
  7: 14,
  8: 31,
  15: 26,
  21: 42,
  28: 84,
  36: 44,
  51: 67,
  71: 91,
  78: 98
};

export const PLAYER_COLORS = ['#ff8a3d', '#c98b5e', '#7aa7ff', '#4cd137'];
export const PLAYER_EMOJIS = ['🐯', '🐵', '🐘', '🦜'];
export const PLAYER_NAMES = ['ببر', 'میمون', 'فیل', 'طوطی'];

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export function fa(value) {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

export function createGame({ players = 2, computer = false, names = null } = {}) {
  if (!Number.isInteger(players) || players < 1 || players > 4) {
    throw new Error('تعداد بازیکن باید بین ۱ تا ۴ باشد');
  }
  return {
    players: Array.from({ length: players }, (_, index) => ({
      id: index + 1,
      name: names?.[index] || (computer && index === 1 ? 'ربات 🤖' : PLAYER_NAMES[index] || `بازیکن ${fa(index + 1)}`),
      emoji: computer && index === 1 ? '🤖' : PLAYER_EMOJIS[index],
      color: PLAYER_COLORS[index],
      position: 0,
      computer: Boolean(computer && index === 1)
    })),
    turn: 0,
    winner: null,
    rolls: 0,
    history: []
  };
}

export function rollDice(rng = Math.random) {
  return Math.min(6, 1 + Math.floor(rng() * 6));
}

export function jumpFor(position) {
  if (SNAKES[position] !== undefined) return { type: 'snake', to: SNAKES[position] };
  if (LADDERS[position] !== undefined) return { type: 'ladder', to: LADDERS[position] };
  return { type: 'none', to: position };
}

export function currentPlayer(game) {
  return game.players[game.turn];
}

/**
 * یک تاس را اعمال می‌کند و وضعیت جدید را برمی‌گرداند.
 * اگر حرکت از ۱۰۰ رد شود، بازیکن سر جای خود می‌ماند.
 */
export function applyRoll(game, dice) {
  if (game.winner) return { game, player: null, dice, skipped: true, message: 'بازی تمام شده است' };
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) throw new Error('تاس باید بین ۱ و ۶ باشد');

  const player = currentPlayer(game);
  const from = player.position;
  const requested = from + dice;
  const overshoot = requested > BOARD_LAST;
  const landed = overshoot ? from : requested;
  const jump = landed > 0 ? jumpFor(landed) : { type: 'none', to: landed };
  const final = jump.to;
  const won = final === BOARD_LAST;

  const players = game.players.map((p) => (p.id === player.id ? { ...p, position: final } : p));
  const next = {
    ...game,
    players,
    rolls: game.rolls + 1,
    winner: won ? player.id : null,
    turn: won ? game.turn : (game.turn + 1) % game.players.length,
    history: [...game.history, { player: player.id, dice, from, landed, jump, final, overshoot }]
  };

  let message = `${player.name} تاس ${fa(dice)} آورد`;
  if (overshoot) message += ' و چون از ۱۰۰ رد می‌شد، سر جایش ماند';
  else if (jump.type === 'ladder') message += ` و از نردبان ${fa(landed)} به ${fa(final)} رفت! 🪜`;
  else if (jump.type === 'snake') message += ` و مار از ${fa(landed)} به ${fa(final)} بردش! 🐍`;
  else if (won) message += ' و برنده شد! 🎉';

  return { game: next, player: player.id, dice, from, landed, jump, final, won, overshoot, message };
}

/** مسیر خانه‌به‌خانه برای انیمیشن حرکت (بدون پرش مار/نردبان). */
export function movePath(from, to) {
  const path = [];
  if (to >= from) {
    for (let n = from + 1; n <= to; n += 1) path.push(n);
  } else {
    for (let n = from - 1; n >= to; n -= 1) path.push(n);
  }
  return path;
}

/** مختصات مرکز هر خانه روی تخته ۱۰×۱۰ (۰ تا ۱۰۰ درصد). */
export function cellCenter(position) {
  if (position < 1 || position > BOARD_LAST) return null;
  const row = Math.floor((position - 1) / 10); // 0 از پایین
  const inRow = (position - 1) % 10;
  const col = row % 2 === 0 ? inRow : 9 - inRow;
  const displayRow = 9 - row; // از بالا
  return { x: ((col + 0.5) / 10) * 100, y: ((displayRow + 0.5) / 10) * 100, col, row: displayRow };
}

/** ترتیب نمایش خانه‌ها از بالا-چپ تا پایین-راست. */
export function boardNumbers() {
  const numbers = [];
  for (let displayRow = 0; displayRow < 10; displayRow += 1) {
    const row = 9 - displayRow;
    const line = [];
    for (let i = 0; i < 10; i += 1) line.push(row * 10 + (row % 2 === 0 ? i + 1 : 10 - i));
    numbers.push(...line);
  }
  return numbers;
}

export const AI_LEVELS = {
  easy: { label: 'آسان', delay: 1700, style: 'کنجکاو' },
  normal: { label: 'متوسط', delay: 1100, style: 'رقابتی' },
  hard: { label: 'سخت', delay: 650, style: 'حسابگر' }
};

/** سطح سختی فقط رفتار و زمان‌بندی را عوض می‌کند؛ تاس هرگز دست‌کاری نمی‌شود. */
export function aiDelay(difficulty = 'normal') {
  return (AI_LEVELS[difficulty] || AI_LEVELS.normal).delay;
}

export function serializeGame(game) {
  return JSON.stringify({ v: 1, players: game.players, turn: game.turn, winner: game.winner, rolls: game.rolls, history: game.history });
}

export function deserializeGame(text) {
  try {
    const data = JSON.parse(text);
    if (!data || data.v !== 1) return null;
    if (!Array.isArray(data.players) || data.players.length < 1 || data.players.length > 4) return null;
    const players = data.players.map((player) => ({
      id: Number(player.id),
      name: String(player.name || ''),
      emoji: String(player.emoji || '🐯'),
      color: String(player.color || '#ff8a3d'),
      position: Number(player.position) || 0,
      computer: Boolean(player.computer)
    }));
    if (players.some((player) => !player.id || !Number.isFinite(player.position) || player.position < 0 || player.position > 100)) return null;
    const turn = Number(data.turn) || 0;
    if (turn < 0 || turn >= players.length) return null;
    return {
      players,
      turn,
      winner: data.winner || null,
      rolls: Number(data.rolls) || 0,
      history: Array.isArray(data.history) ? data.history : []
    };
  } catch {
    return null;
  }
}
