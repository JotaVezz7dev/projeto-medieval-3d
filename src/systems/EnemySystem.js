import * as THREE from 'three';
import { Enemy } from '../entities/Enemy.js';
import { WATER_LEVEL } from '../world/BiomeSystem.js';
import { getItem } from './ItemDatabase.js';

const MAX_ACTIVE_ENEMIES = 6;
const MAX_DAY_SLIMES = 4;
const SPAWN_INTERVAL = 5.5;
const MIN_SPAWN_DIST = 18.0;
const MAX_SPAWN_DIST = 48.0;
const DESPAWN_DIST = 65.0;
const ORIGIN_SAFE_RADIUS = 22.0;
const CAMPFIRE_SAFE_RADIUS = 14.0;
const PLAYER_ATTACK_RANGE = 3.2;

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export class EnemySystem {
  constructor(scene, worldGenerator, collisionSystem, inventorySystem, options = {}) {
    this.scene = scene;
    this.worldGenerator = worldGenerator;
    this.collisionSystem = collisionSystem;
    this.inventory = inventorySystem;

    this.onNotify = options.onNotify || (() => {});
    this.onDamagePlayer = options.onDamagePlayer || (() => {});
    this.onSpawnParticles = options.onSpawnParticles || (() => {});

    this.enemies = [];
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.autoSpawnEnabled = true;
    this.debugVisible = false;

    this.activeHitEnemy = null;
    this._hpBarTimer = 0;
    this._spawnTimer = 3.5;

    this._tmpNormal = new THREE.Vector3();
    this._camForward = new THREE.Vector3();
    this._playerForward = new THREE.Vector3();
  }

  setAutoSpawnEnabled(enabled) {
    this.autoSpawnEnabled = Boolean(enabled);
  }

  setDebugVisible(visible) {
    this.debugVisible = Boolean(visible);
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].setDebugVisible(this.debugVisible);
    }
  }

  getEnemyCount() {
    return this.enemies.length;
  }

  _isNightTime(timeOfDay) {
    return timeOfDay >= 19.5 || timeOfDay < 5.5;
  }

  _isDayBurnTime(timeOfDay) {
    return timeOfDay >= 5.75 && timeOfDay < 19.25;
  }

  _findValidSpawnPoint(playerPos, campfirePositions) {
    for (let attempt = 0; attempt < 18; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = MIN_SPAWN_DIST + Math.random() * (MAX_SPAWN_DIST - MIN_SPAWN_DIST);
      const x = playerPos.x + Math.cos(angle) * dist;
      const z = playerPos.z + Math.sin(angle) * dist;

      // Mantém área central do spawn segura
      if (x * x + z * z < ORIGIN_SAFE_RADIUS * ORIGIN_SAFE_RADIUS) continue;

      // Evita fogueiras acesas
      let tooCloseToFire = false;
      for (let i = 0; i < campfirePositions.length; i++) {
        const cf = campfirePositions[i];
        const dx = x - cf.x;
        const dz = z - cf.z;
        if (dx * dx + dz * dz < CAMPFIRE_SAFE_RADIUS * CAMPFIRE_SAFE_RADIUS) {
          tooCloseToFire = true;
          break;
        }
      }
      if (tooCloseToFire) continue;

      const y = this.worldGenerator.getTerrainHeight(x, z);
      if (y < WATER_LEVEL + 0.5) continue;

      this.worldGenerator.getTerrainNormal(x, z, this._tmpNormal);
      if (this._tmpNormal.y < 0.72) continue;

      return new THREE.Vector3(x, y, z);
    }
    return null;
  }

  _spawnEnemy(type, position) {
    const enemy = new Enemy(type, position, Math.random() * 10);
    enemy.setDebugVisible(this.debugVisible);
    this.group.add(enemy.mesh);
    this.enemies.push(enemy);
    return enemy;
  }

  spawnEnemyNearPlayer(type, player, camera) {
    camera.getForwardVector(this._camForward);
    const dist = 9.5;
    const x = player.position.x + this._camForward.x * dist + (Math.random() - 0.5) * 2.5;
    const z = player.position.z + this._camForward.z * dist + (Math.random() - 0.5) * 2.5;
    const y = Math.max(
      this.worldGenerator.getTerrainHeight(x, z),
      WATER_LEVEL + 0.1
    );
    const enemy = this._spawnEnemy(type, new THREE.Vector3(x, y, z));
    this.onSpawnParticles(x, y + 0.8, z, type === 'shadow' ? 'shadow' : 'slime', 10, 3.0);
    this.onNotify(`${enemy.name} surgiu!`, { tone: 'warn' });
    return enemy;
  }

  _grantDrops(enemy) {
    const grant = (itemId, amount) => {
      const def = getItem(itemId);
      if (!def || amount <= 0) return;
      const res = this.inventory.addItem(itemId, amount);
      if (res.added > 0) {
        this.onNotify(`+${res.added} ${def.name}`, {
          icon: def.icon,
          tone: 'gather',
        });
      }
    };

    if (enemy.type === 'slime') {
      if (Math.random() < 0.65) {
        grant('fiber', randomInt(1, 2));
      } else {
        grant('berry', 1);
      }
    } else {
      grant('essence', randomInt(1, 2));
      grant('stone', 1);
    }
  }

  tryPlayerAttack(player, camera, damage) {
    if (this.enemies.length === 0) return false;

    camera.getForwardVector(this._camForward);
    this._playerForward.set(Math.sin(player.facingAngle), 0, Math.cos(player.facingAngle));
    const aimX = this._camForward.x * 0.65 + this._playerForward.x * 0.35;
    const aimZ = this._camForward.z * 0.65 + this._playerForward.z * 0.35;
    const aimLen = Math.hypot(aimX, aimZ) || 1;
    const nxAim = aimX / aimLen;
    const nzAim = aimZ / aimLen;

    let bestEnemy = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.isDead || enemy.shouldRemove) continue;

      const dx = enemy.position.x - player.position.x;
      const dz = enemy.position.z - player.position.z;
      const dy = Math.abs(enemy.position.y - player.position.y);
      if (dy > 2.4) continue;

      const dist = Math.hypot(dx, dz);
      const maxRange = PLAYER_ATTACK_RANGE + enemy.radius;
      if (dist > maxRange) continue;

      const invDist = dist > 1e-4 ? 1 / dist : 0;
      const dot = dist > 0.25 ? (dx * nxAim + dz * nzAim) * invDist : 1.0;
      if (dist > 1.5 && dot < 0.12) continue;

      const score = dist - dot * 1.4;
      if (score < bestScore) {
        bestScore = score;
        bestEnemy = enemy;
      }
    }

    if (!bestEnemy) return false;

    const dx = bestEnemy.position.x - player.position.x;
    const dz = bestEnemy.position.z - player.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;

    const killed = bestEnemy.takeDamage(damage, dirX, dirZ);
    const palette = bestEnemy.type === 'shadow' ? 'shadow' : 'slime';
    this.onSpawnParticles(
      bestEnemy.position.x,
      bestEnemy.position.y + bestEnemy.height * 0.55,
      bestEnemy.position.z,
      palette,
      killed ? 18 : 9,
      killed ? 4.4 : 3.2
    );

    if (killed) {
      this._grantDrops(bestEnemy);
      this.onNotify(`${bestEnemy.name} derrotado!`, { tone: 'craft' });
      if (this.activeHitEnemy === bestEnemy) {
        this.activeHitEnemy = null;
        this._hpBarTimer = 0;
      }
    } else {
      this.activeHitEnemy = bestEnemy;
      this._hpBarTimer = 3.0;
    }

    return true;
  }

  update(delta, player, colliders, campfirePositions, dayNightCycle, isGameplayActive) {
    if (this._hpBarTimer > 0) {
      this._hpBarTimer = Math.max(0, this._hpBarTimer - delta);
      if (this._hpBarTimer <= 0 || this.activeHitEnemy?.isDead) {
        this.activeHitEnemy = null;
      }
    }

    const timeOfDay = dayNightCycle ? dayNightCycle.timeOfDay : 9.0;
    const isNight = this._isNightTime(timeOfDay);
    const isDaytime = this._isDayBurnTime(timeOfDay);

    // Spawn automático controlado
    if (this.autoSpawnEnabled && isGameplayActive && this.enemies.length < MAX_ACTIVE_ENEMIES) {
      this._spawnTimer -= delta;
      if (this._spawnTimer <= 0) {
        this._spawnTimer = SPAWN_INTERVAL;
        const maxAllowed = isNight ? MAX_ACTIVE_ENEMIES : MAX_DAY_SLIMES;
        if (this.enemies.length < maxAllowed) {
          const pos = this._findValidSpawnPoint(player.position, campfirePositions);
          if (pos) {
            const type = isNight ? (Math.random() < 0.7 ? 'shadow' : 'slime') : 'slime';
            this._spawnEnemy(type, pos);
          }
        }
      }
    }

    // Atualiza e recicla inimigos distantes/mortos
    const updateCtx = {
      player,
      colliders,
      collisionSystem: this.collisionSystem,
      worldGenerator: this.worldGenerator,
      campfirePositions,
      isDaytime,
      onAttackPlayer: (dmg, dirX, dirZ, sourceName) => {
        if (!isGameplayActive) return;
        this.onDamagePlayer(dmg, dirX, dirZ, sourceName);
      },
      onSpawnParticles: this.onSpawnParticles,
    };

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      const dx = enemy.position.x - player.position.x;
      const dz = enemy.position.z - player.position.z;
      if (dx * dx + dz * dz > DESPAWN_DIST * DESPAWN_DIST) {
        enemy.shouldRemove = true;
      }

      if (!enemy.shouldRemove && isGameplayActive) {
        enemy.update(delta, updateCtx);
      }

      if (enemy.shouldRemove) {
        this.group.remove(enemy.mesh);
        enemy.dispose();
        if (this.activeHitEnemy === enemy) {
          this.activeHitEnemy = null;
          this._hpBarTimer = 0;
        }
        this.enemies.splice(i, 1);
      }
    }
  }

  getTargetHpInfo() {
    const e = this.activeHitEnemy;
    if (!e || e.isDead || e.shouldRemove || this._hpBarTimer <= 0) return null;
    return {
      kind: 'enemy',
      name: e.name,
      hp: Math.max(0, Math.ceil(e.hp)),
      maxHp: e.maxHp,
    };
  }

  clearNearPoint(x, z, radius = 14) {
    const rSq = radius * radius;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dx = e.position.x - x;
      const dz = e.position.z - z;
      if (dx * dx + dz * dz <= rSq) {
        this.group.remove(e.mesh);
        e.dispose();
        if (this.activeHitEnemy === e) {
          this.activeHitEnemy = null;
          this._hpBarTimer = 0;
        }
        this.enemies.splice(i, 1);
      }
    }
  }

  clearAll() {
    for (let i = 0; i < this.enemies.length; i++) {
      this.group.remove(this.enemies[i].mesh);
      this.enemies[i].dispose();
    }
    this.enemies.length = 0;
    this.activeHitEnemy = null;
    this._hpBarTimer = 0;
  }
}
