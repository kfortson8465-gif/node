const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const PORT = process.env.PORT || 3000;

// --- Embedded Frontend (HTML + CSS + Three.js Client) ---
const HTML_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Rocket Sky</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
    body { overflow: hidden; background: #070b19; font-family: system-ui, -apple-system, sans-serif; color: #fff; }
    #hud {
      position: fixed; inset: 0; pointer-events: none;
      display: flex; flex-direction: column; justify-content: space-between; padding: 18px 24px;
    }
    .scoreboard {
      align-self: center; display: flex; align-items: center; gap: 18px;
      background: rgba(10, 16, 36, 0.8); border: 1px solid rgba(255,255,255,0.15);
      padding: 8px 22px; border-radius: 999px; font-weight: 800; font-size: 22px;
      backdrop-filter: blur(6px);
    }
    .blue { color: #38bdf8; }
    .orange { color: #fb923c; }
    #banner {
      align-self: center; font-size: 54px; font-weight: 900; letter-spacing: 2px;
      text-shadow: 0 4px 24px rgba(0,0,0,0.8); text-align: center;
    }
    .bottom-bar { display: flex; justify-content: space-between; align-items: flex-end; }
    .controls {
      font-size: 13px; line-height: 1.5; background: rgba(10, 16, 36, 0.72);
      padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.12);
    }
    .boost-wrap {
      width: 190px; background: rgba(10, 16, 36, 0.85); padding: 12px;
      border-radius: 12px; border: 1px solid rgba(255,255,255,0.15); text-align: right;
    }
    .boost-label { font-size: 12px; opacity: 0.8; letter-spacing: 1px; }
    .boost-num { font-size: 28px; font-weight: 900; color: #facc15; }
    .boost-track { width: 100%; height: 10px; background: #1e293b; border-radius: 999px; overflow: hidden; margin-top: 6px; }
    #boost-fill { width: 60%; height: 100%; background: linear-gradient(90deg, #f59e0b, #fde047); transition: width 0.08s; }
  </style>
</head>
<body>
  <div id="hud">
    <div class="scoreboard">
      <span class="blue">BLUE <span id="blue-score">0</span></span>
      <span id="timer">3:00</span>
      <span class="orange"><span id="orange-score">0</span> ORANGE</span>
    </div>

    <div id="banner"></div>

    <div class="bottom-bar">
      <div class="controls">
        <b>W/S</b> Drive &nbsp;|&nbsp; <b>A/D</b> Steer &nbsp;|&nbsp; <b>Space</b> Jump / Dodge<br/>
        <b>Shift</b> Boost &nbsp;|&nbsp; <b>C</b> Ball Cam (<span id="cam-mode">ON</span>)
      </div>
      <div class="boost-wrap">
        <div class="boost-label">ROCKET BOOST</div>
        <div class="boost-num" id="boost-val">60</div>
        <div class="boost-track"><div id="boost-fill"></div></div>
      </div>
    </div>
  </div>

  <script src="/socket.io/socket.io.js"></script>
  <script type="importmap">
    { "imports": { "three": "https://unpkg.com" } }
  </script>
  <script type="module">
    import * as THREE from 'three';

    const socket = io();
    let myId = null;
    const arena = { width: 70, length: 110, height: 28, goalWidth: 18, goalHeight: 8 };
    let ballCam = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070d24);
    scene.fog = new THREE.FogExp2(0x070d24, 0.0055);

    const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 400);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    document.body.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0x8ab4f8, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(30, 60, 20);
    scene.add(sun);

    // Arena
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(arena.width, arena.length),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const grid = new THREE.GridHelper(arena.length, 22, 0x38bdf8, 0x1e293b);
    grid.position.y = 0.02;
    scene.add(grid);

    const cage = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(arena.width, arena.height, arena.length)),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    cage.position.y = arena.height / 2;
    scene.add(cage);

    const makeGoal = (zPos, color) => {
      const goal = new THREE.Mesh(
        new THREE.BoxGeometry(arena.goalWidth, arena.goalHeight, 2),
        new THREE.MeshBasicMaterial({ color, wireframe: true })
      );
      goal.position.set(0, arena.goalHeight / 2, zPos);
      scene.add(goal);
    };
    makeGoal(arena.length / 2, 0x38bdf8);
    makeGoal(-arena.length / 2, 0xfb923c);

    for (let i = 0; i < 18; i++) {
      const island = new THREE.Mesh(
        new THREE.CylinderGeometry(3 + Math.random() * 5, 1, 4 + Math.random() * 6, 6),
        new THREE.MeshStandardMaterial({ color: 0x1e293b })
      );
      const angle = (i / 18) * Math.PI * 2;
      const dist = 75 + Math.random() * 45;
      island.position.set(Math.cos(angle) * dist, -5 + Math.random() * 35, Math.sin(angle) * dist);
      scene.add(island);
    }

    // Boost Pads
    const padCoords = [[-24, -35], [24, -35], [-24, 35], [24, 35], [-28, 0], [28, 0]];
    const padMeshes = padCoords.map(([x, z]) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 1.6, 0.25, 16),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      m.position.set(x, 0.15, z);
      scene.add(m);
      return m;
    });

    // Ball & Ground Ring
    const ballMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.3, 2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x38bdf8, emissiveIntensity: 0.35 })
    );
    scene.add(ballMesh);

    const ballRing = new THREE.Mesh(
      new THREE.RingGeometry(1.6, 2.3, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
    );
    ballRing.rotation.x = -Math.PI / 2;
    ballRing.position.y = 0.05;
    scene.add(ballRing);

    // Cars
    const carMeshes = {};
    function getOrCreateCarMesh(p) {
      if (carMeshes[p.id]) return carMeshes[p.id];
      const group = new THREE.Group();
      const bodyColor = p.team === 'blue' ? 0x0284c7 : 0xea580c;

      const chassis = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.9, 3.8),
        new THREE.MeshStandardMaterial({ color: bodyColor, metalness: 0.4, roughness: 0.3 })
      );
      group.add(chassis);

      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.65, 1.9),
        new THREE.MeshStandardMaterial({ color: 0x0f172a })
      );
      cabin.position.set(0, 0.65, -0.2);
      group.add(cabin);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 1.6, 8),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(0, 0, -2.4);
      flame.name = 'flame';
      group.add(flame);

      scene.add(group);
      carMeshes[p.id] = group;
      return group;
    }

    // Inputs
    const keys = {};
    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      if (e.code === 'KeyC') {
        ballCam = !ballCam;
        document.getElementById('cam-mode').textContent = ballCam ? 'ON' : 'OFF';
      }
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });

    setInterval(() => {
      const forward = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
      const turn = (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) - (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0);
      socket.emit('input', {
        forward,
        turn,
        jump: Boolean(keys['Space']),
        boost: Boolean(keys['ShiftLeft'] || keys['ShiftRight']),
        recover: Boolean(keys['KeyR'])
      });
    }, 1000 / 30);

    // State Sync
    let latestState = null;
    socket.on('init', (data) => { myId = data.id; });

    socket.on('state', (state) => {
      latestState = state;
      document.getElementById('blue-score').textContent = state.score.blue;
      document.getElementById('orange-score').textContent = state.score.orange;
      const mins = Math.floor(state.matchTime / 60);
      const secs = String(state.matchTime % 60).padStart(2, '0');
      document.getElementById('timer').textContent = mins + ':' + secs;

      const banner = document.getElementById('banner');
      if (state.goalBanner) banner.textContent = state.goalBanner;
      else if (state.countdown > 0) banner.textContent = state.countdown;
      else banner.textContent = '';

      for (const id of Object.keys(carMeshes)) {
        if (!state.players[id]) {
          scene.remove(carMeshes[id]);
          delete carMeshes[id];
        }
      }

      state.pads.forEach((active, i) => {
        if (padMeshes[i]) padMeshes[i].visible = active;
      });
    });

    function animate() {
      requestAnimationFrame(animate);
      if (latestState) {
        const { ball, players } = latestState;
        ballMesh.position.lerp(new THREE.Vector3(ball.x, ball.y, ball.z), 0.45);
        ballMesh.rotation.x += ball.vz * 0.02;
        ballMesh.rotation.z -= ball.vx * 0.02;

        ballRing.position.set(ballMesh.position.x, 0.05, ballMesh.position.z);
        const ringScale = Math.max(0.35, 1 - ballMesh.position.y / 28);
