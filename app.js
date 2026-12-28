(function () {
  "use strict";

  const SIZE = 9;
  const STORE_KEY = "echo-sonar-stats-v1";
  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d");
  const statusEl = document.getElementById("status");
  const btnSound = document.getElementById("btn-sound");
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false;

  let soundOn = true;
  let audioCtx = null;

  function playSonar() {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const now = audioCtx.currentTime;
      [0, 0.36].forEach((delay, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1180 - idx * 80, now + delay);
        osc.frequency.exponentialRampToValueAtTime(920 - idx * 90, now + delay + 0.25);
        gain.gain.setValueAtTime(idx === 0 ? 0.09 : 0.03, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.34);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + 0.36);
      });
    } catch (_) {}
  }

  function playTone(freq, dur = 0.09, type = "triangle") {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.07, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }

  function loadStats() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) || { bestDepth: 1, totalPearls: 0 };
    } catch (_) {
      return { bestDepth: 1, totalPearls: 0 };
    }
  }
  function saveStats(st) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch (_) {}
    document.getElementById("st-best").textContent = String(st.bestDepth);
    document.getElementById("st-total").textContent = String(st.totalPearls);
  }

  let depth = 1;
  let hull = 3;
  let pings = 6;
  let pearlsCollected = 0;
  let gameOver = false;
  let player = { x: 0, y: 0 };
  let exitPos = { x: SIZE - 1, y: SIZE - 1 };
  let walls = new Set();
  let memory = new Map();  // key -> last revealed timestamp (ms)
  let pearls = [];
  let foes = [];
  let activePulse = null;  // { x, y, start, maxR }
  let rafId = null;

  function k(x, y) { return `${x},${y}`; }

  function bfsReachable(wallSet) {
    const visited = new Set([k(0, 0)]);
    const queue = [{ x: 0, y: 0 }];
    while (queue.length) {
      const cur = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nk = k(nx, ny);
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        if (wallSet.has(nk) || visited.has(nk)) continue;
        visited.add(nk);
        queue.push({ x: nx, y: ny });
      }
    }
    return visited;
  }

  function generateCanyon(d) {
    let s = (d * 2654435761 + Date.now() % 100000) >>> 0;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const wallTarget = Math.min(24, 14 + d * 2);
    let bestWalls = new Set();
    let bestReach = new Set();

    for (let attempt = 0; attempt < 40; attempt++) {
      const ws = new Set();
      while (ws.size < wallTarget) {
        const x = Math.floor(rand() * SIZE);
        const y = Math.floor(rand() * SIZE);
        if ((x === 0 && y === 0) || (x === SIZE - 1 && y === SIZE - 1)) continue;
        if ((x === 1 && y === 0) || (x === 0 && y === 1)) continue;
        ws.add(k(x, y));
      }
      const reach = bfsReachable(ws);
      if (reach.has(k(SIZE - 1, SIZE - 1)) && reach.size >= 42) {
        bestWalls = ws;
        bestReach = reach;
        break;
      }
    }

    walls = bestWalls;
    const openCells = Array.from(bestReach)
      .map((sKey) => sKey.split(",").map(Number))
      .filter(([x, y]) => !(x === 0 && y === 0) && !(x === SIZE - 1 && y === SIZE - 1));

    // Shuffle open cells
    for (let i = openCells.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [openCells[i], openCells[j]] = [openCells[j], openCells[i]];
    }

    pearls = openCells.slice(0, 3).map(([x, y]) => ({ x, y, got: false }));

    const foeCount = Math.min(3, Math.floor((d + 1) / 2));
    foes = [];
    for (const [fx, fy] of openCells.slice(3)) {
      if (foes.length >= foeCount) break;
      if (fx + fy < 5) continue;
      // Find a neighbor lane to patrol back and forth
      const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      const lane = dirs.find(([dx, dy]) => {
        const nx = fx + dx;
        const ny = fy + dy;
        return nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && !walls.has(k(nx, ny));
      });
      if (lane) {
        foes.push({ x: fx, y: fy, dx: lane[0], dy: lane[1], homeX: fx, homeY: fy, dir: 1 });
      }
    }

    player = { x: 0, y: 0 };
    exitPos = { x: SIZE - 1, y: SIZE - 1 };
    pearlsCollected = 0;
    memory = new Map();
    memory.set(k(0, 0), performance.now());
    activePulse = null;
    updateHud();
  }

  function updateHud() {
    document.getElementById("depth-val").textContent = String(depth);
    document.getElementById("pings-val").textContent = String(pings);
    document.getElementById("pearls-val").textContent = `${pearlsCollected}/${pearls.length}`;
    document.getElementById("hull-val").textContent = String(hull);
  }

  function setStatus(msg, cls) {
    statusEl.textContent = msg;
    statusEl.className = "status" + (cls ? " " + cls : "");
  }

  function emitPing() {
    if (gameOver) return;
    if (pings <= 0) {
      setStatus("No sonar pings left! Navigate by memory or collect a pearl.", "danger");
      playTone(150, 0.14, "sawtooth");
      return;
    }
    pings -= 1;
    const now = performance.now();
    activePulse = { x: player.x, y: player.y, start: now, maxR: SIZE * 1.4 };
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        memory.set(k(x, y), now);
      }
    }
    playSonar();
    const nearestFoe = foes.reduce((best, f) => Math.min(best, Math.abs(f.x - player.x) + Math.abs(f.y - player.y)), 99);
    const msg = nearestFoe <= 3
      ? `Ping echoed! Leviathan contact ${nearestFoe} tile(s) away.`
      : `Ping echoed! Sector clear within 3 tiles.`;
    setStatus(msg, nearestFoe <= 3 ? "danger" : "");
    updateHud();
    scheduleDraw();
  }

  function movePlayer(dx, dy) {
    if (gameOver) return;
    const nx = player.x + dx;
    const ny = player.y + dy;
    const now = performance.now();
    if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) {
      setStatus("Trench wall ahead — try another bearing.", "");
      return;
    }
    if (walls.has(k(nx, ny))) {
      memory.set(k(nx, ny), now);
      playTone(120, 0.08, "square");
      setStatus("Hull scraped canyon rock!", "");
      scheduleDraw();
      return;
    }
    player.x = nx;
    player.y = ny;
    memory.set(k(nx, ny), now);
    // Faint proximity feel on adjacent cells
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const pk = k(nx + ax, ny + ay);
      if (!memory.has(pk)) memory.set(pk, now - 3600);
    }

    // Collect pearl
    const pearl = pearls.find((p) => !p.got && p.x === nx && p.y === ny);
    if (pearl) {
      pearl.got = true;
      pearlsCollected += 1;
      pings += 1;
      const st = loadStats();
      st.totalPearls += 1;
      saveStats(st);
      playTone(760, 0.12);
      setStatus("Pearl recovered! +1 sonar ping.", "win");
    } else {
      playTone(220, 0.04);
    }

    // Patrol Leviathans
    for (const f of foes) {
      const tx = f.x + f.dx * f.dir;
      const ty = f.y + f.dy * f.dir;
      if (tx < 0 || ty < 0 || tx >= SIZE || ty >= SIZE || walls.has(k(tx, ty))) {
        f.dir *= -1;
      } else {
        f.x = tx;
        f.y = ty;
      }
      if (f.x === player.x && f.y === player.y) {
        hull -= 1;
        memory.set(k(f.x, f.y), now);
        playTone(90, 0.24, "sawtooth");
        if (hull <= 0) {
          gameOver = true;
          setStatus(`Hull breached at Depth ${depth}. Tap New Dive to descend again.`, "danger");
        } else {
          setStatus(`Leviathan strike! Hull integrity: ${hull}/3.`, "danger");
        }
      }
    }

    if (!gameOver && player.x === exitPos.x && player.y === exitPos.y) {
      depth += 1;
      pings += 4;
      const st = loadStats();
      if (depth > st.bestDepth) st.bestDepth = depth;
      saveStats(st);
      playTone(523.25, 0.12);
      setTimeout(() => playTone(659.25, 0.14), 100);
      setTimeout(() => playTone(783.99, 0.2), 200);
      setStatus(`Airlock reached! Descending to Depth ${depth} (+4 pings).`, "win");
      generateCanyon(depth);
    }

    updateHud();
    scheduleDraw();
  }

  function scheduleDraw() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(draw);
  }

  function draw(now) {
    rafId = null;
    const w = canvas.width;
    const h = canvas.height;
    const cell = w / SIZE;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#02080c";
    ctx.fillRect(0, 0, w, h);

    const pulseAge = activePulse ? (now - activePulse.start) : 99999;
    const pulseR = reducedMotion ? SIZE * 2 : (activePulse ? (pulseAge / 950) * activePulse.maxR : 0);
    const pulseAlive = Boolean(activePulse) && pulseAge < 4800;

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const key = k(x, y);
        const lastSeen = memory.get(key);
        const age = lastSeen !== undefined ? now - lastSeen : 99999;
        const dist = activePulse ? Math.hypot(x - activePulse.x, y - activePulse.y) : 99;
        const waveHit = activePulse ? dist <= pulseR : true;

        let alpha = 0;
        if (lastSeen !== undefined && waveHit) {
          if (age < 4500) alpha = 1 - (age / 4500) * 0.72;
          else alpha = 0.24; // faint sonar chart memory
        }
        if (gameOver) alpha = Math.max(alpha, 0.65);

        const px = x * cell;
        const py = y * cell;

        // Subtle grid reticle
        ctx.strokeStyle = `rgba(62, 240, 200, ${0.06 + alpha * 0.14})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);

        if (alpha <= 0.02) continue;

        if (walls.has(key)) {
          ctx.fillStyle = `rgba(22, 74, 88, ${0.25 + alpha * 0.65})`;
          ctx.fillRect(px + 3, py + 3, cell - 6, cell - 6);
          ctx.strokeStyle = `rgba(62, 240, 200, ${alpha * 0.55})`;
          ctx.strokeRect(px + 3, py + 3, cell - 6, cell - 6);
        } else if (x === exitPos.x && y === exitPos.y) {
          ctx.strokeStyle = `rgba(62, 240, 200, ${Math.min(1, alpha + 0.15)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(px + cell / 2, py + cell / 2, cell * 0.28, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = `rgba(62, 240, 200, ${alpha * 0.35})`;
          ctx.fill();
        }
      }
    }

    // Pearls
    for (const p of pearls) {
      if (p.got) continue;
      const last = memory.get(k(p.x, p.y));
      const age = last !== undefined ? now - last : 99999;
      if (age > 4500 && !gameOver) continue;
      const alpha = gameOver ? 0.9 : Math.max(0.25, 1 - age / 4500);
      ctx.fillStyle = `rgba(255, 226, 133, ${alpha})`;
      ctx.beginPath();
      ctx.arc((p.x + 0.5) * cell, (p.y + 0.5) * cell, cell * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Leviathans
    for (const f of foes) {
      const last = memory.get(k(f.x, f.y));
      const age = last !== undefined ? now - last : 99999;
      if (age > 4200 && !gameOver) continue;
      const alpha = gameOver ? 0.95 : Math.max(0.3, 1 - age / 4200);
      const cx = (f.x + 0.5) * cell;
      const cy = (f.y + 0.5) * cell;
      ctx.fillStyle = `rgba(255, 106, 85, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy - cell * 0.24);
      ctx.lineTo(cx + cell * 0.24, cy);
      ctx.lineTo(cx, cy + cell * 0.24);
      ctx.lineTo(cx - cell * 0.24, cy);
      ctx.closePath();
      ctx.fill();
    }

    // Expanding sonar wave ring
    if (activePulse && !reducedMotion && pulseAge < 1100) {
      const ringAlpha = Math.max(0, 1 - pulseAge / 1100);
      ctx.strokeStyle = `rgba(62, 240, 200, ${ringAlpha * 0.85})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc((activePulse.x + 0.5) * cell, (activePulse.y + 0.5) * cell, pulseR * cell, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player bathyscaphe
    const sx = (player.x + 0.5) * cell;
    const sy = (player.y + 0.5) * cell;
    ctx.fillStyle = "#e89c4c";
    ctx.shadowColor = "rgba(232, 156, 76, 0.5)";
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(sx, sy, cell * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#041016";
    ctx.beginPath();
    ctx.arc(sx, sy, cell * 0.09, 0, Math.PI * 2);
    ctx.fill();

    if (pulseAlive) scheduleDraw();
  }

  function newDive() {
    depth = 1;
    hull = 3;
    pings = 6;
    gameOver = false;
    generateCanyon(depth);
    setStatus("Fresh dive started. Tap PING to map the trench before descending.", "");
    emitPing();
  }

  // Controls
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const d = btn.dataset.dir;
      if (d === "up") movePlayer(0, -1);
      else if (d === "down") movePlayer(0, 1);
      else if (d === "left") movePlayer(-1, 0);
      else if (d === "right") movePlayer(1, 0);
    });
  });
  document.getElementById("btn-ping").addEventListener("click", emitPing);
  document.getElementById("btn-restart").addEventListener("click", newDive);
  btnSound.addEventListener("click", () => {
    soundOn = !soundOn;
    btnSound.textContent = soundOn ? "SFX On" : "Muted";
    btnSound.setAttribute("aria-pressed", String(!soundOn));
  });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") { e.preventDefault(); movePlayer(0, -1); }
    else if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") { e.preventDefault(); movePlayer(0, 1); }
    else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") { e.preventDefault(); movePlayer(-1, 0); }
    else if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") { e.preventDefault(); movePlayer(1, 0); }
    else if (e.key === " ") { e.preventDefault(); emitPing(); }
    else if (e.key.toLowerCase() === "r") { newDive(); }
  });

  // Touch swipe on canvas
  let touchStart = null;
  canvas.addEventListener("pointerdown", (e) => { touchStart = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", (e) => {
    if (!touchStart) return;
    const dx = e.clientX - touchStart.x;
    const dy = e.clientY - touchStart.y;
    touchStart = null;
    if (Math.hypot(dx, dy) < 26) { emitPing(); return; }
    if (Math.abs(dx) > Math.abs(dy)) movePlayer(dx > 0 ? 1 : -1, 0);
    else movePlayer(0, dy > 0 ? 1 : -1);
  });

  document.getElementById("btn-share").addEventListener("click", () => {
    const st = loadStats();
    const txt = `Echo Sonar — Depth ${depth} (Best ${st.bestDepth}) · Total Pearls: ${st.totalPearls}\nhttps://rabsum.github.io/echo-sonar/`;
    navigator.clipboard?.writeText(txt).then(
      () => setStatus("Dive log copied to clipboard!", "win"),
      () => setStatus("Ready to share — copy the page URL.", "")
    );
  });

  saveStats(loadStats());
  generateCanyon(depth);
  emitPing();
})();
