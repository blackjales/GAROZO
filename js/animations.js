/**
 * js/animations.js
 * Orquestador y Director Técnico de Animación para "GAROZO! party game".
 * Controla la Masita Anfitriona, la física del Dado 3D, la Estampida Caótica y la Fanfarria de Victoria.
 */

class GarozoAnimations {
  /**
   * @param {object} [options]
   * @param {object} [options.sprites] - reemplaza sprites (CHUPITO! usa la botella en vez de la Masita)
   * @param {(player:object, cls:string) => string} [options.avatarHTML] - avatar del aviso de turno
   */
  constructor(options = {}) {
    this.options = options;
    this.hostWrap = document.getElementById('hostMasitaWrap');
    this.hostBody = document.getElementById('hostMasitaBody');
    this.hostImg = document.getElementById('hostMasitaImg');
    this.hostTint = document.getElementById('hostTintLayer');
    this.hostDust = document.getElementById('hostDust');
    this.hostSweat = document.getElementById('hostSweat');
    this.diceCube = document.getElementById('diceCube');
    this.diceShadow = document.getElementById('diceShadow');
    this.diceScene = document.getElementById('diceScene');
    this.diceStageWrap = document.getElementById('diceStageWrap');
    this.garozoOverlay = document.getElementById('garozoOverlay');
    this.winOverlay = document.getElementById('winOverlay');
    this.turnToast = document.getElementById('turnToast');
    this.appContainer = document.querySelector('.sketchbook-container');

    this.diceRotX = 0;
    this.diceRotY = 0;
    this.hostColor = '#ffe270';
    this.turnToastTimer = null;

    this.sprites = {
      idle: 'assets/sprites/masita_idle.png',
      run: 'assets/sprites/masita_run.png',
      nervous: 'assets/sprites/masita_nervous.png',
      happy: 'assets/sprites/masita_happy.png',
      shock: 'assets/sprites/panic_dizzy.png',
      trumpet: 'assets/sprites/masita_trumpet.png',
      scream: 'assets/sprites/panic_scream.png',
      fall: 'assets/sprites/panic_fall.png',
      crash: 'assets/sprites/panic_crash.png',
      dead: 'assets/sprites/panic_dead.png',
      dust: 'assets/sprites/fx_dust.png',
      sweat: 'assets/sprites/fx_sweat.png',
      garozoBanner: 'assets/sprites/banner_garozo.png',
      winBanner: 'assets/sprites/banner_win.png',
      ...(options.sprites || {})
    };

    // Rotación que deja cada cara mirando a cámara (ver .face-N en animations.css)
    this.faceRotations = {
      1: { x: 0, y: 0 },
      2: { x: 0, y: -90 },
      3: { x: -90, y: 0 },
      4: { x: 90, y: 0 },
      5: { x: 0, y: 90 },
      6: { x: 0, y: 180 }
    };
  }

  /**
   * HTML de una Masita "pintada" con el color del jugador.
   * El sprite tiene el cuerpo crema opaco; una capa de color con mix-blend-mode: multiply,
   * recortada con la silueta del propio sprite (mask-image), tiñe el cuerpo y deja el lápiz negro.
   * Si el navegador no aplica la máscara (p. ej. abriendo el archivo con file://),
   * la capa simplemente no se ve y queda la Masita crema original.
   */
  static tintedMasitaHTML(src, color, extraClass = '') {
    const url = `url('${src}')`;
    return `<div class="masita-tinted ${extraClass}" style="--tint:${color}">` +
      `<img src="${src}" alt="" draggable="false">` +
      `<span class="tint-layer" style="-webkit-mask-image:${url};mask-image:${url}"></span>` +
      `</div>`;
  }

  setHostColor(color) {
    this.hostColor = color || this.hostColor;
    if (this.hostBody) this.hostBody.style.setProperty('--tint', this.hostColor);
  }

  setHostSprite(src) {
    if (this.hostImg) this.hostImg.src = src;
    if (this.hostTint) {
      const url = `url('${src}')`;
      this.hostTint.style.webkitMaskImage = url;
      this.hostTint.style.maskImage = url;
    }
  }

