import { useCallback, useEffect, useRef, useState } from "react";
import { Crosshair, Keyboard, Pause, Play, Radio, RotateCcw, Shield, Target, Zap } from "lucide-react";

type Mode = "ready" | "playing" | "paused" | "gameover";
type EnemyKind = "scout" | "striker" | "carrier";
type Entity = { x: number; y: number; vx: number; vy: number; radius: number };
type Enemy = Entity & { kind: EnemyKind; hp: number; maxHp: number; phase: number; fireAt: number };
type PlayerShot = Entity & { damage: number };
type HostileShot = Entity & { damage: number };
type Particle = Entity & { life: number; maxLife: number; color: string; size: number };

const WIDTH = 960;
const HEIGHT = 640;
const PLAYER_Y = HEIGHT - 75;
const keys = new Set<string>();

function makeStars() {
  return Array.from({ length: 110 }, (_, index) => ({
    x: (index * 83.17) % WIDTH,
    y: (index * 137.91) % HEIGHT,
    speed: 0.15 + ((index * 17) % 80) / 100,
    size: index % 10 === 0 ? 2.2 : index % 4 === 0 ? 1.2 : 0.65,
  }));
}

function createWave(wave: number): Enemy[] {
  const count = Math.min(7 + wave * 2, 19);
  const cols = Math.min(7, count);
  const rows = Math.ceil(count / cols);
  return Array.from({ length: count }, (_, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const kind: EnemyKind = wave > 2 && index % 7 === 0 ? "carrier" : index % 3 === 0 ? "striker" : "scout";
    const radius = kind === "carrier" ? 24 : kind === "striker" ? 17 : 13;
    const hp = kind === "carrier" ? 3 + Math.floor(wave / 3) : kind === "striker" ? 2 : 1;
    return {
      x: WIDTH / 2 - ((cols - 1) * 94) / 2 + col * 94,
      y: -40 - row * 62,
      vx: (row % 2 ? -1 : 1) * (0.35 + wave * 0.035),
      vy: 18 + wave * 1.6,
      radius,
      kind,
      hp,
      maxHp: hp,
      phase: index * 0.8,
      fireAt: 1000 + index * 370,
    };
  });
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const game = useRef({
    mode: "ready" as Mode,
    score: 0,
    best: typeof window !== "undefined" ? Number(localStorage.getItem("spaceplane-best") || 0) : 0,
    wave: 1,
    combo: 0,
    maxCombo: 0,
    shields: 3,
    time: 0,
    player: { x: WIDTH / 2, y: PLAYER_Y, vx: 0, vy: 0, radius: 16 },
    enemies: [] as Enemy[],
    shots: [] as PlayerShot[],
    hostileShots: [] as HostileShot[],
    particles: [] as Particle[],
    stars: makeStars(),
    lastShot: 0,
    nextWaveAt: 0,
    comboAt: 0,
    shake: 0,
    flash: 0,
  });
  const [mode, setMode] = useState<Mode>("ready");
  const [hud, setHud] = useState({ score: 0, best: game.current.best, wave: 1, combo: 0, shields: 3, elapsed: 0 });
  const [touchFire, setTouchFire] = useState(false);

  const syncHud = useCallback(() => {
    const g = game.current;
    setHud({ score: g.score, best: g.best, wave: g.wave, combo: g.combo, shields: g.shields, elapsed: g.time });
  }, []);

  const burst = useCallback((x: number, y: number, color: string, amount: number) => {
    const g = game.current;
    for (let i = 0; i < amount; i += 1) {
      const angle = (Math.PI * 2 * i) / amount + Math.random() * 0.4;
      const speed = 40 + Math.random() * 150;
      g.particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        radius: 1, life: 0.3 + Math.random() * 0.5, maxLife: 0.8,
        color, size: 1 + Math.random() * 3,
      });
    }
  }, []);

  const startRun = useCallback(() => {
    const g = game.current;
    g.mode = "playing";
    g.score = 0;
    g.wave = 1;
    g.combo = 0;
    g.maxCombo = 0;
    g.shields = 3;
    g.time = 0;
    g.player.x = WIDTH / 2;
    g.player.y = PLAYER_Y;
    g.shots = [];
    g.hostileShots = [];
    g.particles = [];
    g.enemies = createWave(1);
    g.lastShot = 0;
    g.nextWaveAt = 0;
    g.comboAt = 0;
    g.shake = 0;
    g.flash = 0;
    setMode("playing");
    syncHud();
  }, [syncHud]);

  const endRun = useCallback(() => {
    const g = game.current;
    g.mode = "gameover";
    if (g.score > g.best) {
      g.best = g.score;
      localStorage.setItem("spaceplane-best", String(g.score));
    }
    setMode("gameover");
    syncHud();
  }, [syncHud]);

  const togglePause = useCallback(() => {
    const g = game.current;
    if (g.mode === "playing") {
      g.mode = "paused";
      setMode("paused");
    } else if (g.mode === "paused") {
      g.mode = "playing";
      setMode("playing");
    }
  }, []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "w", "a", "s", "d", "W", "A", "S", "D"].includes(event.key)) {
        event.preventDefault();
        keys.add(event.key.toLowerCase());
      }
      if (event.key.toLowerCase() === "p" || event.key === "Escape") togglePause();
      if (event.key === " " && (game.current.mode === "ready" || game.current.mode === "gameover")) startRun();
    };
    const up = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    const blur = () => keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [startRun, togglePause]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const ctx = context;
    const render = (now: number) => {
      const dt = Math.min((now - lastFrameRef.current) / 1000 || 0, 0.033);
      lastFrameRef.current = now;
      const g = game.current;
      g.time += g.mode === "playing" ? dt : 0;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }
      ctx.setTransform((rect.width / WIDTH) * dpr, 0, 0, (rect.height / HEIGHT) * dpr, 0, 0);
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      drawScene(ctx, g);
      if (g.mode === "playing") updateGame(g, dt, burst, endRun, setTouchFire);
      frameRef.current = requestAnimationFrame(render);
    };
    frameRef.current = requestAnimationFrame(render);
    return () => { if (frameRef.current) cancelAnimationFrame(frameRef.current); };
  }, [burst, endRun]);

  useEffect(() => {
    const interval = window.setInterval(syncHud, 80);
    return () => window.clearInterval(interval);
  }, [syncHud]);

  const holdAction = (action: string, active: boolean) => {
    if (active) keys.add(action);
    else keys.delete(action);
  };

  const shareScore = () => {
    const text = `I scored ${hud.score.toLocaleString()} in Spaceplane Score Attack.`;
    if (navigator.share) navigator.share({ title: "Spaceplane Score Attack", text }).catch(() => undefined);
    else navigator.clipboard?.writeText(text);
  };

  return (
    <main className="mission-shell" ref={shellRef}>
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><Crosshair size={20} strokeWidth={1.5} /></div>
          <div>
            <p className="eyebrow">ORBITAL RESPONSE / 07</p>
            <h1>SPACEPLANE <span>SCORE ATTACK</span></h1>
          </div>
        </div>
        <div className="telemetry">
          <span className="live-dot" /> LIVE TELEMETRY
          <button className="icon-button" onClick={togglePause} disabled={mode === "ready" || mode === "gameover"} data-testid="button-pause">
            {mode === "paused" ? <Play size={16} /> : <Pause size={16} />}
            <span>{mode === "paused" ? "RESUME" : "PAUSE"}</span>
          </button>
        </div>
      </header>

      <section className="dashboard-grid">
        <aside className="left-rail">
          <div className="rail-panel score-panel">
            <div className="panel-label"><span>RUN SCORE</span><Target size={14} /></div>
            <strong data-testid="text-score">{hud.score.toLocaleString().padStart(6, "0")}</strong>
            <div className="best-line">PERSONAL BEST <b>{hud.best.toLocaleString().padStart(6, "0")}</b></div>
          </div>
          <div className="rail-panel">
            <div className="panel-label"><span>SHIELD INTEGRITY</span><Shield size={14} /></div>
            <div className="shield-row" data-testid="status-shields">
              {[0, 1, 2].map((index) => <span key={index} className={`shield-segment ${index < hud.shields ? "active" : ""}`} />)}
            </div>
            <p className="rail-note">{hud.shields > 0 ? "HULL NOMINAL" : "HULL CRITICAL"}</p>
          </div>
          <div className="rail-panel run-readout">
            <div className="panel-label"><span>FLIGHT DATA</span><Radio size={14} /></div>
            <div className="readout-line"><span>SECTOR</span><b>NX—{String(hud.wave).padStart(2, "0")}</b></div>
            <div className="readout-line"><span>ELAPSED</span><b>{formatTime(hud.elapsed)}</b></div>
            <div className="readout-line"><span>THREAT</span><b className="warning-text">{hud.wave > 4 ? "ELEVATED" : "RISING"}</b></div>
          </div>
          <div className="mission-note">
            <span className="note-bar" />
            <p>ONE PILOT.<br /><em>NO SECOND CHANCES.</em></p>
          </div>
        </aside>

        <div className={`playfield-wrap ${givesShake(game.current.shake) ? "screen-shake" : ""}`}>
          <div className="field-head">
            <span><i className="signal-bars" /> VECTOR LOCKED</span>
            <span>SECTOR {String(hud.wave).padStart(2, "0")} <b>///</b> WAVE {hud.wave}</span>
          </div>
          <div className="canvas-frame">
            <canvas ref={canvasRef} aria-label="Spaceplane game playfield" data-testid="game-canvas" />
            <div className="scanline" />
            {mode === "ready" && (
              <div className="game-overlay ready-overlay">
                <div className="overlay-kicker">INCOMING TRANSMISSION / PILOT BRIEF</div>
                <h2>BREAK THE<br /><span>FORMATION.</span></h2>
                <p>Hold space to burn through hostile waves.<br />Keep your vector. Keep your score alive.</p>
                <button className="primary-button" onClick={startRun} data-testid="button-start">
                  <Zap size={18} /> INITIATE RUN <span className="button-key">SPACE</span>
                </button>
              </div>
            )}
            {mode === "paused" && (
              <div className="game-overlay">
                <div className="overlay-kicker">FLIGHT COMPUTER / HOLD</div>
                <h2>RUN<br /><span>PAUSED.</span></h2>
                <p>Your formation is frozen. The void can wait.</p>
                <button className="primary-button" onClick={togglePause} data-testid="button-resume"><Play size={18} /> RESUME FLIGHT</button>
              </div>
            )}
            {mode === "gameover" && (
              <div className="game-overlay gameover-overlay">
                <div className="overlay-kicker">SIGNAL LOST / RUN COMPLETE</div>
                <h2>MISSION<br /><span>ENDED.</span></h2>
                <div className="final-score"><small>FINAL SCORE</small><b>{hud.score.toLocaleString().padStart(6, "0")}</b></div>
                <p>{hud.score >= hud.best && hud.score > 0 ? "NEW PERSONAL BEST. THE SECTOR REMEMBERS." : `Best recorded score: ${hud.best.toLocaleString()}`}</p>
                <div className="overlay-actions">
                  <button className="primary-button" onClick={startRun} data-testid="button-restart"><RotateCcw size={17} /> FLY AGAIN</button>
                  <button className="secondary-button" onClick={shareScore} data-testid="button-share">COPY SCORE REPORT</button>
                </div>
              </div>
            )}
            {touchFire && <div className="fire-reticle">PLASMA ACTIVE</div>}
          </div>
          <div className="field-foot">
            <div className="combo-readout"><span>COMBO</span><b data-testid="text-combo">x{Math.max(1, hud.combo)}</b><i style={{ width: `${Math.min(100, hud.combo * 12)}%` }} /></div>
            <div className="wave-progress"><span>WAVE {hud.wave} // HOSTILES</span><i style={{ width: `${game.current.enemies.length ? Math.max(8, 100 - (game.current.enemies.length / Math.max(1, 7 + hud.wave * 2)) * 100) : 100}%` }} /></div>
          </div>
        </div>

        <aside className="right-rail">
          <div className="rail-panel controls-panel">
            <div className="panel-label"><span>CONTROL SCHEME</span><Keyboard size={14} /></div>
            <div className="key-diagram">
              <div><kbd>W</kbd></div><div><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div>
            </div>
            <p>MOVE / ARROW KEYS OR WASD</p>
            <div className="space-key"><kbd>SPACE</kbd><span>FIRE PLASMA</span></div>
          </div>
          <div className="rail-panel briefing-panel">
            <div className="panel-label"><span>FIELD NOTES</span><span className="orange-tick">●</span></div>
            <ul>
              <li>Stay inside the amber flight line.</li>
              <li>Consecutive hits build your multiplier.</li>
              <li>Clear formations before they breach.</li>
            </ul>
          </div>
          <div className="rail-panel threat-panel">
            <div className="panel-label"><span>THREAT INDEX</span><span className="index-value">0{Math.min(9, hud.wave)}</span></div>
            <div className="index-track"><i style={{ width: `${Math.min(100, hud.wave * 13)}%` }} /></div>
            <p>FORMATION DENSITY INCREASING</p>
          </div>
          <div className="touch-label">TOUCH PILOT ENABLED</div>
        </aside>
      </section>

      <div className="touch-controls" data-testid="touch-controls">
        <div className="dpad">
          <button aria-label="Move up" data-testid="button-touch-up" onPointerDown={() => holdAction("w", true)} onPointerUp={() => holdAction("w", false)} onPointerCancel={() => holdAction("w", false)}><span>▲</span></button>
          <div><button aria-label="Move left" data-testid="button-touch-left" onPointerDown={() => holdAction("a", true)} onPointerUp={() => holdAction("a", false)} onPointerCancel={() => holdAction("a", false)}><span>◀</span></button><button aria-label="Move down" data-testid="button-touch-down" onPointerDown={() => holdAction("s", true)} onPointerUp={() => holdAction("s", false)} onPointerCancel={() => holdAction("s", false)}><span>▼</span></button><button aria-label="Move right" data-testid="button-touch-right" onPointerDown={() => holdAction("d", true)} onPointerUp={() => holdAction("d", false)} onPointerCancel={() => holdAction("d", false)}><span>▶</span></button></div>
        </div>
        <button className={`touch-fire ${touchFire ? "pressed" : ""}`} data-testid="button-touch-fire" onPointerDown={() => { setTouchFire(true); holdAction(" ", true); }} onPointerUp={() => { setTouchFire(false); holdAction(" ", false); }} onPointerCancel={() => { setTouchFire(false); holdAction(" ", false); }}><Zap size={21} /><span>FIRE</span></button>
      </div>
      <footer className="footer-bar"><span>SP-07 / DEEP SPACE SCORE ATTACK</span><span>ARROW KEYS / WASD TO PILOT <b>·</b> SPACE TO FIRE <b>·</b> P TO PAUSE</span></footer>
    </main>
  );
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}

