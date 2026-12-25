import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { InputManager } from './core/InputManager.js';
import { CollisionSystem } from './physics/CollisionSystem.js';
import { ThirdPersonCamera } from './camera/ThirdPersonCamera.js';
import { Player } from './entities/Player.js';
import { WorldGenerator } from './world/WorldGenerator.js';
import { ChunkManager } from './world/ChunkManager.js';
import { DayNightCycle } from './world/DayNightCycle.js';
import { HUD } from './ui/HUD.js';

const container = document.getElementById('game-container');

const engine = new Engine(container);
const input = new InputManager(engine.domElement);

const worldGenerator = new WorldGenerator(202505);
const chunkManager = new ChunkManager(engine.scene, worldGenerator);
const dayNightCycle = new DayNightCycle(engine);
const collisionSystem = new CollisionSystem(worldGenerator);

const spawnPos = worldGenerator.getSpawnPosition(new THREE.Vector3());
chunkManager.initAround(spawnPos.x, spawnPos.z);

const player = new Player(spawnPos);
engine.scene.add(player.mesh);

const getGroundHeight = (x, z) => worldGenerator.getTerrainHeight(x, z);

const thirdPersonCamera = new ThirdPersonCamera(engine.camera);
thirdPersonCamera.snapToTarget(player.position, getGroundHeight);

dayNightCycle.update(0, player.position);
engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);

const hud = new HUD(() => {
  input.requestPointerLock();
});

const initialBiome = worldGenerator.getBiomeAt(player.position.x, player.position.z);
hud.updateWorldInfo(
  dayNightCycle.getFormattedTime(),
  initialBiome.name,
  player.position.x,
  player.position.z
);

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
    if (input.consumeAdvanceTimePress()) {
      dayNightCycle.advanceHours(2);
    }

    const nearbyColliders = chunkManager.getNearbyColliders(
      player.position.x,
      player.position.z
    );
    player.update(delta, input, thirdPersonCamera, collisionSystem, nearbyColliders);

    const mouseDelta = input.consumeMouseDelta();
    thirdPersonCamera.update(
      player.position,
      mouseDelta,
      nearbyColliders,
      delta,
      getGroundHeight
    );

    dayNightCycle.update(delta, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);

    const biome = worldGenerator.getBiomeAt(player.position.x, player.position.z);
    hud.updateWorldInfo(
      dayNightCycle.getFormattedTime(),
      biome.name,
      player.position.x,
      player.position.z
    );
    hud.updateStamina(
      player.stamina,
      player.maxStamina,
      player.isExhausted,
      player.isSprinting
    );
  } else {
    input.consumeMouseDelta();
    input.consumeAdvanceTimePress();
    dayNightCycle.update(0, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
  }

  engine.render();
}

requestAnimationFrame(gameLoop);
