/* Classic 28x31 Pac-Man Maze Data & Helpers */

// Tile Legend:
// '#' = Wall
// '.' = Pellet (10 pts)
// 'o' = Power Pellet (50 pts)
// ' ' = Empty walkable corridor
// '-' = Ghost house gate (ghosts can pass, Pac-Man cannot)
// '=' = Ghost house interior (walkable for ghosts only)
// 'T' = Tunnel slow zone (walkable, wraps left <-> right)

const MAZE_TEMPLATE = [
  '############################',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#o####.#####.##.#####.####o#',
  '#.####.#####.##.#####.####.#',
  '#..........................#',
  '#.####.##.########.##.####.#',
  '#.####.##.########.##.####.#',
  '#......##....##....##......#',
  '######.##### ## #####.######',
  '     #.##### ## #####.#     ',
  '     #.##          ##.#     ',
  '     #.## ###--### ##.#     ',
  '######.## #======# ##.######',
  'TTTTTT.   #======#   .TTTTTT',
  '######.## #======# ##.######',
  '     #.## ######## ##.#     ',
  '     #.##          ##.#     ',
  '     #.## ######## ##.#     ',
  '######.## ######## ##.######',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#.####.#####.##.#####.####.#',
  '#o..##.......  .......##..o#',
  '###.##.##.########.##.##.###',
  '###.##.##.########.##.##.###',
  '#......##....##....##......#',
  '#.##########.##.##########.#',
  '#.##########.##.##########.#',
  '#..........................#',
  '############################',
];

const MAZE_COLS = 28;
const MAZE_ROWS = 31;

function createMazeState() {
  const grid = MAZE_TEMPLATE.map((row) => row.split(''));
  let totalPellets = 0;
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (grid[r][c] === '.' || grid[r][c] === 'o') {
        totalPellets++;
      }
    }
  }
  return { grid, totalPellets, remainingPellets: totalPellets };
}

function isWallTile(ch) {
  return ch === '#';
}

function isPacWalkable(grid, col, row) {
  if (row < 0 || row >= MAZE_ROWS) return false;
  // Allow tunnel wrapping on row 14
  if (col < 0 || col >= MAZE_COLS) {
    return row === 14;
  }
  const ch = grid[row][col];
  return ch !== '#' && ch !== '-' && ch !== '=';
}

function isGhostWalkable(grid, col, row, canUseGate) {
  if (row < 0 || row >= MAZE_ROWS) return false;
  if (col < 0 || col >= MAZE_COLS) {
    return row === 14;
  }
  const ch = grid[row][col];
  if (ch === '#') return false;
  if (ch === '-' || ch === '=') return canUseGate;
  return true;
}

// Pre-render the neon double-lined maze walls onto an offscreen canvas for crisp 60fps rendering
function renderMazeWallsToCanvas(tileSize, wallColor = '#2563eb', glowColor = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = MAZE_COLS * tileSize;
  canvas.height = MAZE_ROWS * tileSize;
  const ctx = canvas.getContext('2d');

  const isWall = (c, r) => {
    if (r < 0 || r >= MAZE_ROWS) return false;
    if (c < 0 || c >= MAZE_COLS) return r !== 14;
    return MAZE_TEMPLATE[r][c] === '#';
  };

  // Fill wall interior slightly darker blue-indigo for arcade depth
  ctx.fillStyle = '#091030';
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (MAZE_TEMPLATE[r][c] === '#') {
        ctx.fillRect(c * tileSize, r * tileSize, tileSize, tileSize);
      }
    }
  }

  // Draw crisp rounded borders on edges where a wall borders a non-wall tile
  const inset = Math.max(2, Math.floor(tileSize * 0.22));
  const drawWallBorders = (strokeStyle, lineWidth, blur) => {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (blur > 0) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = blur;
    }

    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        if (!isWall(c, r)) continue;

        const x = c * tileSize;
        const y = r * tileSize;
        const s = tileSize;

        const n = isWall(c, r - 1);
        const so = isWall(c, r + 1);
        const w = isWall(c - 1, r);
        const e = isWall(c + 1, r);

        // Exposed sides
        if (!n) {
          const x1 = w ? x : x + inset;
          const x2 = e ? x + s : x + s - inset;
          ctx.beginPath();
          ctx.moveTo(x1, y + inset);
          ctx.lineTo(x2, y + inset);
          ctx.stroke();
        }
        if (!so) {
          const x1 = w ? x : x + inset;
          const x2 = e ? x + s : x + s - inset;
          ctx.beginPath();
          ctx.moveTo(x1, y + s - inset);
          ctx.lineTo(x2, y + s - inset);
          ctx.stroke();
        }
        if (!w) {
          const y1 = n ? y : y + inset;
          const y2 = so ? y + s : y + s - inset;
          ctx.beginPath();
          ctx.moveTo(x + inset, y1);
          ctx.lineTo(x + inset, y2);
          ctx.stroke();
        }
        if (!e) {
          const y1 = n ? y : y + inset;
          const y2 = so ? y + s : y + s - inset;
          ctx.beginPath();
          ctx.moveTo(x + s - inset, y1);
          ctx.lineTo(x + s - inset, y2);
          ctx.stroke();
        }

        // Inner concave corner connectors
        if (n && w && !isWall(c - 1, r - 1)) {
          ctx.beginPath();
          ctx.moveTo(x, y + inset);
          ctx.lineTo(x + inset, y + inset);
          ctx.lineTo(x + inset, y);
          ctx.stroke();
        }
        if (n && e && !isWall(c + 1, r - 1)) {
          ctx.beginPath();
          ctx.moveTo(x + s, y + inset);
          ctx.lineTo(x + s - inset, y + inset);
          ctx.lineTo(x + s - inset, y);
          ctx.stroke();
        }
        if (so && w && !isWall(c - 1, r + 1)) {
          ctx.beginPath();
          ctx.moveTo(x, y + s - inset);
          ctx.lineTo(x + inset, y + s - inset);
          ctx.lineTo(x + inset, y + s);
          ctx.stroke();
        }
        if (so && e && !isWall(c + 1, r + 1)) {
          ctx.beginPath();
          ctx.moveTo(x + s, y + s - inset);
          ctx.lineTo(x + s - inset, y + s - inset);
          ctx.lineTo(x + s - inset, y + s);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  // Outer glow pass + bright inner neon line
  drawWallBorders(wallColor, Math.max(2.5, tileSize * 0.16), 8);
  drawWallBorders(glowColor, Math.max(1.2, tileSize * 0.065), 0);

  // Draw the pink ghost house gate on row 12, cols 13-14
  ctx.save();
  ctx.strokeStyle = '#ff99cc';
  ctx.shadowColor = '#ff66b2';
  ctx.shadowBlur = 6;
  ctx.lineWidth = Math.max(3, tileSize * 0.16);
  ctx.beginPath();
  ctx.moveTo(13 * tileSize, 12 * tileSize + tileSize * 0.5);
  ctx.lineTo(15 * tileSize, 12 * tileSize + tileSize * 0.5);
  ctx.stroke();
  ctx.restore();

  return canvas;
}

window.MAZE_TEMPLATE = MAZE_TEMPLATE;
window.MAZE_COLS = MAZE_COLS;
window.MAZE_ROWS = MAZE_ROWS;
window.createMazeState = createMazeState;
window.isWallTile = isWallTile;
window.isPacWalkable = isPacWalkable;
window.isGhostWalkable = isGhostWalkable;
window.renderMazeWallsToCanvas = renderMazeWallsToCanvas;
