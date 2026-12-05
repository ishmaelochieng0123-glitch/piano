const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const scoreEl = document.getElementById('score');
const highScoreEl = document.getElementById('high-score');
const livesEl = document.getElementById('lives');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySubtitle = document.getElementById('overlay-subtitle');
const startBtn = document.getElementById('start-btn');

// Game state
let width, height;
let score = 0;
let highScore = Number(localStorage.getItem('fruitSlicerHigh')) || 0;
let lives = 3;
let isPlaying = false;
let spawnTimer = 0;
let spawnInterval = 90; // frames

// Entities
let fruits = [];
let slicedHalves = [];
let particles = [];
let floatingTexts = [];
let bladeTrail = [];
let isPointerDown = false;

// Combo tracking
let comboCount = 0;
let comboTimer = 0;

highScoreEl.textContent = highScore;

const FRUIT_TYPES = [
  { name: 'watermelon', emoji: '🍉', color: '#ff3b5c', radius: 42 },
  { name: 'orange',     emoji: '🍊', color: '#ff9500', radius: 34 },
  { name: 'apple',      emoji: '🍎', color: '#ff2d20', radius: 34 },
  { name: 'banana',     emoji: '🍌', color: '#ffe135', radius: 36 },
  { name: 'pineapple',  emoji: '🍍', color: '#ffcc00', radius: 40 },
  { name: 'strawberry', emoji: '🍓', color: '#ff1e56', radius: 30 }
];

function resize() {
  width = canvas.width = window.innerWidth;
  height = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// --- Input Handling (Mouse & Touch) ---
function addBladePoint(x, y) {
  bladeTrail.push({ x, y, life: 1.0 });
  if (bladeTrail.length > 2) {
    const p1 = bladeTrail[bladeTrail.length - 2];
    const p2 = bladeTrail[bladeTrail.length - 1];
    checkSlice(p1, p2);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  isPointerDown = true;
  bladeTrail = [];
  addBladePoint(e.clientX, e.clientY);
});

canvas.addEventListener('pointermove', (e) => {
  if (!isPointerDown || !isPlaying) return;
  addBladePoint(e.clientX, e.clientY);
});

window.addEventListener('pointerup', () => {
  isPointerDown = false;
});

// --- Math Helper: Line Segment vs Circle Intersection ---
function lineCircleIntersect(p1, p2, cx, cy, r) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(cx - p1.x, cy - p1.y) <= r;

  let t = ((cx - p1.x) * dx + (cy - p1.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const closestX = p1.x + t * dx;
  const closestY = p1.y + t * dy;
  return Math.hypot(cx - closestX, cy - closestY) <= r;
}

// --- Spawning ---
function spawnWave() {
  const count = Math.min(5, 1 + Math.floor(Math.random() * (2 + score / 25)));
  for (let i = 0; i < count; i++) {
    const isBomb = Math.random() < Math.min(0.28, 0.1 + score * 0.002);
    const x = width * 0.15 + Math.random() * (width * 0.7);
    const y = height + 50;

    // Aim toward upper center of screen
    const targetX = width * 0.25 + Math.random() * (width * 0.5);
    const flightTime = 65 + Math.random() * 20;
    const vx = (targetX - x) / flightTime;
    const vy = -(height * (0.019 + Math.random() * 0.006));

    if (isBomb) {
      fruits.push({
        x, y, vx, vy,
        radius: 35,
        emoji: '💣',
        color: '#333333',
        isBomb: true,
        rotation: 0,
        vRot: (Math.random() - 0.5) * 0.12
      });
    } else {
      const type = FRUIT_TYPES[Math.floor(Math.random() * FRUIT_TYPES.length)];
      fruits.push({
        x, y, vx, vy,
        radius: type.radius,
        emoji: type.emoji,
        color: type.color,
        isBomb: false,
        rotation: 0,
        vRot: (Math.random() - 0.5) * 0.12
      });
    }
  }
}

// --- Slicing Logic ---
function checkSlice(p1, p2) {
  const sliceAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);

  for (let i = fruits.length - 1; i >= 0; i--) {
    const f = fruits[i];
    if (lineCircleIntersect(p1, p2, f.x, f.y, f.radius)) {
      fruits.splice(i, 1);

      if (f.isBomb) {
        createExplosion(f.x, f.y);
        endGame('💥 Boom! You hit a bomb!');
        return;
      }

      // Update score & combos
      score += 1;
      comboCount += 1;
      comboTimer = 14; // frames window for multi-slice combo

      if (comboCount >= 3 && comboTimer > 0) {
        score += 1; // Bonus point
        floatingTexts.push({
          x: f.x,
          y: f.y - 30,
          text: `${comboCount}x COMBO! +2`,
          life: 1.0,
          color: '#ffdf5d'
        });
      }

      scoreEl.textContent = score;
      if (score > highScore) {
        highScore = score;
        highScoreEl.textContent = highScore;
        localStorage.setItem('fruitSlicerHigh', highScore);
      }

      // Spawn two split halves
      createSlicedHalves(f, sliceAngle);
      createSplash(f.x, f.y, f.color);
    }
  }
}

function createSlicedHalves(fruit, angle) {
  const perpX = Math.cos(angle + Math.PI / 2) * 3;
  const perpY = Math.sin(angle + Math.PI / 2) * 3;

  [-1, 1].forEach((side) => {
    slicedHalves.push({
      x: fruit.x + perpX * side,
      y: fruit.y + perpY * side,
      vx: fruit.vx + perpX * side * 0.8,
      vy: fruit.vy - 1.5,
      radius: fruit.radius,
      emoji: fruit.emoji,
      rotation: fruit.rotation,
      vRot: fruit.vRot + side * 0.08,
      side // -1 for left/top half, 1 for right/bottom half
    });
  });
}

function createSplash(x, y, color) {
  for (let i = 0; i < 16; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 7;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 3 + Math.random() * 5,
      color,
      life: 1.0
    });
  }
}

