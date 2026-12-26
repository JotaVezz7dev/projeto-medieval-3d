import * as THREE from 'three';
import { getItem } from './ItemDatabase.js';

const PICKUP_RANGE = 3.2;
const HARVEST_RANGE = 3.6;
const BASE_DAMAGE = 12;
const ATTACK_COOLDOWN = 0.45;
const MAX_PARTICLES = 96;
const MAX_DEBUG_MARKERS = 80;

const RESOURCE_LABELS = {
  stick: { action: 'Coletar Graveto', name: 'Graveto' },
  pebble: { action: 'Coletar Pedrinha', name: 'Pedrinha' },
  bush: { action: 'Colher Arbusto', name: 'Arbusto' },
  tree: { action: 'Cortar Árvore', name: 'Árvore' },
  rock: { action: 'Minerar Rocha', name: 'Rocha' },
};

const DEBUG_MARKER_COLORS = {
  stick: new THREE.Color(0xd99b43),
  pebble: new THREE.Color(0xc5d0d9),
  bush: new THREE.Color(0x66db58),
  tree: new THREE.Color(0x4cb050),
  rock: new THREE.Color(0x88b8e6),
  focused: new THREE.Color(0xffe159),
};

const PARTICLE_COLORS = {
  wood: [new THREE.Color(0x8c5a30), new THREE.Color(0xb8844c), new THREE.Color(0x5e3a1e)],
  leaf: [new THREE.Color(0x58a642), new THREE.Color(0x7cc454), new THREE.Color(0xd64558)],
  stone: [new THREE.Color(0x8e959b), new THREE.Color(0xb2b8bd), new THREE.Color(0x697075)],
  slime: [new THREE.Color(0x4de067), new THREE.Color(0x2fa848), new THREE.Color(0xb6ff8a)],
  shadow: [new THREE.Color(0x261a3b), new THREE.Color(0x9b38ff), new THREE.Color(0xd64dff)],
  build: [new THREE.Color(0xb8844c), new THREE.Color(0xd4a468), new THREE.Color(0x7c5029)],
};

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export class ResourceSystem {
  constructor(scene, chunkManager, inventorySystem, options = {}) {
    this.scene = scene;
    this.chunkManager = chunkManager;
    this.inventory = inventorySystem;
    this.onNotify = options.onNotify || (() => {});
    this.onHarvested = options.onHarvested || (() => {});

    this.instantHarvest = false;
    this.showDebugMarkers = false;

    this.focusedInteractable = null;
    this.focusedHarvestable = null;
    this.activeHitTarget = null;
    this._hpBarTimer = 0;
    this._attackCooldown = 0;
    this._activeShakes = [];

    this._camForward = new THREE.Vector3();
    this._playerForward = new THREE.Vector3();
    this._dummy = new THREE.Object3D();
    this._zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

    this._initParticlePool();
    this._initDebugVisuals();
  }

  _initParticlePool() {
    const geo = new THREE.DodecahedronGeometry(0.075, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.04,
      flatShading: true,
    });
    this._particleMesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this._particleMesh.frustumCulled = false;
    this._particleMesh.castShadow = false;
    this._particleMesh.receiveShadow = false;
    this._particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this._particles = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this._particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        vrx: 0,
        vry: 0,
        life: 0,
        maxLife: 0.6,
        baseScale: 1,
      });
      this._particleMesh.setMatrixAt(i, this._zeroMatrix);
      this._particleMesh.setColorAt(i, PARTICLE_COLORS.wood[0]);
    }
    this._particleMesh.instanceMatrix.needsUpdate = true;
    this._particleCursor = 0;
    this.scene.add(this._particleMesh);
  }

  _initDebugVisuals() {
    this._debugGroup = new THREE.Group();
    this._debugGroup.visible = false;
    this.scene.add(this._debugGroup);

    const pickupRingGeo = new THREE.RingGeometry(PICKUP_RANGE - 0.06, PICKUP_RANGE, 48);
    pickupRingGeo.rotateX(-Math.PI / 2);
    const pickupRingMat = new THREE.MeshBasicMaterial({
      color: 0x5be3f5,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._pickupRing = new THREE.Mesh(pickupRingGeo, pickupRingMat);
    this._debugGroup.add(this._pickupRing);

    const hitRingGeo = new THREE.RingGeometry(HARVEST_RANGE - 0.06, HARVEST_RANGE, 48);
    hitRingGeo.rotateX(-Math.PI / 2);
    const hitRingMat = new THREE.MeshBasicMaterial({
      color: 0xffa43b,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._hitRing = new THREE.Mesh(hitRingGeo, hitRingMat);
    this._debugGroup.add(this._hitRing);

    const markerGeo = new THREE.OctahedronGeometry(0.18, 0);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this._markerMesh = new THREE.InstancedMesh(markerGeo, markerMat, MAX_DEBUG_MARKERS);
    this._markerMesh.frustumCulled = false;
    this._markerMesh.renderOrder = 25;
    this._markerMesh.count = 0;
    this._debugGroup.add(this._markerMesh);
  }

  setInstantHarvest(enabled) {
    this.instantHarvest = Boolean(enabled);
  }

  setDebugMarkersVisible(visible) {
    this.showDebugMarkers = Boolean(visible);
    this._debugGroup.visible = this.showDebugMarkers;
    if (!this.showDebugMarkers) {
      this._markerMesh.count = 0;
    }
  }

  resetTransientState() {
    this.focusedInteractable = null;
    this.focusedHarvestable = null;
    this.activeHitTarget = null;
    this._hpBarTimer = 0;
    this._attackCooldown = 0;
    this._activeShakes.length = 0;
  }

  spawnBurst(x, y, z, paletteKeyOrArray, count = 8, speed = 3.2) {
    const palette = Array.isArray(paletteKeyOrArray)
      ? paletteKeyOrArray
      : PARTICLE_COLORS[paletteKeyOrArray] || PARTICLE_COLORS.wood;
    this._spawnBurst(x, y, z, palette, count, speed);
  }

  _spawnBurst(x, y, z, palette, count = 8, speed = 3.2) {
    for (let i = 0; i < count; i++) {
      const idx = this._particleCursor;
      this._particleCursor = (this._particleCursor + 1) % MAX_PARTICLES;
      const p = this._particles[idx];

      const angle = Math.random() * Math.PI * 2;
      const horiz = (0.4 + Math.random() * 0.9) * speed;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.25;
      p.y = y + (Math.random() - 0.3) * 0.3;
      p.z = z + (Math.random() - 0.5) * 0.25;
      p.vx = Math.cos(angle) * horiz;
      p.vy = 2.4 + Math.random() * 2.8;
      p.vz = Math.sin(angle) * horiz;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * 12;
      p.vry = (Math.random() - 0.5) * 12;
      p.life = 0;
      p.maxLife = 0.42 + Math.random() * 0.34;
      p.baseScale = 0.7 + Math.random() * 0.85;

      const color = palette[Math.floor(Math.random() * palette.length)];
      this._particleMesh.setColorAt(idx, color);
    }

    if (this._particleMesh.instanceColor) {
      this._particleMesh.instanceColor.needsUpdate = true;
    }
  }

  _triggerShake(resource, impactDirX, impactDirZ) {
    for (let i = 0; i < this._activeShakes.length; i++) {
      const s = this._activeShakes[i];
      if (s.resource === resource) {
        s.timer = 0;
        s.dirX = impactDirX;
        s.dirZ = impactDirZ;
        return;
      }
    }
    this._activeShakes.push({
      resource,
      timer: 0,
      duration: 0.24,
      dirX: impactDirX,
      dirZ: impactDirZ,
    });
  }

  _removeShake(resource) {
    for (let i = this._activeShakes.length - 1; i >= 0; i--) {
      if (this._activeShakes[i].resource === resource) {
        this._activeShakes.splice(i, 1);
      }
    }
  }

  _grantLoot(itemId, amount) {
    const def = getItem(itemId);
    if (!def || amount <= 0) return;
    const res = this.inventory.addItem(itemId, amount);
    if (res.added > 0) {
      this.onNotify(`+${res.added} ${def.name}`, {
        icon: def.icon,
        tone: 'gather',
      });
    } else if (res.remainder > 0) {
      this.onNotify('Inventário cheio!', { tone: 'warn' });
    }
  }

  _computeDamage(resourceType) {
    const equipped = this.inventory.getSelectedItem();
    const mult = equipped?.def?.damageMultipliers?.[resourceType] ?? 1.0;
    return Math.round(BASE_DAMAGE * mult);
  }

  _findTargets(player, camera) {
    const resources = this.chunkManager.getNearbyResources(
      player.position.x,
      player.position.z
    );

    camera.getForwardVector(this._camForward);
    this._playerForward.set(
      Math.sin(player.facingAngle),
      0,
      Math.cos(player.facingAngle)
    );

    // Combina levemente direção da câmera e do personagem para mira intuitiva em 3ª pessoa
    const aimX = this._camForward.x * 0.65 + this._playerForward.x * 0.35;
    const aimZ = this._camForward.z * 0.65 + this._playerForward.z * 0.35;
    const aimLen = Math.hypot(aimX, aimZ) || 1;
    const nxAim = aimX / aimLen;
    const nzAim = aimZ / aimLen;

    let bestInteract = null;
    let bestInteractScore = Infinity;

    let bestHarvest = null;
    let bestHarvestScore = Infinity;

    for (let i = 0; i < resources.length; i++) {
      const res = resources[i];
      if (res.harvested) continue;

      const dx = res.x - player.position.x;
      const dz = res.z - player.position.z;
      const dist = Math.hypot(dx, dz);

      const isInteractable =
        res.type === 'stick' || res.type === 'pebble' || res.type === 'bush';
      const maxRange = isInteractable ? PICKUP_RANGE : HARVEST_RANGE + res.radius * 0.5;
      if (dist > maxRange) continue;

      const invDist = dist > 1e-4 ? 1 / dist : 0;
      const dirDot = dist > 0.25 ? (dx * nxAim + dz * nzAim) * invDist : 1.0;

      const minDot = isInteractable ? 0.15 : 0.22;
      if (dist > (isInteractable ? 1.35 : 1.55) && dirDot < minDot) continue;

      const score = dist - dirDot * 1.45;
      if (isInteractable) {
        if (score < bestInteractScore) {
          bestInteractScore = score;
          bestInteract = res;
        }
      } else if (res.type === 'tree' || res.type === 'rock') {
        if (score < bestHarvestScore) {
          bestHarvestScore = score;
          bestHarvest = res;
        }
      }
    }

    this.focusedInteractable = bestInteract;
    this.focusedHarvestable = bestHarvest;
    return resources;
  }

  _updateDebugMarkers(player, resources) {
    if (!this.showDebugMarkers) return;

    const ringY = player.position.y + 0.16;
    this._pickupRing.position.set(player.position.x, ringY, player.position.z);
    this._hitRing.position.set(player.position.x, ringY + 0.02, player.position.z);

    let count = 0;
    const maxDistSq = 18 * 18;
    const t = performance.now() * 0.003;

    for (let i = 0; i < resources.length && count < MAX_DEBUG_MARKERS; i++) {
      const res = resources[i];
      if (res.harvested) continue;

      const dx = res.x - player.position.x;
      const dz = res.z - player.position.z;
      if (dx * dx + dz * dz > maxDistSq) continue;

      const isFocused =
        res === this.focusedInteractable || res === this.focusedHarvestable;
      const floatY =
        res.type === 'tree'
          ? res.y + 2.1
          : res.type === 'rock'
          ? res.y + 1.25
          : res.y + 0.65;

      this._dummy.position.set(
        res.x,
        floatY + Math.sin(t + i) * 0.08,
        res.z
      );
      this._dummy.rotation.set(0, t + i * 0.5, 0);
      const s = isFocused ? 1.45 : 0.85;
      this._dummy.scale.set(s, s * 1.25, s);
      this._dummy.updateMatrix();
      this._markerMesh.setMatrixAt(count, this._dummy.matrix);

      const col = isFocused
        ? DEBUG_MARKER_COLORS.focused
        : DEBUG_MARKER_COLORS[res.type] || DEBUG_MARKER_COLORS.stick;
      this._markerMesh.setColorAt(count, col);
      count++;
    }

    this._markerMesh.count = count;
    this._markerMesh.instanceMatrix.needsUpdate = true;
    if (this._markerMesh.instanceColor) {
      this._markerMesh.instanceColor.needsUpdate = true;
    }
  }

  _updateParticles(delta) {
    let anyDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this._particles[i];
      if (!p.active) continue;

      anyDirty = true;
      p.life += delta;
      if (p.life >= p.maxLife) {
        p.active = false;
        this._particleMesh.setMatrixAt(i, this._zeroMatrix);
        continue;
      }

      p.vy -= 12.5 * delta;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += p.vz * delta;
      p.rx += p.vrx * delta;
      p.ry += p.vry * delta;

      const t = p.life / p.maxLife;
      const scale = p.baseScale * Math.max(0.01, 1 - t * t);

      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.rotation.set(p.rx, p.ry, 0);
      this._dummy.scale.set(scale, scale, scale);
      this._dummy.updateMatrix();
      this._particleMesh.setMatrixAt(i, this._dummy.matrix);
    }

    if (anyDirty) {
      this._particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _updateShakes(delta) {
    for (let i = this._activeShakes.length - 1; i >= 0; i--) {
      const s = this._activeShakes[i];
      if (s.resource.harvested) {
        this._activeShakes.splice(i, 1);
        continue;
      }

      s.timer += delta;
      if (s.timer >= s.duration) {
        this.chunkManager.applyResourceShake(s.resource, 0, 0, 0, 0);
        this._activeShakes.splice(i, 1);
        continue;
      }

      const norm = s.timer / s.duration;
      const damp = (1 - norm) * (1 - norm);
      const wave = Math.sin(norm * Math.PI * 5.0) * damp;

      if (s.resource.type === 'tree') {
        this.chunkManager.applyResourceShake(
          s.resource,
          s.dirX * wave * 0.05,
          s.dirZ * wave * 0.05,
          s.dirZ * wave * 0.065,
          -s.dirX * wave * 0.065
        );
      } else {
        this.chunkManager.applyResourceShake(
          s.resource,
          s.dirX * wave * 0.09,
          s.dirZ * wave * 0.09,
          0,
          0
        );
      }
    }
  }

  _collectInteractable(target) {
    if (!target || target.harvested) return;
    if (!this.chunkManager.removeResource(target)) return;

    if (target.type === 'stick') {
      this._spawnBurst(target.x, target.y + 0.1, target.z, PARTICLE_COLORS.wood, 6, 2.2);
      this._grantLoot('stick', randomInt(1, 2));
    } else if (target.type === 'pebble') {
      this._spawnBurst(target.x, target.y + 0.1, target.z, PARTICLE_COLORS.stone, 6, 2.2);
      this._grantLoot('stone', randomInt(1, 2));
    } else if (target.type === 'bush') {
      this._spawnBurst(target.x, target.y + 0.35, target.z, PARTICLE_COLORS.leaf, 10, 2.8);
      this._grantLoot('fiber', 2);
      this._grantLoot('berry', randomInt(1, 2));
    }

    this.onHarvested(target);
  }

  _hitHarvestable(target, player) {
    if (!target || target.harvested) return;

    const dmg = this.instantHarvest ? target.hp : this._computeDamage(target.type);
    target.hp = Math.max(0, target.hp - dmg);

    const dx = target.x - player.position.x;
    const dz = target.z - player.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;

    const hitY = target.type === 'tree' ? player.position.y + 1.2 : target.y + 0.55;
    const palette = target.type === 'tree' ? PARTICLE_COLORS.wood : PARTICLE_COLORS.stone;
    this._spawnBurst(target.x - dirX * target.radius * 0.5, hitY, target.z - dirZ * target.radius * 0.5, palette, 8, 3.0);

    this.activeHitTarget = target;
    this._hpBarTimer = 2.6;

    if (target.hp <= 0) {
      this._removeShake(target);
      this.chunkManager.removeResource(target);
      this._spawnBurst(target.x, hitY + 0.25, target.z, palette, 16, 4.2);

      if (target.type === 'tree') {
        this._grantLoot('wood', randomInt(3, 4));
        this._grantLoot('stick', randomInt(1, 2));
      } else if (target.type === 'rock') {
        this._grantLoot('stone', randomInt(3, 4));
      }

      this.activeHitTarget = null;
      this._hpBarTimer = 0;
      this.onHarvested(target);
    } else {
      this._triggerShake(target, dirX, dirZ);
    }
  }

  tryHitFocused(player) {
    if (!this.focusedHarvestable || this.focusedHarvestable.harvested) {
      return false;
    }
    this._hitHarvestable(this.focusedHarvestable, player);
    return true;
  }

  update(delta, player, camera, input, isGameplayActive, { handlePrimary = true } = {}) {
    this._updateParticles(delta);
    this._updateShakes(delta);

    this._attackCooldown = Math.max(0, this._attackCooldown - delta);
    if (this._hpBarTimer > 0) {
      this._hpBarTimer = Math.max(0, this._hpBarTimer - delta);
      if (this._hpBarTimer <= 0 || this.activeHitTarget?.harvested) {
        this.activeHitTarget = null;
      }
    }

    const resources = this._findTargets(player, camera);
    this._updateDebugMarkers(player, resources);

    if (!isGameplayActive) {
      input.consumeInteractPress();
      if (handlePrimary) {
        input.consumePrimaryAction();
      }
      return;
    }

    if (input.consumeInteractPress() && this.focusedInteractable) {
      this._collectInteractable(this.focusedInteractable);
      this._findTargets(player, camera);
    }

    if (handlePrimary) {
      const wantsPrimary = input.consumePrimaryAction() || input.isPrimaryHeld();
      if (wantsPrimary && this._attackCooldown <= 0) {
        this._attackCooldown = ATTACK_COOLDOWN;
        player.triggerSwing();
        if (this.focusedHarvestable) {
          this._hitHarvestable(this.focusedHarvestable, player);
          this._findTargets(player, camera);
        }
      }
    }
  }

  getInteractPrompt() {
    if (this.focusedInteractable) {
      const label = RESOURCE_LABELS[this.focusedInteractable.type];
      if (label) {
        return { key: 'E', text: label.action };
      }
    }
    if (this.focusedHarvestable) {
      const label = RESOURCE_LABELS[this.focusedHarvestable.type];
      if (label) {
        return { key: 'Clique Esq.', text: label.action };
      }
    }
    return null;
  }

  getTargetHpInfo() {
    const t = this.activeHitTarget;
    if (!t || t.harvested || this._hpBarTimer <= 0) return null;
    const label = RESOURCE_LABELS[t.type];
    return {
      name: label ? label.name : 'Recurso',
      hp: Math.max(0, Math.ceil(t.hp)),
      maxHp: t.maxHp,
    };
  }
}
