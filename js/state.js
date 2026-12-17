/**
 * js/state.js
 * Motor de reglas y estado compartido por los juegos del hub (GAROZO! y CHUPITO!).
 * Sin DOM: emite eventos y la interfaz de cada juego decide cómo mostrarlos.
 *
 * Modos:
 *  - 'classic'  (GAROZO!):  el primero que llega a la meta gana y termina la partida.
 *  - 'survival' (CHUPITO!): quien llega a la meta se salva y sale; el resto sigue.
 *                           El último que queda pierde (y se toma el triple).
 */

class GarozoGameState {
  constructor() {
    this.players = [];
    this.mode = 'classic';
    this.bet = null;
    this.targetScore = 100;
    this.activePlayerIndex = 0;
    this.provisionalPoints = 0;
    this.turnStreak = 0; // tiradas buenas seguidas en el turno actual
    this.lastRoll = null;
    // 'CONFIG' | 'PLAYING' | 'ROLLING' | 'GAROZO' | 'BANKING' | 'SAFE' | 'GAME_OVER'
    this.status = 'CONFIG';
    this.winner = null;   // classic: el ganador
    this.loser = null;    // survival: el último que queda
    this.safeOrder = [];  // survival: jugadores en el orden en que se salvaron

    this.listeners = {
      stateChange: [],
      rollStart: [],
      rollResult: [],
      garozo: [],
      bank: [],
      win: [],
      playerSafe: [],
      gameOver: [],
      turnChange: []
    };
  }

  on(event, callback) {
    if (this.listeners[event]) this.listeners[event].push(callback);
    return () => this.off(event, callback);
  }

  off(event, callback) {
    if (this.listeners[event]) {
      this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
    }
  }

  emit(event, data) {
    (this.listeners[event] || []).forEach(cb => {
      try {
        cb(data, this.getSnapshot());
      } catch (err) {
        console.error(`Error en listener de evento ${event}:`, err);
      }
    });
  }

  /**
   * Configura e inicializa una nueva partida
   * @param {Array<string>} playerNames - 2 a 8 nombres
   * @param {number} targetScore - Meta de puntos
   * @param {{mode?: 'classic'|'survival'}} options
   */
  initGame(playerNames, targetScore = 100, options = {}) {
    if (!playerNames || playerNames.length < 2 || playerNames.length > 8) {
      throw new Error('El juego requiere entre 2 y 8 jugadores');
    }

    const colors = GarozoGameState.PLAYER_COLORS;
    this.mode = options.mode || this.mode || 'classic';
    this.bet = this.mode === 'classic' && options.bet ? {...options.bet} : null;
    this.players = playerNames.map((name, idx) => ({
      id: `player_${idx + 1}`,
      name: name.trim() || `Jugador ${idx + 1}`,
      color: colors[idx % colors.length],
      savedPoints: 0,
      rollsHistory: [],
      shots: 0,          // chupitos tomados (sacó 1)
      safe: false,       // survival: ya llegó a la meta
      safePlace: null    // survival: 1 = primero en salvarse
    }));

    this.targetScore = Math.max(10, parseInt(targetScore, 10) || 100);
    this.activePlayerIndex = 0;
    this.provisionalPoints = 0;
    this.turnStreak = 0;
    this.lastRoll = null;
    this.winner = null;
    this.loser = null;
    this.safeOrder = [];
    this.status = 'PLAYING';

    this.emit('stateChange', { action: 'GAME_STARTED' });
    this.emit('turnChange', { player: this.getActivePlayer() });
  }

  contribution(player) {
    return this.bet ? this.bet.entry + player.shots * this.bet.fee : 0;
  }

  get electronic() {
    return this.bet?.payment === 'debt';
  }

  // Durante la partida se muestra lo que cobraría el jugador en turno si gana.
  get pot() {
    const recipient = this.winner || this.getActivePlayer();
    return this.players.reduce((total, p) =>
      this.electronic && p.id === recipient.id ? total : total + this.contribution(p), 0);

  }

  getActivePlayer() {
    return this.players[this.activePlayerIndex] || null;
  }

  getPlayersInGame() {
    return this.players.filter(p => !p.safe);
  }

  /**
   * Riesgo progresivo exclusivo de CHUPITO!:
   * la primera tirada del turno tiene 10% de sacar 1, y cada tirada buena seguida suma +5%,
   * hasta un máximo de 60%. Así plantarse temprano es seguro y estirar la racha da vértigo.
   */
  static riskFor(streak = 0) {
    return Math.min(GarozoGameState.RISK_MAX, GarozoGameState.RISK_BASE + GarozoGameState.RISK_STEP * streak);
  }

