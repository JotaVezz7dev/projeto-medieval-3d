import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { InputManager } from './core/InputManager.js';
import { CollisionSystem } from './physics/CollisionSystem.js';
import { ThirdPersonCamera } from './camera/ThirdPersonCamera.js';
import { Player } from './entities/Player.js';
import { WorldGenerator } from './world/WorldGenerator.js';
import { ChunkManager } from './world/ChunkManager.js';
import { DayNightCycle } from './world/DayNightCycle.js';
import { GrassSystem } from './world/GrassSystem.js';
import { HUD } from './ui/HUD.js';
import { DebugPanel } from './ui/DebugPanel.js';
import {
  RESOURCE_ITEM_IDS,
  TOOL_ITEM_IDS,
  getItem,
} from './systems/ItemDatabase.js';
import { InventorySystem } from './systems/InventorySystem.js';
import { CraftingSystem } from './systems/CraftingSystem.js';
import { ResourceSystem } from './systems/ResourceSystem.js';
import { SaveSystem } from './systems/SaveSystem.js';

const container = document.getElementById('game-container');

const engine = new Engine(container);
const input = new InputManager(engine.domElement);

const worldGenerator = new WorldGenerator(202505);
const dayNightCycle = new DayNightCycle(engine);
const collisionSystem = new CollisionSystem(worldGenerator);

// Sistemas da Fase 3: Inventário, Crafting, Recursos Coletados e Save Local
const inventorySystem = new InventorySystem();
const craftingSystem = new CraftingSystem(inventorySystem);
const harvestedIds = new Set();

let player = null;
const saveSystem = new SaveSystem({
  debounceMs: 1000,
  getState: () => ({
    inventory: inventorySystem.serialize(),
    harvestedIds: Array.from(harvestedIds),
    player: {
      x: player ? player.position.x : 0,
      z: player ? player.position.z : 8,
    },
    timeOfDay: dayNightCycle.timeOfDay,
  }),
});

// Carrega save local antes de gerar os chunks iniciais para suprimir recursos já coletados
const savedState = saveSystem.load();
if (savedState) {
  for (const id of savedState.harvestedIds) {
    harvestedIds.add(id);
  }
  if (savedState.inventory) {
    inventorySystem.deserialize(savedState.inventory);
  }
  if (savedState.timeOfDay !== null) {
    dayNightCycle.setTimeOfDay(savedState.timeOfDay);
  }
}

const chunkManager = new ChunkManager(engine.scene, worldGenerator, harvestedIds);

const spawnPos = worldGenerator.getSpawnPosition(new THREE.Vector3());
if (savedState?.player) {
  const sx = savedState.player.x;
  const sz = savedState.player.z;
  const groundY = worldGenerator.getTerrainHeight(sx, sz);
  const minFloatY = worldGenerator.getWaterLevel() - collisionSystem.maxWaterDepth;
  spawnPos.set(sx, Math.max(groundY, minFloatY), sz);
}

chunkManager.initAround(spawnPos.x, spawnPos.z);

const grassSystem = new GrassSystem(engine.scene, worldGenerator);
grassSystem.initAround(spawnPos);

player = new Player(spawnPos);
engine.scene.add(player.mesh);

const syncPlayerEquipment = () => {
  const equipped = inventorySystem.getSelectedItem();
  player.setEquippedItem(equipped ? equipped.itemId : null);
};
syncPlayerEquipment();

const getGroundHeight = (x, z) => worldGenerator.getTerrainHeight(x, z);

const thirdPersonCamera = new ThirdPersonCamera(engine.camera);
thirdPersonCamera.snapToTarget(player.position, getGroundHeight);

let lastSavedX = player.position.x;
let lastSavedZ = player.position.z;

let debugPanel = null;

const closeInventoryAndResume = (relock = true) => {
  if (!hud.isInventoryOpen) return;
  const shouldRelock = relock && hud.hasPlayedOnce;
  hud.setInventoryOpen(false, shouldRelock);
  input.setUiBlocked(debugPanel?.isOpen ?? false);
  if (shouldRelock) {
    input.requestPointerLock();
  }
};

const closeDebuggerAndResume = (relock = true) => {
  if (!debugPanel || !debugPanel.isOpen) return;
  const shouldRelock = relock && hud.hasPlayedOnce;
  hud.setDebuggerOpen(false, shouldRelock);
  debugPanel.close();
  input.setUiBlocked(hud.isInventoryOpen);
  if (shouldRelock) {
    input.requestPointerLock();
  }
};

