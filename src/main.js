import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { InputManager } from './core/InputManager.js';
import { CollisionSystem } from './physics/CollisionSystem.js';
import { ThirdPersonCamera } from './camera/ThirdPersonCamera.js';
import { Player } from './entities/Player.js';
import { TestArena } from './world/TestArena.js';
import { HUD } from './ui/HUD.js';

const container = document.getElementById('game-container');

const engine = new Engine(container);
const input = new InputManager(engine.domElement);
const arena = new TestArena(engine.scene);
const collisionSystem = new CollisionSystem();

const player = new Player(new THREE.Vector3(0, 0, 10));
engine.scene.add(player.mesh);

const thirdPersonCamera = new ThirdPersonCamera(engine.camera);
thirdPersonCamera.snapToTarget(player.position);
engine.updateFocusTarget(player.position);

const hud = new HUD(() => {
  input.requestPointerLock();
});

engine.domElement.addEventListener('click', () => {
  if (!input.isLocked) {
    input.requestPointerLock();
  }
});

input.onLockChange((isLocked) => {
  hud.setPointerLocked(isLocked);
});

let lastTimestamp = performance.now();

function gameLoop(now) {
  requestAnimationFrame(gameLoop);

  const rawDelta = (now - lastTimestamp) / 1000;
  lastTimestamp = now;

  // Limita delta em 0.05s para evitar atravessar colisores em quedas bruscas de FPS
  const delta = Math.min(Math.max(rawDelta, 0.0001), 0.05);

  hud.updateFPS(rawDelta);

  if (input.isLocked) {
    player.update(delta, input, thirdPersonCamera, collisionSystem, arena.colliders);

    const mouseDelta = input.consumeMouseDelta();
    thirdPersonCamera.update(player.position, mouseDelta, arena.colliders, delta);

    engine.updateFocusTarget(player.position);
    hud.updateStamina(
      player.stamina,
      player.maxStamina,
      player.isExhausted,
      player.isSprinting
    );
  } else {
    input.consumeMouseDelta();
  }

  engine.render();
}

requestAnimationFrame(gameLoop);