  /** Tira el dado con el riesgo que corresponde a la racha. Caras 2–6 equiprobables. */
  static rollSurvivalDie(streak = 0) {
    if (Math.random() < GarozoGameState.riskFor(streak)) return 1;
    return 2 + Math.floor(Math.random() * 5);
  }

  // 252 valores aceptados: exactamente 42 por cara. Descartamos 252–255.
  static rollDie() {
    if (!globalThis.crypto?.getRandomValues) return 1 + Math.floor(Math.random() * 6);
    const byte = new Uint8Array(1);
    do {
      globalThis.crypto.getRandomValues(byte);
    } while (byte[0] >= 252);
    return 1 + byte[0] % 6;
  }

  drawDie() {
    return this.mode === 'survival'
      ? GarozoGameState.rollSurvivalDie(this.turnStreak)
      : GarozoGameState.rollDie();
  }

  /** Riesgo de la PRÓXIMA tirada del jugador activo */
  getCurrentRisk() {
    return this.mode === 'survival' ? GarozoGameState.riskFor(this.turnStreak) : 1 / 6;
  }

  /**
   * Ejecuta una tirada
   * @param {number|null} forcedValue - valor ya decidido (la UI lo decide antes de animar)
   */
  rollDice(forcedValue = null) {
    if (this.status !== 'PLAYING') {
      return { success: false, reason: 'Estado no permite tirar' };
    }

    const player = this.getActivePlayer();
    if (!player) return { success: false, reason: 'No hay jugador activo' };

    this.status = 'ROLLING';
    this.emit('rollStart', { player });

    const diceValue = (forcedValue >= 1 && forcedValue <= 6)
      ? forcedValue
      : this.drawDie();

    this.lastRoll = diceValue;
    player.rollsHistory.push(diceValue);

    // Sacó un 1: ¡GAROZOOO! / ¡CHUPITOOO!
    if (diceValue === 1) {
      const lostPoints = this.provisionalPoints;
      this.provisionalPoints = 0;
      this.turnStreak = 0;
      player.shots += 1;
      this.status = 'GAROZO';

      this.emit('rollResult', { diceValue, isGarozo: true, lostPoints, player });
      this.emit('garozo', { lostPoints, player });
      return { success: true, diceValue: 1, isGarozo: true, lostPoints };
    }

    this.provisionalPoints += diceValue;
    this.turnStreak += 1;
    this.status = 'PLAYING';

    // Llegó a la meta: se aplica al instante
    const totalPotential = player.savedPoints + this.provisionalPoints;
    if (totalPotential >= this.targetScore) {
      const turnTotal = this.provisionalPoints;
      player.savedPoints = totalPotential;
      this.provisionalPoints = 0;

      this.emit('rollResult', {
        diceValue,
        isGarozo: false,
        isWin: true,
        addedPoints: diceValue,
        player,
        turnStreak: this.turnStreak,
        provisionalPoints: turnTotal
      });

      if (this.mode === 'survival') {
        this.markSafe(player);
        return { success: true, diceValue, isSafe: true, player };
      }

      this.status = 'GAME_OVER';
      this.winner = player;
      this.emit('win', { winner: player, finalScore: player.savedPoints });
      this.emit('stateChange', { action: 'GAME_OVER' });
      return { success: true, diceValue, isWin: true, winner: player };
    }

    this.emit('rollResult', {
      diceValue,
      isGarozo: false,
      addedPoints: diceValue,
      player,
      turnStreak: this.turnStreak,
      provisionalPoints: this.provisionalPoints
    });
    this.emit('stateChange', { action: 'POINTS_ADDED' });

    return { success: true, diceValue, isGarozo: false, addedPoints: diceValue, provisionalPoints: this.provisionalPoints };
  }

  /** survival: el jugador se salva; la UI llama finishSafeSequence() al terminar su animación */
  markSafe(player) {
    player.safe = true;
    this.safeOrder.push(player);
    player.safePlace = this.safeOrder.length;
    this.turnStreak = 0;
    this.status = 'SAFE';

    const remaining = this.getPlayersInGame();
    this.emit('playerSafe', { player, place: player.safePlace, remaining: remaining.length });
  }