const resetFullSave = () => {
  saveSystem.setSuppressed(true);
  saveSystem.clearSave();

  harvestedIds.clear();
  inventorySystem.clear();
  resourceSystem.resetTransientState();

  const defaultSpawn = worldGenerator.getSpawnPosition(new THREE.Vector3());
  player.position.copy(defaultSpawn);
  player.velocity.set(0, 0, 0);
  player.facingAngle = Math.PI;
  player.stamina = player.maxStamina;
  player.isExhausted = false;
  player.isSprinting = false;
  player.mesh.position.copy(defaultSpawn);
  player.mesh.rotation.y = player.facingAngle;
  syncPlayerEquipment();

  dayNightCycle.setTimeOfDay(9.0);
  dayNightCycle.setPaused(false);
  dayNightCycle.update(0, player.position);

  chunkManager.reloadAllChunks(defaultSpawn.x, defaultSpawn.z);
  grassSystem.initAround(defaultSpawn);
  thirdPersonCamera.snapToTarget(player.position, getGroundHeight);

  lastSavedX = defaultSpawn.x;
  lastSavedZ = defaultSpawn.z;

  hud.renderHotbar(inventorySystem);
  if (hud.isInventoryOpen) {
    hud.renderInventoryModal(inventorySystem, craftingSystem);
  }
  if (debugPanel) {
    debugPanel.syncControlsFromSystem();
  }

  hud.showToast('Save resetado para o estado inicial', { tone: 'warn' });
  saveSystem.setSuppressed(false);
};

const hud = new HUD(
  () => {
    input.requestPointerLock();
  },
  {
    onRequestCloseInventory: () => closeInventoryAndResume(true),
    onResetSaveRequested: resetFullSave,
  }
);

const resourceSystem = new ResourceSystem(
  engine.scene,
  chunkManager,
  inventorySystem,
  {
    onNotify: (text, opts) => hud.showToast(text, opts),
    onHarvested: () => {
      saveSystem.scheduleSave();
    },
  }
);

debugPanel = new DebugPanel(grassSystem, {
  dayNightCycle,
  onRequestClose: () => closeDebuggerAndResume(true),
  getHarvestedCount: () => harvestedIds.size,
  onGiveAllResources: () => {
    for (const id of RESOURCE_ITEM_IDS) {
      inventorySystem.addItem(id, 10);
    }
    hud.showToast('+10 de todos os recursos', { tone: 'craft' });
  },
  onGiveAllTools: () => {
    for (const id of TOOL_ITEM_IDS) {
      if (inventorySystem.countItem(id) === 0) {
        inventorySystem.addItem(id, 1, { preferHotbar: true });
      }
    }
    hud.showToast('Ferramentas adicionadas', { tone: 'craft' });
  },
  onToggleInstantHarvest: (enabled) => {
    resourceSystem.setInstantHarvest(enabled);
  },
  onToggleResourceMarkers: (visible) => {
    resourceSystem.setDebugMarkersVisible(visible);
  },
  onClearInventory: () => {
    inventorySystem.clear();
    hud.showToast('Inventário limpo', { tone: 'warn' });
  },
  onResetFullSave: resetFullSave,
});

// Sincroniza HUD, equipamento 3D e auto-save com eventos do inventário e crafting
inventorySystem.onChange(() => {
  hud.renderHotbar(inventorySystem);
  if (hud.isInventoryOpen) {
    hud.renderInventoryModal(inventorySystem, craftingSystem);
  }
  saveSystem.scheduleSave();
});

inventorySystem.onEquippedChange(() => {
  syncPlayerEquipment();
});

craftingSystem.onCraft((itemDef, count) => {
  hud.showToast(
    `Fabricado: ${count > 1 ? `${count}× ` : ''}${itemDef.name}`,
    { icon: itemDef.icon, tone: 'craft' }
  );
  saveSystem.scheduleSave();
});

// Render inicial da hotbar e vinculação do catálogo
hud.renderHotbar(inventorySystem);
hud.renderInventoryModal(inventorySystem, craftingSystem);

// Atalhos de Hotbar (1–6 e roda do mouse)
input.onHotbarSelect((index) => {
  inventorySystem.selectHotbar(index);
});

input.onHotbarCycle((dir) => {
  inventorySystem.cycleHotbar(dir);
});

// Atalho de Inventário + Crafting (R / Tab)
input.onToggleInventory(() => {
  if (hud.isInventoryOpen) {
    closeInventoryAndResume(true);
  } else {
    if (debugPanel.isOpen) {
      debugPanel.close();
      hud.setDebuggerOpen(false, false);
    }
    input.setUiBlocked(true);
    hud.setInventoryOpen(true, false);
    hud.renderInventoryModal(inventorySystem, craftingSystem);
    input.exitPointerLock();
  }
});

// ESC fecha o Inventário quando aberto (com Pointer Lock liberado)
input.onEscapeKey(() => {
  if (hud.isInventoryOpen) {
    closeInventoryAndResume(true);
  }
});

