/* Face-Man: Classic Arcade Pac-Man Engine featuring Custom Animated Face Sprites */

(() => {
  const TILE_SIZE = 32;
  const SCALE = TILE_SIZE / 24;
  const CANVAS_W = MAZE_COLS * TILE_SIZE; // 896
  const CANVAS_H = MAZE_ROWS * TILE_SIZE; // 992

  const DIRS = {
    NONE: { name: 'NONE', dx: 0, dy: 0 },
    UP: { name: 'UP', dx: 0, dy: -1 },
    DOWN: { name: 'DOWN', dx: 0, dy: 1 },
    LEFT: { name: 'LEFT', dx: -1, dy: 0 },
    RIGHT: { name: 'RIGHT', dx: 1, dy: 0 },
  };

  // Classic Pac-Man tie-breaker priority order for ghosts
  const GHOST_DIR_ORDER = [DIRS.UP, DIRS.LEFT, DIRS.DOWN, DIRS.RIGHT];

  const FRUITS = [
    { name: 'Cherry', points: 100, color: '#ef4444', accent: '#22c55e' },
    { name: 'Strawberry', points: 300, color: '#f43f5e', accent: '#4ade80' },
    { name: 'Orange', points: 500, color: '#fb923c', accent: '#22c55e' },
    { name: 'Apple', points: 700, color: '#dc2626', accent: '#86efac' },
    { name: 'Melon', points: 1000, color: '#22c55e', accent: '#bbf7d0' },
  ];

  const CHOMP_SEQUENCE = ['closed', 'open'];

  // Scatter/Chase schedule (seconds)
  const MODE_WAVES = [
    { mode: 'scatter', duration: 7 },
    { mode: 'chase', duration: 20 },
    { mode: 'scatter', duration: 7 },
    { mode: 'chase', duration: 20 },
    { mode: 'scatter', duration: 5 },
    { mode: 'chase', duration: 20 },
    { mode: 'scatter', duration: 5 },
    { mode: 'chase', duration: Infinity },
  ];

  // DOM elements
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;

  const previewCanvas = document.getElementById('previewCanvas');
  const previewCtx = previewCanvas ? previewCanvas.getContext('2d') : null;

  const scoreEl = document.getElementById('scoreVal');
  const highScoreEl = document.getElementById('highScoreVal');
  const levelEl = document.getElementById('levelVal');
  const livesRowEl = document.getElementById('livesRow');
  const overlayEl = document.getElementById('overlay');
  const overlayTitleEl = document.getElementById('overlayTitle');
  const overlaySubtitleEl = document.getElementById('overlaySubtitle');
  const startBtnEl = document.getElementById('startBtn');
  const pauseBtnEl = document.getElementById('pauseBtn');
  const muteBtnEl = document.getElementById('muteBtn');
  const fullscreenBtnEl = document.getElementById('fullscreenBtn');
  const restartBtnEl = document.getElementById('restartBtn');

  const audio = new window.ArcadeAudio();

  // Pre-rendered neon walls (normal & level-clear flash)
  const wallsCanvasNormal = renderMazeWallsToCanvas(TILE_SIZE, '#2563eb', '#60a5fa');
  const wallsCanvasFlash = renderMazeWallsToCanvas(TILE_SIZE, '#e2e8f0', '#ffffff');

  // Load face sprites from embedded data URIs (with file fallback)
  const faceImages = { closed: null, half: null, open: null };
  let spritesReady = false;

  function loadFaceSprites() {
    const uris = window.FACE_SPRITE_URIS || {
      closed: 'assets/face_closed.png',
      half: 'assets/face_half.png',
      open: 'assets/face_open.png',
    };
    const keys = ['closed', 'half', 'open'];
    let loadedCount = 0;

    keys.forEach((key) => {
      const img = new Image();
      img.onload = () => {
        faceImages[key] = img;
        loadedCount++;
        if (loadedCount === keys.length) {
          spritesReady = true;
          renderLivesHud();
        }
      };
      img.src = uris[key];
    });
  }

  // Game state
  let highScore = 0;
  try {
    highScore = parseInt(localStorage.getItem('faceman_highscore') || '0', 10) || 0;
  } catch (_) {}

  const state = {
    phase: 'title', // 'title' | 'ready' | 'playing' | 'paused' | 'dying' | 'levelclear' | 'gameover'
    phaseTimer: 0,
    freezeTimer: 0,
    score: 0,
    level: 1,
    lives: 3,
    extraLifeAwarded: false,
    maze: createMazeState(),
    pelletsEatenThisLevel: 0,
    waveIndex: 0,
    waveTimer: MODE_WAVES[0].duration,
    frightTimer: 0,
    frightCombo: 0,
    fruit: null, // { x, y, timer, info }
    fruitSpawned70: false,
    fruitSpawned170: false,
    popups: [], // { x, y, text, color, timer, maxTimer }
    particles: [], // { x, y, vx, vy, color, size, life, maxLife }
    elapsed: 0,
    pac: null,
    ghosts: [],
  };

  function createPac() {
    return {
      x: 14.0,
      y: 23.5,
      dir: DIRS.RIGHT,
      facingDir: DIRS.RIGHT,
      nextDir: DIRS.NONE,
      moving: false,
      chompPhase: 1, // Iconic wide-open mouth pose at start
      chompPop: 0,
      deathProgress: 0,
    };
  }

  function createGhosts() {
    const levelSpeedBoost = Math.min(1.6, (state.level - 1) * 0.28);
    return [
      {
        id: 'blinky',
        name: 'Blinky',
        color: '#ef4444',
        x: 14.0,
        y: 11.5,
        dir: DIRS.LEFT,
        mode: 'scatter',
        scatterTarget: { x: 25, y: -2 },
        homeX: 14.0,
        homeY: 14.5,
        releaseTimer: 0,
        releasePellets: 0,
        lastTileKey: '',
        baseSpeed: 6.1 + levelSpeedBoost,
      },
      {
        id: 'pinky',
        name: 'Pinky',
        color: '#f472b6',
        x: 14.0,
        y: 14.5,
        dir: DIRS.UP,
        mode: 'house',
        scatterTarget: { x: 2, y: -2 },
        homeX: 14.0,
        homeY: 14.5,
        releaseTimer: 0.4,
        releasePellets: 0,
        lastTileKey: '',
        baseSpeed: 5.95 + levelSpeedBoost,
      },
      {
        id: 'inky',
        name: 'Inky',
        color: '#22d3ee',
        x: 12.0,
        y: 14.5,
        dir: DIRS.UP,
        mode: 'house',
        scatterTarget: { x: 27, y: 31 },
        homeX: 12.0,
        homeY: 14.5,
        releaseTimer: Math.max(1.5, 4.0 - state.level * 0.4),
        releasePellets: Math.max(8, 22 - state.level * 3),
        lastTileKey: '',
        baseSpeed: 5.85 + levelSpeedBoost,
      },
      {
        id: 'clyde',
        name: 'Clyde',
        color: '#fb923c',
        x: 16.0,
        y: 14.5,
        dir: DIRS.DOWN,
        mode: 'house',
        scatterTarget: { x: 0, y: 31 },
        homeX: 16.0,
        homeY: 14.5,
        releaseTimer: Math.max(2.5, 8.0 - state.level * 0.7),
        releasePellets: Math.max(16, 50 - state.level * 6),
        lastTileKey: '',
        baseSpeed: 5.75 + levelSpeedBoost,
      },
    ];
  }

  function resetPositions() {
    state.pac = createPac();
    state.ghosts = createGhosts();
    state.frightTimer = 0;
    state.frightCombo = 0;
    state.waveIndex = 0;
    state.waveTimer = MODE_WAVES[0].duration;
    state.freezeTimer = 0;
  }

  function startNewGame() {
    audio.ensureContext();
    state.score = 0;
    state.level = 1;
    state.lives = 3;
    state.extraLifeAwarded = false;
    state.maze = createMazeState();
    state.pelletsEatenThisLevel = 0;
    state.fruit = null;
    state.fruitSpawned70 = false;
    state.fruitSpawned170 = false;
    state.popups = [];
    state.particles = [];
    resetPositions();
    state.phase = 'ready';
    state.phaseTimer = 2.6;
    hideOverlay();
    updateHud();
    renderLivesHud();
    audio.playStartJingle();
  }

  function startNextLevel() {
    state.level++;
    state.maze = createMazeState();
    state.pelletsEatenThisLevel = 0;
    state.fruit = null;
    state.fruitSpawned70 = false;
    state.fruitSpawned170 = false;
    state.popups = [];
    state.particles = [];
    resetPositions();
    state.phase = 'ready';
    state.phaseTimer = 1.9;
    updateHud();
  }

  function addScore(points, popupX = null, popupY = null, popupColor = '#fde047') {
    state.score += points;
    if (state.score > highScore) {
      highScore = state.score;
      try {
        localStorage.setItem('faceman_highscore', String(highScore));
      } catch (_) {}
    }
    if (!state.extraLifeAwarded && state.score >= 10000) {
      state.extraLifeAwarded = true;
      state.lives++;
      renderLivesHud();
      spawnPopup(state.pac.x, state.pac.y - 0.8, '1UP!', '#4ade80');
    }
    if (popupX !== null && popupY !== null) {
      spawnPopup(popupX, popupY, `+${points}`, popupColor);
    }
    updateHud();
  }

  function spawnPopup(x, y, text, color = '#fde047') {
    state.popups.push({ x, y, text, color, timer: 1.0, maxTimer: 1.0 });
  }

  function spawnParticles(x, y, color, count = 6) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const speed = 1.2 + Math.random() * 2.8;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        size: (2 + Math.random() * 2.5) * SCALE,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
      });
    }
  }

  function updateHud() {
    scoreEl.textContent = String(state.score).padStart(5, '0');
    highScoreEl.textContent = String(highScore).padStart(5, '0');
    levelEl.textContent = String(state.level);
  }

  function renderLivesHud() {
    livesRowEl.innerHTML = '';
    const iconUri = (window.FACE_SPRITE_URIS && window.FACE_SPRITE_URIS.open) || 'assets/face_open.png';
    const visibleLives = Math.max(0, state.lives - 1);
    for (let i = 0; i < visibleLives; i++) {
      const img = document.createElement('img');
      img.src = iconUri;
      img.alt = 'Extra life';
      img.className = 'life-icon';
      livesRowEl.appendChild(img);
    }
    if (visibleLives === 0 && state.phase !== 'gameover' && state.phase !== 'title') {
      const span = document.createElement('span');
      span.textContent = 'LAST LIFE';
      span.style.fontSize = '11px';
      span.style.fontWeight = '800';
      span.style.letterSpacing = '0.12em';
      span.style.color = '#f87171';
      livesRowEl.appendChild(span);
    }
  }

  function showOverlay(title, subtitle, buttonLabel) {
    overlayTitleEl.textContent = title;
    overlaySubtitleEl.textContent = subtitle;
    startBtnEl.textContent = buttonLabel;
    overlayEl.classList.remove('hidden');
  }

  function hideOverlay() {
    overlayEl.classList.add('hidden');
  }

  function togglePause() {
    if (state.phase === 'playing') {
      state.phase = 'paused';
      audio.stopSiren();
      pauseBtnEl.textContent = 'Resume';
      showOverlay('PAUSED', 'Take a breather before chomping more pellets.', 'Resume Game');
    } else if (state.phase === 'paused') {
      state.phase = 'playing';
      pauseBtnEl.textContent = 'Pause';
      hideOverlay();
    }
  }

  // Direction helpers
  function isOpposite(a, b) {
    return a.dx === -b.dx && a.dy === -b.dy && (a.dx !== 0 || a.dy !== 0);
  }

  function wrapTileX(x) {
    if (x < -0.5) return x + MAZE_COLS;
    if (x >= MAZE_COLS + 0.5) return x - MAZE_COLS;
    return x;
  }

  function getGlobalGhostMode() {
    return MODE_WAVES[Math.min(state.waveIndex, MODE_WAVES.length - 1)].mode;
  }

  function reverseActiveGhosts() {
    for (const g of state.ghosts) {
      if (g.mode === 'scatter' || g.mode === 'chase' || g.mode === 'frightened') {
        g.dir = {
          name:
            g.dir === DIRS.UP
              ? 'DOWN'
              : g.dir === DIRS.DOWN
              ? 'UP'
              : g.dir === DIRS.LEFT
              ? 'RIGHT'
              : 'LEFT',
          dx: -g.dir.dx,
          dy: -g.dir.dy,
        };
        // Match canonical DIRS reference
        for (const d of GHOST_DIR_ORDER) {
          if (d.dx === g.dir.dx && d.dy === g.dir.dy) {
            g.dir = d;
            break;
          }
        }
        g.lastTileKey = '';
      }
    }
  }

  function triggerPowerPellet() {
    const frightDuration = Math.max(2.5, 7.5 - (state.level - 1) * 0.7);
    state.frightTimer = frightDuration;
    state.frightCombo = 0;
    audio.playPowerPellet();

    for (const g of state.ghosts) {
      if (g.mode === 'scatter' || g.mode === 'chase' || g.mode === 'frightened') {
        g.mode = 'frightened';
        for (const d of GHOST_DIR_ORDER) {
          if (d.dx === -g.dir.dx && d.dy === -g.dir.dy) {
            g.dir = d;
            break;
          }
        }
        g.lastTileKey = '';
      }
    }
  }

  // Update Pac-Man movement with smooth cornering & buffered input
  function updatePac(dt) {
    const pac = state.pac;
    const baseSpeed = Math.min(8.2, 6.75 + (state.level - 1) * 0.25);
    const speed = state.frightTimer > 0 ? baseSpeed * 1.07 : baseSpeed;
    let remaining = speed * dt;

    if (pac.chompPop > 0) {
      pac.chompPop = Math.max(0, pac.chompPop - dt * 5);
    }

    // Immediate 180-degree reversal
    if (pac.nextDir !== DIRS.NONE && isOpposite(pac.nextDir, pac.dir)) {
      pac.dir = pac.nextDir;
      pac.facingDir = pac.dir;
      pac.moving = true;
    }

    const tc = Math.floor(pac.x);
    const tr = Math.floor(pac.y);
    const cx = tc + 0.5;
    const cy = tr + 0.5;

    // If stationary or starting, check if nextDir or current dir can move
    if (!pac.moving) {
      if (pac.nextDir !== DIRS.NONE && isPacWalkable(state.maze.grid, tc + pac.nextDir.dx, tr + pac.nextDir.dy)) {
        pac.x = cx;
        pac.y = cy;
        pac.dir = pac.nextDir;
        pac.facingDir = pac.dir;
        pac.moving = true;
      } else if (pac.dir !== DIRS.NONE && isPacWalkable(state.maze.grid, tc + pac.dir.dx, tr + pac.dir.dy)) {
        pac.facingDir = pac.dir;
        pac.moving = true;
      }
    }

    // Attempt buffered perpendicular turn when near or crossing tile center
    if (pac.nextDir !== DIRS.NONE && pac.nextDir !== pac.dir && !isOpposite(pac.nextDir, pac.dir)) {
      const targetCol = tc + pac.nextDir.dx;
      const targetRow = tr + pac.nextDir.dy;
      if (isPacWalkable(state.maze.grid, targetCol, targetRow)) {
        const distToCenter = Math.hypot(pac.x - cx, pac.y - cy);
        const turnWindow = Math.max(0.24, remaining + 0.08);
        if (distToCenter <= turnWindow) {
          pac.x = cx;
          pac.y = cy;
          pac.dir = pac.nextDir;
          pac.facingDir = pac.dir;
          pac.moving = true;
        }
      }
    }

    if (pac.moving && pac.dir !== DIRS.NONE) {
      const prevX = pac.x;
      const prevY = pac.y;

      const curCol = Math.floor(pac.x);
      const curRow = Math.floor(pac.y);
      const centerX = curCol + 0.5;
      const centerY = curRow + 0.5;

      // Keep aligned on perpendicular axis
      if (pac.dir.dx !== 0) {
        pac.y = centerY;
      } else {
        pac.x = centerX;
      }

      const nextX = pac.x + pac.dir.dx * remaining;
      const nextY = pac.y + pac.dir.dy * remaining;

      const aheadCol = curCol + pac.dir.dx;
      const aheadRow = curRow + pac.dir.dy;
      const canGoAhead = isPacWalkable(state.maze.grid, aheadCol, aheadRow);

      if (!canGoAhead) {
        // Stop cleanly at center of current tile
        if (
          (pac.dir.dx > 0 && nextX >= centerX) ||
          (pac.dir.dx < 0 && nextX <= centerX) ||
          (pac.dir.dy > 0 && nextY >= centerY) ||
          (pac.dir.dy < 0 && nextY <= centerY)
        ) {
          pac.x = centerX;
          pac.y = centerY;
          pac.moving = false;
        } else {
          pac.x = nextX;
          pac.y = nextY;
        }
      } else {
        pac.x = nextX;
        pac.y = nextY;
      }

      // Wrap horizontally in tunnel
      pac.x = wrapTileX(pac.x);

      const movedDist = Math.min(1, Math.hypot(pac.x - prevX, pac.y - prevY));
      if (pac.moving && movedDist > 0.0001) {
        // Sync 2-frame chomp animation speed to distance moved
        pac.chompPhase = (pac.chompPhase + movedDist * 1.65) % CHOMP_SEQUENCE.length;
      }
    }

    // Check pellet consumption at current tile
    const eatCol = Math.floor(pac.x);
    const eatRow = Math.floor(pac.y);
    if (eatRow >= 0 && eatRow < MAZE_ROWS && eatCol >= 0 && eatCol < MAZE_COLS) {
      const tile = state.maze.grid[eatRow][eatCol];
      if (tile === '.' || tile === 'o') {
        const distToTileCenter = Math.hypot(pac.x - (eatCol + 0.5), pac.y - (eatRow + 0.5));
        if (distToTileCenter < 0.42) {
          state.maze.grid[eatRow][eatCol] = ' ';
          state.maze.remainingPellets--;
          state.pelletsEatenThisLevel++;

          if (tile === '.') {
            addScore(10);
            audio.playWaka();
          } else {
            addScore(50, eatCol + 0.5, eatRow + 0.5, '#fef08a');
            pac.chompPop = 1.0;
            triggerPowerPellet();
          }

          // Bonus fruit spawns at 70 and 170 pellets eaten
          if (state.pelletsEatenThisLevel === 70 && !state.fruitSpawned70) {
            state.fruitSpawned70 = true;
            spawnFruit();
          } else if (state.pelletsEatenThisLevel === 170 && !state.fruitSpawned170) {
            state.fruitSpawned170 = true;
            spawnFruit();
          }

          // Check level completion
          if (state.maze.remainingPellets <= 0) {
            state.phase = 'levelclear';
            state.phaseTimer = 2.4;
            audio.playLevelWin();
          }
        }
      }
    }

    // Check bonus fruit pickup
    if (state.fruit) {
      const d = Math.hypot(pac.x - state.fruit.x, pac.y - state.fruit.y);
      if (d < 0.65) {
        addScore(state.fruit.info.points, state.fruit.x, state.fruit.y, '#4ade80');
        audio.playEatFruit();
        spawnParticles(state.fruit.x, state.fruit.y, state.fruit.info.color, 12);
        pac.chompPop = 0.9;
        state.fruit = null;
      }
    }
  }

  function spawnFruit() {
    const info = FRUITS[Math.min(state.level - 1, FRUITS.length - 1)];
    state.fruit = {
      x: 14.0,
      y: 17.5,
      timer: 10.0,
      info,
    };
  }

  function getGhostChaseTarget(ghost) {
    const pac = state.pac;
    const pacCol = Math.floor(pac.x);
    const pacRow = Math.floor(pac.y);

    if (ghost.id === 'blinky') {
      return { x: pacCol, y: pacRow };
    }
    if (ghost.id === 'pinky') {
      return {
        x: pacCol + pac.facingDir.dx * 4,
        y: pacRow + pac.facingDir.dy * 4,
      };
    }
    if (ghost.id === 'inky') {
      const blinky = state.ghosts[0];
      const aheadX = pacCol + pac.facingDir.dx * 2;
      const aheadY = pacRow + pac.facingDir.dy * 2;
      return {
        x: aheadX + (aheadX - Math.floor(blinky.x)),
        y: aheadY + (aheadY - Math.floor(blinky.y)),
      };
    }
    // Clyde: chase when > 8 tiles away, else scatter
    const dist = Math.hypot(ghost.x - pac.x, ghost.y - pac.y);
    if (dist > 8) {
      return { x: pacCol, y: pacRow };
    }
    return ghost.scatterTarget;
  }

  function updateGhost(ghost, dt) {
    // 1. Inside Ghost House waiting to release
    if (ghost.mode === 'house') {
      ghost.releaseTimer -= dt;
      // Bob gently up and down inside the house
      const bobSpeed = 2.4;
      ghost.y += ghost.dir.dy * bobSpeed * dt;
      if (ghost.y < 14.05) {
        ghost.y = 14.05;
        ghost.dir = DIRS.DOWN;
      } else if (ghost.y > 14.95) {
        ghost.y = 14.95;
        ghost.dir = DIRS.UP;
      }

      if (ghost.releaseTimer <= 0 || state.pelletsEatenThisLevel >= ghost.releasePellets) {
        ghost.mode = 'exiting';
      }
      return;
    }

    // 2. Exiting Ghost House smoothly through center gate
    if (ghost.mode === 'exiting') {
      const exitSpeed = 4.2 * dt;
      const targetX = 14.0;
      const targetY = 11.5;

      if (Math.abs(ghost.x - targetX) > 0.08) {
        ghost.x += Math.sign(targetX - ghost.x) * Math.min(exitSpeed, Math.abs(targetX - ghost.x));
        ghost.dir = targetX > ghost.x ? DIRS.RIGHT : DIRS.LEFT;
      } else {
        ghost.x = targetX;
        ghost.dir = DIRS.UP;
        ghost.y -= exitSpeed;
        if (ghost.y <= targetY) {
          ghost.y = targetY;
          ghost.dir = Math.random() < 0.5 ? DIRS.LEFT : DIRS.RIGHT;
          ghost.mode = state.frightTimer > 0 ? 'frightened' : getGlobalGhostMode();
          ghost.lastTileKey = '';
        }
      }
      return;
    }

    // 3. Returning to house as eyes after reaching the gate entrance
    if (ghost.mode === 'entering') {
      const enterSpeed = 9.5 * dt;
      ghost.x = 14.0;
      ghost.dir = DIRS.DOWN;
      ghost.y += enterSpeed;
      if (ghost.y >= 14.5) {
        ghost.y = 14.5;
        ghost.mode = 'exiting';
      }
      return;
    }

    // Normal / Frightened / Eaten maze navigation
    const curCol = Math.floor(ghost.x);
    const curRow = Math.floor(ghost.y);
    const inTunnel = curRow === 14 && (curCol <= 5 || curCol >= 22);

    let speed = ghost.baseSpeed;
    if (ghost.mode === 'eaten') {
      speed = 11.5;
    } else if (ghost.mode === 'frightened') {
      speed = ghost.baseSpeed * 0.56;
    } else if (inTunnel) {
      speed = ghost.baseSpeed * 0.55;
    }

    // Check if eaten ghost reached the gate entrance (14.0, 11.5)
    if (ghost.mode === 'eaten' && Math.hypot(ghost.x - 14.0, ghost.y - 11.5) < 0.32) {
      ghost.x = 14.0;
      ghost.y = 11.5;
      ghost.mode = 'entering';
      return;
    }

    const step = speed * dt;
    const cx = curCol + 0.5;
    const cy = curRow + 0.5;
    const tileKey = `${curCol},${curRow}`;

    // Decide direction when arriving near tile center (once per tile)
    const distToCenter = Math.hypot(ghost.x - cx, ghost.y - cy);
    const decisionWindow = Math.max(0.16, step * 1.15);

    if (distToCenter <= decisionWindow && ghost.lastTileKey !== tileKey && curCol >= 0 && curCol < MAZE_COLS) {
      ghost.lastTileKey = tileKey;
      ghost.x = cx;
      ghost.y = cy;

      const validDirs = [];
      for (const d of GHOST_DIR_ORDER) {
        if (isOpposite(d, ghost.dir)) continue;
        // Classic rule: ghosts can't turn UP at the 4 special red-zone tiles unless frightened/eaten
        if (
          d === DIRS.UP &&
          ghost.mode !== 'eaten' &&
          ((curRow === 11 && (curCol === 12 || curCol === 15)) ||
            (curRow === 23 && (curCol === 12 || curCol === 15)))
        ) {
          continue;
        }
        if (isGhostWalkable(state.maze.grid, curCol + d.dx, curRow + d.dy, false)) {
          validDirs.push(d);
        }
      }

      if (validDirs.length === 0) {
        // Fallback: allow reverse if stuck
        for (const d of GHOST_DIR_ORDER) {
          if (isGhostWalkable(state.maze.grid, curCol + d.dx, curRow + d.dy, false)) {
            validDirs.push(d);
            break;
          }
        }
      }

      if (validDirs.length > 0) {
        if (ghost.mode === 'frightened') {
          ghost.dir = validDirs[Math.floor(Math.random() * validDirs.length)];
        } else {
          let target;
          if (ghost.mode === 'eaten') {
            target = { x: 13.5, y: 11 };
          } else if (ghost.mode === 'scatter') {
            target = ghost.scatterTarget;
          } else {
            target = getGhostChaseTarget(ghost);
          }

          let bestDir = validDirs[0];
          let bestDistSq = Infinity;
          for (const d of validDirs) {
            const nx = curCol + d.dx;
            const ny = curRow + d.dy;
            const distSq = (nx - target.x) ** 2 + (ny - target.y) ** 2;
            if (distSq < bestDistSq) {
              bestDistSq = distSq;
              bestDir = d;
            }
          }
          ghost.dir = bestDir;
        }
      }
    }

    // Advance ghost
    ghost.x += ghost.dir.dx * step;
    ghost.y += ghost.dir.dy * step;

    // Keep centered on perpendicular axis
    if (ghost.dir.dx !== 0) {
      ghost.y = Math.floor(ghost.y) + 0.5;
    } else if (ghost.dir.dy !== 0) {
      ghost.x = Math.floor(ghost.x) + 0.5;
    }

    // Tunnel wrap
    if (ghost.x < -0.5) {
      ghost.x += MAZE_COLS;
      ghost.lastTileKey = '';
    } else if (ghost.x >= MAZE_COLS + 0.5) {
      ghost.x -= MAZE_COLS;
      ghost.lastTileKey = '';
    }
  }

  function checkGhostCollisions() {
    const pac = state.pac;
    for (const g of state.ghosts) {
      if (g.mode === 'house' || g.mode === 'exiting' || g.mode === 'entering' || g.mode === 'eaten') {
        continue;
      }
      const dist = Math.hypot(pac.x - g.x, pac.y - g.y);
      if (dist < 0.72) {
        if (g.mode === 'frightened') {
          g.mode = 'eaten';
          g.lastTileKey = '';
          state.frightCombo++;
          const pts = 200 * Math.pow(2, state.frightCombo - 1);
          addScore(pts, g.x, g.y, '#38bdf8');
          spawnParticles(g.x, g.y, '#38bdf8', 14);
          pac.chompPop = 1.0;
          state.freezeTimer = 0.35; // Classic arcade hit-stop!
          audio.playEatGhost();
        } else {
          // Caught by ghost!
          state.phase = 'dying';
          state.phaseTimer = 1.5;
          pac.deathProgress = 0;
          audio.playDeath();
          return;
        }
      }
    }
  }

  function updateEffects(dt) {
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const p = state.popups[i];
      p.timer -= dt;
      p.y -= dt * 0.9;
      if (p.timer <= 0) state.popups.splice(i, 1);
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function update(dt) {
    state.elapsed += dt;
    updateEffects(dt);

    if (state.phase === 'title' || state.phase === 'paused' || state.phase === 'gameover') {
      return;
    }

    if (state.phase === 'ready') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = 'playing';
      }
      return;
    }

    if (state.phase === 'dying') {
      state.phaseTimer -= dt;
      state.pac.deathProgress = Math.min(1, 1 - state.phaseTimer / 1.5);
      if (state.phaseTimer <= 0) {
        state.lives--;
        renderLivesHud();
        if (state.lives <= 0) {
          state.phase = 'gameover';
          audio.stopSiren();
          showOverlay(
            'GAME OVER',
            `Final Score: ${state.score.toLocaleString()} • Best: ${highScore.toLocaleString()}`,
            'Play Again'
          );
        } else {
          resetPositions();
          state.phase = 'ready';
          state.phaseTimer = 1.5;
        }
      }
      return;
    }

    if (state.phase === 'levelclear') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        startNextLevel();
      }
      return;
    }

    // Hit-stop pause right after chomping a ghost
    if (state.freezeTimer > 0) {
      state.freezeTimer -= dt;
      return;
    }

    // Fruit timer
    if (state.fruit) {
      state.fruit.timer -= dt;
      if (state.fruit.timer <= 0) state.fruit = null;
    }

    // Frightened mode timer vs Scatter/Chase waves
    if (state.frightTimer > 0) {
      state.frightTimer -= dt;
      if (state.frightTimer <= 0) {
        state.frightTimer = 0;
        const targetMode = getGlobalGhostMode();
        for (const g of state.ghosts) {
          if (g.mode === 'frightened') {
            g.mode = targetMode;
          }
        }
      }
    } else {
      state.waveTimer -= dt;
      if (state.waveTimer <= 0 && state.waveIndex < MODE_WAVES.length - 1) {
        state.waveIndex++;
        state.waveTimer = MODE_WAVES[state.waveIndex].duration;
        const nextMode = getGlobalGhostMode();
        for (const g of state.ghosts) {
          if (g.mode === 'scatter' || g.mode === 'chase') {
            g.mode = nextMode;
          }
        }
        reverseActiveGhosts();
      }
    }

    // Update siren audio state
    const hasEyes = state.ghosts.some((g) => g.mode === 'eaten' || g.mode === 'entering');
    if (hasEyes) {
      audio.startSiren('eyes');
    } else if (state.frightTimer > 0) {
      audio.startSiren('frightened');
    } else {
      audio.startSiren('normal');
    }

    updatePac(dt);
    if (state.phase !== 'playing') return;

    for (const g of state.ghosts) {
      updateGhost(g, dt);
    }
    checkGhostCollisions();
  }

  // ==================== RENDERING ====================

  function drawDoodlePellet(targetCtx, x, y, size, rotation = 0.22, isPower = false) {
    targetCtx.save();
    targetCtx.translate(x, y);
    targetCtx.rotate(rotation);

    const bodyColor = isPower ? '#f472b6' : '#f9a8d4';
    const tipColor = isPower ? '#fb7185' : '#f472b6';

    if (isPower) {
      targetCtx.shadowColor = '#f472b6';
      targetCtx.shadowBlur = 16;
    }

    // Main shaft
    const shaftW = size * 0.58;
    const shaftH = size * 1.15;
    targetCtx.fillStyle = bodyColor;
    targetCtx.beginPath();
    targetCtx.roundRect(-shaftW / 2, -size * 0.62, shaftW, shaftH, shaftW * 0.45);
    targetCtx.fill();

    // Two rounded circles at the base
    const baseR = size * 0.4;
    const baseY = size * 0.54;
    const baseX = size * 0.34;
    targetCtx.beginPath();
    targetCtx.arc(-baseX, baseY, baseR, 0, Math.PI * 2);
    targetCtx.arc(baseX, baseY, baseR, 0, Math.PI * 2);
    targetCtx.fill();

    // Rounded tip
    targetCtx.fillStyle = tipColor;
    targetCtx.beginPath();
    targetCtx.ellipse(0, -size * 0.6, size * 0.37, size * 0.34, 0, 0, Math.PI * 2);
    targetCtx.fill();

    // Small tip detail line
    targetCtx.strokeStyle = 'rgba(131, 24, 67, 0.55)';
    targetCtx.lineWidth = Math.max(1, size * 0.09);
    targetCtx.lineCap = 'round';
    targetCtx.beginPath();
    targetCtx.moveTo(0, -size * 0.92);
    targetCtx.lineTo(0, -size * 0.72);
    targetCtx.stroke();

    targetCtx.restore();
  }

  function drawPellets() {
    const grid = state.maze.grid;
    const pulse = 0.85 + 0.15 * Math.sin(state.elapsed * 9);

    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const ch = grid[r][c];
        if (ch === '.') {
          const px = (c + 0.5) * TILE_SIZE;
          const py = (r + 0.5) * TILE_SIZE;
          drawDoodlePellet(ctx, px, py, TILE_SIZE * 0.25, 0.2, false);
        } else if (ch === 'o') {
          const px = (c + 0.5) * TILE_SIZE;
          const py = (r + 0.5) * TILE_SIZE;
          drawDoodlePellet(ctx, px, py, TILE_SIZE * 0.42 * pulse, 0.2, true);
        }
      }
    }
  }

  function drawFruit() {
    if (!state.fruit) return;
    const { x, y, info } = state.fruit;
    const px = x * TILE_SIZE;
    const py = y * TILE_SIZE + Math.sin(state.elapsed * 6) * 2;

    ctx.save();
    ctx.shadowColor = info.color;
    ctx.shadowBlur = 10;

    if (info.name === 'Cherry') {
      // Twin cherries
      ctx.fillStyle = info.color;
      ctx.beginPath();
      ctx.arc(px - 5 * SCALE, py + 4 * SCALE, 5.5 * SCALE, 0, Math.PI * 2);
      ctx.arc(px + 5 * SCALE, py + 5 * SCALE, 5.5 * SCALE, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = info.accent;
      ctx.lineWidth = 2 * SCALE;
      ctx.beginPath();
      ctx.moveTo(px - 4 * SCALE, py - 1 * SCALE);
      ctx.quadraticCurveTo(px, py - 10 * SCALE, px + 5 * SCALE, py - 8 * SCALE);
      ctx.moveTo(px + 5 * SCALE, py);
      ctx.quadraticCurveTo(px + 6 * SCALE, py - 6 * SCALE, px + 5 * SCALE, py - 8 * SCALE);
      ctx.stroke();
    } else {
      ctx.fillStyle = info.color;
      ctx.beginPath();
      ctx.arc(px, py + 2 * SCALE, 8.5 * SCALE, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = info.accent;
      ctx.beginPath();
      ctx.ellipse(px, py - 7 * SCALE, 5 * SCALE, 2.5 * SCALE, -0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGhost(ghost) {
    const px = ghost.x * TILE_SIZE;
    const py = ghost.y * TILE_SIZE;
    const r = TILE_SIZE * 0.7;

    const isEaten = ghost.mode === 'eaten' || ghost.mode === 'entering';
    const isFright = ghost.mode === 'frightened';
    const isFlashing = isFright && state.frightTimer < 2.0 && Math.floor(state.elapsed * 10) % 2 === 0;

    ctx.save();
    ctx.translate(px, py);

    if (!isEaten) {
      let bodyColor = ghost.color;
      if (isFright) {
        bodyColor = isFlashing ? '#f8fafc' : '#1d4ed8';
      }

      ctx.fillStyle = bodyColor;
      ctx.shadowColor = isFright ? '#3b82f6' : ghost.color;
      ctx.shadowBlur = 12;

      // Rounded ghost dome + animated wavy bottom skirt
      const wavePhase = Math.floor(state.elapsed * 8) % 2;
      ctx.beginPath();
      ctx.arc(0, -2 * SCALE, r, Math.PI, 0, false);
      ctx.lineTo(r, r * 0.85);

      const feet = 3;
      const stepW = (r * 2) / feet;
      for (let i = 0; i < feet; i++) {
        const rightX = r - i * stepW;
        const midX = rightX - stepW / 2;
        const leftX = rightX - stepW;
        const dip = (i + wavePhase) % 2 === 0 ? r * 0.55 : r * 0.95;
        ctx.quadraticCurveTo(midX, dip, leftX, r * 0.85);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Draw eyes
    ctx.shadowBlur = 0;
    if (isFright && !isEaten) {
      const faceColor = isFlashing ? '#ef4444' : '#fde68a';
      ctx.fillStyle = faceColor;
      ctx.beginPath();
      ctx.arc(-5 * SCALE, -3 * SCALE, 2.4 * SCALE, 0, Math.PI * 2);
      ctx.arc(5 * SCALE, -3 * SCALE, 2.4 * SCALE, 0, Math.PI * 2);
      ctx.fill();

      // Wavy scared mouth
      ctx.strokeStyle = faceColor;
      ctx.lineWidth = 2 * SCALE;
      ctx.beginPath();
      ctx.moveTo(-8 * SCALE, 4 * SCALE);
      ctx.lineTo(-5 * SCALE, 2 * SCALE);
      ctx.lineTo(-2 * SCALE, 4 * SCALE);
      ctx.lineTo(2 * SCALE, 2 * SCALE);
      ctx.lineTo(5 * SCALE, 4 * SCALE);
      ctx.lineTo(8 * SCALE, 2 * SCALE);
      ctx.stroke();
    } else {
      const lookX = ghost.dir.dx * 2.4 * SCALE;
      const lookY = ghost.dir.dy * 2.4 * SCALE;

      // Sclera
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-5 * SCALE, -3 * SCALE, 4.4 * SCALE, 5.4 * SCALE, 0, 0, Math.PI * 2);
      ctx.ellipse(5 * SCALE, -3 * SCALE, 4.4 * SCALE, 5.4 * SCALE, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pupils
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-5 * SCALE + lookX, -3 * SCALE + lookY, 2.4 * SCALE, 0, Math.PI * 2);
      ctx.arc(5 * SCALE + lookX, -3 * SCALE + lookY, 2.4 * SCALE, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function getFaceFrameName(chompPhase) {
    const idx = Math.floor(chompPhase) % CHOMP_SEQUENCE.length;
    return CHOMP_SEQUENCE[idx];
  }

  function drawPacFace(targetCtx, x, y, size, facingDir, frameName, extraScale = 1, spinAngle = 0, alpha = 1) {
    const img = faceImages[frameName] || faceImages.open;

    targetCtx.save();
    targetCtx.globalAlpha = alpha;
    targetCtx.translate(x, y);

    if (spinAngle !== 0) {
      targetCtx.rotate(spinAngle);
    } else if (facingDir === DIRS.LEFT) {
      // Flip horizontally so the face stays upright looking left!
      targetCtx.scale(-1, 1);
    } else if (facingDir === DIRS.UP) {
      targetCtx.rotate(-Math.PI / 2);
    } else if (facingDir === DIRS.DOWN) {
      targetCtx.rotate(Math.PI / 2);
    }

    const drawSize = size * extraScale;

    if (img) {
      // Subtle warm arcade rim glow so his face pops sharply on the dark maze
      targetCtx.shadowColor = 'rgba(253, 224, 71, 0.55)';
      targetCtx.shadowBlur = 10;
      targetCtx.drawImage(img, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    } else {
      // Fallback yellow Pac-Man circle while sprites load
      const mouth = frameName === 'open' ? 0.35 : frameName === 'half' ? 0.18 : 0.02;
      targetCtx.fillStyle = '#fde047';
      targetCtx.beginPath();
      targetCtx.moveTo(0, 0);
      targetCtx.arc(0, 0, drawSize * 0.42, mouth * Math.PI, (2 - mouth) * Math.PI);
      targetCtx.closePath();
      targetCtx.fill();
    }

    targetCtx.restore();
  }

  function drawPac() {
    const pac = state.pac;
    const px = pac.x * TILE_SIZE;
    const py = pac.y * TILE_SIZE;
    const spriteSize = TILE_SIZE * 2.45; // Big, hilarious & super clear chomping face!

    if (state.phase === 'dying') {
      const p = pac.deathProgress;
      const scale = Math.max(0.05, 1 - p * 0.92);
      const spin = p * Math.PI * 5;
      const alpha = Math.max(0, 1 - p * 0.95);
      drawPacFace(ctx, px, py, spriteSize, DIRS.RIGHT, 'open', scale, spin, alpha);
      return;
    }

    const frameName = getFaceFrameName(pac.chompPhase);
    const popScale = 1 + pac.chompPop * 0.16;

    // Draw sprite (and wrap mirror if straddling the tunnel edge)
    drawPacFace(ctx, px, py, spriteSize, pac.facingDir, frameName, popScale);
    if (pac.x < 1.2) {
      drawPacFace(ctx, px + CANVAS_W, py, spriteSize, pac.facingDir, frameName, popScale);
    } else if (pac.x > MAZE_COLS - 1.2) {
      drawPacFace(ctx, px - CANVAS_W, py, spriteSize, pac.facingDir, frameName, popScale);
    }
  }

  function drawParticlesAndPopups() {
    for (const pt of state.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x * TILE_SIZE, pt.y * TILE_SIZE, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const p of state.popups) {
      const a = Math.min(1, p.timer / (p.maxTimer * 0.4));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `800 ${Math.round(16 * SCALE)}px "Cascadia Mono", Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = p.color;
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 4;
      ctx.fillText(p.text, p.x * TILE_SIZE, p.y * TILE_SIZE);
      ctx.restore();
    }
  }

  function drawBanners() {
    if (state.phase === 'ready') {
      ctx.save();
      ctx.font = `900 ${Math.round(24 * SCALE)}px "Cascadia Mono", Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.shadowColor = 'rgba(250, 204, 21, 0.7)';
      ctx.shadowBlur = 14;
      ctx.fillText('READY!', CANVAS_W / 2, 17.7 * TILE_SIZE);
      ctx.restore();
    } else if (state.phase === 'levelclear') {
      ctx.save();
      ctx.font = `900 ${Math.round(24 * SCALE)}px "Cascadia Mono", Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#4ade80';
      ctx.shadowColor = 'rgba(74, 222, 128, 0.75)';
      ctx.shadowBlur = 14;
      ctx.fillText(`LEVEL ${state.level} CLEAR!`, CANVAS_W / 2, 17.7 * TILE_SIZE);
      ctx.restore();
    }
  }

  function drawPreviewBadge() {
    if (!previewCtx || overlayEl.classList.contains('hidden')) return;
    const pw = previewCanvas.width;
    const ph = previewCanvas.height;
    previewCtx.clearRect(0, 0, pw, ph);

    // Animated floating pellets getting eaten into his mouth!
    const cycle = (state.elapsed * 2.4) % 1;
    for (let i = 0; i < 3; i++) {
      const t = (cycle + i / 3) % 1;
      const px = pw * (0.96 - t * 0.34);
      const py = ph * 0.645;
      const alpha = t > 0.85 ? (1 - t) / 0.15 : 1;
      previewCtx.save();
      previewCtx.globalAlpha = alpha;
      drawDoodlePellet(previewCtx, px, py, 9, -Math.PI / 2, false);
      previewCtx.restore();
    }

    const previewFrame = getFaceFrameName(state.elapsed * 4.5);
    drawPacFace(previewCtx, pw * 0.45, ph * 0.5, pw * 0.84, DIRS.RIGHT, previewFrame, 1);
  }

  function render() {
    ctx.fillStyle = '#020512';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Draw maze walls (flash white/blue during levelclear)
    const flashOn = state.phase === 'levelclear' && Math.floor(state.elapsed * 9) % 2 === 0;
    ctx.drawImage(flashOn ? wallsCanvasFlash : wallsCanvasNormal, 0, 0);

    drawPellets();
    drawFruit();

    if (state.pac) {
      drawPac();
    }
    if (state.phase !== 'dying') {
      for (const g of state.ghosts) {
        drawGhost(g);
      }
    }

    drawParticlesAndPopups();
    drawBanners();
    drawPreviewBadge();
  }

  // ==================== INPUT HANDLING ====================

  function setInputDir(dir) {
    if (!state.pac) return;
    if (state.phase === 'title') {
      startNewGame();
    }
    if (state.phase === 'ready' || state.phase === 'playing') {
      state.pac.nextDir = dir;
      if (state.phase === 'playing' && !state.pac.moving) {
        state.pac.facingDir = dir;
      }
    }
  }

  window.addEventListener('keydown', (e) => {
    const key = e.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(key)) {
      e.preventDefault();
    }

    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      setInputDir(DIRS.UP);
    } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
      setInputDir(DIRS.DOWN);
    } else if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      setInputDir(DIRS.LEFT);
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      setInputDir(DIRS.RIGHT);
    } else if (key === 'p' || key === 'P' || key === ' ') {
      if (state.phase === 'playing' || state.phase === 'paused') {
        togglePause();
      } else if (state.phase === 'title' || state.phase === 'gameover') {
        startNewGame();
      }
    } else if (key === 'm' || key === 'M') {
      const muted = audio.toggleMute();
      muteBtnEl.textContent = muted ? 'Sound: Off' : 'Sound: On';
    } else if (key === 'f' || key === 'F') {
      toggleFullscreen();
    } else if (key === 'r' || key === 'R') {
      startNewGame();
    }
  });

  // Touch swipe support on canvas
  let touchStartX = 0;
  let touchStartY = 0;
  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length > 0) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    },
    { passive: true }
  );

  canvas.addEventListener(
    'touchend',
    (e) => {
      if (e.changedTouches.length > 0) {
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.hypot(dx, dy) > 22) {
          if (Math.abs(dx) > Math.abs(dy)) {
            setInputDir(dx > 0 ? DIRS.RIGHT : DIRS.LEFT);
          } else {
            setInputDir(dy > 0 ? DIRS.DOWN : DIRS.UP);
          }
        }
      }
    },
    { passive: true }
  );

  // D-Pad buttons
  document.querySelectorAll('.dpad-btn').forEach((btn) => {
    const dirName = btn.dataset.dir;
    const handler = (e) => {
      e.preventDefault();
      if (DIRS[dirName]) setInputDir(DIRS[dirName]);
    };
    btn.addEventListener('pointerdown', handler);
  });

  // UI buttons
  startBtnEl.addEventListener('click', () => {
    if (state.phase === 'paused') {
      togglePause();
    } else {
      startNewGame();
    }
  });

  pauseBtnEl.addEventListener('click', () => {
    if (state.phase === 'playing' || state.phase === 'paused') {
      togglePause();
    }
  });

  muteBtnEl.addEventListener('click', () => {
    const muted = audio.toggleMute();
    muteBtnEl.textContent = muted ? 'Sound: Off' : 'Sound: On';
  });

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  if (fullscreenBtnEl) {
    fullscreenBtnEl.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', () => {
      fullscreenBtnEl.textContent = document.fullscreenElement ? 'Exit Full' : 'Fullscreen';
    });
  }

  restartBtnEl.addEventListener('click', () => {
    startNewGame();
  });

  // ==================== MAIN LOOP ====================

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Init
  loadFaceSprites();
  resetPositions();
  updateHud();
  renderLivesHud();
  requestAnimationFrame(loop);
})();