function createExplosion(x, y) {
  for (let i = 0; i < 45; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 12;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 4 + Math.random() * 8,
      color: i % 2 === 0 ? '#ff5500' : '#ffdd00',
      life: 1.0
    });
  }
}

function loseLife() {
  lives -= 1;
  livesEl.textContent = '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(3 - Math.max(0, lives));
  if (lives <= 0) {
    endGame('You missed too many fruits!');
  }
}

// --- Game Lifecycle ---
function startGame() {
  score = 0;
  lives = 3;
  fruits = [];
  slicedHalves = [];
  particles = [];
  floatingTexts = [];
  bladeTrail = [];
  spawnTimer = 0;
  spawnInterval = 85;
  isPlaying = true;

  scoreEl.textContent = '0';
  livesEl.textContent = '❤️❤️❤️';
  overlay.classList.add('hidden');
}

function endGame(reason) {
  isPlaying = false;
  overlayTitle.textContent = 'Game Over';
  overlaySubtitle.textContent = `${reason} Final Score: ${score}`;
  startBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}

startBtn.addEventListener('click', startGame);

// --- Main Update & Render Loop ---
function update() {
  const gravity = 0.25;

  if (comboTimer > 0) {
    comboTimer--;
    if (comboTimer === 0) comboCount = 0;
  }

  if (isPlaying) {
    spawnTimer++;
    if (spawnTimer >= spawnInterval) {
      spawnWave();
      spawnTimer = 0;
      spawnInterval = Math.max(40, 85 - Math.floor(score * 0.4));
    }
  }

  // Update whole fruits
  for (let i = fruits.length - 1; i >= 0; i--) {
    const f = fruits[i];
    f.x += f.vx;
    f.y += f.vy;
    f.vy += gravity;
    f.rotation += f.vRot;

    if (f.y > height + 80 && f.vy > 0) {
      fruits.splice(i, 1);
      if (!f.isBomb && isPlaying) {
        loseLife();
      }
    }
  }

  // Update sliced halves
  for (let i = slicedHalves.length - 1; i >= 0; i--) {
    const h = slicedHalves[i];
    h.x += h.vx;
    h.y += h.vy;
    h.vy += gravity;
    h.rotation += h.vRot;

    if (h.y > height + 100) {
      slicedHalves.splice(i, 1);
    }
  }

  // Update juice particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += gravity * 0.5;
    p.life -= 0.025;
    if (p.life <= 0) particles.splice(i, 1);
  }

  // Update floating combo texts
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y -= 1.2;
    ft.life -= 0.02;
    if (ft.life <= 0) floatingTexts.splice(i, 1);
  }

  // Fade blade trail
  for (let i = bladeTrail.length - 1; i >= 0; i--) {
    bladeTrail[i].life -= 0.08;
    if (bladeTrail[i].life <= 0) bladeTrail.splice(i, 1);
  }
}

function draw() {
  ctx.clearRect(0, 0, width, height);

  // Draw juice particles
  particles.forEach((p) => {
    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Draw sliced fruit halves using canvas clipping
  slicedHalves.forEach((h) => {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rotation);

    ctx.beginPath();
    if (h.side === -1) {
      ctx.rect(-h.radius * 1.5, -h.radius * 1.5, h.radius * 1.5, h.radius * 3);
    } else {
      ctx.rect(0, -h.radius * 1.5, h.radius * 1.5, h.radius * 3);
    }
    ctx.clip();

    ctx.font = `${h.radius * 2}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(h.emoji, 0, 0);
    ctx.restore();
  });

  // Draw active fruits and bombs
  fruits.forEach((f) => {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rotation);
    ctx.font = `${f.radius * 2}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(f.emoji, 0, 0);
    ctx.restore();
  });

  // Draw glowing blade swipe trail
  if (bladeTrail.length > 1) {
    for (let i = 1; i < bladeTrail.length; i++) {
      const p1 = bladeTrail[i - 1];
      const p2 = bladeTrail[i];
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${p2.life})`;
