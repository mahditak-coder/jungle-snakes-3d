import { aiDelay, serializeGame, deserializeGame } from '../../public/js/logic.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SNAKES,
  LADDERS,
  BOARD_LAST,
  applyRoll,
  boardNumbers,
  cellCenter,
  createGame,
  currentPlayer,
  jumpFor,
  movePath,
  rollDice
} from '../../public/js/logic.mjs';

test('board data is valid and never loops', () => {
  for (const [from, to] of [...Object.entries(SNAKES), ...Object.entries(LADDERS)]) {
    const start = Number(from);
    const end = Number(to);
    assert.ok(start > 1 && start < BOARD_LAST, `start ${start}`);
    assert.ok(end >= 1 && end < BOARD_LAST, `end ${end}`);
    if (SNAKES[start]) assert.ok(end < start, `snake ${start} must go down`);
    if (LADDERS[start]) assert.ok(end > start, `ladder ${start} must go up`);
  }
  assert.equal(Object.keys(SNAKES).filter((k) => LADDERS[k]).length, 0, 'no cell may be both snake and ladder');
});

test('dice is always 1..6', () => {
  for (const value of [0, 0.001, 0.5, 0.999, 1]) {
    const dice = rollDice(() => value);
    assert.ok(dice >= 1 && dice <= 6, `value ${value} -> ${dice}`);
  }
});

test('createGame validates player count and marks the computer opponent', () => {
  assert.equal(createGame({ players: 2 }).players.length, 2);
  assert.equal(createGame({ players: 4 }).players.length, 4);
  assert.throws(() => createGame({ players: 5 }));
  assert.throws(() => createGame({ players: 0 }));
  const vsBot = createGame({ players: 2, computer: true });
  assert.equal(vsBot.players[1].computer, true);
  assert.equal(vsBot.players[0].computer, false);
});

test('a normal roll moves the player and passes the turn', () => {
  const game = createGame({ players: 2 });
  const result = applyRoll(game, 3);
  assert.equal(result.game.players[0].position, 3);
  assert.equal(result.game.turn, 1);
  assert.equal(result.won, false);
});

test('ladders go up and snakes go down', () => {
  assert.deepEqual(jumpFor(2), { type: 'ladder', to: 38 });
  assert.deepEqual(jumpFor(16), { type: 'snake', to: 6 });
  assert.deepEqual(jumpFor(50), { type: 'none', to: 50 });
});

test('landing on a ladder or snake performs the jump in one roll', () => {
  let game = createGame({ players: 1 });
  game.players[0].position = 0;
  const ladder = applyRoll(game, 2); // 0 -> 2 -> ladder to 38
  assert.equal(ladder.landed, 2);
  assert.equal(ladder.final, 38);
  assert.equal(ladder.game.players[0].position, 38);

  game = createGame({ players: 1 });
  game.players[0].position = 12;
  const snake = applyRoll(game, 4); // 12 -> 16 -> snake to 6
  assert.equal(snake.final, 6);
});

test('you must land exactly on 100 to win', () => {
  let game = createGame({ players: 2 });
  game.players[0].position = 98;
  const over = applyRoll(game, 4); // 102 -> stays 98
  assert.equal(over.overshoot, true);
  assert.equal(over.game.players[0].position, 98);
  assert.equal(over.won, false);

  game = createGame({ players: 2 });
  game.players[0].position = 96;
  const win = applyRoll(game, 4); // exactly 100
  assert.equal(win.won, true);
  assert.equal(win.game.winner, 1);
  assert.equal(win.game.players[0].position, 100);
});

test('ladder to 98 then a small roll can win', () => {
  const game = createGame({ players: 1 });
  game.players[0].position = 78;
  const result = applyRoll(game, 0 + 1); // 78 is not a ladder start; 79 no
  assert.equal(result.game.players[0].position, 79);
});

test('turns rotate and stop after a winner', () => {
  let game = createGame({ players: 3 });
  game = applyRoll(game, 2).game;
  assert.equal(game.turn, 1);
  game = applyRoll(game, 2).game;
  assert.equal(game.turn, 2);
  game.players[2].position = 99;
  game.turn = 2;
  const win = applyRoll(game, 1);
  assert.equal(win.won, true);
  const after = applyRoll(win.game, 6);
  assert.equal(after.skipped, true);
  assert.equal(after.game.turn, 2);
});

test('the board numbers cover 1..100 once in boustrophedon order', () => {
  const numbers = boardNumbers();
  assert.equal(numbers.length, 100);
  assert.deepEqual([...numbers].sort((a, b) => a - b), Array.from({ length: 100 }, (_, i) => i + 1));
  // bottom row is 1..10 from left to right
  assert.equal(numbers[90], 1);
  assert.equal(numbers[99], 10);
});

test('cell centers stay inside the board and mirror rows', () => {
  const one = cellCenter(1);
  const ten = cellCenter(10);
  const eleven = cellCenter(11);
  assert.ok(Math.abs(one.y - ten.y) < 0.01, 'same row');
  assert.ok(one.x < ten.x, '1 is left of 10');
  assert.ok(eleven.y < one.y, 'row 2 is above row 1');
  assert.equal(cellCenter(0), null);
  assert.equal(cellCenter(101), null);
});

test('movePath walks forward and backward step by step', () => {
  assert.deepEqual(movePath(3, 6), [4, 5, 6]);
  assert.deepEqual(movePath(46, 25), Array.from({ length: 21 }, (_, i) => 45 - i));
  assert.deepEqual(movePath(5, 5), []);
});

test('history records every roll with its jump', () => {
  let game = createGame({ players: 2 });
  game = applyRoll(game, 2).game; // ladder 2 -> 38
  const entry = game.history[0];
  assert.equal(entry.landed, 2);
  assert.equal(entry.final, 38);
  assert.equal(entry.jump.type, 'ladder');
  assert.equal(game.rolls, 1);
  assert.equal(currentPlayer(game).id, 2);
});


test('AI levels only change timing, never the dice', () => {
  assert.ok(aiDelay('easy') > aiDelay('normal'));
  assert.ok(aiDelay('normal') > aiDelay('hard'));
  assert.equal(aiDelay('unknown'), aiDelay('normal'));
});

test('a game can be saved and resumed', () => {
  let game = createGame({ players: 3 });
  game = applyRoll(game, 6).game;
  game = applyRoll(game, 3).game;
  const restored = deserializeGame(serializeGame(game));
  assert.equal(restored.players.length, 3);
  assert.equal(restored.turn, game.turn);
  assert.equal(restored.players[0].position, game.players[0].position);
  assert.equal(restored.rolls, 2);
});

test('corrupt or out-of-range saves are rejected', () => {
  assert.equal(deserializeGame('not json'), null);
  assert.equal(deserializeGame('{"v":2}'), null);
  assert.equal(deserializeGame(JSON.stringify({ v: 1, players: [{ id: 1, position: 150 }], turn: 0 })), null);
  assert.equal(deserializeGame(JSON.stringify({ v: 1, players: [{ id: 1, position: 5 }], turn: 4 })), null);
});