  /**
   * Cambia la pose y animación de la Masita Anfitriona
   * @param {string} pose - 'idle', 'run', 'nervous', 'happy', 'shock'
   */
  setHostPose(pose) {
    if (!this.hostImg || !this.hostWrap) return;

    this.hostWrap.classList.remove('masita-idle-anim', 'masita-nervous-anim', 'masita-happy-jump');
    if (this.hostSweat) {
      this.hostSweat.classList.remove('sweat-pop');
      this.hostSweat.style.opacity = '0';
    }
    void this.hostWrap.offsetWidth; // reinicia la animación si se repite la pose

    switch (pose) {
      case 'nervous':
        this.setHostSprite(this.sprites.nervous);
        this.hostWrap.classList.add('masita-nervous-anim');
        if (this.hostSweat) {
          this.hostSweat.classList.add('sweat-pop');
          this.hostSweat.style.opacity = '';
        }
        break;
      case 'run':
        this.setHostSprite(this.sprites.run);
        break;
      case 'happy':
        this.setHostSprite(this.sprites.happy);
        this.hostWrap.classList.add('masita-happy-jump');
        break;
      case 'shock':
        this.setHostSprite(this.sprites.shock);
        this.hostWrap.classList.add('masita-nervous-anim');
        break;
      case 'idle':
      default:
        this.setHostSprite(this.sprites.idle);
        this.hostWrap.classList.add('masita-idle-anim');
        break;
    }
  }

  /**
   * Coreografía completa de la Patada de la Masita y Vuelo del Dado 3D
   */
  playKickAndRoll(diceValue, onImpact, onLand) {
    return new Promise((resolve) => {
      this.setHostPose('run');
      this.hostWrap.classList.remove('masita-kick-sequence');
      void this.hostWrap.offsetWidth;
      this.hostWrap.classList.add('masita-kick-sequence');

      // Polvo de arranque
      setTimeout(() => {
        if (this.hostDust) {
          this.hostDust.classList.remove('dust-burst');
          void this.hostDust.offsetWidth;
          this.hostDust.classList.add('dust-burst');
        }
      }, 180);

      // ¡Impacto de la patada!
      setTimeout(() => {
        if (onImpact) onImpact();

        this.diceScene.classList.remove('dice-rolling-flight');
        this.diceShadow.classList.remove('dice-shadow-flight');
        void this.diceScene.offsetWidth;
        this.diceScene.classList.add('dice-rolling-flight');
        this.diceShadow.classList.add('dice-shadow-flight');

        // Siempre sumamos vueltas completas sobre la rotación actual, así el dado gira
        // aunque salga la misma cara dos veces seguidas.
        const target = this.faceRotations[diceValue] || { x: 0, y: 0 };
        const spinsX = 2 + Math.floor(Math.random() * 2);
        const spinsY = 2 + Math.floor(Math.random() * 2);
        this.diceRotX = (Math.ceil(this.diceRotX / 360) + spinsX) * 360 + target.x;
        this.diceRotY = (Math.ceil(this.diceRotY / 360) + spinsY) * 360 + target.y;

        this.diceCube.style.transition = 'transform 0.92s cubic-bezier(0.2, 0.8, 0.25, 1)';
        this.diceCube.style.transform = `rotateX(${this.diceRotX}deg) rotateY(${this.diceRotY}deg)`;
      }, 420);

      // Aterrizaje
      setTimeout(() => {
        if (onLand) onLand(diceValue);
        this.diceScene.classList.remove('dice-rolling-flight');
        this.diceShadow.classList.remove('dice-shadow-flight');
        this.hostWrap.classList.remove('masita-kick-sequence');
        resolve(diceValue);
      }, 1380);
    });
  }

  /**
   * Globito con el valor sacado, encima del dado
   */
  popDiceValue(value) {
    if (!this.diceStageWrap) return;
    const pop = document.createElement('div');
    pop.className = `dice-value-pop ${value === 1 ? 'is-garozo' : ''}`;
    pop.textContent = value === 1 ? '¡1!' : `+${value}`;
    this.diceStageWrap.appendChild(pop);
    setTimeout(() => pop.remove(), 1100);
  }

