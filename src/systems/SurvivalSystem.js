export class SurvivalSystem {
  constructor(options = {}) {
    this.maxHealth = 100;
    this.maxHunger = 100;
    this.health = this.maxHealth;
    this.hunger = this.maxHunger;

    this.isDead = false;
    this.deathCause = '';
    this.godMode = false;
    this.respawnPoint = null;
    this.damageFlash = 0;

    this.onNotify = options.onNotify || (() => {});
    this.onStateChanged = options.onStateChanged || (() => {});
    this.onDeath = options.onDeath || (() => {});

    this._wasGrounded = true;
    this._airPeakY = 0;
    this._maxFallSpeed = 0;
    this._eatCooldown = 0;
    this._starveFlashTimer = 0;
  }

  setGodMode(enabled) {
    this.godMode = Boolean(enabled);
    if (this.godMode) {
      this.health = this.maxHealth;
      this.hunger = this.maxHunger;
      this.damageFlash = 0;
      this.isDead = false;
      this.deathCause = '';
    }
  }

  setRespawnPoint(pos) {
    if (!pos) {
      this.respawnPoint = null;
      return;
    }
    this.respawnPoint = {
      x: Number(pos.x) || 0,
      y: Number(pos.y) || 0,
      z: Number(pos.z) || 0,
    };
  }

  update(delta, player, isNearCampfire, isGameplayActive) {
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - delta * 2.4);
    }
    if (this._eatCooldown > 0) {
      this._eatCooldown = Math.max(0, this._eatCooldown - delta);
    }

    if (!isGameplayActive || this.isDead) {
      return;
    }

    // Rastreamento de altura de queda
    if (!player.isGrounded && !player.inWater) {
      if (this._wasGrounded) {
        this._airPeakY = player.position.y;
        this._maxFallSpeed = 0;
      } else {
        if (player.position.y > this._airPeakY) {
          this._airPeakY = player.position.y;
        }
        const fallSpeed = -player.velocity.y;
        if (fallSpeed > this._maxFallSpeed) {
          this._maxFallSpeed = fallSpeed;
        }
      }
    } else if (!this._wasGrounded && player.isGrounded) {
      const fallHeight = this._airPeakY - player.position.y;
      if (!player.inWater && fallHeight > 6.5 && this._maxFallSpeed > 18.0) {
        const dmg = Math.max(6, Math.round((fallHeight - 5.5) * 7.5));
        this.applyDamage(dmg, 'Queda de grande altura');
      }
      this._airPeakY = player.position.y;
      this._maxFallSpeed = 0;
    } else if (player.inWater) {
      this._airPeakY = player.position.y;
      this._maxFallSpeed = 0;
    }
    this._wasGrounded = player.isGrounded;

    if (this.godMode) {
      this.health = this.maxHealth;
      this.hunger = this.maxHunger;
      return;
    }

    // Consumo contínuo de fome
    const drainRate = player.isSprinting ? 0.85 : 0.35;
    this.hunger = Math.max(0, this.hunger - drainRate * delta);

    // Consequências de fome crítica ou saciedade
    if (this.hunger <= 0) {
      this._starveFlashTimer -= delta;
      const shouldFlash = this._starveFlashTimer <= 0;
      if (shouldFlash) {
        this._starveFlashTimer = 1.2;
      }
      this.applyDamage(2.5 * delta, 'Fome extrema', { flash: shouldFlash });
    } else {
      this._starveFlashTimer = 0;
      if (this.hunger >= 75 && this.health < this.maxHealth) {
        this.health = Math.min(this.maxHealth, this.health + 0.6 * delta);
      }
    }

    // Regeneração suave perto de fogueiras acesas
    if (isNearCampfire && this.health < this.maxHealth && !this.isDead) {
      this.health = Math.min(this.maxHealth, this.health + 4.0 * delta);
    }
  }

  applyDamage(amount, cause = 'Ferimentos', { flash = true } = {}) {
    if (this.godMode || this.isDead || amount <= 0) return;

    this.health = Math.max(0, this.health - amount);
    if (flash) {
      this.damageFlash = Math.min(1, Math.max(this.damageFlash, amount >= 6 ? 1.0 : 0.55));
    }

    if (this.health <= 0) {
      this.health = 0;
      this.isDead = true;
      this.deathCause = cause;
      this.damageFlash = 1.0;
      this.onDeath(cause);
      this.onStateChanged();
    }
  }

  tryEatItem(inventorySystem, player, preferSelectedOnly = false) {
    if (this.isDead || this._eatCooldown > 0) return false;

    let candidate = null;
    if (preferSelectedOnly) {
      const sel = inventorySystem.getSelectedItem();
      if (sel && sel.def?.category === 'consumable') {
        candidate = {
          container: 'hotbar',
          index: inventorySystem.selectedHotbarIndex,
          itemId: sel.itemId,
          def: sel.def,
        };
      }
    } else {
      candidate = inventorySystem.findFirstConsumable();
    }

    if (!candidate) {
      if (!preferSelectedOnly) {
        this.onNotify('Nenhuma comida no inventário', { tone: 'warn' });
      }
      return false;
    }

    const hRestore = Number(candidate.def.hungerRestore) || 0;
    const hpRestore = Number(candidate.def.healthRestore) || 0;
    if (
      !this.godMode &&
      this.hunger >= this.maxHunger - 0.1 &&
      this.health >= this.maxHealth - 0.1
    ) {
      this.onNotify('Vida e fome já estão cheias', { tone: 'warn' });
      return false;
    }

    const removed = inventorySystem.removeFromSlot(
      candidate.container,
      candidate.index,
      1
    );
    if (!removed) return false;

    this.hunger = Math.min(this.maxHunger, this.hunger + hRestore);
    this.health = Math.min(this.maxHealth, this.health + hpRestore);
    this._eatCooldown = 0.55;
    if (player && typeof player.triggerEat === 'function') {
      player.triggerEat();
    }

    const parts = [];
    if (hRestore > 0) parts.push(`+${hRestore} Fome`);
    if (hpRestore > 0) parts.push(`+${hpRestore} Vida`);
    this.onNotify(parts.join(', '), {
      icon: candidate.def.icon,
      tone: 'gather',
    });
    this.onStateChanged();
    return true;
  }

  respawn(player, worldGenerator, collisionSystem) {
    this.isDead = false;
    this.deathCause = '';
    this.health = this.maxHealth;
    this.hunger = 75;
    this.damageFlash = 0;

    const target = worldGenerator.getSpawnPosition(player.position.clone());
    if (this.respawnPoint) {
      const rx = this.respawnPoint.x;
      const rz = this.respawnPoint.z + 1.85;
      const groundY = worldGenerator.getTerrainHeight(rx, rz);
      const minFloatY = worldGenerator.getWaterLevel() - collisionSystem.maxWaterDepth;
      target.set(rx, Math.max(groundY, minFloatY), rz);
    }

    player.position.copy(target);
    player.velocity.set(0, 0, 0);
    player.stamina = player.maxStamina;
    player.isExhausted = false;
    player.isSprinting = false;
    player.isGrounded = true;
    player.onStructure = false;
    player.mesh.position.copy(target);

    this._wasGrounded = true;
    this._airPeakY = target.y;
    this._maxFallSpeed = 0;

    this.onStateChanged();
    return target;
  }

  reset() {
    this.health = this.maxHealth;
    this.hunger = this.maxHunger;
    this.isDead = false;
    this.deathCause = '';
    this.respawnPoint = null;
    this.damageFlash = 0;
    this._wasGrounded = true;
    this._airPeakY = 0;
    this._maxFallSpeed = 0;
    this._eatCooldown = 0;
    this._starveFlashTimer = 0;
  }

  serialize() {
    return {
      health: Number(this.health.toFixed(1)),
      hunger: Number(this.hunger.toFixed(1)),
      respawnPoint: this.respawnPoint ? { ...this.respawnPoint } : null,
    };
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return;
    if (Number.isFinite(data.health)) {
      this.health = Math.max(1, Math.min(this.maxHealth, data.health));
    }
    if (Number.isFinite(data.hunger)) {
      this.hunger = Math.max(0, Math.min(this.maxHunger, data.hunger));
    }
    if (
      data.respawnPoint &&
      Number.isFinite(data.respawnPoint.x) &&
      Number.isFinite(data.respawnPoint.z)
    ) {
      this.respawnPoint = {
        x: Number(data.respawnPoint.x),
        y: Number(data.respawnPoint.y) || 0,
        z: Number(data.respawnPoint.z),
      };
    } else {
      this.respawnPoint = null;
    }
    this.isDead = false;
    this.deathCause = '';
    this.damageFlash = 0;
  }
}
