// Audio exclusivo de GAROZO. Todos los impactos comparten el reloj de Web Audio.
class TableAudio extends GarozoAudio {
  init() {
    super.init();
    if (!this.ctx || this.output) return;
    this.output = this.ctx.createGain();
    this.output.gain.value = this.isMuted ? 0 : 1;
    this.output.connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * .06), this.ctx.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  toggleMute() {
    super.toggleMute();
    if (this.output) this.output.gain.value = this.isMuted ? 0 : 1;
    return this.isMuted;
  }

  note(delay, hz, volume, duration, end = hz, type = 'sine') {
    if (this.isMuted || !this.output) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + duration);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(volume, t + .002);
    env.gain.exponentialRampToValueAtTime(.0001, t + duration);
    osc.connect(env).connect(this.output);
    osc.start(t);
    osc.stop(t + duration);
  }

  // Ataque corto de resina y resonancia de la mesa de madera.
  clack(delay, power) {
    if (!this.output || this.isMuted) return;
    const t = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 3800 + Math.random() * 700;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(.72 * power, t);
    env.gain.exponentialRampToValueAtTime(.0001, t + .036);
    source.connect(filter).connect(env).connect(this.output);
    source.start(t);
    const f = 310 * (.91 + Math.random() * .18);
    this.note(delay, 165, .18 * power, .095, 110);
    this.note(delay, f, .32 * power, .084, f * .86);
    this.note(delay, f * 3.3, .19 * power, .042);
    this.note(delay, 3130 + Math.random() * 500, .14 * power, .025);
  }

  trampolineBounce() {
    if (!this.output || this.isMuted) return;
    // La lona se hunde, dispara el dado y oscila cada vez menos.
    const start = this.ctx.currentTime + .49;
    const pitch = [[0, 235], [.09, 116], [.19, 545], [.25, 315],
      [.31, 425], [.37, 345], [.44, 380], [.51, 360]];
    for (const [ratio, level] of [[1, .29], [2.02, .065]]) {
      const spring = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      spring.type = 'triangle';
      spring.frequency.setValueAtTime(pitch[0][1] * ratio, start);
      for (const [time, hz] of pitch.slice(1)) {
        spring.frequency.exponentialRampToValueAtTime(hz * ratio, start + time);
      }
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(level * .55, start + .015);
      env.gain.linearRampToValueAtTime(level, start + .13);
      env.gain.exponentialRampToValueAtTime(.0001, start + .52);
      spring.connect(env).connect(this.output);
      spring.start(start);
      spring.stop(start + .53);
    }
    this.note(1.01, 240, .075, .105, 135, 'triangle');
  }

  roll(short) {
    this.init();
    if (short) return this.clack(.1, .85);
    this.trampolineBounce();
    for (const [ms, power] of TABLE_HITS) this.clack(ms / 1000, power);
  }

  playScoreAdd(streak) {
    const f = this.pentatonicFrequencies[Math.min(streak, 10)];
    this.note(0, f, .11, .24);
    this.note(.045, f * 2, .045, .16);
  }

  playBank() {
    [392,494,587,784].forEach((f,i) => {
      this.note(.065*i, f, .13, .42);
      this.note(.065*i, f*2.03, .04, .21);
    });
    this.vibrate(35);
  }

  playGarozo() {
    if (this.isMuted) return;
    this.vibrate([60,45,110]);
    this.note(0, 385, .16, .18, 240, 'triangle');
    this.note(.14, 270, .18, .48, 75, 'triangle');
    this.speak('Garozo', { pitch: 1, rate: 1, volume: .95 });
  }

  playWinFanfare() {
    [392,494,587,784,988,1175,1568].forEach((f,i) => {
      this.note(.114*i, f, .12, .58, f, 'triangle');
      this.note(.114*i, f/2, .09, .65);
    });
    this.vibrate([70,50,120]);
  }
}

// Milisegundos desde el inicio de la tirada. El audio y la animación usan los mismos contactos.
const TABLE_HITS = [[1140, 1], [1180, .32], [1310, .72], [1405, .46], [1460, .25]];

async function rollWithBounce(anim, audio, value) {
  const jumper = document.getElementById('jumper');
  const mat = document.getElementById('mat');
  const {diceCube, diceScene, diceShadow, diceStageWrap} = anim;
  const {x,y} = anim.faceRotations[value];
  const target = `rotateX(${x}deg) rotateY(${y}deg)`;
  const short = matchMedia('(prefers-reduced-motion: reduce)').matches || !jumper.animate;
  audio.roll(short);
  if (!short) {
    const duration = 1500;
    const bed = mat.getBoundingClientRect();
    const die = diceStageWrap.getBoundingClientRect();
    const dx = bed.left + bed.width * .75 - die.left - die.width / 2;
    const dy = bed.top + bed.height / 2 - die.top - die.height / 2 - 25;
    const frame = (ms, transform, easing = 'ease-in-out') => ({offset: ms / duration, transform, easing});
    const pose = (ms, height, angle, stretch, ease) =>
      frame(ms, `translateY(${height}px) rotate(${angle}deg) scale(${1/stretch},${stretch})`, ease);
    const dieAt = (ms, left, top, size, ease) =>
      frame(ms, `translate(${left}px,${top}px) scale(${size}) rotateX(-14deg) rotateY(-18deg)`, ease);
    anim.setHostPose('run');
    const [first,,second,third,last] = TABLE_HITS.map(([ms]) => ms);
    const animations = [
      jumper.animate([
        pose(0,0,0,1), pose(105,0,-8,.76,'ease-out'), pose(300,-60,14,1.06,'ease-in'),
        pose(500,0,0,1), pose(580,17,-5,.72,'ease-out'), pose(800,-35,-12,1.08,'ease-in'),
        pose(1010,0,0,.9), pose(1120,0,0,1)
      ], duration),
      mat.animate([
        pose(0,0,0,1), pose(490,0,0,1), pose(580,16,0,.94),
        pose(680,-7,0,1.02), pose(780,4,0,.98), pose(900,0,0,1),
        pose(1010,5,0,.98), pose(1140,0,0,1)
      ], duration),
      diceScene.animate([
        dieAt(0,0,0,1,'ease-out'), dieAt(235,dx*.55,dy-45,.75,'ease-in'),
        dieAt(480,dx,dy,.6), dieAt(580,dx,dy+16,.6,'ease-out'),
        dieAt(855,dx*.52,dy-85,.9,'ease-in'), dieAt(first,-12,0,1,'ease-out'),
        dieAt(1225,0,-22,1,'ease-in'), dieAt(second,7,0,1,'ease-out'),
        dieAt(1355,6,-9,1,'ease-in'), dieAt(third,3,0,1,'ease-out'),
        dieAt(1430,2,-3,1,'ease-in'), dieAt(last,0,0,1)
      ], duration),
      diceShadow.animate([{opacity:1},{opacity:0,offset:.12},{opacity:0,offset:.6},
        {opacity:1,offset:first/duration},{opacity:.35,offset:.82},{opacity:1}],duration),
      diceCube.animate([
        {transform: diceCube.style.transform || 'rotateX(0deg) rotateY(0deg)'},
        {transform:`rotateX(${720+x}deg) rotateY(${720+y}deg)`}
      ],{delay:590,duration:last-590,easing:'cubic-bezier(.22,.55,.34,1)',fill:'forwards'})
    ];
    await Promise.allSettled(animations.map(a => a.finished));
    animations.forEach(a => a.cancel());
    anim.setHostPose('idle');
  } else await new Promise(resolve => setTimeout(resolve, 150));
  diceCube.style.transform = target;
  audio.vibrate(18);
}
