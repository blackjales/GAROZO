const test = require('node:test');
const assert = require('node:assert/strict');
const State = require('../js/state');

test('Cada puesto y racha tiene 42 valores por cara y descarta los cuatro sobrantes', t => {
  const game = new State();
  game.initGame(Array.from({length: 8}, (_, i) => 'P' + i));
  let byte;
  t.mock.method(globalThis.crypto, 'getRandomValues', buffer => {
    buffer[0] = byte++ % 256;
    return buffer;
  });
  for (let seat = 0; seat < 8; seat++) {
    game.activePlayerIndex = seat;
    for (const streak of [0, 1, 4, 10, 50]) {
      game.turnStreak = streak;
      assert.equal(game.getCurrentRisk(), 1 / 6);
      const counts = Array(6).fill(0);
      byte = 252;
      for (let i = 0; i < 252; i++) counts[game.drawDie() - 1]++;
      assert.equal(byte, 508);
      assert.deepEqual(counts, [42,42,42,42,42,42]);
    }
  }
});

test('El resultado animado se aplica una sola vez y el 1 pierde el pozo', () => {
  const game = new State();
  game.initGame(['A','B']);
  game.rollDice(5);
  assert.equal(game.rollDice(1).lostPoints, 5);
  assert.deepEqual(game.players[0].rollsHistory, [5,1]);
  game.finishGarozoSequence();
  assert.equal(game.activePlayerIndex, 1);
  assert.equal(game.provisionalPoints, 0);
});

test('Chupito conserva el riesgo creciente', () => {
  const game = new State();
  game.initGame(['A','B'], 100, {mode: 'survival'});
  assert.equal(game.getCurrentRisk(), .1);
  game.turnStreak = 12;
  assert.equal(game.getCurrentRisk(), .6);
});

test('Pozo para tres jugadores, unos sin puntos, victoria y revancha', () => {
  const game = new State();
  game.initGame(['A','B','C'], 10, {bet: {entry:1000, fee:100}});
  assert.equal(game.pot, 3000);
  for (const expected of [3100,3200,3300,3400]) {
    game.rollDice(1);
    assert.equal(game.pot, expected);
    game.finishGarozoSequence();
  }
  game.rollDice(6);
  game.rollDice(5);
  assert.equal(game.winner.name, 'B');
  assert.equal(game.pot, 3400);
  assert.deepEqual(game.players.map(p => game.contribution(p)), [1200,1100,1100]);
  game.rematch();
  assert.equal(game.pot, 3000);
  game.initGame(['A','B'], 10);
  game.rollDice(1);
  assert.equal(game.pot, 0);
});

test('Deuda electrónica excluye la caza y los unos del ganador, incluso con nombres iguales', () => {
  const game = new State();
  game.initGame(['Ana','Ana','Leo'], 10, {bet: {entry:1000, fee:100, payment:'debt'}});
  assert.equal(game.pot, 2000);
  for (let i = 0; i < 4; i++) {
    game.rollDice(1);
    game.finishGarozoSequence();
  }
  game.rollDice(6);
  game.rollDice(4);
  assert.equal(game.winner.id, game.players[1].id);
  assert.equal(game.pot, 1200 + 1100);
  game.rematch();
  assert.equal(game.electronic, true);
  assert.equal(game.pot, 2000);
});
