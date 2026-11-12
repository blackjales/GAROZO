/**
 * js/chupito.js
 * Controlador de CHUPITO! — versión para tomar de GAROZO.
 *
 * Reglas (motor en modo 'survival'):
 *  - Sacar 1 → ¡CHUPITOOO!: pierdes los puntos del turno y te tomas un chupito.
 *  - Llegar a la meta → te salvas y sales (ya no tomas más). Los demás siguen.
 *  - El último que queda pierde y se toma el TRIPLE.
 */

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);

  const escapeHtml = (str) => String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  // Avatar: un "botón" de color hecho a lápiz con la inicial del jugador
  const chipAvatar = (player, cls = '') =>
    `<span class="chip-avatar ${cls}" style="--p-color:${player.color}">${escapeHtml((player.name || '?').trim().charAt(0).toUpperCase() || '?')}</span>`;

  // Versión de las imágenes: súbela si regeneras los sprites (evita que el móvil use los viejos)
  const IMG_V = '?v=7';
  const img = (name) => `assets/chupito/${name}.png${IMG_V}`;

  // Chupito dibujado (en vez del emoji 🥃, que en algunos móviles se ve raro)
  const SHOT = `<img src="${img('shot')}" class="mini-shot" alt="chupito">`;
  const shots = (n) => n <= 0 ? '' : n <= 6 ? SHOT.repeat(n) : `${SHOT}×${n}`;

  const state = new GarozoGameState();
  const audio = new GarozoAudio();
  const anim = new GarozoAnimations({
    sprites: {
      idle: img('bottle_idle'),
      run: img('bottle_run'),
      nervous: img('bottle_idle'),
      happy: img('bottle_cheer'),
      shock: img('bottle_run')
    },
    avatarHTML: (player, cls) => chipAvatar(player, cls)
  });

  // ---------- DOM ----------
  const btnRoll = $('btnRoll');
  const btnBank = $('btnBank');
  const diceStageWrap = $('diceStageWrap');
  const bankPointsVal = $('bankPointsVal');
  const turnPointsValue = $('turnPointsValue');
  const tensionBarFill = $('tensionBarFill');
  const riskValue = $('riskValue');
  const riskNext = $('riskNext');
  const playersCarousel = $('playersCarousel');
  const targetScoreDisplay = $('targetScoreDisplay');
  const turnLabel = $('turnLabel');
  const appContainer = $('chupitoApp');

  const screens = {
    splash: $('splashOverlay'),
    rules: $('rulesModal'),
    setup: $('setupModal'),
    ready: $('readyModal')
  };
  const drinkOverlay = $('drinkOverlay');
  const safeOverlay = $('safeOverlay');
  const finalOverlay = $('finalOverlay');

  const goalValue = $('goalValue');
  const goalChips = $('goalChips');
  const playersConfigList = $('playersConfigList');
  const btnAddPlayer = $('btnAddPlayer');

  const COLORS = GarozoGameState.PLAYER_COLORS;
  let configPlayers = ['Jugador 1', 'Jugador 2', 'Jugador 3', 'Jugador 4'];
  let busy = false;
  let safeTimer = null;

  const gameInProgress = () => state.players.length > 0 && state.status !== 'CONFIG' && state.status !== 'GAME_OVER';
  const anyOverlayOpen = () =>
    !!document.querySelector('.modal-overlay.active') ||
    [drinkOverlay, safeOverlay, finalOverlay].some(o => o.classList.contains('active'));

  // ---------- Pantallas ----------
  function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    if (name && screens[name]) {
      screens[name].classList.add('active');
      screens[name].querySelector('.modal-card').scrollTop = 0;
    }
  }

  // ---------- Audio ----------
  const muteButtons = [$('btnMute'), $('btnMuteSplash')];
  const updateAudioButtons = () => muteButtons.forEach(b => { b.textContent = audio.isMuted ? '🔇' : '🔊'; });
  muteButtons.forEach(b => b.addEventListener('click', () => { audio.toggleMute(); updateAudioButtons(); }));
  updateAudioButtons();

  // El grito de bienvenida. Si llegaron desde el hub ya sonó allí;
  // si abrieron la página directo, suena con el primer toque (el navegador no deja antes).
  let chantDone = false;
  try { chantDone = sessionStorage.getItem('chupito_chant_done') === '1'; sessionStorage.removeItem('chupito_chant_done'); } catch (e) {}
  const splashChant = $('splashChant');
  function chant() {
    splashChant.classList.remove('shout');
    void splashChant.offsetWidth;
    splashChant.classList.add('shout');
    $('splashBottle').classList.add('shake');
    setTimeout(() => $('splashBottle').classList.remove('shake'), 1600);
    return audio.playChupitoChant();
  }
  if (!chantDone) {
    const firstTouch = () => {
      document.removeEventListener('pointerdown', firstTouch, true);
      if (!chantDone) { chantDone = true; chant(); }
    };
    document.addEventListener('pointerdown', firstTouch, true);
  }
  splashChant.classList.add('shout');
  $('splashBottle').addEventListener('click', chant);
  splashChant.addEventListener('click', chant);

  // ---------- Configuración ----------
  function renderPlayersConfig() {
    playersConfigList.innerHTML = '';
    configPlayers.forEach((name, index) => {
      const row = document.createElement('div');
      row.className = 'player-config-row';
      row.innerHTML = `
        <span class="color-dot" style="--p-color:${COLORS[index % COLORS.length]}"></span>
        <input type="text" class="input-pencil player-name-input" data-index="${index}" value="${escapeHtml(name)}" maxlength="16" placeholder="Nombre" aria-label="Nombre del jugador ${index + 1}">
        ${configPlayers.length > 2 ? `<button type="button" class="btn-remove-p" data-index="${index}" aria-label="Quitar jugador ${index + 1}">✕</button>` : ''}
      `;
      playersConfigList.appendChild(row);
    });
    btnAddPlayer.style.display = configPlayers.length >= 8 ? 'none' : 'block';

    playersConfigList.querySelectorAll('.player-name-input').forEach(input => {
      input.addEventListener('input', (e) => { configPlayers[+e.target.dataset.index] = e.target.value; });
    });
    playersConfigList.querySelectorAll('.btn-remove-p').forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (configPlayers.length > 2) {
          configPlayers.splice(+e.currentTarget.dataset.index, 1);
          renderPlayersConfig();
        }
      });
    });
  }

  btnAddPlayer.addEventListener('click', () => {
    if (configPlayers.length >= 8) return;
    configPlayers.push(`Jugador ${configPlayers.length + 1}`);
    renderPlayersConfig();
    const inputs = playersConfigList.querySelectorAll('.player-name-input');
    const last = inputs[inputs.length - 1];
    if (last) { last.focus(); last.select(); }
  });

  function getGoal() {
    return Math.min(9999, Math.max(10, parseInt(goalValue.value, 10) || 100));
  }

  function setGoal(v) {
    goalValue.value = Math.min(9999, Math.max(10, v));
    syncGoalChips();
  }

  function syncGoalChips() {
    const g = getGoal();
    let matched = false;
    goalChips.querySelectorAll('.goal-chip').forEach(c => {
      const on = c.dataset.goal !== 'other' && +c.dataset.goal === g;
      matched = matched || on;
      c.classList.toggle('active', on);
    });
    goalChips.querySelector('[data-goal="other"]').classList.toggle('active', !matched);
  }

  $('btnGoalMinus').addEventListener('click', () => setGoal(getGoal() - 10));
  $('btnGoalPlus').addEventListener('click', () => setGoal(getGoal() + 10));
  goalValue.addEventListener('input', syncGoalChips);
  goalValue.addEventListener('blur', () => setGoal(getGoal()));
  goalChips.querySelectorAll('.goal-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (chip.dataset.goal === 'other') {
        goalValue.focus();
        goalValue.select();
        goalChips.querySelectorAll('.goal-chip').forEach(c => c.classList.toggle('active', c === chip));
      } else {
        setGoal(+chip.dataset.goal);
      }
    });
  });

  const cleanNames = () => configPlayers.map((n, i) => n.trim() || `Jugador ${i + 1}`);

  function renderReady() {
    const names = cleanNames();
    $('readyGoal').textContent = getGoal();
    $('readyCount').textContent = names.length;
    $('readyPlayers').innerHTML = names.map((n, i) =>
      `<li><span class="color-dot" style="--p-color:${COLORS[i % COLORS.length]}"></span>${escapeHtml(n)}</li>`).join('');
  }

  $('btnPlayTogether').addEventListener('click', () => { renderPlayersConfig(); showScreen('setup'); });
  $('btnHowToPlay').addEventListener('click', () => showScreen('rules'));
  $('btnLogo').addEventListener('click', () => showScreen('rules'));
  $('btnSettings').addEventListener('click', () => { renderPlayersConfig(); showScreen('setup'); });
  $('btnToReady').addEventListener('click', () => { renderReady(); showScreen('ready'); });

  // Volver desde configuración: a la partida si hay una en curso, si no a la portada
  $('btnSetupBack').addEventListener('click', () => showScreen(gameInProgress() ? null : 'splash'));

  document.querySelectorAll('[data-close="rulesModal"]').forEach(b => b.addEventListener('click', () => {
    showScreen(gameInProgress() ? null : 'splash');
  }));
  document.querySelectorAll('[data-back="setupModal"]').forEach(b => b.addEventListener('click', () => showScreen('setup')));

  $('btnStartGame').addEventListener('click', () => {
    audio.init();
    busy = false;
    hideGameOverlays();
    state.initGame(cleanNames(), getGoal(), { mode: 'survival' });
    showScreen(null);
  });

  // ---------- Marcador ----------
  function updatePlayersCarousel() {
    const snap = state.getSnapshot();
    playersCarousel.innerHTML = '';

    snap.players.forEach((player, idx) => {
      const isActive = idx === snap.activePlayerIndex && !player.safe && snap.status !== 'GAME_OVER';
      const isLoser = snap.loser && snap.loser.id === player.id;
      const card = document.createElement('div');
      card.className = `player-card ${isActive ? 'active' : ''} ${player.safe ? 'is-safe' : ''} ${isLoser ? 'is-loser' : ''}`;
      card.id = `playerCard_${idx}`;
      card.style.setProperty('--p-color', player.color);

      const atRisk = isActive ? snap.provisionalPoints : 0;
      const savedPct = Math.min(100, (player.savedPoints / snap.targetScore) * 100);
      const riskPct = Math.min(100 - savedPct, (atRisk / snap.targetScore) * 100);

      card.innerHTML = `
        ${chipAvatar(player, 'p-avatar')}
        ${player.safe ? `<img src="assets/chupito/crown.png" class="p-crown" alt="A salvo">` : ''}
        <div class="p-info">
          <div class="p-name">${escapeHtml(player.name)}</div>
          <div class="p-score">${player.safe ? `<span class="p-safe-tag">¡A salvo! #${player.safePlace}</span>` :
            `${player.savedPoints}${atRisk > 0 ? `<span class="p-risk">+${atRisk}</span>` : ''}`}</div>
          <div class="p-progress" aria-hidden="true">
            <div class="p-progress-saved" style="width:${savedPct}%"></div>
            <div class="p-progress-risk" style="width:${riskPct}%"></div>
          </div>
          <div class="p-shots" title="Chupitos tomados">${shots(player.shots)}</div>
        </div>
      `;
      playersCarousel.appendChild(card);
    });

    targetScoreDisplay.textContent = snap.targetScore;

    if (snap.activePlayer && snap.status !== 'GAME_OVER') {
      turnLabel.innerHTML = `Turno de <strong>${escapeHtml(snap.activePlayer.name)}</strong>`;
      turnLabel.style.setProperty('--p-color', snap.activePlayer.color);
    }

    const activeCard = $(`playerCard_${snap.activePlayerIndex}`);
    const wrapper = playersCarousel.parentElement;
    if (activeCard && wrapper) {
      wrapper.scrollTo({ left: activeCard.offsetLeft - wrapper.clientWidth / 2 + activeCard.offsetWidth / 2, behavior: 'smooth' });
    }
  }

  function refreshButtons() {
    const canAct = !busy && state.status === 'PLAYING';
    btnRoll.disabled = !canAct;
    btnBank.disabled = !canAct || state.provisionalPoints === 0;
    diceStageWrap.classList.toggle('is-disabled', !canAct);
  }

  function updateGreedMeter(points, streak = 0) {
    turnPointsValue.textContent = points;
    bankPointsVal.textContent = points;

    const risk = GarozoGameState.riskFor(streak);
    riskValue.textContent = `${Math.round(risk * 100)}%`;
    riskValue.dataset.level = risk >= 0.4 ? 'high' : risk >= 0.25 ? 'mid' : 'low';
    riskNext.textContent = risk >= GarozoGameState.RISK_MAX
      ? '¡Riesgo al máximo! 😱'
      : `Si tiras y sale bien, la siguiente: ${Math.round(GarozoGameState.riskFor(streak + 1) * 100)}%`;
    tensionBarFill.style.width = `${(risk / GarozoGameState.RISK_MAX) * 100}%`;
    tensionBarFill.classList.toggle('tension-high', risk >= 0.25);

    if (streak > 0) {
      riskValue.classList.remove('bump');
      void riskValue.offsetWidth;
      riskValue.classList.add('bump');
    }
    if (points > 0) {
      turnPointsValue.classList.remove('bump');
      void turnPointsValue.offsetWidth;
      turnPointsValue.classList.add('bump');
      setTimeout(() => turnPointsValue.classList.remove('bump'), 180);
    }
    refreshButtons();
  }

  // ---------- Acciones ----------
  async function handleRoll() {
    if (busy || state.status !== 'PLAYING' || anyOverlayOpen()) return;
    busy = true;
    refreshButtons();

    const value = GarozoGameState.rollDie(state.turnStreak);
    await anim.playKickAndRoll(value, () => audio.playKick(), () => audio.playDiceBounce(1.0));
    anim.popDiceValue(value);

    busy = false;
    state.rollDice(value);
    refreshButtons();
  }

  function handleBank() {
    if (busy || state.status !== 'PLAYING' || state.provisionalPoints === 0 || anyOverlayOpen()) return;
    busy = true;
    refreshButtons();

    audio.playBank();
    anim.setHostPose('happy');
    anim.flyPointsToPlayer($(`playerCard_${state.activePlayerIndex}`), state.provisionalPoints);

    setTimeout(() => {
      busy = false;
      state.bankPoints();
      state.finishBankSequence();
    }, 800);
  }

  // ---------- Overlays de partida ----------
  function hideGameOverlays() {
    [drinkOverlay, safeOverlay, finalOverlay].forEach(o => o.classList.remove('active'));
    clearTimeout(safeTimer);
  }

  function showDrink(player, lostPoints) {
    $('drinkName').textContent = player.name;
    $('drinkLost').textContent = lostPoints > 0 ? `Pierdes ${lostPoints} puntos del turno` : '';
    drinkOverlay.style.setProperty('--p-color', player.color);
    drinkOverlay.classList.add('active');

    appContainer.classList.remove('screen-quake');
    void appContainer.offsetWidth;
    appContainer.classList.add('screen-quake');

    // Pequeña pausa para que nadie lo cierre sin querer con el mismo toque
    const btn = $('btnDrank');
    btn.disabled = true;
    setTimeout(() => { btn.disabled = false; btn.focus(); }, 900);
  }

  $('btnDrank').addEventListener('click', () => {
    drinkOverlay.classList.remove('active');
    appContainer.classList.remove('screen-quake');
    anim.setHostPose('idle');
    state.finishGarozoSequence();
  });

  function showSafe(player, place, remaining) {
    $('safeName').textContent = player.name;
    $('safePlace').textContent = place === 1 ? '¡Primer lugar! Ya no toma más 👑' : `Puesto #${place} · ya no toma más`;
    $('safeLeft').textContent = remaining > 1
      ? `Quedan ${remaining} jugando…`
      : '¡Sólo queda uno!';
    safeOverlay.style.setProperty('--p-color', player.color);
    safeOverlay.classList.add('active');
    audio.playSafe(player.name);

    const cont = $('btnSafeContinue');
    cont.textContent = remaining > 1 ? '¡QUE SIGA LA FIESTA! ›' : 'VER QUIÉN PIERDE… ›';
    cont.disabled = true;
    setTimeout(() => { cont.disabled = false; }, 800);
  }

  $('btnSafeContinue').addEventListener('click', () => {
    safeOverlay.classList.remove('active');
    anim.setHostPose('idle');
    state.finishSafeSequence();
  });

  function showFinal(loser, safeOrder) {
    $('finalLoser').textContent = loser ? loser.name : '¿Nadie?';
    finalOverlay.style.setProperty('--p-color', loser ? loser.color : '#ff8a80');

    const snap = state.getSnapshot();
    const byId = Object.fromEntries(snap.players.map(p => [p.id, p]));
    const rows = safeOrder.map((p, i) => {
      const pl = byId[p.id] || p;
      return `<li>${chipAvatar(pl, 'rank-chip')}<span class="rank-name">${escapeHtml(pl.name)}</span>
        <span class="rank-meta">${i === 0 ? '👑' : `#${i + 1}`} · ${pl.shots}${SHOT}</span></li>`;
    });
    if (loser) {
      const pl = byId[loser.id] || loser;
      rows.push(`<li class="is-loser">${chipAvatar(pl, 'rank-chip')}<span class="rank-name">${escapeHtml(pl.name)}</span>
        <span class="rank-meta">${pl.shots}${SHOT} + ${SHOT.repeat(3)}</span></li>`);
    }
    $('finalRanking').innerHTML = rows.join('');

    // Confeti de lápiz
    const conf = $('finalConfetti');
    conf.innerHTML = '';
    const colors = ['#ffd23f', '#e63946', '#ffe270', '#ff9ec4', '#8fdcaa'];
    for (let i = 0; i < 36; i++) {
      const c = document.createElement('div');
      c.className = 'confetti-piece';
      c.style.left = `${Math.random() * 100}%`;
      c.style.backgroundColor = colors[i % colors.length];
      c.style.animationDelay = `${Math.random() * 1.4}s`;
      c.style.animationDuration = `${2 + Math.random() * 1.5}s`;
      conf.appendChild(c);
    }

    finalOverlay.classList.add('active');
    finalOverlay.scrollTop = 0;
    audio.playTriple();
  }

  $('btnRematch').addEventListener('click', () => {
    hideGameOverlays();
    busy = false;
    state.rematch();
  });

  $('btnNewGame').addEventListener('click', () => {
    hideGameOverlays();
    configPlayers = state.players.map(p => p.name);
    renderPlayersConfig();
    showScreen('setup');
  });

  // ---------- Eventos del motor ----------
  state.on('turnChange', ({ player }) => {
    updatePlayersCarousel();
    updateGreedMeter(0, 0);
    anim.setHostPose('idle');
    anim.showTurnToast(player);
  });

  state.on('rollResult', (data) => {
    if (data.isGarozo) {
      updateGreedMeter(0, 0);
      updatePlayersCarousel();
      anim.setHostPose('shock');
      audio.playGarozo('¡Chupitooo!');
      setTimeout(() => showDrink(data.player, data.lostPoints), 350);
      return;
    }
    audio.playScoreAdd(data.turnStreak);
    updateGreedMeter(data.provisionalPoints, data.turnStreak);
    updatePlayersCarousel();
    if (!data.isWin) anim.setHostPose(data.turnStreak >= 3 ? 'nervous' : 'idle');
  });

  state.on('playerSafe', ({ player, place, remaining }) => {
    updatePlayersCarousel();
    refreshButtons();
    anim.setHostPose('happy');
    setTimeout(() => showSafe(player, place, remaining), 450);
  });

  state.on('gameOver', ({ loser, safeOrder }) => {
    updatePlayersCarousel();
    refreshButtons();
    turnLabel.innerHTML = loser ? `¡<strong>${escapeHtml(loser.name)}</strong> se toma el triple!` : '';
    showFinal(loser, safeOrder);
  });

  // ---------- Entrada ----------
  btnRoll.addEventListener('click', handleRoll);
  btnBank.addEventListener('click', handleBank);
  diceStageWrap.addEventListener('click', handleRoll);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (anyOverlayOpen()) return;
    if (e.code === 'Space') { e.preventDefault(); handleRoll(); }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); handleBank(); }
    else if (e.key === 'm' || e.key === 'M') { audio.toggleMute(); updateAudioButtons(); }
  });

  renderPlayersConfig();
  syncGoalChips();
  updateGreedMeter(0, 0);
  refreshButtons();
});
