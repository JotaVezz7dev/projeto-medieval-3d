import * as THREE from 'three';

const ENEMY_CONFIGS = {
  slime: {
    name: 'Slime da Floresta',
    maxHp: 55,
    damage: 10,
    radius: 0.58,
    height: 0.92,
    patrolSpeed: 2.4,
    chaseSpeed: 4.15,
    detectRange: 14.0,
    attackRange: 1.85,
    windupDuration: 0.46,
    attackCooldown: 1.25,
    knockbackPower: 6.2,
  },
  shadow: {
    name: 'Sombra Noturna',
    maxHp: 85,
    damage: 18,
    radius: 0.52,
    height: 2.05,
    patrolSpeed: 3.3,
    chaseSpeed: 5.75,
    detectRange: 20.0,
    attackRange: 2.15,
    windupDuration: 0.42,
    attackCooldown: 1.15,
    knockbackPower: 8.0,
  },
};

const STATE_COLORS = {
  PATROL: 0x5be3f5,
  CHASE: 0xffa838,
  WINDUP: 0xff4545,
  ATTACK: 0xff0044,
};

let SHARED_ASSETS = null;

function getSharedAssets() {
  if (SHARED_ASSETS) return SHARED_ASSETS;

  SHARED_ASSETS = {
    slimeBody: new THREE.SphereGeometry(0.56, 10, 8),
    slimeCore: new THREE.DodecahedronGeometry(0.28, 0),
    slimeEye: new THREE.BoxGeometry(0.11, 0.14, 0.08),

    shadowCloak: new THREE.ConeGeometry(0.58, 1.55, 7),
    shadowTorso: new THREE.CylinderGeometry(0.32, 0.44, 0.85, 7),
    shadowHood: new THREE.DodecahedronGeometry(0.36, 0),
    shadowArm: new THREE.BoxGeometry(0.16, 0.65, 0.16),
    shadowEye: new THREE.BoxGeometry(0.09, 0.06, 0.06),

    debugSlimeRing: new THREE.RingGeometry(
      ENEMY_CONFIGS.slime.detectRange - 0.1,
      ENEMY_CONFIGS.slime.detectRange,
      36
    ),
    debugShadowRing: new THREE.RingGeometry(
      ENEMY_CONFIGS.shadow.detectRange - 0.1,
      ENEMY_CONFIGS.shadow.detectRange,
      36
    ),
    debugHitbox: new THREE.CylinderGeometry(1, 1, 1, 12, 1, true),
    debugMat: new THREE.MeshBasicMaterial({
      color: 0x5be3f5,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  };

  SHARED_ASSETS.debugSlimeRing.rotateX(-Math.PI / 2);
  SHARED_ASSETS.debugShadowRing.rotateX(-Math.PI / 2);

  return SHARED_ASSETS;
}

function createStateBadgeSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 44;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.9, 0.52, 1);
  sprite.renderOrder = 30;
  return { sprite, canvas, ctx, texture, lastText: '' };
}

export class Enemy {
  constructor(type, spawnPosition, seedOffset = 0) {
    this.type = type === 'shadow' ? 'shadow' : 'slime';
    const cfg = ENEMY_CONFIGS[this.type];
    this.config = cfg;
    this.name = cfg.name;

    this.maxHp = cfg.maxHp;
    this.hp = cfg.maxHp;
    this.damage = cfg.damage;
    this.radius = cfg.radius;
    this.height = cfg.height;

    this.position = spawnPosition.clone();
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.facingAngle = Math.random() * Math.PI * 2;
    this.isGrounded = true;
    this.inWater = false;
    this.isSwimming = false;
    this.onStructure = false;
    this.isDead = false;
    this.shouldRemove = false;
    this.burningAtDawn = false;
    this._burnTimer = 0;

    // Máquina de estados da IA
    this.state = 'PATROL';
    this._patrolTimer = 1.5 + Math.random() * 2.5;
    this._patrolDir = new THREE.Vector2(Math.cos(this.facingAngle), Math.sin(this.facingAngle));
    this._windupTimer = 0;
    this._attackCooldown = 0.4;
    this._hitFlashTimer = 0;
    this._animPhase = seedOffset;
    this._avoidSide = Math.random() < 0.5 ? 1 : -1;
    this._stuckTimer = 0;
    this._lastPos = spawnPosition.clone();

    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.facingAngle;

    this._bodyMat = null;
    this._baseColor = new THREE.Color();
    this._baseEmissive = new THREE.Color();
    this._flashColor = new THREE.Color(0xffffff);
    this._windupTint = new THREE.Color(this.type === 'slime' ? 0xb5ff4d : 0xff2b6a);
    this._baseEmissiveIntensity = 0;

    this._buildModel();
    this._buildDebugVisuals();
  }