  /**
   * Aviso grande de "Turno de X" — clave para pasarse el móvil en la misma pantalla
   */
  showTurnToast(player) {
    if (!this.turnToast || !player) return;
    const avatar = this.options.avatarHTML
      ? this.options.avatarHTML(player, 'toast-avatar')
      : GarozoAnimations.tintedMasitaHTML(this.sprites.run, player.color, 'toast-avatar');
    this.turnToast.innerHTML = `
      ${avatar}
      <div class="toast-text">
        <span class="toast-small">¡Te toca!</span>
        <span class="toast-name"></span>
      </div>`;
    this.turnToast.querySelector('.toast-name').textContent = player.name;
    this.turnToast.style.setProperty('--p-color', player.color);

    this.turnToast.classList.remove('show');
    void this.turnToast.offsetWidth;
    this.turnToast.classList.add('show');

    clearTimeout(this.turnToastTimer);
    this.turnToastTimer = setTimeout(() => this.turnToast.classList.remove('show'), 1500);
  }

  /**
   * Secuencia de Caos «¡GAROZOOO!» (Tirada = 1)
   */
  playGarozoSequence(lostPoints, onComplete, charge = '') {
    this.setHostPose('shock');

    setTimeout(() => {
      if (this.appContainer) {
        this.appContainer.classList.remove('screen-quake');
        void this.appContainer.offsetWidth;
        this.appContainer.classList.add('screen-quake');
      }

      if (this.garozoOverlay) {
        this.garozoOverlay.classList.add('active');
        this.garozoOverlay.innerHTML = `
          <div class="garozo-banner-wrap garozo-banner-slam">
            <img src="${this.sprites.garozoBanner}" class="garozo-banner-img" alt="¡GAROZOOO!">
            ${lostPoints > 0 ? `<div class="garozo-lost">−${lostPoints} pts</div>` : ''}
          </div>
          <div class="stampede-container"></div>
        `;
      }

      if (charge && this.garozoOverlay) {
        const lights = document.createElement('div');
        lights.className = charge.length > 6 ? 'charge-lights long' : 'charge-lights';
        lights.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 12; i++) {
          const tag = document.createElement('b');
          tag.textContent = charge;
          tag.style.animationDelay = (i % 4) * .13 + 's';
          lights.append(tag);
        }
        this.garozoOverlay.append(lights);
      }
      this.spawnChaosStampede();

      setTimeout(() => {
        if (this.garozoOverlay) {
          this.garozoOverlay.classList.remove('active');
          this.garozoOverlay.innerHTML = '';
        }
        if (this.appContainer) this.appContainer.classList.remove('screen-quake');
        this.setHostPose('idle');
        if (onComplete) onComplete();
      }, 2300);
    }, 350);
  }

  /**
   * Estampida aleatoria: Masitas de colores corriendo en pánico
   */
  spawnChaosStampede() {
    const container = this.garozoOverlay && this.garozoOverlay.querySelector('.stampede-container');
    if (!container) return;

    const patternType = Math.floor(Math.random() * 3);
    const panicSprites = [this.sprites.scream, this.sprites.fall, this.sprites.shock, this.sprites.dead, this.sprites.run];
    const colors = GarozoGameState.PLAYER_COLORS;
    const count = 7 + Math.floor(Math.random() * 4);

    for (let i = 0; i < count; i++) {
      const sprite = panicSprites[Math.floor(Math.random() * panicSprites.length)];
      const color = colors[Math.floor(Math.random() * colors.length)];
      const holder = document.createElement('div');
      holder.innerHTML = GarozoAnimations.tintedMasitaHTML(sprite, color, 'stampede-masita');
      const masita = holder.firstElementChild;

      const size = 70 + Math.floor(Math.random() * 45);
      const delay = i * 0.13 + Math.random() * 0.1;
      const duration = 1.1 + Math.random() * 0.6;
      masita.style.width = `${size}px`;
      masita.style.height = `${size}px`;
      masita.style.top = `${28 + Math.random() * 55}%`;

      const goRight = patternType === 0 || (patternType === 2 && i % 2 === 0);
      if (goRight) {
        masita.style.left = '-140px';
        masita.style.animation = `stampedeRight ${duration}s cubic-bezier(0.2, 0.8, 0.4, 1) ${delay}s forwards`;
      } else {
        masita.style.right = '-140px';
        masita.style.animation = `stampedeLeftRoll ${duration}s ease-in-out ${delay}s forwards`;
      }
      container.appendChild(masita);
    }

    // Patrón cruzado: choque de frente en el centro
    if (patternType === 2) {
      setTimeout(() => {
        const crash = document.createElement('img');
        crash.src = this.sprites.crash;
        crash.className = 'stampede-masita stampede-crash';
        container.appendChild(crash);
      }, 400);
    }
  }

  /**
   * Secuencia de Victoria «WIN!» con podio
   */
  playWinSequence(winner, players, onRematch, onNewGame) {
    if (!this.winOverlay) return;

    const ranking = [...players].sort((a, b) => b.savedPoints - a.savedPoints);
    const medals = ['🥇', '🥈', '🥉'];
    const rows = ranking.map((p, i) => `
      <li class="rank-row" style="--p-color:${p.color}">
        <span class="rank-pos">${medals[i] || `${i + 1}.`}</span>
        ${GarozoAnimations.tintedMasitaHTML(this.sprites.idle, p.color, 'rank-avatar')}
        <span class="rank-name"></span>
        <span class="rank-score">${p.savedPoints}</span>
      </li>`).join('');

    this.winOverlay.innerHTML = `
      <div id="winConfettiContainer" class="confetti-container"></div>
      <img src="${this.sprites.winBanner}" class="win-banner-img boil-living" alt="WIN!">
      <div class="win-parade-area">
        ${GarozoAnimations.tintedMasitaHTML(this.sprites.happy, winner.color, 'win-dancer win-dancer-left')}
        ${GarozoAnimations.tintedMasitaHTML(this.sprites.trumpet, winner.color, 'trumpet-masita trumpet-march')}
        ${GarozoAnimations.tintedMasitaHTML(this.sprites.happy, winner.color, 'win-dancer win-dancer-right')}
      </div>
      <div class="winner-name-display" style="--p-color:${winner.color}"></div>
      <div class="winner-score-display">¡Campeón con ${winner.savedPoints} puntos!</div>
      <ol class="rank-list">${rows}</ol>
      <div class="win-actions">
        <button class="btn-game btn-roll" id="btnRematch">¡REVANCHA!</button>
        <button class="btn-game btn-bank" id="btnNewGame">NUEVA PARTIDA</button>
      </div>
    `;
    // Nombres como texto (no HTML) para evitar inyecciones desde el nombre del jugador
    this.winOverlay.querySelector('.winner-name-display').textContent = winner.name;
    this.winOverlay.querySelectorAll('.rank-name').forEach((el, i) => { el.textContent = ranking[i].name; });

    this.winOverlay.classList.add('active');

    const close = () => {
      this.winOverlay.classList.remove('active');
      this.winOverlay.innerHTML = '';
    };
    this.winOverlay.querySelector('#btnRematch').addEventListener('click', () => { close(); onRematch && onRematch(); });
    this.winOverlay.querySelector('#btnNewGame').addEventListener('click', () => { close(); onNewGame && onNewGame(); });

    this.spawnConfetti();
  }

  spawnConfetti() {
    const container = document.getElementById('winConfettiContainer');
    if (!container) return;

    const colors = ['#ffe270', '#ff758f', '#99e2b4', '#a2d2ff', '#ffd166', '#ffc6ff'];
    for (let i = 0; i < 40; i++) {
      const piece = document.createElement('div');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
      piece.style.animationDelay = `${Math.random() * 1.5}s`;
      piece.style.animationDuration = `${2.0 + Math.random() * 1.5}s`;
      container.appendChild(piece);
    }
  }

  /**
   * Vuelo de burbuja de puntos hacia la tarjeta del jugador al plantarse
   */
  flyPointsToPlayer(targetElement, points) {
    if (!targetElement) return;

    const rect = targetElement.getBoundingClientRect();
    const sourceEl = document.getElementById('turnPointsValue');
    const sourceRect = sourceEl
      ? sourceEl.getBoundingClientRect()
      : { left: window.innerWidth / 2, top: window.innerHeight / 2 };

    const bubble = document.createElement('div');
    bubble.className = 'flying-point-bubble';
    bubble.innerText = `+${points}`;
    bubble.style.left = `${sourceRect.left}px`;
    bubble.style.top = `${sourceRect.top}px`;
    document.body.appendChild(bubble);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        bubble.style.left = `${rect.left + rect.width / 2 - 20}px`;
        bubble.style.top = `${rect.top + rect.height / 2 - 15}px`;
        bubble.style.transform = 'scale(0.85)';
        bubble.style.opacity = '0.9';
      });
    });

    setTimeout(() => {
      bubble.remove();
      targetElement.classList.add('bump');
      setTimeout(() => targetElement.classList.remove('bump'), 200);
    }, 680);
  }
}

window.GarozoAnimations = GarozoAnimations;