function givesShake(value: number) {
  return value > 0 && Math.floor(value * 18) % 2 === 0;
}

function updateGame(g: ReturnType<typeof useGameShape>, dt: number, burst: (x: number, y: number, color: string, amount: number) => void, endRun: () => void, setTouchFire: (value: boolean) => void) {
  const inputX = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  const inputY = (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
  const speed = 330;
  g.player.x = Math.max(28, Math.min(WIDTH - 28, g.player.x + inputX * speed * dt));
  g.player.y = Math.max(HEIGHT * 0.55, Math.min(HEIGHT - 26, g.player.y + inputY * speed * dt));
  const firing = keys.has(" ");
  setTouchFire(firing);
  if (firing && g.time - g.lastShot > 0.105) {
    g.shots.push({ x: g.player.x, y: g.player.y - 24, vx: 0, vy: -650, radius: 5, damage: 1 });
    g.lastShot = g.time;
    burst(g.player.x, g.player.y - 25, "#ffcf5a", 3);
  }
  g.shots = g.shots.filter((shot) => {
    shot.y += shot.vy * dt;
    return shot.y > -20;
  });
  g.enemies.forEach((enemy) => {
    enemy.y += enemy.vy * dt;
    enemy.x += enemy.vx * 45 * dt + Math.sin(g.time * 1.6 + enemy.phase) * 20 * dt;
    if (enemy.x < enemy.radius + 16 || enemy.x > WIDTH - enemy.radius - 16) enemy.vx *= -1;
    if (g.time * 1000 > enemy.fireAt && enemy.y > 0 && enemy.y < HEIGHT * 0.72) {
      g.hostileShots.push({ x: enemy.x, y: enemy.y + enemy.radius, vx: (g.player.x - enemy.x) * 0.1, vy: 190 + g.wave * 9, radius: 5, damage: 1 });
      enemy.fireAt += 1650 + Math.random() * 1800;
    }
  });
  g.hostileShots = g.hostileShots.filter((shot) => {
    shot.x += shot.vx * dt; shot.y += shot.vy * dt;
    if (distance(shot, g.player) < shot.radius + g.player.radius) {
      burst(g.player.x, g.player.y, "#ff715b", 18);
      g.shields -= 1; g.shake = 0.4; g.flash = 0.2; g.combo = 0;
      if (g.shields <= 0) endRun();
      return false;
    }
    return shot.y < HEIGHT + 20;
  });
  g.enemies = g.enemies.filter((enemy) => {
    if (enemy.y > HEIGHT - 8) {
      g.shields -= 1; g.shake = 0.35; burst(enemy.x, HEIGHT - 18, "#ff715b", 15);
      if (g.shields <= 0) endRun();
      return false;
    }
    for (const shot of g.shots) {
      if (distance(shot, enemy) < shot.radius + enemy.radius) {
        shot.y = -999;
        enemy.hp -= 1;
        burst(enemy.x, enemy.y, enemy.kind === "carrier" ? "#f4a261" : "#61e8d0", 8);
        if (enemy.hp <= 0) {
          const points = enemy.kind === "carrier" ? 360 : enemy.kind === "striker" ? 180 : 100;
          g.combo = Math.min(9, g.combo + 1);
          g.maxCombo = Math.max(g.maxCombo, g.combo);
          g.comboAt = g.time;
          g.score += points * Math.max(1, g.combo);
          g.shake = 0.14; g.flash = 0.08;
          burst(enemy.x, enemy.y, "#ffcf5a", enemy.kind === "carrier" ? 30 : 18);
          return false;
        }
        break;
      }
    }
    return true;
  });
  if (g.combo > 0 && g.time - g.comboAt > 1.9) g.combo = 0;
  if (!g.enemies.length && !g.nextWaveAt) {
    g.nextWaveAt = g.time + 1;
    burst(WIDTH / 2, 160, "#61e8d0", 28);
  }
  if (g.nextWaveAt && g.time > g.nextWaveAt) {
    g.wave += 1; g.enemies = createWave(g.wave); g.nextWaveAt = 0;
  }
  g.particles = g.particles.filter((particle) => {
    particle.life -= dt;
    particle.x += particle.vx * dt; particle.y += particle.vy * dt;
    particle.vx *= 0.97; particle.vy *= 0.97;
    return particle.life > 0;
  });
  g.shake = Math.max(0, g.shake - dt);
  g.flash = Math.max(0, g.flash - dt);
}

type GameShape = {
  mode: Mode; score: number; best: number; wave: number; combo: number; maxCombo: number; shields: number; time: number;
  player: Entity; enemies: Enemy[]; shots: PlayerShot[]; hostileShots: HostileShot[]; particles: Particle[]; stars: { x: number; y: number; speed: number; size: number }[];
  lastShot: number; nextWaveAt: number; comboAt: number; shake: number; flash: number;
};
const useGameShape = () => ({}) as GameShape;

function distance(a: Entity, b: Entity) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function drawScene(ctx: CanvasRenderingContext2D, g: GameShape) {
  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, "#071c2d"); bg.addColorStop(0.48, "#06131f"); bg.addColorStop(1, "#091827");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.save();
  if (g.shake) ctx.translate((Math.random() - 0.5) * g.shake * 18, (Math.random() - 0.5) * g.shake * 18);
  g.stars.forEach((star) => {
    const y = (star.y + g.time * star.speed * 55) % HEIGHT;
    ctx.fillStyle = star.size > 2 ? "rgba(244,215,147,.75)" : "rgba(136,198,210,.5)";
    ctx.fillRect(star.x, y, star.size, star.size);
  });
  ctx.strokeStyle = "rgba(62, 131, 153, .12)"; ctx.lineWidth = 1;
  for (let x = 60; x < WIDTH; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, HEIGHT); ctx.stroke(); }
  for (let y = (g.time * 22) % 80; y < HEIGHT; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WIDTH, y); ctx.stroke(); }
  ctx.setLineDash([3, 8]); ctx.strokeStyle = "rgba(255, 207, 90, .22)";
  ctx.beginPath(); ctx.moveTo(0, HEIGHT - 142); ctx.lineTo(WIDTH, HEIGHT - 142); ctx.stroke(); ctx.setLineDash([]);
  g.enemies.forEach((enemy) => drawEnemy(ctx, enemy, g.time));
  g.shots.forEach((shot) => {
    ctx.fillStyle = "#ffcf5a"; ctx.shadowColor = "#ffcf5a"; ctx.shadowBlur = 14;
    ctx.fillRect(shot.x - 2, shot.y - 14, 4, 20); ctx.shadowBlur = 0;
  });
  g.hostileShots.forEach((shot) => {
    ctx.fillStyle = "#ff715b"; ctx.shadowColor = "#ff715b"; ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(shot.x, shot.y, shot.radius, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  });
  g.particles.forEach((particle) => {
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife); ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
  });
  ctx.globalAlpha = 1; drawPlayer(ctx, g.player, g.time);
  ctx.restore();
  if (g.flash > 0) { ctx.fillStyle = `rgba(255, 207, 90, ${g.flash * 0.45})`; ctx.fillRect(0, 0, WIDTH, HEIGHT); }
}