  finishSafeSequence() {
    if (this.status !== 'SAFE') return;

    const remaining = this.getPlayersInGame();
    if (remaining.length <= 1) {
      this.status = 'GAME_OVER';
      this.loser = remaining[0] || null;
      this.emit('gameOver', { loser: this.loser, safeOrder: [...this.safeOrder] });
      this.emit('stateChange', { action: 'GAME_OVER' });
      return;
    }
    this.passTurn();
  }

  /** Termina la secuencia del 1 y pasa el turno */
  finishGarozoSequence() {
    if (this.status !== 'GAROZO') return;
    this.passTurn();
  }

  /** El jugador se planta y asegura sus puntos del turno */
  bankPoints() {
    if (this.status !== 'PLAYING') {
      return { success: false, reason: 'No se puede plantar en este estado' };
    }
    if (this.provisionalPoints === 0) {
      return { success: false, reason: 'No hay puntos para guardar' };
    }

    const player = this.getActivePlayer();
    const securedPoints = this.provisionalPoints;
    player.savedPoints += securedPoints;
    this.provisionalPoints = 0;
    this.turnStreak = 0;
    this.status = 'BANKING';

    this.emit('bank', { player, securedPoints, totalSaved: player.savedPoints });
    return { success: true, player, securedPoints };
  }

  finishBankSequence() {
    if (this.status !== 'BANKING') return;
    this.passTurn();
  }

  /** Pasa el turno al siguiente jugador que siga en juego */
  passTurn() {
    if (this.status === 'GAME_OVER') return;

    const n = this.players.length;
    let next = this.activePlayerIndex;
    for (let i = 0; i < n; i++) {
      next = (next + 1) % n;
      if (!this.players[next].safe) break;
    }
    this.activePlayerIndex = next;
    this.provisionalPoints = 0;
    this.turnStreak = 0;
    this.lastRoll = null;
    this.status = 'PLAYING';

    this.emit('turnChange', { player: this.getActivePlayer() });
    this.emit('stateChange', { action: 'TURN_CHANGED' });
  }

  /** Reinicia con los mismos jugadores, meta y modo */
  rematch() {
    if (!this.players.length) return;
    this.initGame(this.players.map(p => p.name), this.targetScore, { mode: this.mode, bet: this.bet });
  }

  getSnapshot() {
    return {
      status: this.status,
      mode: this.mode,
      bet: this.bet && {...this.bet},
      targetScore: this.targetScore,
      activePlayerIndex: this.activePlayerIndex,
      activePlayer: this.getActivePlayer(),
      provisionalPoints: this.provisionalPoints,
      turnStreak: this.turnStreak,
      risk: this.getCurrentRisk(),
      lastRoll: this.lastRoll,
      winner: this.winner,
      loser: this.loser,
      safeOrder: [...this.safeOrder],
      players: this.players.map(p => ({ ...p, rollsHistory: [...p.rollsHistory] }))
    };
  }

  /** Serialización para una futura sincronización online */
  serialize() {
    return JSON.stringify(this.getSnapshot());
  }

  loadState(stateObj) {
    if (typeof stateObj === 'string') stateObj = JSON.parse(stateObj);
    this.bet = stateObj.bet || null;
    this.players = stateObj.players || [];
    this.mode = stateObj.mode || 'classic';
    this.targetScore = stateObj.targetScore || 100;
    this.activePlayerIndex = stateObj.activePlayerIndex || 0;
    this.provisionalPoints = stateObj.provisionalPoints || 0;
    this.turnStreak = stateObj.turnStreak || 0;
    this.lastRoll = stateObj.lastRoll || null;
    this.status = stateObj.status || 'CONFIG';
    this.winner = stateObj.winner || null;
    this.loser = stateObj.loser || null;
    this.safeOrder = (stateObj.safeOrder || []).map(s => this.players.find(p => p.id === s.id) || s);
    this.emit('stateChange', { action: 'STATE_LOADED' });
  }
}

// Riesgo progresivo del 1 (ver riskFor)
GarozoGameState.RISK_BASE = 0.10;
GarozoGameState.RISK_STEP = 0.05;
GarozoGameState.RISK_MAX = 0.60;

// Color de marcador de cada jugador (máx. 8), bien separados para distinguirlos de un vistazo
GarozoGameState.PLAYER_COLORS = [
  '#ffe270', // Amarillo marcador
  '#8fdcaa', // Verde menta
  '#9cc9ff', // Celeste cuaderno
  '#ff9ec4', // Rosa chicle
  '#c9a7ff', // Lila
  '#ffb36b', // Naranja
  '#7fd8d0', // Turquesa
  '#ff8a80'  // Coral
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GarozoGameState;
}
