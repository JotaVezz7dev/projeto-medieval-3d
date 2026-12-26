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
import { BuildingSystem } from './systems/BuildingSystem.js';
import { SurvivalSystem } from './systems/SurvivalSystem.js';
import { EnemySystem } from './systems/EnemySystem.js';
import { SaveSystem } from './systems/SaveSystem.js';

const container = document.getElementById('game-container');

const engine = new Engine(container);
const input = new InputManager(engine.domElement);

const worldGenerator = new WorldGenerator(202505);
const dayNightCycle = new DayNightCycle(engine);
const collisionSystem = new CollisionSystem(worldGenerator);

// Sistemas das Fases 3 e 4A
const inventorySystem = new InventorySystem();
const craftingSystem = new CraftingSystem(inventorySystem);
const harvestedIds = new Set();

let player = null;
let buildingSystem = null;
let survivalSystem = null;
let enemySystem = null;
let debugPanel = null;

const saveSystem = new SaveSystem({
  debounceMs: 1000,
  getState: () => {
    const survivalState = survivalSystem ? survivalSystem.serialize() : { health: 100, hunger: 100, respawnPoint: null };
    return {
      inventory: inventorySystem.serialize(),
      harvestedIds: Array.from(harvestedIds),
      structures: buildingSystem ? buildingSystem.serialize() : [],
      health: survivalState.health,
      hunger: survivalState.hunger,
      respawnPoint: survivalState.respawnPoint,
      player: {
        x: player ? player.position.x : 0,
        z: player ? player.position.z : 8,
      },
      timeOfDay: dayNightCycle.timeOfDay,
    };
  },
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
let playerAttackCooldown = 0;

const closeInventoryAndResume = (relock = true) => {
  if (!hud.isInventoryOpen) return;
  const shouldRelock = relock && hud.hasPlayedOnce && !survivalSystem.isDead;
  hud.setInventoryOpen(false, shouldRelock);
  input.setUiBlocked((debugPanel?.isOpen ?? false) || survivalSystem.isDead);
  if (shouldRelock) {
    input.requestPointerLock();
  }
};

const closeDebuggerAndResume = (relock = true) => {
  if (!debugPanel || !debugPanel.isOpen) return;
  const shouldRelock = relock && hud.hasPlayedOnce && !survivalSystem.isDead;
  hud.setDebuggerOpen(false, shouldRelock);
  debugPanel.close();
  input.setUiBlocked(hud.isInventoryOpen || survivalSystem.isDead);
  if (shouldRelock) {
    input.requestPointerLock();
  }
};

const respawnPlayer = () => {
  if (!survivalSystem.isDead) return;
  const target = survivalSystem.respawn(player, worldGenerator, collisionSystem);
  enemySystem.clearNearPoint(target.x, target.z, 14);
  thirdPersonCamera.snapToTarget(player.position, getGroundHeight);
  hud.setDeathOpen(false);
  input.setUiBlocked(false);
  hud.updateVitals(
    survivalSystem.health,
    survivalSystem.maxHealth,
    survivalSystem.hunger,
    survivalSystem.maxHunger,
    survivalSystem.godMode
  );
  hud.updateDamageFlash(0);
  hud.showToast(
    survivalSystem.respawnPoint
      ? 'Você renasceu próximo à sua fogueira'
      : 'Você renasceu no marco inicial',
    { tone: 'craft' }
  );
  saveSystem.scheduleSave();
  input.requestPointerLock();
};

const resetFullSave = () => {
  saveSystem.setSuppressed(true);
  saveSystem.clearSave();

  harvestedIds.clear();
  inventorySystem.clear();
  resourceSystem.resetTransientState();
  buildingSystem.clearAll();
  enemySystem.clearAll();
  survivalSystem.reset();
  hud.setDeathOpen(false);
  input.setUiBlocked(hud.isInventoryOpen || (debugPanel?.isOpen ?? false));

  const defaultSpawn = worldGenerator.getSpawnPosition(new THREE.Vector3());
  player.position.copy(defaultSpawn);
  player.velocity.set(0, 0, 0);
  player.facingAngle = Math.PI;
  player.stamina = player.maxStamina;
  player.isExhausted = false;
  player.isSprinting = false;
  player.onStructure = false;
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
  hud.updateVitals(
    survivalSystem.health,
    survivalSystem.maxHealth,
    survivalSystem.hunger,
    survivalSystem.maxHunger,
    survivalSystem.godMode
  );
  hud.updateDamageFlash(0);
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
    if (!survivalSystem.isDead) {
      input.requestPointerLock();
    }
  },
  {
    onRequestCloseInventory: () => closeInventoryAndResume(true),
    onResetSaveRequested: resetFullSave,
    onRespawnRequested: respawnPlayer,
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

buildingSystem = new BuildingSystem(engine.scene, worldGenerator, inventorySystem, {
  onNotify: (text, opts) => hud.showToast(text, opts),
  onStructureChanged: () => saveSystem.scheduleSave(),
  onCampfirePlaced: (pos) => {
    survivalSystem.setRespawnPoint(pos);
    saveSystem.scheduleSave();
  },
  onSpawnParticles: (x, y, z, palette, count, speed) => {
    resourceSystem.spawnBurst(x, y, z, palette, count, speed);
  },
});

survivalSystem = new SurvivalSystem({
  onNotify: (text, opts) => hud.showToast(text, opts),
  onStateChanged: () => saveSystem.scheduleSave(),
  onDeath: (cause) => {
    if (hud.isInventoryOpen) hud.setInventoryOpen(false, false);
    if (debugPanel?.isOpen) {
      debugPanel.close();
      hud.setDebuggerOpen(false, false);
    }
    input.setUiBlocked(true);
    input.exitPointerLock();
    hud.setDeathOpen(true, cause, Boolean(survivalSystem.respawnPoint));
  },
});

enemySystem = new EnemySystem(
  engine.scene,
  worldGenerator,
  collisionSystem,
  inventorySystem,
  {
    onNotify: (text, opts) => hud.showToast(text, opts),
    onDamagePlayer: (dmg, dirX, dirZ, sourceName) => {
      if (survivalSystem.godMode || survivalSystem.isDead) return;
      survivalSystem.applyDamage(dmg, sourceName);
      player.velocity.x += dirX * 7.5;
      player.velocity.z += dirZ * 7.5;
      if (player.isGrounded) {
        player.velocity.y = 3.8;
        player.isGrounded = false;
      }
    },
    onSpawnParticles: (x, y, z, palette, count, speed) => {
      resourceSystem.spawnBurst(x, y, z, palette, count, speed);
    },
  }
);

// Restaura construções, vida, fome e ponto de respawn (100% compatível com saves da Fase 3)
if (savedState) {
  if (Array.isArray(savedState.structures) && savedState.structures.length > 0) {
    buildingSystem.deserialize(savedState.structures);
  }
  survivalSystem.deserialize({
    health: savedState.health,
    hunger: savedState.hunger,
    respawnPoint: savedState.respawnPoint,
  });
}

debugPanel = new DebugPanel(grassSystem, {
  dayNightCycle,
  onRequestClose: () => closeDebuggerAndResume(true),
  getHarvestedCount: () => harvestedIds.size,
  getStructureCount: () => buildingSystem.getStructureCount(),
  getEnemyCount: () => enemySystem.getEnemyCount(),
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
    hud.showToast('Ferramentas e espada adicionadas', { tone: 'craft' });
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

  // Controles da Aba 3 — Construção & Combate
  onToggleGodMode: (enabled) => {
    survivalSystem.setGodMode(enabled);
    hud.showToast(enabled ? 'Modo Deus ativado' : 'Modo Deus desativado', {
      tone: enabled ? 'craft' : 'gather',
    });
  },
  onToggleInfiniteStamina: (enabled) => {
    player.infiniteStamina = Boolean(enabled);
    if (enabled) {
      player.stamina = player.maxStamina;
      player.isExhausted = false;
    }
  },
  onToggleFreeBuild: (enabled) => {
    buildingSystem.setFreeBuild(enabled);
  },
  onToggleDisableEnemySpawn: (disabled) => {
    enemySystem.setAutoSpawnEnabled(!disabled);
  },
  onToggleCombatDebug: (visible) => {
    buildingSystem.setDebugHitboxesVisible(visible);
    enemySystem.setDebugVisible(visible);
  },
  onGiveCombatBuildKit: () => {
    if (inventorySystem.countItem('stone_sword') === 0) {
      inventorySystem.addItem('stone_sword', 1, { preferHotbar: true });
    }
    inventorySystem.addItem('wood_floor', 10, { preferHotbar: true });
    inventorySystem.addItem('wood_wall', 10, { preferHotbar: true });
    inventorySystem.addItem('wood_ramp', 5, { preferHotbar: true });
    inventorySystem.addItem('campfire_kit', 2, { preferHotbar: true });
    inventorySystem.addItem('berry', 10, { preferHotbar: true });
    hud.showToast('Espada + Kit de Construção adicionados', { tone: 'craft' });
  },
  onSpawnSlime: () => {
    enemySystem.spawnEnemyNearPlayer('slime', player, thirdPersonCamera);
  },
  onSpawnShadow: () => {
    enemySystem.spawnEnemyNearPlayer('shadow', player, thirdPersonCamera);
  },
  onClearEnemies: () => {
    enemySystem.clearAll();
    hud.showToast('Inimigos removidos', { tone: 'warn' });
  },
  onClearStructures: () => {
    buildingSystem.clearAll();
    survivalSystem.setRespawnPoint(null);
    hud.showToast('Todas as construções removidas', { tone: 'warn' });
  },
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

// Render inicial da hotbar e barras vitais
hud.renderHotbar(inventorySystem);
hud.renderInventoryModal(inventorySystem, craftingSystem);
hud.updateVitals(
  survivalSystem.health,
  survivalSystem.maxHealth,
  survivalSystem.hunger,
  survivalSystem.maxHunger,
  survivalSystem.godMode
);

// Atalhos de Hotbar (1–6 e roda do mouse)
input.onHotbarSelect((index) => {
  inventorySystem.selectHotbar(index);
});

input.onHotbarCycle((dir) => {
  inventorySystem.cycleHotbar(dir);
});

// Atalho de Inventário + Crafting (R / Tab)
input.onToggleInventory(() => {
  if (survivalSystem.isDead) return;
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
  if (survivalSystem.isDead) return;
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

const getCombinedColliders = (x, z) => {
  const list = chunkManager.getNearbyColliders(x, z);
  buildingSystem.appendColliders(list, x, z, 32);
  return list;
};

const isPlayerNearCampfire = (campfires) => {
  for (let i = 0; i < campfires.length; i++) {
    const cf = campfires[i];
    const dx = player.position.x - cf.x;
    const dz = player.position.z - cf.z;
    const dy = Math.abs(player.position.y - cf.y);
    if (dx * dx + dz * dz <= 5.0 * 5.0 && dy < 3.0) {
      return true;
    }
  }
  return false;
};

// Iluminação e grama iniciais
dayNightCycle.update(0, player.position);
engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
grassSystem.update(
  0,
  player.position,
  dayNightCycle,
  engine,
  buildingSystem.getNearestCampfireLight(player.position, chunkManager.getCampfireLight()),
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
  if (!input.isLocked && !debugPanel.isOpen && !hud.isInventoryOpen && !survivalSystem.isDead) {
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
    if (!survivalSystem.isDead) {
      input.setUiBlocked(false);
    }
  }
  hud.setPointerLocked(isLocked);
});

let lastTimestamp = performance.now();
let vitalsSaveTimer = 0;

function gameLoop(now) {
  requestAnimationFrame(gameLoop);

  const rawDelta = (now - lastTimestamp) / 1000;
  lastTimestamp = now;

  // Limita delta em 0.05s para evitar atravessar colisores em quedas bruscas de FPS
  const delta = Math.min(Math.max(rawDelta, 0.0001), 0.05);

  hud.updateFPS(rawDelta);

  const isOverlayUiOpen = debugPanel.isOpen || hud.isInventoryOpen || survivalSystem.isDead;
  const isGameplayActive = input.isLocked && !isOverlayUiOpen;

  playerAttackCooldown = Math.max(0, playerAttackCooldown - delta);

  const combinedColliders = getCombinedColliders(player.position.x, player.position.z);
  const campfirePositions = buildingSystem.getCampfirePositions(true);

  if (isGameplayActive) {
    if (input.consumeAdvanceTimePress()) {
      dayNightCycle.advanceHours(2);
      saveSystem.scheduleSave();
    }

    player.update(delta, input, thirdPersonCamera, collisionSystem, combinedColliders);
    player.updateEquipment(delta, dayNightCycle.nightFactor);

    const mouseDelta = input.consumeMouseDelta();
    thirdPersonCamera.update(
      player.position,
      mouseDelta,
      combinedColliders,
      delta,
      getGroundHeight
    );

    // Atualiza sistema de construção (fantasma/snap/foco de desmontagem) e foco de recursos
    buildingSystem.update(delta, player, thirdPersonCamera, dayNightCycle, true);
    resourceSystem.update(delta, player, thirdPersonCamera, input, true, {
      handlePrimary: false,
    });

    // Atalho F: comer primeira comida disponível
    if (input.consumeQuickEatPress()) {
      survivalSystem.tryEatItem(inventorySystem, player, false);
    }

    // Atalho Q / Botão Direito: rotacionar peça fantasma
    if (input.consumeRotatePress() && buildingSystem.isBuildMode) {
      buildingSystem.rotatePreview();
    }

    // Atalho X: desmontar estrutura focada
    if (input.consumeDismantlePress()) {
      buildingSystem.tryDismantle();
    }

    // Prioridade do Clique Esquerdo: Construção > Comida > Combate (Inimigo) > Recurso
    const primaryPressed = input.consumePrimaryAction();
    const primaryHeld = input.isPrimaryHeld();
    const equipped = inventorySystem.getSelectedItem();

    if (buildingSystem.isBuildMode) {
      if (primaryPressed) {
        buildingSystem.tryPlace();
      }
    } else if (equipped?.def?.category === 'consumable') {
      if (primaryPressed) {
        survivalSystem.tryEatItem(inventorySystem, player, true);
      }
    } else if ((primaryPressed || primaryHeld) && playerAttackCooldown <= 0) {
      const isSword = equipped?.itemId === 'stone_sword';
      playerAttackCooldown = isSword ? 0.32 : 0.45;
      player.triggerSwing(isSword ? 'slash' : 'chop');
      const attackDamage = equipped?.def?.attackDamage ?? 10;

      const hitEnemy = enemySystem.tryPlayerAttack(player, thirdPersonCamera, attackDamage);
      if (!hitEnemy) {
        resourceSystem.tryHitFocused(player);
      }
    }

    // Atualiza IA dos inimigos e sobrevivência (vida, fome, queda, fogueira)
    enemySystem.update(
      delta,
      player,
      combinedColliders,
      campfirePositions,
      dayNightCycle,
      true
    );
    survivalSystem.update(delta, player, isPlayerNearCampfire(campfirePositions), true);

    dayNightCycle.update(delta, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
    grassSystem.update(
      delta,
      player.position,
      dayNightCycle,
      engine,
      buildingSystem.getNearestCampfireLight(player.position, chunkManager.getCampfireLight()),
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
    hud.updateVitals(
      survivalSystem.health,
      survivalSystem.maxHealth,
      survivalSystem.hunger,
      survivalSystem.maxHunger,
      survivalSystem.godMode
    );
    hud.updateDamageFlash(survivalSystem.damageFlash);
    hud.updateBuildModeHint(buildingSystem.isBuildMode);

    // Prompt contextual (prioridade: Coleta [E] > Desmontar [X] > Cortar/Minerar)
    const resourcePrompt = resourceSystem.getInteractPrompt();
    const dismantlePrompt = buildingSystem.getDismantlePrompt();
    const promptToShow =
      resourcePrompt?.key === 'E'
        ? resourcePrompt
        : dismantlePrompt
        ? dismantlePrompt
        : !buildingSystem.isBuildMode
        ? resourcePrompt
        : null;
    hud.updateInteractPrompt(promptToShow);

    // Barra de HP contextual (prioridade: Inimigo > Recurso)
    hud.updateTargetHp(enemySystem.getTargetHpInfo() || resourceSystem.getTargetHpInfo());

    // Salva posição/vitais periodicamente ao explorar
    vitalsSaveTimer += delta;
    const moveDistSq =
      (player.position.x - lastSavedX) ** 2 +
      (player.position.z - lastSavedZ) ** 2;
    if (moveDistSq > 9.0 || vitalsSaveTimer >= 12.0) {
      lastSavedX = player.position.x;
      lastSavedZ = player.position.z;
      vitalsSaveTimer = 0;
      saveSystem.scheduleSave();
    }
  } else if (isOverlayUiOpen) {
    // Mundo, ciclo dia/noite, tocha, fogueiras e vento continuam rodando ao vivo com menus abertos
    input.consumeMouseDelta();
    if (!survivalSystem.isDead && input.consumeAdvanceTimePress(true)) {
      dayNightCycle.advanceHours(2);
      saveSystem.scheduleSave();
    }

    if (!survivalSystem.isDead) {
      player.update(delta, input, thirdPersonCamera, collisionSystem, combinedColliders);
    }
    player.updateEquipment(delta, dayNightCycle.nightFactor);
    buildingSystem.update(delta, player, thirdPersonCamera, dayNightCycle, false);
    resourceSystem.update(delta, player, thirdPersonCamera, input, false, {
      handlePrimary: true,
    });
    enemySystem.update(
      delta,
      player,
      combinedColliders,
      campfirePositions,
      dayNightCycle,
      false
    );
    survivalSystem.update(delta, player, isPlayerNearCampfire(campfirePositions), false);

    dayNightCycle.update(delta, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
    grassSystem.update(
      delta,
      player.position,
      dayNightCycle,
      engine,
      buildingSystem.getNearestCampfireLight(player.position, chunkManager.getCampfireLight()),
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
    hud.updateVitals(
      survivalSystem.health,
      survivalSystem.maxHealth,
      survivalSystem.hunger,
      survivalSystem.maxHunger,
      survivalSystem.godMode
    );
    hud.updateDamageFlash(survivalSystem.damageFlash);
    hud.updateBuildModeHint(false);
    hud.updateInteractPrompt(null);
    hud.updateTargetHp(enemySystem.getTargetHpInfo() || resourceSystem.getTargetHpInfo());
  } else {
    input.consumeMouseDelta();
    input.consumeAdvanceTimePress(false);
    player.updateEquipment(delta, dayNightCycle.nightFactor);
    buildingSystem.update(delta, player, thirdPersonCamera, dayNightCycle, false);
    resourceSystem.update(delta, player, thirdPersonCamera, input, false, {
      handlePrimary: true,
    });
    enemySystem.update(
      delta,
      player,
      combinedColliders,
      campfirePositions,
      dayNightCycle,
      false
    );
    survivalSystem.update(delta, player, false, false);

    dayNightCycle.update(0, player.position);
    chunkManager.update(player.position.x, player.position.z, delta, dayNightCycle);
    engine.updateShadowTarget(player.position, dayNightCycle.activeLightDirection);
    grassSystem.update(
      delta,
      player.position,
      dayNightCycle,
      engine,
      buildingSystem.getNearestCampfireLight(player.position, chunkManager.getCampfireLight()),
      player.getTorchLightInfo()
    );
    hud.updateBuildModeHint(false);
    hud.updateInteractPrompt(null);
    hud.updateTargetHp(null);
    hud.updateDamageFlash(survivalSystem.damageFlash);
  }

  engine.render();
  debugPanel.updateStats(rawDelta, engine.renderer);
}

requestAnimationFrame(gameLoop);

// Garantir que getItem permaneça disponível para futuras extensões/diagnósticos
void getItem;