// Atalho do Debugger Visual (G)
input.onToggleDebug(() => {
  if (debugPanel.isOpen) {
    closeDebuggerAndResume(true);
  } else {
    if (hud.isInventoryOpen) {
      hud.setInventoryOpen(false, false);
    }
    input.setUiBlocked(true);
    hud.setDebuggerOpen(true, false);
    debugPanel.open();
    input.exitPointerLock();
  }
});

// Iluminação e grama iniciais
dayNightCycle.update(0, player.position);
engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
grassSystem.update(
  0,
  player.position,
  dayNightCycle,
  engine,
  chunkManager.getCampfireLight(),
  player.getTorchLightInfo()
);

const initialBiome = worldGenerator.getBiomeAt(player.position.x, player.position.z);
hud.updateWorldInfo(
  dayNightCycle.getFormattedTime(),
  initialBiome.name,
  player.position.x,
  player.position.z
);

engine.domElement.addEventListener('click', () => {
  if (!input.isLocked && !debugPanel.isOpen && !hud.isInventoryOpen) {
    input.requestPointerLock();
  }
});

input.onLockChange((isLocked) => {
  if (isLocked) {
    if (debugPanel.isOpen) {
      debugPanel.close();
      hud.setDebuggerOpen(false, false);
    }
    if (hud.isInventoryOpen) {
      hud.setInventoryOpen(false, false);
    }
    input.setUiBlocked(false);
  }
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

  const isOverlayUiOpen = debugPanel.isOpen || hud.isInventoryOpen;
  const isGameplayActive = input.isLocked && !isOverlayUiOpen;

  if (isGameplayActive) {
    if (input.consumeAdvanceTimePress()) {
      dayNightCycle.advanceHours(2);
      saveSystem.scheduleSave();
    }

    const nearbyColliders = chunkManager.getNearbyColliders(
      player.position.x,
      player.position.z
    );
    player.update(delta, input, thirdPersonCamera, collisionSystem, nearbyColliders);
    player.updateEquipment(delta, dayNightCycle.nightFactor);

    const mouseDelta = input.consumeMouseDelta();
    thirdPersonCamera.update(
      player.position,
      mouseDelta,
      nearbyColliders,
      delta,
      getGroundHeight
    );

    resourceSystem.update(delta, player, thirdPersonCamera, input, true);

    dayNightCycle.update(delta, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
    grassSystem.update(
      delta,
      player.position,
      dayNightCycle,
      engine,
      chunkManager.getCampfireLight(),
      player.getTorchLightInfo()
    );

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
    hud.updateInteractPrompt(resourceSystem.getInteractPrompt());
    hud.updateTargetHp(resourceSystem.getTargetHpInfo());

    // Salva posição periodicamente (com debounce) ao explorar
    const moveDistSq =
      (player.position.x - lastSavedX) ** 2 +
      (player.position.z - lastSavedZ) ** 2;
    if (moveDistSq > 9.0) {
      lastSavedX = player.position.x;
      lastSavedZ = player.position.z;
      saveSystem.scheduleSave();
    }
  } else if (isOverlayUiOpen) {
    // Mundo, ciclo dia/noite, tocha e vento continuam rodando ao vivo com Inventário ou Debugger abertos
    input.consumeMouseDelta();
    if (input.consumeAdvanceTimePress(true)) {
      dayNightCycle.advanceHours(2);
      saveSystem.scheduleSave();
    }

    const nearbyColliders = chunkManager.getNearbyColliders(
      player.position.x,
      player.position.z
    );
    player.update(delta, input, thirdPersonCamera, collisionSystem, nearbyColliders);
    player.updateEquipment(delta, dayNightCycle.nightFactor);
    resourceSystem.update(delta, player, thirdPersonCamera, input, false);

    dayNightCycle.update(delta, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
    grassSystem.update(
      delta,
      player.position,
      dayNightCycle,
      engine,
      chunkManager.getCampfireLight(),
      player.getTorchLightInfo()
    );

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
    hud.updateInteractPrompt(null);
    hud.updateTargetHp(resourceSystem.getTargetHpInfo());
  } else {
    input.consumeMouseDelta();
    input.consumeAdvanceTimePress(false);
    player.updateEquipment(delta, dayNightCycle.nightFactor);
    resourceSystem.update(delta, player, thirdPersonCamera, input, false);

    dayNightCycle.update(0, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
    grassSystem.update(
      delta,
      player.position,
      dayNightCycle,
      engine,
      chunkManager.getCampfireLight(),
      player.getTorchLightInfo()
    );
    hud.updateInteractPrompt(null);
    hud.updateTargetHp(null);
  }

  engine.render();
  debugPanel.updateStats(rawDelta, engine.renderer);
}

requestAnimationFrame(gameLoop);

// Garantir que getItem permaneça disponível para futuras extensões/diagnósticos
void getItem;