  _buildModel() {
    const assets = getSharedAssets();
    this.visualRig = new THREE.Group();
    this.mesh.add(this.visualRig);

    if (this.type === 'slime') {
      this._baseColor.setHex(0x47cf5f);
      this._baseEmissive.setHex(0x164a22);
      this._baseEmissiveIntensity = 0.25;
      this._bodyMat = new THREE.MeshStandardMaterial({
        color: this._baseColor.clone(),
        emissive: this._baseEmissive.clone(),
        emissiveIntensity: this._baseEmissiveIntensity,
        roughness: 0.28,
        metalness: 0.06,
        transparent: true,
        opacity: 0.86,
        flatShading: true,
      });

      const body = new THREE.Mesh(assets.slimeBody, this._bodyMat);
      body.scale.set(1.08, 0.86, 1.08);
      body.position.set(0, 0.44, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      this.visualRig.add(body);

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x1d7533,
        roughness: 0.5,
        flatShading: true,
      });
      const core = new THREE.Mesh(assets.slimeCore, coreMat);
      core.position.set(0, 0.42, -0.02);
      this.visualRig.add(core);
      this._extraMats = [coreMat];

      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xeaff9c });
      const leftEye = new THREE.Mesh(assets.slimeEye, eyeMat);
      leftEye.position.set(0.2, 0.54, 0.48);
      this.visualRig.add(leftEye);

      const rightEye = new THREE.Mesh(assets.slimeEye, eyeMat);
      rightEye.position.set(-0.2, 0.54, 0.48);
      this.visualRig.add(rightEye);
      this._extraMats.push(eyeMat);
    } else {
      this._baseColor.setHex(0x211830);
      this._baseEmissive.setHex(0x3a125e);
      this._baseEmissiveIntensity = 0.45;
      this._bodyMat = new THREE.MeshStandardMaterial({
        color: this._baseColor.clone(),
        emissive: this._baseEmissive.clone(),
        emissiveIntensity: this._baseEmissiveIntensity,
        roughness: 0.78,
        metalness: 0.14,
        flatShading: true,
      });

      const cloak = new THREE.Mesh(assets.shadowCloak, this._bodyMat);
      cloak.position.set(0, 0.82, 0);
      cloak.castShadow = true;
      cloak.receiveShadow = true;
      this.visualRig.add(cloak);

      const torso = new THREE.Mesh(assets.shadowTorso, this._bodyMat);
      torso.position.set(0, 1.25, 0);
      torso.castShadow = true;
      this.visualRig.add(torso);

      const hood = new THREE.Mesh(assets.shadowHood, this._bodyMat);
      hood.position.set(0, 1.78, 0.02);
      hood.castShadow = true;
      this.visualRig.add(hood);

      this._leftArm = new THREE.Mesh(assets.shadowArm, this._bodyMat);
      this._leftArm.position.set(0.42, 1.28, 0.14);
      this._leftArm.rotation.x = -0.35;
      this.visualRig.add(this._leftArm);

      this._rightArm = new THREE.Mesh(assets.shadowArm, this._bodyMat);
      this._rightArm.position.set(-0.42, 1.28, 0.14);
      this._rightArm.rotation.x = -0.35;
      this.visualRig.add(this._rightArm);

      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xd94dff });
      const leftEye = new THREE.Mesh(assets.shadowEye, eyeMat);
      leftEye.position.set(0.11, 1.78, 0.34);
      this.visualRig.add(leftEye);

      const rightEye = new THREE.Mesh(assets.shadowEye, eyeMat);
      rightEye.position.set(-0.11, 1.78, 0.34);
      this.visualRig.add(rightEye);
      this._extraMats = [eyeMat];
    }
  }

  _buildDebugVisuals() {
    const assets = getSharedAssets();
    this._debugGroup = new THREE.Group();
    this._debugGroup.visible = false;

    this._debugHitboxMat = new THREE.MeshBasicMaterial({
      color: STATE_COLORS.PATROL,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
    });
    const hitbox = new THREE.Mesh(assets.debugHitbox, this._debugHitboxMat);
    hitbox.scale.set(this.radius, this.height, this.radius);
    hitbox.position.y = this.height * 0.5;
    this._debugGroup.add(hitbox);

    const ringGeo =
      this.type === 'slime' ? assets.debugSlimeRing : assets.debugShadowRing;
    const ring = new THREE.Mesh(ringGeo, assets.debugMat);
    ring.position.y = 0.08;
    this._debugGroup.add(ring);

    this._badge = createStateBadgeSprite();
    this._badge.sprite.position.set(0, this.height + 0.65, 0);
    this._debugGroup.add(this._badge.sprite);

    this.mesh.add(this._debugGroup);
  }

  setDebugVisible(visible) {
    this._debugGroup.visible = Boolean(visible);
    if (visible) {
      this._updateDebugBadge();
    }
  }

  _updateDebugBadge() {
    if (!this._debugGroup.visible || !this._badge) return;
    const text = `${this.state} ${Math.ceil(this.hp)}/${this.maxHp}`;
    if (text === this._badge.lastText) return;
    this._badge.lastText = text;

    const hex = '#' + (STATE_COLORS[this.state] || 0xffffff).toString(16).padStart(6, '0');
    this._debugHitboxMat.color.setHex(STATE_COLORS[this.state] || 0xffffff);

    const { ctx, canvas, texture } = this._badge;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(10, 15, 22, 0.78)';
    ctx.strokeStyle = hex;
    ctx.lineWidth = 3;
    ctx.fillRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
    texture.needsUpdate = true;
  }

  takeDamage(amount, knockbackDirX, knockbackDirZ) {
    if (this.isDead || this.burningAtDawn) return false;
    this.hp = Math.max(0, this.hp - amount);
    this._hitFlashTimer = 0.14;

    const kb = this.type === 'slime' ? 8.5 : 7.0;
    this.velocity.x = knockbackDirX * kb;
    this.velocity.z = knockbackDirZ * kb;
    if (this.isGrounded) {
      this.velocity.y = this.type === 'slime' ? 5.6 : 3.2;
      this.isGrounded = false;
    }

    if (this.hp <= 0) {
      this.isDead = true;
      this.shouldRemove = true;
      return true;
    }

    if (this.state === 'PATROL') {
      this.state = 'CHASE';
    }
    return false;
  }

  update(delta, ctx) {
    const {
      player,
      colliders,
      collisionSystem,
      worldGenerator,
      campfirePositions,
      isDaytime,
      onAttackPlayer,
      onSpawnParticles,
    } = ctx;

    this._animPhase += delta;
    if (this._attackCooldown > 0) {
      this._attackCooldown = Math.max(0, this._attackCooldown - delta);
    }
    if (this._hitFlashTimer > 0) {
      this._hitFlashTimer = Math.max(0, this._hitFlashTimer - delta);
    }

    // Sombra Noturna queima e desaparece ao amanhecer
    if (this.type === 'shadow' && isDaytime) {
      if (!this.burningAtDawn) {
        this.burningAtDawn = true;
        this._burnTimer = 1.25;
      }
      this._burnTimer -= delta;
      if (Math.random() < delta * 10) {
        onSpawnParticles(this.position.x, this.position.y + 1.1, this.position.z, 'shadow', 2, 2.2);
      }
      const scale = Math.max(0.05, this._burnTimer / 1.25);
      this.visualRig.scale.set(scale, scale, scale);
      if (this._burnTimer <= 0) {
        this.shouldRemove = true;
      }
      return;
    }

    const toPlayerX = player.position.x - this.position.x;
    const toPlayerZ = player.position.z - this.position.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const invDist = distToPlayer > 1e-4 ? 1 / distToPlayer : 0;
    const dirPX = toPlayerX * invDist;
    const dirPZ = toPlayerZ * invDist;

    // Checa fogueira mais próxima para repulsão das Sombras Noturnas
    let fleeX = 0;
    let fleeZ = 0;
    let nearFire = false;
    let playerInSafeFire = false;

    if (this.type === 'shadow' && campfirePositions) {
      for (let i = 0; i < campfirePositions.length; i++) {
        const cf = campfirePositions[i];
        const dx = this.position.x - cf.x;
        const dz = this.position.z - cf.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < 8.4 * 8.4) {
          const d = Math.sqrt(dSq) || 0.1;
          const strength = (8.4 - d) / 8.4;
          fleeX += (dx / d) * strength * 1.6;
          fleeZ += (dz / d) * strength * 1.6;
          nearFire = true;
        }
        const pdx = player.position.x - cf.x;
        const pdz = player.position.z - cf.z;
        if (pdx * pdx + pdz * pdz < 7.2 * 7.2) {
          playerInSafeFire = true;
        }
      }
    }

    // Máquina de estados
    let desiredVx = 0;
    let desiredVz = 0;

    if (this.state === 'WINDUP') {
      this._windupTimer -= delta;
      // Leve recuo visual durante a telegrafia
      desiredVx = -dirPX * 0.9;
      desiredVz = -dirPZ * 0.9;
      this.facingAngle = Math.atan2(dirPX, dirPZ);

      if (this._windupTimer <= 0) {
        this.state = 'ATTACK';
        if (distToPlayer <= this.config.attackRange + 0.65 && !playerInSafeFire) {
          onAttackPlayer(this.damage, dirPX, dirPZ, this.name);
        }
        this._attackCooldown = this.config.attackCooldown;
        this.state = 'CHASE';
      }
    } else if (this.state === 'PATROL') {
      this._patrolTimer -= delta;
      if (this._patrolTimer <= 0) {
        this._patrolTimer = 2.0 + Math.random() * 2.8;
        const angle = Math.random() * Math.PI * 2;
        this._patrolDir.set(Math.cos(angle), Math.sin(angle));
      }

      // Evita caminhar para dentro da água
      const lookX = this.position.x + this._patrolDir.x * 2.2;
      const lookZ = this.position.z + this._patrolDir.y * 2.2;
      if (worldGenerator.getTerrainHeight(lookX, lookZ) < worldGenerator.getWaterLevel() + 0.2) {
        this._patrolDir.negate();
      }

      desiredVx = this._patrolDir.x * this.config.patrolSpeed;
      desiredVz = this._patrolDir.y * this.config.patrolSpeed;

      if (nearFire) {
        desiredVx = fleeX * this.config.chaseSpeed;
        desiredVz = fleeZ * this.config.chaseSpeed;
      }

      if (distToPlayer <= this.config.detectRange && !playerInSafeFire) {
        this.state = 'CHASE';
      }
    } else if (this.state === 'CHASE') {
      if (distToPlayer > this.config.detectRange * 1.45 || playerInSafeFire) {
        this.state = 'PATROL';
      } else if (
        distToPlayer <= this.config.attackRange &&
        this._attackCooldown <= 0 &&
        Math.abs(player.position.y - this.position.y) < 1.9
      ) {
        this.state = 'WINDUP';
        this._windupTimer = this.config.windupDuration;
      } else {
        let moveX = dirPX;
        let moveZ = dirPZ;

        // Contorno simples quando preso em obstáculos
        if (this._stuckTimer > 0.35) {
          moveX = dirPX * 0.35 - dirPZ * this._avoidSide * 0.9;
          moveZ = dirPZ * 0.35 + dirPX * this._avoidSide * 0.9;
        }

        if (nearFire) {
          moveX += fleeX;
          moveZ += fleeZ;
        }

        const mLen = Math.hypot(moveX, moveZ) || 1;
        desiredVx = (moveX / mLen) * this.config.chaseSpeed;
        desiredVz = (moveZ / mLen) * this.config.chaseSpeed;
      }
    }

    // Mistura suave para preservar knockback quando atingido
    const blend = this._hitFlashTimer > 0 ? 1 - Math.exp(-2.8 * delta) : 1 - Math.exp(-8.5 * delta);
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, desiredVx, blend);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, desiredVz, blend);

    // Pulo saltitante do Slime quando andando
    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.type === 'slime' && this.isGrounded && hSpeed > 1.2 && Math.sin(this._animPhase * 4.5) > 0.92) {
      this.velocity.y = 5.4;
      this.isGrounded = false;
    }

    collisionSystem.update(this, colliders, delta);

    // Detecta se está travado contra parede/árvore
    const movedSq =
      (this.position.x - this._lastPos.x) ** 2 + (this.position.z - this._lastPos.z) ** 2;
    this._lastPos.copy(this.position);
    if (this.state === 'CHASE' && movedSq < 0.0004) {
      this._stuckTimer += delta;
      if (this._stuckTimer > 1.4) {
        this._avoidSide *= -1;
        this._stuckTimer = 0.4;
      }
    } else {
      this._stuckTimer = Math.max(0, this._stuckTimer - delta * 2);
    }

    // Orienta modelo na direção do movimento
    if (hSpeed > 0.25 && this.state !== 'WINDUP') {
      const targetAngle = Math.atan2(this.velocity.x, this.velocity.z);
      let diff = ((targetAngle - this.facingAngle + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      this.facingAngle += diff * (1 - Math.exp(-10 * delta));
    }

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.facingAngle;

    this._updateVisuals(hSpeed);
    this._updateDebugBadge();
  }

  _updateVisuals(hSpeed) {
    // Flash branco de impacto ou telegrafia vermelha/brilhante de WINDUP
    if (this._hitFlashTimer > 0) {
      this._bodyMat.color.copy(this._flashColor);
      this._bodyMat.emissive.copy(this._flashColor);
      this._bodyMat.emissiveIntensity = 0.9;
    } else if (this.state === 'WINDUP') {
      const pulse = 0.5 + 0.5 * Math.sin(this._animPhase * 28);
      this._bodyMat.color.copy(this._baseColor).lerp(this._windupTint, pulse * 0.65);
      this._bodyMat.emissive.copy(this._windupTint);
      this._bodyMat.emissiveIntensity = 0.45 + pulse * 0.75;
    } else {
      this._bodyMat.color.copy(this._baseColor);
      this._bodyMat.emissive.copy(this._baseEmissive);
      this._bodyMat.emissiveIntensity = this._baseEmissiveIntensity;
    }

    if (this.type === 'slime') {
      const squash =
        this.state === 'WINDUP'
          ? 0.68
          : !this.isGrounded
          ? 1.18
          : 1.0 + Math.sin(this._animPhase * (hSpeed > 0.5 ? 7.5 : 3.2)) * 0.08;
      const stretchXZ = 1 / Math.sqrt(Math.max(0.55, squash));
      this.visualRig.scale.set(stretchXZ, squash, stretchXZ);
    } else {
      const floatY =
        (this.state === 'WINDUP' ? 0.05 : 0.16) + Math.sin(this._animPhase * 3.1) * 0.08;
      this.visualRig.position.y = floatY;
      this.visualRig.rotation.x = this.state === 'WINDUP' ? -0.22 : hSpeed > 1.0 ? 0.12 : 0;
      if (this._leftArm && this._rightArm) {
        const wave = Math.sin(this._animPhase * 4.2) * 0.2;
        this._leftArm.rotation.x = this.state === 'WINDUP' ? -1.45 : -0.35 + wave;
        this._rightArm.rotation.x = this.state === 'WINDUP' ? -1.45 : -0.35 - wave;
      }
    }
  }

  dispose() {
    if (this._bodyMat) this._bodyMat.dispose();
    if (this._extraMats) {
      for (const m of this._extraMats) m.dispose();
    }
    if (this._debugHitboxMat) this._debugHitboxMat.dispose();
    if (this._badge) {
      this._badge.texture.dispose();
      this._badge.sprite.material.dispose();
    }
  }
}
