(() => {
  'use strict';

  // =========================================================================
  // Constants & Configuration
  // =========================================================================
  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 540;
  const GROUND_Y = 468;
  const CEILING_Y = 34;

  const GRAVITY = 1440;
  const THRUST_ACCEL = 2580;
  const MAX_FALL_SPEED = 590;
  const MAX_RISE_SPEED = -475;

  const BASE_SCROLL_SPEED = 340;
  const MAX_SCROLL_SPEED = 750;
  const BOOST_MULTIPLIER = 1.75;
  const BOOST_DURATION = 4.0;
  const DOOR_EFFECT_DURATION = 1.4;

  const STORAGE_KEY_BEST = 'doraemon_gadget_rush_best_v1';
  const STORAGE_KEY_MUTE = 'doraemon_gadget_rush_muted_v1';

  // =========================================================================
  // DOM References
  // =========================================================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const canvasStage = document.getElementById('canvasStage');

  const startScreen = document.getElementById('startScreen');
  const gameOverScreen = document.getElementById('gameOverScreen');
  const startBtn = document.getElementById('startBtn');
  const playAgainBtn = document.getElementById('playAgainBtn');
  const muteBtn = document.getElementById('muteBtn');
  const muteIcon = document.getElementById('muteIcon');

  const scoreValueEl = document.getElementById('scoreValue');
  const bestValueEl = document.getElementById('bestValue');
  const dorayakiHudValueEl = document.getElementById('dorayakiHudValue');
  const startBestValueEl = document.getElementById('startBestValue');

  const gadgetBarWrap = document.getElementById('gadgetBarWrap');
  const gadgetBadgeEl = document.getElementById('gadgetBadge');
  const gadgetFillEl = document.getElementById('gadgetFill');
  const gadgetTimeEl = document.getElementById('gadgetTime');

  const finalScoreValueEl = document.getElementById('finalScoreValue');
  const finalDorayakiValueEl = document.getElementById('finalDorayakiValue');
  const finalBestValueEl = document.getElementById('finalBestValue');
  const newBestBadgeEl = document.getElementById('newBestBadge');

  // =========================================================================
  // Web Audio API Synthesizer (Pure JS, Zero External Audio Files)
  // =========================================================================
  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.propellerTimer = 0;
      this.comboCount = 0;
      this.comboResetTimer = 0;

      try {
        this.muted = localStorage.getItem(STORAGE_KEY_MUTE) === '1';
      } catch (_) {
        this.muted = false;
      }
      this.syncMuteUI();
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      try {
        localStorage.setItem(STORAGE_KEY_MUTE, this.muted ? '1' : '0');
      } catch (_) {}
      this.syncMuteUI();
    }

    syncMuteUI() {
      muteIcon.textContent = this.muted ? '🔇' : '🔊';
      muteBtn.classList.toggle('is-muted', this.muted);
    }

    playTone({
      type = 'sine',
      freqStart = 440,
      freqEnd = 440,
      duration = 0.12,
      gain = 0.14,
      delay = 0,
    }) {
      const ac = this.ensureContext();
      if (!ac) return;

      const now = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const amp = ac.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }

      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + Math.min(0.015, duration * 0.25));
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(amp);
      amp.connect(ac.destination);

      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    updatePropeller(dt, isFlying, isBoosting) {
      if (this.comboResetTimer > 0) {
        this.comboResetTimer -= dt;
        if (this.comboResetTimer <= 0) this.comboCount = 0;
      }

      if (!isFlying || this.muted) {
        this.propellerTimer = 0;
        return;
      }

      this.propellerTimer -= dt;
      if (this.propellerTimer <= 0) {
        this.propellerTimer = isBoosting ? 0.055 : 0.082;
        const baseFreq = isBoosting ? 240 : 165;
        this.playTone({
          type: 'triangle',
          freqStart: baseFreq,
          freqEnd: baseFreq * 1.18,
          duration: 0.055,
          gain: isBoosting ? 0.045 : 0.032,
        });
      }
    }

    playDorayaki() {
      const pitchBoost = Math.min(this.comboCount, 8) * 32;
      this.comboCount += 1;
      this.comboResetTimer = 1.1;

      this.playTone({
        type: 'triangle',
        freqStart: 587 + pitchBoost,
        freqEnd: 784 + pitchBoost,
        duration: 0.08,
        gain: 0.13,
      });
      this.playTone({
        type: 'sine',
        freqStart: 880 + pitchBoost,
        freqEnd: 1046 + pitchBoost,
        duration: 0.1,
        gain: 0.11,
        delay: 0.045,
      });
    }

    playBell() {
      this.playTone({
        type: 'sine',
        freqStart: 1174.66,
        freqEnd: 1174.66,
        duration: 0.22,
        gain: 0.15,
      });
      this.playTone({
        type: 'triangle',
        freqStart: 1567.98,
        freqEnd: 1760,
        duration: 0.28,
        gain: 0.11,
        delay: 0.05,
      });
    }

    playGadget(kind) {
      if (kind === 'door') {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((f, i) => {
          this.playTone({
            type: 'sine',
            freqStart: f,
            freqEnd: f * 1.05,
            duration: 0.13,
            gain: 0.12,
            delay: i * 0.045,
          });
        });
      } else if (kind === 'boost') {
        const notes = [440, 554.37, 659.25, 880];
        notes.forEach((f, i) => {
          this.playTone({
            type: 'square',
            freqStart: f,
            freqEnd: f * 1.08,
            duration: 0.1,
            gain: 0.075,
            delay: i * 0.04,
          });
        });
      } else {
        // Shield / Big Light
        const notes = [392, 523.25, 659.25, 783.99];
        notes.forEach((f, i) => {
          this.playTone({
            type: 'triangle',
            freqStart: f,
            freqEnd: f,
            duration: 0.14,
            gain: 0.13,
            delay: i * 0.05,
          });
        });
      }
    }

    playShieldBreak() {
      this.playTone({
        type: 'sawtooth',
        freqStart: 540,
        freqEnd: 160,
        duration: 0.22,
        gain: 0.12,
      });
      this.playTone({
        type: 'sine',
        freqStart: 320,
        freqEnd: 110,
        duration: 0.25,
        gain: 0.14,
        delay: 0.05,
      });
    }

    playSmash() {
      this.playTone({
        type: 'square',
        freqStart: 300,
        freqEnd: 620,
        duration: 0.09,
        gain: 0.07,
      });
    }

    playGameOver() {
      const notes = [
        { f: 392.0, d: 0.15, t: 0 },
        { f: 349.23, d: 0.15, t: 0.14 },
        { f: 311.13, d: 0.16, t: 0.28 },
        { f: 261.63, d: 0.36, t: 0.43 },
      ];
      notes.forEach((n) => {
        this.playTone({
          type: 'triangle',
          freqStart: n.f,
          freqEnd: n.f * 0.94,
          duration: n.d,
          gain: 0.16,
          delay: n.t,
        });
      });
    }
  }

  // =========================================================================
  // Procedural Kraft-Paper Grain Pattern (Cached Offscreen Canvas)
  // =========================================================================
  function createKraftPattern() {
    const off = document.createElement('canvas');
    off.width = 192;
    off.height = 192;
    const octx = off.getContext('2d');

    octx.clearRect(0, 0, off.width, off.height);

    // Deterministic pseudo-random specks and paper fibers
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 650; i++) {
      const x = rand() * off.width;
      const y = rand() * off.height;
      const r = 0.6 + rand() * 1.3;
      octx.fillStyle = rand() > 0.45 ? 'rgba(105, 70, 32, 0.065)' : 'rgba(255, 250, 238, 0.08)';
      octx.beginPath();
      octx.arc(x, y, r, 0, Math.PI * 2);
      octx.fill();
    }

    for (let i = 0; i < 90; i++) {
      const x = rand() * off.width;
      const y = rand() * off.height;
      const len = 4 + rand() * 9;
      const ang = rand() * Math.PI * 2;
      octx.strokeStyle = 'rgba(120, 82, 42, 0.055)';
      octx.lineWidth = 1;
      octx.beginPath();
      octx.moveTo(x, y);
      octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      octx.stroke();
    }

    return ctx.createPattern(off, 'repeat');
  }

  // =========================================================================
  // Utility Helpers
  // =========================================================================
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function circleRectHit(cx, cy, cr, rx, ry, rw, rh) {
    const closestX = clamp(cx, rx, rx + rw);
    const closestY = clamp(cy, ry, ry + rh);
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  function circleCircleHit(x1, y1, r1, x2, y2, r2) {
    const dx = x1 - x2;
    const dy = y1 - y2;
    const sum = r1 + r2;
    return dx * dx + dy * dy < sum * sum;
  }

  // =========================================================================
  // Procedural Cardboard Diorama Drawing Routines
  // =========================================================================
  function drawCutoutShadow(drawFn, offsetX = 5, offsetY = 6, color = 'rgba(54, 34, 15, 0.22)') {
    ctx.save();
    ctx.translate(offsetX, offsetY);
    drawFn(color);
    ctx.restore();
  }

  function drawPaperCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    const traceCloud = () => {
      ctx.beginPath();
      ctx.moveTo(-48, 16);
      ctx.arc(-32, 4, 20, Math.PI * 0.75, Math.PI * 1.9);
      ctx.arc(-6, -10, 26, Math.PI * 1.05, Math.PI * 1.98);
      ctx.arc(24, -2, 21, Math.PI * 1.2, Math.PI * 0.25);
      ctx.arc(38, 12, 14, Math.PI * 1.4, Math.PI * 0.5);
      ctx.lineTo(-44, 24);
      ctx.arc(-44, 14, 10, Math.PI * 0.5, Math.PI * 1.3);
      ctx.closePath();
    };

    // Diorama shadow
    ctx.save();
    ctx.translate(5, 7);
    traceCloud();
    ctx.fillStyle = 'rgba(42, 78, 112, 0.16)';
    ctx.fill();
    ctx.restore();

    // Thick cardstock silhouette
    traceCloud();
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e5dccb';
    ctx.stroke();

    // Inner stitched highlight
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(130, 178, 214, 0.45)';
    ctx.scale(0.88, 0.85);
    traceCloud();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawNeighborhoodHouse(x, groundLine, variant) {
    ctx.save();
    ctx.translate(x, groundLine);

    const w = variant % 2 === 0 ? 74 : 62;
    const h = variant % 2 === 0 ? 52 : 62;
    const roofColor = ['#e86858', '#4fa3e3', '#f2a649'][variant % 3];
    const wallColor = ['#fff6e4', '#fdf0d5', '#f7f9fc'][variant % 3];

    // Shadow
    ctx.fillStyle = 'rgba(44, 58, 36, 0.16)';
    ctx.fillRect(6, -h + 5, w, h);

    // Cutout white border
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#d8c5a8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-4, -h - 24, w + 8, h + 26, 6);
    ctx.fill();
    ctx.stroke();

    // Wall
    ctx.fillStyle = wallColor;
    ctx.strokeStyle = '#3a3028';
    ctx.lineWidth = 2;
    ctx.fillRect(0, -h, w, h);
    ctx.strokeRect(0, -h, w, h);

    // Gable roof
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(-7, -h + 2);
    ctx.lineTo(w / 2, -h - 22);
    ctx.lineTo(w + 7, -h + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Window & Door
    ctx.fillStyle = '#9cd7ff';
    ctx.fillRect(10, -h + 14, 18, 16);
    ctx.strokeRect(10, -h + 14, 18, 16);
    ctx.beginPath();
    ctx.moveTo(19, -h + 14);
    ctx.lineTo(19, -h + 30);
    ctx.stroke();

    ctx.fillStyle = '#b97a49';
    ctx.fillRect(w - 26, -28, 16, 28);
    ctx.strokeRect(w - 26, -28, 16, 28);

    ctx.restore();
  }

  function drawBackgroundPipeCluster(x, baseY, scale = 1) {
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(scale, scale);

    const pipeR = 22;
    const positions = [
      { px: -pipeR - 1, py: -pipeR },
      { px: pipeR + 1, py: -pipeR },
      { px: 0, py: -pipeR * 2.75 },
    ];

    // Cutout shadow
    ctx.fillStyle = 'rgba(42, 34, 24, 0.2)';
    positions.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.px + 5, p.py + 4, pipeR + 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // White cardboard backing
    ctx.fillStyle = '#fff9ee';
    positions.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.px, p.py, pipeR + 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // Concrete pipes
    positions.forEach((p) => {
      // Pipe body
      ctx.fillStyle = '#b9c0c7';
      ctx.strokeStyle = '#3a3836';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.px, p.py, pipeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner dark hollow
      ctx.fillStyle = '#606870';
      ctx.beginPath();
      ctx.arc(p.px, p.py, pipeR * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rim highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.px, p.py, pipeR * 0.82, Math.PI * 1.1, Math.PI * 1.75);
      ctx.stroke();
    });

    ctx.restore();
  }

  // =========================================================================
  // Player Drawing (Cute Robot Cat Inspired by Doraemon)
  // =========================================================================
  function drawDoraemonPlayer(player, timeSec) {
    const { x, y, vy, angle, isFlying, onGround, shield, boostTimer, doorTimer, invulnTimer } = player;

    // Blink during post-shield-hit invulnerability
    if (invulnTimer > 0 && Math.floor(invulnTimer * 18) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      drawDoraemonSprite(x, y, vy, angle, isFlying, onGround, shield, boostTimer, doorTimer, timeSec);
      ctx.restore();
      return;
    }

    drawDoraemonSprite(x, y, vy, angle, isFlying, onGround, shield, boostTimer, doorTimer, timeSec);
  }

  function drawDoraemonSprite(x, y, vy, angle, isFlying, onGround, shield, boostTimer, doorTimer, timeSec) {
    // Ground diorama shadow projected onto the grass
    const heightRatio = clamp(1 - (GROUND_Y - y) / 360, 0.28, 1);
    ctx.save();
    ctx.fillStyle = `rgba(48, 34, 18, ${0.26 * heightRatio})`;
    ctx.beginPath();
    ctx.ellipse(x + 4, GROUND_Y + 4, 28 * heightRatio, 7 * heightRatio, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Anywhere Door pink portal behind Doraemon during warp
    if (doorTimer > 0) {
      const pAlpha = clamp(doorTimer / 0.6, 0, 1);
      ctx.save();
      ctx.globalAlpha = pAlpha;
      ctx.translate(x - 38, y);
      // Glow
      const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, 56);
      grad.addColorStop(0, 'rgba(255, 118, 196, 0.85)');
      grad.addColorStop(1, 'rgba(255, 118, 196, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();

      // Iconic pink door frame
      ctx.fillStyle = '#ff69b4';
      ctx.strokeStyle = '#2a2420';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-20, -34, 40, 68, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd1eb';
      ctx.fillRect(-13, -27, 26, 24);
      ctx.fillRect(-13, 3, 26, 24);
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.arc(9, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);

    // Take-copter Boost rainbow-cyan aura
    if (boostTimer > 0) {
      const pulse = 1 + Math.sin(timeSec * 20) * 0.08;
      ctx.save();
      const aura = ctx.createRadialGradient(0, 0, 14, 0, 0, 48 * pulse);
      aura.addColorStop(0, 'rgba(255, 224, 102, 0.55)');
      aura.addColorStop(0.6, 'rgba(56, 189, 248, 0.35)');
      aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 48 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.rotate(angle);

    // Cardboard cutout drop shadow
    ctx.save();
    ctx.translate(4, 5);
    ctx.fillStyle = 'rgba(42, 30, 18, 0.22)';
    ctx.beginPath();
    ctx.arc(0, -8, 25, 0, Math.PI * 2);
    ctx.ellipse(0, 14, 19, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // White cardstock die-cut border
    ctx.fillStyle = '#fffdf8';
    ctx.beginPath();
    ctx.arc(0, -8, 26.5, 0, Math.PI * 2);
    ctx.ellipse(0, 14, 21, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // --- Take-copter (Bamboo-copter) on top of head ---
    const propSpinRate = boostTimer > 0 ? 46 : isFlying ? 32 : 10;
    const bladeSpan = 22 * Math.cos(timeSec * propSpinRate);

    // Motion blur disc when flying fast
    if (isFlying || boostTimer > 0) {
      ctx.fillStyle = boostTimer > 0 ? 'rgba(255, 213, 79, 0.38)' : 'rgba(255, 226, 110, 0.26)';
      ctx.beginPath();
      ctx.ellipse(0, -40, 24, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shaft
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(-2.5, -40, 5, 11);
    ctx.strokeRect(-2.5, -40, 5, 11);

    // Rotor cap
    ctx.beginPath();
    ctx.arc(0, -40, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffdf6b';
    ctx.fill();
    ctx.stroke();

    // Spinning yellow blade
    ctx.beginPath();
    ctx.ellipse(0, -40, Math.max(4, Math.abs(bladeSpan)), 3.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd54f';
    ctx.fill();
    ctx.stroke();

    // --- Tail (red ball on back) ---
    ctx.fillStyle = '#e53935';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-19, 17, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // --- Feet (running kick on ground or flying bob) ---
    const legSwing = onGround ? Math.sin(timeSec * 20) * 5 : Math.sin(timeSec * 8) * 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-8 + legSwing * 0.4, 27, 8, 5, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(8 - legSwing * 0.4, 27, 8, 5, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // --- Body (Blue) ---
    ctx.fillStyle = '#1898e0';
    ctx.beginPath();
    ctx.roundRect(-16, 2, 32, 24, 12);
    ctx.fill();
    ctx.stroke();

    // White belly
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(2, 14, 11.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 4D Pocket!
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(2, 14.5, 7.2, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Back/Front Arms
    const armWave = isFlying ? Math.sin(timeSec * 14) * 0.25 : 0.1;
    ctx.save();
    ctx.translate(14, 10);
    ctx.rotate(-0.45 + armWave);
    ctx.fillStyle = '#1898e0';
    ctx.beginPath();
    ctx.roundRect(-3, -4, 12, 8, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(9, 0, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // --- Head (Blue) ---
    ctx.fillStyle = '#1898e0';
    ctx.beginPath();
    ctx.arc(0, -9, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(-8, -22, 8, 4, -0.45, 0, Math.PI * 2);
    ctx.fill();

    // White face patch (offset slightly forward to the right)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(3, -5, 17, 15.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // --- Eyes ---
    const isHappy = boostTimer > 0 || vy < -220;
    const isBlinking = !isHappy && (timeSec % 3.8) > 3.66;

    [-1, 7.5].forEach((ex, idx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex, -15, 4.6, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isBlinking) {
        ctx.beginPath();
        ctx.moveTo(ex - 2.5, -15);
        ctx.lineTo(ex + 2.5, -15);
        ctx.stroke();
      } else if (isHappy) {
        ctx.beginPath();
        ctx.arc(ex + 0.5, -14, 2.5, Math.PI, 0, false);
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        // Pupil
        ctx.fillStyle = '#2a2420';
        ctx.beginPath();
        ctx.ellipse(ex + (idx === 0 ? 1.4 : 0.8), -14.5, 1.8, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + (idx === 0 ? 1.8 : 1.2), -15.4, 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // --- Red Nose ---
    ctx.fillStyle = '#e53935';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(4.2, -9.2, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(5.3, -10.3, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // --- Mouth & Philtrum ---
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(4.2, -5.6);
    ctx.lineTo(4.2, -0.5);
    ctx.stroke();

    // Smile
    ctx.beginPath();
    ctx.arc(4.2, -2.5, 8.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // --- Whiskers (3 each side) ---
    ctx.lineWidth = 1.4;
    // Left whiskers
    ctx.beginPath();
    ctx.moveTo(-4, -7); ctx.lineTo(-14, -9);
    ctx.moveTo(-4, -4); ctx.lineTo(-15, -4);
    ctx.moveTo(-4, -1); ctx.lineTo(-14, 1);
    // Right whiskers
    ctx.moveTo(11, -7); ctx.lineTo(20, -9);
    ctx.moveTo(11, -4); ctx.lineTo(21, -4);
    ctx.moveTo(11, -1); ctx.lineTo(20, 1);
    ctx.stroke();

    // --- Red Collar & Golden Bell ---
    ctx.fillStyle = '#e53935';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-13, 2, 27, 4.8, 2.4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd54f';
    ctx.beginPath();
    ctx.arc(3.5, 7.2, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.5, 6.8);
    ctx.lineTo(7.5, 6.8);
    ctx.stroke();
    ctx.fillStyle = '#2a2420';
    ctx.beginPath();
    ctx.arc(3.5, 8.6, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // --- Big Light / Shield Bubble Overlay ---
    if (shield) {
      ctx.save();
      ctx.translate(x, y - 2);
      const pulse = 1 + Math.sin(timeSec * 6) * 0.035;
      const r = 40 * pulse;

      const bubbleGrad = ctx.createRadialGradient(-10, -14, 6, 0, 0, r);
      bubbleGrad.addColorStop(0, 'rgba(224, 247, 255, 0.12)');
      bubbleGrad.addColorStop(0.7, 'rgba(56, 189, 248, 0.22)');
      bubbleGrad.addColorStop(1, 'rgba(14, 165, 233, 0.55)');

      ctx.fillStyle = bubbleGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(186, 230, 253, 0.92)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Rotating energy highlight arc
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 5, timeSec * 2.4, timeSec * 2.4 + 1.1);
      ctx.stroke();

      ctx.restore();
    }
  }

  // =========================================================================
  // Collectible & Gadget Drawing
  // =========================================================================
  function drawDorayaki(item, timeSec) {
    const bob = Math.sin(timeSec * 5 + item.phase) * 3;
    ctx.save();
    ctx.translate(item.x, item.y + bob);

    // Shadow
    ctx.fillStyle = 'rgba(46, 30, 14, 0.2)';
    ctx.beginPath();
    ctx.ellipse(3, 4, 15, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // White paper cutout border
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.ellipse(0, 0, 16.5, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bottom bun
    ctx.fillStyle = '#c4762c';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 3.2, 13.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red-bean paste (anko) layer
    ctx.fillStyle = '#5a2318';
    ctx.beginPath();
    ctx.ellipse(0, 0.5, 13.8, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Top golden pancake bun
    ctx.fillStyle = '#e59a47';
    ctx.beginPath();
    ctx.ellipse(0, -2.8, 13.5, 6.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Gloss highlight
    ctx.fillStyle = 'rgba(255, 240, 200, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-4, -5, 5.5, 2, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawGoldenBell(item, timeSec) {
    const bob = Math.sin(timeSec * 6 + item.phase) * 4;
    const sway = Math.sin(timeSec * 5 + item.phase) * 0.14;
    ctx.save();
    ctx.translate(item.x, item.y + bob);
    ctx.rotate(sway);

    // Glow
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 26);
    glow.addColorStop(0, 'rgba(255, 224, 102, 0.65)');
    glow.addColorStop(1, 'rgba(255, 224, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();

    // Paper cutout rim
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();

    // Bell body
    ctx.fillStyle = '#ffd54f';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Collar band & clapper slit
    ctx.beginPath();
    ctx.moveTo(-12.5, -2);
    ctx.lineTo(12.5, -2);
    ctx.stroke();

    ctx.fillStyle = '#2a2420';
    ctx.beginPath();
    ctx.arc(0, 5.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 5.5);
    ctx.lineTo(0, 12.5);
    ctx.stroke();

    // Shine
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-4.8, -6, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawGadgetCapsule(item, timeSec) {
    const bob = Math.sin(timeSec * 4.5 + item.phase) * 5;
    ctx.save();
    ctx.translate(item.x, item.y + bob);

    const colors = {
      boost: { glow: 'rgba(250, 204, 21, 0.7)', ring: '#f59e0b', badge: '#fef08a' },
      door: { glow: 'rgba(244, 114, 182, 0.7)', ring: '#ec4899', badge: '#fbcfe8' },
      shield: { glow: 'rgba(56, 189, 248, 0.75)', ring: '#0284c7', badge: '#bae6fd' },
    }[item.gadgetKind];

    // Glowing aura
    const pulse = 1 + Math.sin(timeSec * 8) * 0.12;
    const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, 32 * pulse);
    grad.addColorStop(0, colors.glow);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 32 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Cutout shadow
    ctx.fillStyle = 'rgba(42, 30, 18, 0.22)';
    ctx.beginPath();
    ctx.arc(4, 5, 21, 0, Math.PI * 2);
    ctx.fill();

    // White cardboard circle backing
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();

    // Capsule sphere
    ctx.fillStyle = colors.badge;
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 17.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Colored ring accent
    ctx.strokeStyle = colors.ring;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();

    // 4D Pocket semi-circle icon + Gadget mini-symbol
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 1, 9.5, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (item.gadgetKind === 'boost') {
      // Mini Take-copter rotor
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(0, -8);
      ctx.moveTo(-8, -8);
      ctx.lineTo(8, -8);
      ctx.stroke();
    } else if (item.gadgetKind === 'door') {
      // Mini pink door
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(-5, -10, 10, 11);
      ctx.strokeRect(-5, -10, 10, 11);
    } else {
      // Mini Big Light / Shield star
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(0, -6, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  // =========================================================================
  // Obstacle Drawing (Cardboard Cutouts)
  // =========================================================================
  function drawObstacle(obs, timeSec) {
    if (obs.kind === 'pipes') {
      drawStackedPipeObstacle(obs);
    } else if (obs.kind === 'bully') {
      drawLoudBully(obs, timeSec);
    } else if (obs.kind === 'dog') {
      drawAngryDog(obs, timeSec);
    } else if (obs.kind === 'dino') {
      drawToyDino(obs, timeSec);
    } else if (obs.kind === 'flydino') {
      drawFlyingToyDino(obs, timeSec);
    }
  }

  function drawStackedPipeObstacle(obs) {
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;

    ctx.save();
    ctx.translate(cx, cy);

    const r = obs.pipeRadius;
    const pipes = obs.layout === 'pyramid'
      ? [
          { px: -r - 1, py: obs.h / 2 - r },
          { px: r + 1, py: obs.h / 2 - r },
          { px: 0, py: obs.h / 2 - r * 2.72 },
        ]
      : [
          { px: 0, py: -r - 1 },
          { px: 0, py: r + 1 },
        ];

    // Diorama drop shadow
    ctx.fillStyle = 'rgba(42, 30, 16, 0.24)';
    pipes.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.px + 6, p.py + 6, r + 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // White cardboard cutout backing
    ctx.fillStyle = '#fffaf0';
    pipes.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.px, p.py, r + 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Concrete pipes
    pipes.forEach((p) => {
      ctx.fillStyle = '#9aa3ad';
      ctx.strokeStyle = '#2a2420';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(p.px, p.py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#4c545c';
      ctx.beginPath();
      ctx.arc(p.px, p.py, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.px, p.py, r * 0.8, Math.PI * 1.1, Math.PI * 1.75);
      ctx.stroke();
    });

    ctx.restore();
  }

  function drawLoudBully(obs, timeSec) {
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;
    const hop = Math.abs(Math.sin(timeSec * 7 + obs.phase)) * 4;

    ctx.save();
    ctx.translate(cx, cy - hop);

    // Shadow
    ctx.fillStyle = 'rgba(42, 30, 16, 0.24)';
    ctx.beginPath();
    ctx.roundRect(-24 + 5, -34 + 6, 48, 68, 14);
    ctx.fill();

    // White cardboard cutout outline
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.roundRect(-26, -36, 52, 72, 15);
    ctx.fill();

    // Body (Orange sweater with stripe)
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-20, -6, 40, 32, 10);
    ctx.fill();
    ctx.stroke();

    // White stripe on shirt
    ctx.fillStyle = '#fff7ed';
    ctx.fillRect(-19, 6, 38, 6);

    // Shorts & shoes
    ctx.fillStyle = '#475569';
    ctx.fillRect(-15, 24, 12, 8);
    ctx.strokeRect(-15, 24, 12, 8);
    ctx.fillRect(3, 24, 12, 8);
    ctx.strokeRect(3, 24, 12, 8);

    // Head
    ctx.fillStyle = '#fbd0a8';
    ctx.beginPath();
    ctx.arc(0, -18, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spiky hair
    ctx.fillStyle = '#3b2c23';
    ctx.beginPath();
    ctx.arc(0, -23, 15, Math.PI * 0.95, Math.PI * 2.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Angry brows & wide shouting mouth
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, -23);
    ctx.lineTo(-3, -20);
    ctx.moveTo(4, -20);
    ctx.lineTo(10, -23);
    ctx.stroke();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.ellipse(-2, -11, 7, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Comic shout waves
    const wavePulse = Math.sin(timeSec * 14) * 2;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(-20, -14, 9 + wavePulse, Math.PI * 0.65, Math.PI * 1.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-23, -14, 14 + wavePulse, Math.PI * 0.7, Math.PI * 1.3);
    ctx.stroke();

    ctx.restore();
  }

  function drawAngryDog(obs, timeSec) {
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;
    const bounce = Math.abs(Math.sin(timeSec * 11 + obs.phase)) * 5;

    ctx.save();
    ctx.translate(cx, cy - bounce);

    // Cutout shadow
    ctx.fillStyle = 'rgba(42, 30, 16, 0.24)';
    ctx.beginPath();
    ctx.roundRect(-27 + 5, -20 + 6, 54, 42, 14);
    ctx.fill();

    // White cardboard backing
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.roundRect(-29, -22, 58, 46, 15);
    ctx.fill();

    // Dog body
    ctx.fillStyle = '#b4743c';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-14, -4, 34, 20, 9);
    ctx.fill();
    ctx.stroke();

    // Tail wag
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(25, -9);
    ctx.stroke();

    // Legs
    ctx.fillStyle = '#995f2e';
    ctx.fillRect(-10, 13, 6, 8);
    ctx.strokeRect(-10, 13, 6, 8);
    ctx.fillRect(10, 13, 6, 8);
    ctx.strokeRect(10, 13, 6, 8);

    // Head
    ctx.fillStyle = '#c8864b';
    ctx.beginPath();
    ctx.arc(-13, -7, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Floppy dark ear
    ctx.fillStyle = '#5c361a';
    ctx.beginPath();
    ctx.ellipse(-6, -12, 4.5, 8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Snout & barking mouth
    ctx.fillStyle = '#e7b98a';
    ctx.beginPath();
    ctx.ellipse(-21, -4, 7, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2a2420';
    ctx.beginPath();
    ctx.arc(-25, -6, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // Angry eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-15, -11, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a2420';
    ctx.beginPath();
    ctx.arc(-16, -11, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Bark mark
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-29, -11);
    ctx.lineTo(-34, -15);
    ctx.moveTo(-30, -5);
    ctx.lineTo(-36, -5);
    ctx.stroke();

    ctx.restore();
  }

  function drawToyDino(obs, timeSec) {
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;
    const stomp = Math.sin(timeSec * 8 + obs.phase) * 2.5;

    ctx.save();
    ctx.translate(cx, cy + stomp);

    // Shadow
    ctx.fillStyle = 'rgba(42, 30, 16, 0.24)';
    ctx.beginPath();
    ctx.roundRect(-26 + 6, -39 + 6, 52, 78, 16);
    ctx.fill();

    // White cardboard rim
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.roundRect(-28, -41, 56, 82, 16);
    ctx.fill();

    // Wind-up golden key on back!
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(19, -5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tail + Body (bright emerald toy dino)
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(25, 24);
    ctx.lineTo(8, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(2, 10, 16, 22, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Yellow belly plates
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.ellipse(-6, 12, 7, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Legs
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(-11, 27, 9, 10);
    ctx.strokeRect(-11, 27, 9, 10);
    ctx.fillRect(3, 27, 9, 10);
    ctx.strokeRect(3, 27, 9, 10);

    // Big T-Rex head
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.roundRect(-23, -35, 34, 25, 10);
    ctx.fill();
    ctx.stroke();

    // Teeth
    ctx.fillStyle = '#ffffff';
    for (let tx = -20; tx <= -6; tx += 5) {
      ctx.beginPath();
      ctx.moveTo(tx, -15);
      ctx.lineTo(tx + 2.5, -10);
      ctx.lineTo(tx + 5, -15);
      ctx.closePath();
      ctx.fill();
    }

    // Toy eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-8, -26, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2a2420';
    ctx.beginPath();
    ctx.arc(-9.5, -26, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawFlyingToyDino(obs, timeSec) {
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;
    const flap = Math.sin(timeSec * 14 + obs.phase) * 10;

    ctx.save();
    ctx.translate(cx, cy);

    // Shadow
    ctx.fillStyle = 'rgba(42, 30, 16, 0.22)';
    ctx.beginPath();
    ctx.ellipse(5, 6, 30, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // White cardboard cutout backing
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.ellipse(0, 0, 31, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wing
    ctx.fillStyle = '#a855f7';
    ctx.strokeStyle = '#2a2420';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.quadraticCurveTo(10, -24 + flap, 22, -6 + flap * 0.5);
    ctx.lineTo(6, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Body
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.ellipse(2, 2, 16, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crest & Beak
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.lineTo(-27, 2);
    ctx.lineTo(-12, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(0, -14);
    ctx.lineTo(-4, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-11, -1, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a2420';
    ctx.beginPath();
    ctx.arc(-12, -1, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // =========================================================================
  // Main Game Engine
  // =========================================================================
  class DoraemonGadgetRush {
    constructor() {
      this.sound = new SoundManager();
      this.kraftPattern = createKraftPattern();

      this.state = 'START'; // START | PLAYING | GAMEOVER
      this.timeSec = 0;
      this.scrollDist = 0;
      this.scrollSpeed = BASE_SCROLL_SPEED;
      this.gameOverCooldown = 0;

      this.score = 0;
      this.distanceScore = 0;
      this.dorayakiCount = 0;
      this.bestScore = this.loadBestScore();

      this.isInputHeld = false;
      this.activePointers = new Set();

      this.player = this.createPlayer();
      this.obstacles = [];
      this.collectibles = [];
      this.particles = [];
      this.popups = [];

      this.nextObstacleTimer = 0.72;
      this.nextGadgetTimer = 9.0;
      this.lastGadgetKind = 'shield';
      this.lastSpeedMilestone = 0;
      this.screenShake = 0;
      this.doorFlash = 0;

      // Parallax background elements
      this.clouds = [
        { x: 120, y: 84, scale: 0.95 },
        { x: 380, y: 120, scale: 0.72 },
        { x: 660, y: 74, scale: 1.08 },
        { x: 910, y: 112, scale: 0.8 },
      ];

      this.setupCanvas();
      this.bindEvents();
      this.syncHUD();
      this.lastFrameTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    createPlayer() {
      return {
        x: 165,
        y: GROUND_Y - 32,
        vy: 0,
        angle: 0,
        radius: 22,
        isFlying: false,
        onGround: true,
        shield: false,
        boostTimer: 0,
        doorTimer: 0,
        invulnTimer: 0,
      };
    }

    loadBestScore() {
      try {
        const val = parseInt(localStorage.getItem(STORAGE_KEY_BEST) || '0', 10);
        return Number.isFinite(val) && val > 0 ? val : 0;
      } catch (_) {
        return 0;
      }
    }

    saveBestScore(val) {
      try {
        localStorage.setItem(STORAGE_KEY_BEST, String(val));
      } catch (_) {}
    }

    setupCanvas() {
      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = LOGICAL_WIDTH * dpr;
        canvas.height = LOGICAL_HEIGHT * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      window.addEventListener('resize', resize);
    }

    bindEvents() {
      // Keyboard controls (Spacebar & Up Arrow, plus M for Mute)
      window.addEventListener('keydown', (e) => {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
          e.preventDefault();
          if (this.state === 'PLAYING') {
            this.isInputHeld = true;
          } else if (this.state === 'START' && !e.repeat) {
            this.startGame();
          } else if (this.state === 'GAMEOVER' && !e.repeat && this.gameOverCooldown <= 0) {
            this.startGame();
          }
        } else if (e.code === 'KeyM' && !e.repeat) {
          this.sound.toggleMute();
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
          this.isInputHeld = false;
        }
      });

      window.addEventListener('blur', () => {
        this.isInputHeld = false;
        this.activePointers.clear();
      });

      // Mouse & Touch (Pointer) controls on the stage
      const releaseInput = (e) => {
        this.activePointers.delete(e.pointerId);
        if (this.activePointers.size === 0) {
          this.isInputHeld = false;
        }
      };

      canvasStage.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        if (this.state !== 'PLAYING') return;
        e.preventDefault();
        this.activePointers.add(e.pointerId);
        this.isInputHeld = true;
        this.sound.ensureContext();
      });

      window.addEventListener('pointerup', releaseInput);
      window.addEventListener('pointercancel', releaseInput);

      // UI Buttons
      startBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startBtn.blur();
        this.startGame();
      });

      playAgainBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playAgainBtn.blur();
        this.startGame();
      });

      muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        muteBtn.blur();
        this.sound.toggleMute();
      });
    }

    startGame() {
      this.sound.ensureContext();
      this.state = 'PLAYING';
      this.scrollSpeed = BASE_SCROLL_SPEED;
      this.scrollDist = 0;
      this.score = 0;
      this.distanceScore = 0;
      this.dorayakiCount = 0;
      this.isInputHeld = false;
      this.activePointers.clear();

      this.player = this.createPlayer();
      this.obstacles = [];
      this.collectibles = [];
      this.particles = [];
      this.popups = [];

      this.nextObstacleTimer = 0.72;
      this.nextGadgetTimer = 9.0;
      this.lastSpeedMilestone = 0;
      this.screenShake = 0;
      this.doorFlash = 0;

      startScreen.classList.add('hidden');
      gameOverScreen.classList.add('hidden');
      newBestBadgeEl.classList.add('hidden');

      this.spawnInitialTrail();
      this.syncHUD();
    }

    spawnInitialTrail() {
      // Friendly starting arc of Dorayaki so the player immediately enjoys collecting
      for (let i = 0; i < 5; i++) {
        const arc = Math.sin((i / 4) * Math.PI) * 55;
        this.collectibles.push({
          kind: 'dorayaki',
          x: LOGICAL_WIDTH - 220 + i * 44,
          y: GROUND_Y - 120 - arc,
          r: 15,
          phase: i * 0.6,
        });
      }
    }

    endGame() {
      this.state = 'GAMEOVER';
      this.gameOverCooldown = 0.35;
      this.isInputHeld = false;
      this.activePointers.clear();
      this.screenShake = 12;

      this.sound.playGameOver();
      this.spawnBurst(this.player.x, this.player.y, '#ef4444', 18);
      this.spawnBurst(this.player.x, this.player.y, '#ffd54f', 12);

      const finalScore = Math.floor(this.score);
      let isNewBest = false;
      if (finalScore > this.bestScore) {
        this.bestScore = finalScore;
        this.saveBestScore(this.bestScore);
        isNewBest = true;
      }

      finalScoreValueEl.textContent = String(finalScore);
      finalDorayakiValueEl.textContent = String(this.dorayakiCount);
      finalBestValueEl.textContent = String(this.bestScore);
      newBestBadgeEl.classList.toggle('hidden', !isNewBest);

      this.syncHUD();
      gameOverScreen.classList.remove('hidden');
    }

    // =========================================================================
    // Spawning Logic (Patterns, Obstacles, Collectibles, Gadgets)
    // =========================================================================
    spawnObstacleWave() {
      const difficulty = clamp((this.score - 20) / 1300, 0, 1);
      const roll = Math.random();

      if (roll < 0.22) {
        // Stacked concrete pipes on ground (fly over!) + Dorayaki arc above
        const pipeRadius = 21;
        const w = pipeRadius * 4 + 8;
        const h = pipeRadius * 3.8 + 8;
        const ox = LOGICAL_WIDTH + 40;
        const oy = GROUND_Y - h;

        this.obstacles.push({
          kind: 'pipes',
          layout: 'pyramid',
          pipeRadius,
          x: ox,
          y: oy,
          w,
          h,
          phase: Math.random() * 6,
        });

        // Arc of Dorayaki guiding the player cleanly over the stacked pipes
        for (let i = -2; i <= 2; i++) {
          const arcY = oy - 64 - (1 - (i * i) / 5) * 42;
          this.collectibles.push({
            kind: i === 0 && Math.random() < 0.3 ? 'bell' : 'dorayaki',
            x: ox + w / 2 + i * 42,
            y: Math.max(CEILING_Y + 34, arcY),
            r: 15,
            phase: i * 0.5,
          });
        }
      } else if (roll < 0.38 && difficulty > 0.14) {
        // Pipe Gate: Upper & Lower stacked pipes creating a tight mid-air gap!
        const pipeRadius = 20;
        const gapSize = clamp(162 - difficulty * 26, 134, 162);
        const gapCenter = randRange(185, GROUND_Y - 145);
        const topBottom = gapCenter - gapSize / 2;
        const botTop = gapCenter + gapSize / 2;
        const ox = LOGICAL_WIDTH + 45;

        // Lower pipe stack
        const lowW = pipeRadius * 2 + 6;
        const lowH = Math.max(46, GROUND_Y - botTop);
        this.obstacles.push({
          kind: 'pipes',
          layout: 'vertical',
          pipeRadius,
          x: ox,
          y: GROUND_Y - lowH,
          w: lowW,
          h: lowH,
          phase: Math.random() * 6,
        });

        // Upper suspended pipe stack
        const upH = pipeRadius * 4 + 6;
        this.obstacles.push({
          kind: 'pipes',
          layout: 'vertical',
          pipeRadius,
          x: ox,
          y: topBottom - upH,
          w: lowW,
          h: upH,
          phase: Math.random() * 6,
        });

        // Reward Golden Bell right inside the gate
        this.collectibles.push({
          kind: 'bell',
          x: ox + lowW / 2,
          y: gapCenter,
          r: 16,
          phase: Math.random() * 6,
        });
      } else if (roll < 0.52 && difficulty > 0.08) {
        // Elevated mid-air 2-pipe stack (fly over OR weave under!)
        const pipeRadius = 21;
        const w = pipeRadius * 2 + 6;
        const h = pipeRadius * 4.2 + 6;
        const ox = LOGICAL_WIDTH + 40;
        const oy = randRange(150, 235);

        this.obstacles.push({
          kind: 'pipes',
          layout: 'vertical',
          pipeRadius,
          x: ox,
          y: oy,
          w,
          h,
          phase: Math.random() * 6,
        });

        const goBelow = oy > 185;
        const trailY = goBelow ? GROUND_Y - 56 : oy - 54;
        for (let i = 0; i < 4; i++) {
          this.collectibles.push({
            kind: 'dorayaki',
            x: ox - 36 + i * 40,
            y: trailY,
            r: 15,
            phase: i * 0.4,
          });
        }
      } else if (roll < 0.66) {
        // Loud Bully (ground hazard; paired with a high flying dino at higher difficulty)
        const ox = LOGICAL_WIDTH + 40;
        const oy = GROUND_Y - 68;
        this.obstacles.push({
          kind: 'bully',
          x: ox,
          y: oy,
          w: 44,
          h: 66,
          phase: Math.random() * 6,
        });
        if (difficulty > 0.22 && Math.random() < 0.65) {
          const flyY = randRange(130, 215);
          this.obstacles.push({
            kind: 'flydino',
            x: ox + 175,
            y: flyY,
            w: 56,
            h: 36,
            baseY: flyY,
            phase: Math.random() * 6,
          });
          this.spawnCollectibleTrail(ox + 90, GROUND_Y - 125, 3);
        } else {
          this.spawnCollectibleTrail(ox + 18, oy - 74, 3);
        }
      } else if (roll < 0.80) {
        // Angry Dog (fast ground hazard)
        const ox = LOGICAL_WIDTH + 40;
        const oy = GROUND_Y - 42;
        this.obstacles.push({
          kind: 'dog',
          x: ox,
          y: oy,
          w: 50,
          h: 40,
          phase: Math.random() * 6,
        });
        this.spawnCollectibleTrail(ox + 10, GROUND_Y - 120, 4);
      } else if (roll < 0.90) {
        // Giant Toy Dinosaur (tall ground hazard; staggered with mid-air dino later)
        const ox = LOGICAL_WIDTH + 40;
        const oy = GROUND_Y - 76;
        this.obstacles.push({
          kind: 'dino',
          x: ox,
          y: oy,
          w: 48,
          h: 74,
          phase: Math.random() * 6,
        });
        if (difficulty > 0.42 && Math.random() < 0.55) {
          this.obstacles.push({
            kind: 'dog',
            x: ox + 210,
            y: GROUND_Y - 42,
            w: 50,
            h: 40,
            phase: Math.random() * 6,
          });
        }
        this.spawnCollectibleTrail(ox + 20, oy - 65, 3);
      } else {
        // Flying Toy Pterodactyl Dinosaur (dynamic swooping mid-air hazard)
        const ox = LOGICAL_WIDTH + 40;
        const oy = randRange(120, 305);
        this.obstacles.push({
          kind: 'flydino',
          x: ox,
          y: oy,
          w: 56,
          h: 36,
          baseY: oy,
          phase: Math.random() * 6,
        });
        const rewardY = oy > 220 ? oy - 85 : GROUND_Y - 52;
        this.spawnCollectibleTrail(ox + 20, rewardY, 3);
      }

      // Golden Bell occasional solo bonus in risky sky lanes
      if (Math.random() < 0.24) {
        this.collectibles.push({
          kind: 'bell',
          x: LOGICAL_WIDTH + 195,
          y: randRange(75, 250),
          r: 16,
          phase: Math.random() * 6,
        });
      }
    }

    spawnCollectibleTrail(startX, y, count) {
      for (let i = 0; i < count; i++) {
        this.collectibles.push({
          kind: 'dorayaki',
          x: startX + i * 42,
          y: clamp(y + Math.sin(i * 0.9) * 18, CEILING_Y + 40, GROUND_Y - 36),
          r: 15,
          phase: i * 0.5,
        });
      }
    }

    spawnGadgetCapsule() {
      const kinds = ['boost', 'door', 'shield'];
      // Avoid spawning shield if player already has shield, or repeat exact same twice in a row
      const filtered = kinds.filter(
        (k) => k !== this.lastGadgetKind && !(k === 'shield' && this.player.shield)
      );
      const kind = filtered[Math.floor(Math.random() * filtered.length)] || 'boost';
      this.lastGadgetKind = kind;

      this.collectibles.push({
        kind: 'gadget',
        gadgetKind: kind,
        x: LOGICAL_WIDTH + 45,
        y: randRange(115, GROUND_Y - 115),
        r: 20,
        phase: Math.random() * 6,
      });
    }

    activateGadget(kind) {
      this.sound.playGadget(kind);

      if (kind === 'boost') {
        this.player.boostTimer = BOOST_DURATION;
        this.addPopup(this.player.x, this.player.y - 46, 'TAKE-COPTER BOOST!', '#f59e0b');
        this.spawnBurst(this.player.x, this.player.y, '#ffd54f', 16);
      } else if (kind === 'shield') {
        this.player.shield = true;
        this.addPopup(this.player.x, this.player.y - 46, 'BIG LIGHT SHIELD!', '#0284c7');
        this.spawnBurst(this.player.x, this.player.y, '#38bdf8', 16);
      } else if (kind === 'door') {
        // Anywhere Door: teleport safely forward, protect momentarily, convert hazards to Dorayaki!
        this.player.doorTimer = DOOR_EFFECT_DURATION;
        this.player.invulnTimer = Math.max(this.player.invulnTimer, 1.0);
        this.doorFlash = 0.45;
        this.addPopup(this.player.x + 20, this.player.y - 52, 'ANYWHERE DOOR!', '#db2777');
        this.spawnBurst(this.player.x, this.player.y, '#f472b6', 22);

        // Convert all visible & upcoming obstacles into juicy Dorayaki arcs!
        const converted = [];
        for (const obs of this.obstacles) {
          if (obs.x > this.player.x - 40 && obs.x < LOGICAL_WIDTH + 180) {
            const cx = obs.x + obs.w / 2;
            const cy = obs.y + obs.h / 2;
            this.spawnBurst(cx, cy, '#f472b6', 10);
            this.collectibles.push({
              kind: 'dorayaki',
              x: cx,
              y: clamp(cy - 12, CEILING_Y + 40, GROUND_Y - 36),
              r: 15,
              phase: Math.random() * 6,
            });
            this.collectibles.push({
              kind: 'dorayaki',
              x: cx + 34,
              y: clamp(cy - 34, CEILING_Y + 40, GROUND_Y - 36),
              r: 15,
              phase: Math.random() * 6,
            });
          } else {
            converted.push(obs);
          }
        }
        this.obstacles = converted;
        this.scrollDist += 220;
      }
    }

    spawnBurst(x, y, color, count = 12) {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + randRange(-0.25, 0.25);
        const spd = randRange(70, 240);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 35,
          life: randRange(0.32, 0.68),
          maxLife: 0.68,
          size: randRange(3, 6.5),
          color,
        });
      }
    }

    addPopup(x, y, text, color) {
      this.popups.push({
        x,
        y,
        text,
        color,
        life: 0.95,
        maxLife: 0.95,
      });
    }

    // =========================================================================
    // Main Update Loop
    // =========================================================================
    loop(now) {
      const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
      this.lastFrameTime = now;
      this.timeSec += dt;

      this.update(dt);
      this.render();

      requestAnimationFrame((t) => this.loop(t));
    }

    update(dt) {
      if (this.gameOverCooldown > 0) {
        this.gameOverCooldown -= dt;
      }

      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt * 32);
      }

      if (this.doorFlash > 0) {
        this.doorFlash = Math.max(0, this.doorFlash - dt);
      }

      // Idle showcase animation on Start Screen
      if (this.state === 'START') {
        this.scrollDist += 70 * dt;
        this.updateClouds(70, dt);
        this.player.y = GROUND_Y - 125 + Math.sin(this.timeSec * 3) * 14;
        this.player.isFlying = true;
        this.player.onGround = false;
        this.player.angle = Math.cos(this.timeSec * 3) * 0.06;
        return;
      }

      if (this.state === 'GAMEOVER') {
        this.updateParticles(dt);
        return;
      }

      // --- PLAYING STATE ---
      const p = this.player;

      // Gadget timers
      if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt);
      if (p.doorTimer > 0) p.doorTimer = Math.max(0, p.doorTimer - dt);
      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);

      // Difficulty & speed curve (ramps briskly for exciting arcade challenge)
      const difficulty = clamp(this.score / 1350, 0, 1);
      const baseSpeed = BASE_SCROLL_SPEED + (MAX_SCROLL_SPEED - BASE_SCROLL_SPEED) * difficulty;
      const effectiveSpeed = p.boostTimer > 0 ? baseSpeed * BOOST_MULTIPLIER : baseSpeed;
      this.scrollSpeed = effectiveSpeed;
      this.scrollDist += effectiveSpeed * dt;

      // Distance score
      const prevScoreInt = Math.floor(this.score);
      this.distanceScore += (effectiveSpeed * dt) * 0.055;
      this.score += (effectiveSpeed * dt) * 0.055;

      const milestone = Math.floor(this.score / 300);
      if (milestone > this.lastSpeedMilestone && milestone > 0) {
        this.lastSpeedMilestone = milestone;
        this.addPopup(LOGICAL_WIDTH * 0.5, 118, 'SPEED UP!', '#dc2626');
      }

      // Player flight physics
      const thrusting = this.isInputHeld || p.boostTimer > 0;
      p.isFlying = thrusting || !p.onGround;

      if (this.isInputHeld) {
        p.vy -= THRUST_ACCEL * dt;
        p.onGround = false;
      } else if (p.boostTimer > 0) {
        // Take-copter Boost keeps Doraemon soaring smoothly in a nimble mid-sky band if no input held
        const targetBoostY = 235;
        p.vy += (targetBoostY - p.y) * 9 * dt;
        p.vy *= 0.92;
        p.onGround = false;
      } else {
        p.vy += GRAVITY * dt;
      }

      p.vy = clamp(p.vy, MAX_RISE_SPEED, MAX_FALL_SPEED);
      p.y += p.vy * dt;

      // Ceiling & Ground boundaries
      if (p.y < CEILING_Y + p.radius) {
        p.y = CEILING_Y + p.radius;
        if (p.vy < 0) p.vy = 0;
      }

      const groundRestY = GROUND_Y - 31;
      if (p.y >= groundRestY) {
        p.y = groundRestY;
        p.vy = 0;
        p.onGround = true;
      } else {
        p.onGround = false;
      }

      // Smooth velocity-based tilt + gentle hover bob
      const targetAngle = p.onGround ? 0 : clamp(p.vy * 0.00058, -0.32, 0.34);
      p.angle += (targetAngle - p.angle) * Math.min(1, dt * 12);

      // Propeller audio hum & boost trail particles
      this.sound.updatePropeller(dt, this.isInputHeld || p.boostTimer > 0, p.boostTimer > 0);
      if (p.boostTimer > 0 && Math.random() < 0.75) {
        this.particles.push({
          x: p.x - 24,
          y: p.y + randRange(-14, 14),
          vx: -effectiveSpeed * 0.45,
          vy: randRange(-30, 30),
          life: 0.3,
          maxLife: 0.3,
          size: randRange(3, 5.5),
          color: Math.random() < 0.5 ? '#ffd54f' : '#38bdf8',
        });
      }

      // Clouds
      this.updateClouds(effectiveSpeed, dt);

      // Spawners
      this.nextObstacleTimer -= dt;
      if (this.nextObstacleTimer <= 0) {
        this.spawnObstacleWave();
        const minGap = 0.85 - difficulty * 0.34;
        const maxGap = 1.38 - difficulty * 0.50;
        const speedFactor = BASE_SCROLL_SPEED / effectiveSpeed;
        this.nextObstacleTimer = randRange(minGap, maxGap) * Math.max(0.65, speedFactor);
      }

      this.nextGadgetTimer -= dt;
      if (this.nextGadgetTimer <= 0) {
        this.spawnGadgetCapsule();
        this.nextGadgetTimer = randRange(11.5, 16.0);
      }

      // Update Obstacles & Check Collisions
      const hitR = p.radius - 2.5;
      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const obs = this.obstacles[i];
        const obsExtraSpeed =
          obs.kind === 'dog'
            ? 75 + difficulty * 55
            : obs.kind === 'flydino'
              ? 50 + difficulty * 45
              : 0;
        obs.x -= (effectiveSpeed + obsExtraSpeed) * dt;

        if (obs.kind === 'flydino') {
          const swoopAmp = 26 + difficulty * 16;
          const swoopFreq = 3.8 + difficulty * 1.4;
          obs.y = obs.baseY + Math.sin(this.timeSec * swoopFreq + obs.phase) * swoopAmp;
        }

        if (obs.x + obs.w < -120) {
          this.obstacles.splice(i, 1);
          continue;
        }

        // Collision check
        const collided = circleRectHit(
          p.x,
          p.y,
          hitR,
          obs.x + 4,
          obs.y + 4,
          obs.w - 8,
          obs.h - 8
        );

        if (collided) {
          if (p.boostTimer > 0) {
            // Take-copter Boost smashes obstacles harmlessly!
            this.sound.playSmash();
            this.spawnBurst(obs.x + obs.w / 2, obs.y + obs.h / 2, '#ffd54f', 14);
            this.addPopup(obs.x + obs.w / 2, obs.y, '+25 SMASH!', '#f59e0b');
            this.score += 25;
            this.obstacles.splice(i, 1);
          } else if (p.invulnTimer > 0) {
            // Grace frames active
            continue;
          } else if (p.shield) {
            // Big Light / Shield Bubble absorbs 1 obstacle hit
            p.shield = false;
            p.invulnTimer = 0.85;
            this.screenShake = 8;
            this.sound.playShieldBreak();
            this.spawnBurst(p.x, p.y, '#38bdf8', 20);
            this.addPopup(p.x, p.y - 44, 'SHIELD SAVED!', '#0284c7');
            this.obstacles.splice(i, 1);
          } else {
            this.endGame();
            return;
          }
        }
      }

      // Update Collectibles & Check Pickups
      for (let i = this.collectibles.length - 1; i >= 0; i--) {
        const c = this.collectibles[i];
        c.x -= effectiveSpeed * dt;

        if (c.x < -60) {
          this.collectibles.splice(i, 1);
          continue;
        }

        if (circleCircleHit(p.x, p.y, p.radius + 6, c.x, c.y, c.r)) {
          if (c.kind === 'dorayaki') {
            this.score += 10;
            this.dorayakiCount += 1;
            this.sound.playDorayaki();
            this.spawnBurst(c.x, c.y, '#f59e0b', 7);
            this.addPopup(c.x, c.y - 12, '+10', '#b45309');
          } else if (c.kind === 'bell') {
            this.score += 50;
            this.sound.playBell();
            this.spawnBurst(c.x, c.y, '#fde047', 12);
            this.addPopup(c.x, c.y - 14, '+50 BELL!', '#d97706');
          } else if (c.kind === 'gadget') {
            this.activateGadget(c.gadgetKind);
          }
          this.collectibles.splice(i, 1);
        }
      }

      this.updateParticles(dt);

      // Update live high score if surpassed mid-run
      const scoreInt = Math.floor(this.score);
      if (scoreInt > this.bestScore) {
        this.bestScore = scoreInt;
        this.saveBestScore(this.bestScore);
      }
      if (scoreInt !== prevScoreInt || this.dorayakiCount >= 0) {
        this.syncHUD();
      }
    }

    updateClouds(speed, dt) {
      for (const cl of this.clouds) {
        cl.x -= speed * 0.14 * dt;
        if (cl.x < -90) {
          cl.x = LOGICAL_WIDTH + 90;
          cl.y = randRange(58, 155);
        }
      }
    }

    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 280 * dt;
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.y -= 42 * dt;
        pop.life -= dt;
        if (pop.life <= 0) this.popups.splice(i, 1);
      }
    }

    syncHUD() {
      const scoreInt = Math.floor(this.score);
      scoreValueEl.textContent = String(scoreInt);
      bestValueEl.textContent = String(this.bestScore);
      startBestValueEl.textContent = String(this.bestScore);
      dorayakiHudValueEl.textContent = String(this.dorayakiCount);

      const p = this.player;
      if (this.state === 'PLAYING' && p.boostTimer > 0) {
        gadgetBarWrap.classList.remove('hidden');
        gadgetBadgeEl.textContent = 'TAKE-COPTER BOOST';
        gadgetBadgeEl.style.color = '#b45309';
        gadgetFillEl.style.width = `${(p.boostTimer / BOOST_DURATION) * 100}%`;
        gadgetFillEl.style.background = 'linear-gradient(90deg, #f59e0b, #fde047)';
        gadgetTimeEl.textContent = `${p.boostTimer.toFixed(1)}s`;
      } else if (this.state === 'PLAYING' && p.doorTimer > 0) {
        gadgetBarWrap.classList.remove('hidden');
        gadgetBadgeEl.textContent = 'ANYWHERE DOOR';
        gadgetBadgeEl.style.color = '#be185d';
        gadgetFillEl.style.width = `${(p.doorTimer / DOOR_EFFECT_DURATION) * 100}%`;
        gadgetFillEl.style.background = 'linear-gradient(90deg, #ec4899, #f9a8d4)';
        gadgetTimeEl.textContent = 'WARP!';
      } else if (this.state === 'PLAYING' && p.shield) {
        gadgetBarWrap.classList.remove('hidden');
        gadgetBadgeEl.textContent = 'BIG LIGHT SHIELD';
        gadgetBadgeEl.style.color = '#0369a1';
        gadgetFillEl.style.width = '100%';
        gadgetFillEl.style.background = 'linear-gradient(90deg, #0284c7, #7dd3fc)';
        gadgetTimeEl.textContent = '1 HIT';
      } else {
        gadgetBarWrap.classList.add('hidden');
      }
    }

    // =========================================================================
    // Diorama Renderer
    // =========================================================================
    render() {
      ctx.save();

      if (this.screenShake > 0) {
        const sx = (Math.random() - 0.5) * this.screenShake;
        const sy = (Math.random() - 0.5) * this.screenShake;
        ctx.translate(sx, sy);
      }

      // 1. Daytime Neighborhood Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
      skyGrad.addColorStop(0, '#6ec6ff');
      skyGrad.addColorStop(0.65, '#bae6fd');
      skyGrad.addColorStop(1, '#fef9e7');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      // Paper-cutout Sun
      ctx.save();
      ctx.translate(820, 86);
      ctx.fillStyle = 'rgba(255, 224, 102, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd54f';
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 2. Fluffy Paper-Cutout Clouds
      for (const cl of this.clouds) {
        drawPaperCloud(cl.x, cl.y, cl.scale);
      }

      // 3. Distant Green Hills & Cozy Neighborhood Houses (Parallax 0.3x)
      this.renderDistantHills();
      this.renderNeighborhoodSilhouettes();

      // 4. Iconic Open Lot ("Akichi") with Wooden Fence & Three Stacked Pipes (Parallax 0.58x)
      this.renderOpenLotMidground();

      // 5. Foreground Grass & Cardboard Soil Strip (Parallax 1.0x)
      this.renderForegroundGround();

      // 6. Collectibles & Gadgets
      for (const c of this.collectibles) {
        if (c.kind === 'dorayaki') drawDorayaki(c, this.timeSec);
        else if (c.kind === 'bell') drawGoldenBell(c, this.timeSec);
        else drawGadgetCapsule(c, this.timeSec);
      }

      // 7. Obstacles
      for (const obs of this.obstacles) {
        drawObstacle(obs, this.timeSec);
      }

      // 8. Player Character
      drawDoraemonPlayer(this.player, this.timeSec);

      // 9. Particles & Floating Popups
      for (const pt of this.particles) {
        const alpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#2a2420';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const pop of this.popups) {
        const alpha = clamp(pop.life / pop.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '900 17px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#fffdf7';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      // Anywhere Door warp flash overlay
      if (this.doorFlash > 0) {
        ctx.fillStyle = `rgba(255, 182, 224, ${this.doorFlash * 0.55})`;
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      }

      // Subtle Kraft-Paper Grain Overlay across the whole diorama stage
      if (this.kraftPattern) {
        ctx.save();
        ctx.fillStyle = this.kraftPattern;
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        ctx.restore();
      }

      // High-speed anime rush lines at fast speeds or during Boost
      if (this.state === 'PLAYING' && (this.scrollSpeed > 475 || this.player.boostTimer > 0)) {
        const intensity = clamp((this.scrollSpeed - 455) / 320, 0.12, 0.55);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 253, 245, ${intensity})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const ly = 42 + ((i * 63) % (GROUND_Y - 60));
          const lx = LOGICAL_WIDTH - (((this.timeSec * 1400 + i * 190) % (LOGICAL_WIDTH + 220)));
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 75 + (i % 3) * 35, ly);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    }

    renderDistantHills() {
      const offset = (this.scrollDist * 0.25) % 480;

      // Far pastel-green cardboard hills
      ctx.save();
      ctx.fillStyle = '#9cd97d';
      ctx.strokeStyle = '#fff9ea';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-480, GROUND_Y);
      for (let x = -480; x <= LOGICAL_WIDTH + 480; x += 240) {
        const hx = x - offset;
        ctx.quadraticCurveTo(hx + 120, GROUND_Y - 155, hx + 240, GROUND_Y - 62);
      }
      ctx.lineTo(LOGICAL_WIDTH + 480, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Closer vibrant green hill layer
      const offset2 = (this.scrollDist * 0.36) % 420;
      ctx.save();
      ctx.fillStyle = 'rgba(42, 68, 28, 0.14)';
      ctx.beginPath();
      ctx.moveTo(-420, GROUND_Y);
      for (let x = -420; x <= LOGICAL_WIDTH + 420; x += 210) {
        const hx = x - offset2 + 5;
        ctx.quadraticCurveTo(hx + 105, GROUND_Y - 108, hx + 210, GROUND_Y - 36);
      }
      ctx.lineTo(LOGICAL_WIDTH + 420, GROUND_Y);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#7ac75c';
      ctx.strokeStyle = '#fff9ea';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-420, GROUND_Y);
      for (let x = -420; x <= LOGICAL_WIDTH + 420; x += 210) {
        const hx = x - offset2;
        ctx.quadraticCurveTo(hx + 105, GROUND_Y - 114, hx + 210, GROUND_Y - 40);
      }
      ctx.lineTo(LOGICAL_WIDTH + 420, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    renderNeighborhoodSilhouettes() {
      const span = 520;
      const offset = (this.scrollDist * 0.42) % span;
      for (let i = -1; i < 4; i++) {
        const baseX = i * span - offset;
        drawNeighborhoodHouse(baseX + 70, GROUND_Y - 38, i + 2);
        drawNeighborhoodHouse(baseX + 265, GROUND_Y - 40, i + 3);
      }
    }

    renderOpenLotMidground() {
      const span = 640;
      const offset = (this.scrollDist * 0.58) % span;

      // Wooden fence along the open lot ("Akichi")
      ctx.save();
      const fenceY = GROUND_Y - 32;
      ctx.fillStyle = '#d49d64';
      ctx.strokeStyle = '#5c3c1e';
      ctx.lineWidth = 1.8;
      ctx.fillRect(0, fenceY + 6, LOGICAL_WIDTH, 6);
      ctx.strokeRect(0, fenceY + 6, LOGICAL_WIDTH, 6);
      ctx.fillRect(0, fenceY + 18, LOGICAL_WIDTH, 6);
      ctx.strokeRect(0, fenceY + 18, LOGICAL_WIDTH, 6);

      const postSpacing = 64;
      const postOffset = (this.scrollDist * 0.58) % postSpacing;
      for (let px = -postSpacing; px < LOGICAL_WIDTH + postSpacing; px += postSpacing) {
        const x = px - postOffset;
        ctx.fillStyle = '#e0ac74';
        ctx.fillRect(x, fenceY - 4, 10, 36);
        ctx.strokeRect(x, fenceY - 4, 10, 36);
      }
      ctx.restore();

      // Iconic three stacked concrete pipes in the open lot mid-ground
      for (let i = -1; i < 3; i++) {
        const lotX = i * span - offset + 330;
        drawBackgroundPipeCluster(lotX, GROUND_Y - 4, 0.78);
      }
    }

    renderForegroundGround() {
      // Cardboard grass edge
      ctx.fillStyle = '#fff9ea';
      ctx.fillRect(0, GROUND_Y - 4, LOGICAL_WIDTH, 6);

      // Vibrant grass top strip
      ctx.fillStyle = '#5cb83c';
      ctx.fillRect(0, GROUND_Y, LOGICAL_WIDTH, 18);

      // Warm kraft-cardboard earth strip below grass
      ctx.fillStyle = '#c89b66';
      ctx.fillRect(0, GROUND_Y + 18, LOGICAL_WIDTH, LOGICAL_HEIGHT - (GROUND_Y + 18));

      // Scrolling grass tufts & cardboard soil dots
      const tuftSpacing = 48;
      const offset = this.scrollDist % tuftSpacing;

      ctx.strokeStyle = '#3b8224';
      ctx.lineWidth = 2;
      for (let x = -tuftSpacing; x < LOGICAL_WIDTH + tuftSpacing; x += tuftSpacing) {
        const tx = x - offset;
        ctx.fillStyle = '#73cc52';
        ctx.beginPath();
        ctx.arc(tx + 12, GROUND_Y + 2, 10, Math.PI, 0);
        ctx.fill();

        // Soil pebble
        ctx.fillStyle = '#a37745';
        ctx.beginPath();
        ctx.ellipse(tx + 22, GROUND_Y + 38, 6, 3.2, 0.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dashed scissor-stitch border along the grass-earth seam
      ctx.save();
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = this.scrollDist % 17;
      ctx.strokeStyle = '#6f4b27';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y + 18);
      ctx.lineTo(LOGICAL_WIDTH, GROUND_Y + 18);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Boot the game
  window.doraemonGame = new DoraemonGadgetRush();
})();
