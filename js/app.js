/**
 * js/app.js
 * Controlador principal de la interfaz DOM y eventos para "GAROZO! party game".
 * Integra State Machine, Motor de Audio y Animaciones.
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Instanciación de subsistemas
  const state = new GarozoGameState();
  const audio = new TableAudio();
  const anim = new GarozoAnimations();

  // 2. Elementos DOM
  const $ = (id) => document.getElementById(id);
  const btnRoll = $('btnRoll');
  const btnBank = $('btnBank');
  const diceStageWrap = $('diceStageWrap');
  const bankPointsVal = $('bankPointsVal');
  const turnPointsValue = $('turnPointsValue');
  const playersCarousel = $('playersCarousel');
  const targetScoreDisplay = $('targetScoreDisplay');
  const btnMute = $('btnMute');
  const btnSettings = $('btnSettings');
  const btnLogo = $('btnLogo');
  const splashOverlay = $('splashOverlay');
  const setupModal = $('setupModal');
  const rulesModal = $('rulesModal');
  const winOverlay = $('winOverlay');
  const btnCloseRules = $('btnCloseRules');
  const btnPlayTogether = $('btnPlayTogether');
  const btnHowToPlay = $('btnHowToPlay');
  const btnBackToSplash = $('btnBackToSplash');
  const goalChips = $('goalChips');
  const customGoalInput = $('customGoalInput');
  const playersConfigList = $('playersConfigList');
  const btnAddPlayer = $('btnAddPlayer');
  const btnStartGame = $('btnStartGame');
  const turnLabel = $('turnLabel');


  // Mismos colores que asigna el motor (state.js) — para previsualizarlos en la configuración
  const PLAYER_COLORS = GarozoGameState.PLAYER_COLORS;

  // Nombres simpáticos por defecto para Masitas
  const masitaNamePool = [
    'Masita Feliz', 'Masita Pro', 'Masita Glotona',
    'Masita Saltarina', 'Masita Dramática', 'Masita Valiente',
    'Masita Veloz', 'Masita Suertuda'
  ];

  let configPlayers = ['Masita 1', 'Masita 2', 'Masita 3'];
  let selectedGoal = 100;

  // true mientras corre una animación que bloquea (tirada o guardado)
  let busy = false;

  const escapeHtml = (str) => String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const gameInProgress = () => state.players.length > 0 && state.status !== 'CONFIG' && state.status !== 'GAME_OVER';

  const anyOverlayOpen = () =>
    !!document.querySelector('.modal-overlay.active') || winOverlay.classList.contains('active');

  // 3. Inicialización de Audio UI
  function updateAudioButton() {
    btnMute.innerText = audio.isMuted ? '🔇' : '🔊';
  }
  updateAudioButton();

  btnMute.addEventListener('click', () => {
    audio.toggleMute();
    updateAudioButton();
  });

  const money = value => '$' + value.toLocaleString('es-CO');
  const entry = $('entry');
  const fee = $('fee');
  const enabled = $('betEnabled');
  const electronic = $('electronic');
  function previewPot() {
    $('stakes').hidden = !enabled.checked;
    $('preview').textContent = entry.validity.valid && fee.validity.valid
      ? electronic.checked
        ? 'Cada perdedor le paga al ganador su caza más sus unos. Los pagos se hacen fuera del juego.'
        : `Pozo inicial: ${money(configPlayers.length * entry.valueAsNumber)} · El ganador se lleva todo. Pagos fuera del juego.`
      : 'Usa pesos enteros entre 1 y 999.999.999.';
  }
  enabled.addEventListener('input', previewPot);
  $('stakes').addEventListener('input', previewPot);
  setupModal.addEventListener('click', e => {
    if (e.target.closest('button')) {
      audio.init();
      audio.note(0, 700, .055, .085, 420);
    }
  });

  // 4. Modal de Configuración y Gestión de Jugadores
  function renderPlayersConfig() {
    previewPot();
    playersConfigList.innerHTML = '';
    configPlayers.forEach((name, index) => {
      const row = document.createElement('div');
      row.className = 'player-config-row';
      row.innerHTML = `
        ${GarozoAnimations.tintedMasitaHTML('assets/sprites/masita_idle.png', PLAYER_COLORS[index % PLAYER_COLORS.length], 'player-config-avatar')}
        <input type="text" class="input-pencil player-name-input" data-index="${index}" value="${escapeHtml(name)}" maxlength="18" placeholder="Nombre Masita" aria-label="Nombre del jugador ${index + 1}">
        ${configPlayers.length > 2 ? `<button type="button" class="btn-remove-p" data-index="${index}" title="Quitar" aria-label="Quitar jugador ${index + 1}">✕</button>` : ''}
      `;
      playersConfigList.appendChild(row);
    });

    // Control de límite máximo (8 jugadores)
    btnAddPlayer.style.display = configPlayers.length >= 8 ? 'none' : 'block';

    playersConfigList.querySelectorAll('.player-name-input').forEach(input => {
      input.addEventListener('input', (e) => {
        const idx = parseInt(e.target.dataset.index, 10);
        configPlayers[idx] = e.target.value;
      });
    });

    playersConfigList.querySelectorAll('.btn-remove-p').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = parseInt(e.currentTarget.dataset.index, 10);
        if (configPlayers.length > 2) {
          configPlayers.splice(idx, 1);
          renderPlayersConfig();
        }
      });
    });

    // Si hay una partida en curso, el botón secundario vuelve a ella en vez de al inicio
    btnBackToSplash.textContent = gameInProgress() ? '← Volver a la partida' : '← Volver al inicio';
  }

  btnAddPlayer.addEventListener('click', () => {
    if (configPlayers.length < 8) {
      const nextNum = configPlayers.length + 1;
      const used = new Set(configPlayers);
      const suggestion = masitaNamePool.find(n => !used.has(n)) || `Masita ${nextNum}`;
      configPlayers.push(suggestion);
      renderPlayersConfig();
      const inputs = playersConfigList.querySelectorAll('.player-name-input');
      inputs[inputs.length - 1]?.focus();
    }
  });

  // Selector de Meta (Chips + Input)
  goalChips.querySelectorAll('.goal-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      goalChips.querySelectorAll('.goal-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      selectedGoal = parseInt(chip.dataset.goal, 10);
      customGoalInput.value = selectedGoal;
    });
  });

  customGoalInput.addEventListener('input', (e) => {
    selectedGoal = parseInt(e.target.value, 10) || 50;
    goalChips.querySelectorAll('.goal-chip').forEach(c => {
      c.classList.toggle('active', parseInt(c.dataset.goal, 10) === selectedGoal);
    });
  });

  btnStartGame.addEventListener('click', () => {
    audio.init(); // desbloquea el audio con el primer gesto del usuario
    if (enabled.checked && (!entry.reportValidity() || !fee.reportValidity())) return;
    const bet = enabled.checked ? {entry: entry.valueAsNumber, fee: fee.valueAsNumber, payment: electronic.checked ? 'debt' : 'cash'} : null;
    const validNames = configPlayers.map((n, i) => n.trim() || `Masita ${i + 1}`);
    busy = false;
    state.initGame(validNames, Math.max(10, selectedGoal), { mode: 'classic', bet });
    setupModal.classList.remove('active');
    splashOverlay.classList.remove('active');
  });

  function openSetup() {
    if (busy || state.status === 'GAROZO') return;

    splashOverlay.classList.remove('active');
    renderPlayersConfig();
    setupModal.classList.add('active');
  }

  btnPlayTogether.addEventListener('click', openSetup);
  btnSettings.addEventListener('click', openSetup);

  btnHowToPlay.addEventListener('click', () => rulesModal.classList.add('active'));
  btnLogo.addEventListener('click', () => rulesModal.classList.add('active'));
  btnCloseRules.addEventListener('click', () => rulesModal.classList.remove('active'));

  btnBackToSplash.addEventListener('click', () => {
    setupModal.classList.remove('active');
    if (!gameInProgress()) splashOverlay.classList.add('active');
  });

  // 5. Renderizado del Marcador Superior de Jugadores
  function updatePlayersCarousel() {
    const snapshot = state.getSnapshot();
    playersCarousel.innerHTML = '';

    snapshot.players.forEach((player, idx) => {
      const isActive = idx === snapshot.activePlayerIndex;
      const card = document.createElement('div');
      card.className = `player-card ${isActive ? 'active' : ''}`;
      card.id = `playerCard_${idx}`;
      card.style.setProperty('--p-color', player.color);

      const atRisk = isActive ? snapshot.provisionalPoints : 0;
      const savedPct = Math.min(100, (player.savedPoints / snapshot.targetScore) * 100);
      const riskPct = Math.min(100 - savedPct, (atRisk / snapshot.targetScore) * 100);
      const sprite = isActive
        ? (snapshot.turnStreak >= 3 ? 'masita_nervous.png' : 'masita_idle.png')
        : 'masita_idle.png';

      card.innerHTML = `
        ${GarozoAnimations.tintedMasitaHTML(`assets/sprites/${sprite}`, player.color, 'p-avatar')}
        <div class="p-info">
          <div class="p-name">${escapeHtml(player.name)}</div>
          <div class="p-score">${player.savedPoints}${atRisk > 0 ? `<span class="p-risk">+${atRisk}</span>` : ''}</div>
          <div class="p-progress" aria-hidden="true">
            <div class="p-progress-saved" style="width:${savedPct}%"></div>
            <div class="p-progress-risk" style="width:${riskPct}%"></div>
          </div>
        </div>
      `;
      if (state.electronic) {
        const debt = document.createElement('small');
        debt.className = 'profile-debt';
        debt.textContent = 'Debe ' + money(state.contribution(player));
        card.append(debt);
      }
      playersCarousel.appendChild(card);
    });

    $('pot').hidden = !state.bet;
    $('potLabel').textContent = state.electronic ? 'Si ganás' : 'Pozo';
    const total = $('potTotal');
    const amount = state.bet ? money(state.pot) : '';
    if (total.textContent !== amount) {
      total.textContent = amount;
      if (amount && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        total.animate?.([{transform: 'scale(1.12)'}, {transform: 'scale(1)'}], 320);
      }
    }
    targetScoreDisplay.innerText = snapshot.targetScore;

    if (snapshot.activePlayer) {
      turnLabel.innerHTML = `Turno de <strong>${escapeHtml(snapshot.activePlayer.name)}</strong>`;
      turnLabel.style.setProperty('--p-color', snapshot.activePlayer.color);
    }

    // Centrar suavemente la tarjeta activa dentro del carrusel (sin mover la página)
    const activeCard = $(`playerCard_${snapshot.activePlayerIndex}`);
    const wrapper = playersCarousel.parentElement;
    if (activeCard && wrapper) {
      const left = activeCard.offsetLeft - wrapper.clientWidth / 2 + activeCard.offsetWidth / 2;
      wrapper.scrollTo({ left, behavior: 'smooth' });
    }
  }

  // 6. Botones según estado
  function refreshButtons() {
    const canAct = !busy && state.status === 'PLAYING';
    btnRoll.disabled = !canAct;
    btnBank.disabled = !canAct || state.provisionalPoints === 0;
    diceStageWrap.classList.toggle('is-disabled', !canAct);
  }

  function updateTurn(provisionalPoints) {
    turnPointsValue.innerText = provisionalPoints;
    bankPointsVal.innerText = provisionalPoints;
    if (provisionalPoints > 0) {
      turnPointsValue.classList.remove('bump');
      void turnPointsValue.offsetWidth;
      turnPointsValue.classList.add('bump');
      setTimeout(() => turnPointsValue.classList.remove('bump'), 180);
    }

    refreshButtons();
  }

  // 7. Acción: Tirar el Dado
  async function handleRoll() {
    if (busy || state.status !== 'PLAYING' || anyOverlayOpen()) return;

    busy = true;
    refreshButtons();

    // Se decide el resultado antes de animar, para que el dado caiga en la cara correcta
    const diceResult = state.drawDie();

    await rollWithBounce(anim, audio, diceResult);
    anim.popDiceValue(diceResult);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('diceShadow').animate?.([
        { scale: '0.6', opacity: 0.9 },
        { scale: '2.2', opacity: 0 }
      ], { duration: 360, easing: 'ease-out' });
    }

    busy = false;
    state.rollDice(diceResult);
    refreshButtons();
  }

  // 8. Acción: Plantarse (Guardar puntos)
  function handleBank() {
    if (busy || state.status !== 'PLAYING' || state.provisionalPoints === 0 || anyOverlayOpen()) return;

    busy = true;
    refreshButtons();

    const secured = state.provisionalPoints;
    const activeCardEl = $(`playerCard_${state.activePlayerIndex}`);

    audio.playBank();
    anim.setHostPose('happy');
    anim.flyPointsToPlayer(activeCardEl, secured);

    setTimeout(() => {
      busy = false;
      state.bankPoints();
      state.finishBankSequence();
    }, 800);
  }

  // 9. Conexión de Eventos del Motor con UI y Audio
  state.on('turnChange', ({ player }) => {
    updatePlayersCarousel();
    updateTurn(0);
    anim.setHostColor(player.color);
    anim.setHostPose('idle');
    anim.showTurnToast(player);
  });

  state.on('rollResult', (data) => {
    if (data.isGarozo) {
      updateTurn(0);
      updatePlayersCarousel();

      audio.playGarozo();
      anim.playGarozoSequence(data.lostPoints, () => {
        state.finishGarozoSequence();
      }, state.bet ? '+' + money(state.bet.fee) : '');
    } else {
      audio.playScoreAdd(data.turnStreak);
      updateTurn(data.provisionalPoints);
      updatePlayersCarousel();

      if (!data.isWin) {
        anim.setHostPose(data.turnStreak >= 3 ? 'nervous' : 'idle');
      }
    }
  });

  function showDebts(winner, ranking) {
    const table = document.createElement('table');
    table.className = 'debts';
    table.createCaption().textContent = 'Deudas con ' + winner.name;
    const header = table.createTHead().insertRow();
    for (const label of ['Jugador', 'Pts', 'Unos', 'Debe']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      header.append(th);
    }
    const body = table.createTBody();
    for (const player of ranking) {
      const row = body.insertRow();
      const won = player.id === winner.id;
      row.insertCell().textContent = (won ? '🏆 ' : '') + player.name;
      row.insertCell().textContent = player.savedPoints;
      row.insertCell().textContent = player.shots;
      row.insertCell().textContent = money(won ? 0 : state.contribution(player));
    }
    const total = table.createTFoot().insertRow();
    const label = total.insertCell();
    label.colSpan = 3;
    label.textContent = 'Pozo total';
    total.insertCell().textContent = money(state.pot);
    winOverlay.querySelector('.rank-list').replaceWith(table);
  }

  state.on('win', ({ winner }) => {
    updatePlayersCarousel();
    refreshButtons();
    audio.playWinFanfare();
    anim.setHostPose('happy');

    anim.playWinSequence(
      winner,
      state.getSnapshot().players,
      () => state.rematch(),
      () => openSetup()
    );
    if (state.bet) {
      winOverlay.querySelector('.winner-score-display').textContent =
        `${winner.savedPoints} puntos · ¡Se lleva ${money(state.pot)}!`;
      const ranking = [...state.players].sort((a,b) => b.savedPoints - a.savedPoints);
      if (state.electronic) return showDebts(winner, ranking);
      winOverlay.querySelectorAll('.rank-name').forEach((name, i) => {
        const info = document.createElement('small');
        info.textContent = `Aportó ${money(state.contribution(ranking[i]))} · Unos: ${ranking[i].shots}`;
        name.append(info);
      });
    }
  });

  // 10. Listeners de Botones y Toques Táctiles
  btnRoll.addEventListener('click', handleRoll);
  btnBank.addEventListener('click', handleBank);
  $('stageArena').addEventListener('click', handleRoll);

  // Atajos de teclado (Espacio = Tirar, Enter = Plantarse, M = Mute)
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;

    if (e.key === 'Escape') {
      if (rulesModal.classList.contains('active')) rulesModal.classList.remove('active');
      else if (setupModal.classList.contains('active') && gameInProgress()) setupModal.classList.remove('active');
      return;
    }

    if (anyOverlayOpen()) return; // con un modal abierto, el teclado es para el modal

    if (e.code === 'Space') {
      e.preventDefault();
      handleRoll();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      handleBank();
    } else if (e.key === 'm' || e.key === 'M') {
      audio.toggleMute();
      updateAudioButton();
    }
  });

  // 11. Inicio: pantalla de bienvenida (sin arrancar la partida)
  anim.setHostColor(PLAYER_COLORS[0]);
  anim.setHostPose('idle');
  renderPlayersConfig();
  refreshButtons();
});