function drawPlayer(ctx: CanvasRenderingContext2D, player: Entity, time: number) {
  ctx.save(); ctx.translate(player.x, player.y);
  ctx.fillStyle = "rgba(97,232,208,.18)"; ctx.beginPath(); ctx.ellipse(0, 18, 18, 33 + Math.sin(time * 18) * 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = "#61e8d0"; ctx.shadowBlur = 16; ctx.fillStyle = "#d4fff4";
  ctx.beginPath(); ctx.moveTo(0, -23); ctx.lineTo(14, 13); ctx.lineTo(6, 10); ctx.lineTo(0, 25); ctx.lineTo(-6, 10); ctx.lineTo(-14, 13); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = "#164b60"; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(6, 3); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#61e8d0"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy, time: number) {
  ctx.save(); ctx.translate(enemy.x, enemy.y); ctx.rotate(Math.sin(time + enemy.phase) * 0.08);
  const color = enemy.kind === "carrier" ? "#f4a261" : enemy.kind === "striker" ? "#e87961" : "#b47dff";
  ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.strokeStyle = color; ctx.fillStyle = "rgba(8,20,32,.9)"; ctx.lineWidth = 2;
  ctx.beginPath();
  if (enemy.kind === "carrier") { ctx.moveTo(0, -25); ctx.lineTo(27, -5); ctx.lineTo(19, 19); ctx.lineTo(0, 25); ctx.lineTo(-19, 19); ctx.lineTo(-27, -5); }
  else if (enemy.kind === "striker") { ctx.moveTo(0, -19); ctx.lineTo(19, 17); ctx.lineTo(0, 10); ctx.lineTo(-19, 17); }
  else { ctx.moveTo(0, -16); ctx.lineTo(15, 11); ctx.lineTo(0, 5); ctx.lineTo(-15, 11); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = color; ctx.fillRect(-3, -3, 6, 6);
  if (enemy.maxHp > 1) { ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(-enemy.radius, enemy.radius + 8, enemy.radius * 2, 2); ctx.fillStyle = color; ctx.fillRect(-enemy.radius, enemy.radius + 8, enemy.radius * 2 * (enemy.hp / enemy.maxHp), 2); }
  ctx.restore();
}

export default App;