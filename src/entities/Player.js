import * as THREE from 'three';

export class Player {
  constructor(startPosition = new THREE.Vector3(0, 0, 10)) {
    this.position = startPosition.clone();
    this.velocity = new THREE.Vector3(0, 0, 0);

    // Dimensões do cilindro físico (y = 0 na sola das botas)
    this.radius = 0.42;
    this.height = 1.82;
    this.isGrounded = true;
    this.onStructure = false;
    this.inWater = false;
    this.isSwimming = false;
    this.waterDepth = 0;

    // Parâmetros de movimentação
    this.walkSpeed = 6.2;
    this.sprintSpeed = 10.6;
    this.groundAcceleration = 18.0;
    this.airAcceleration = 8.5;
    this.groundFriction = 16.0;
    this.turnSpeed = 13.5;
    this.jumpForce = 11.6;

    // Coyote time e buffer curtos para pulo responsivo
    this._coyoteTimer = 0;
    this._jumpBufferTimer = 0;

    // Sistema de estamina
    this.maxStamina = 100;
    this.stamina = this.maxStamina;
    this.staminaDrainRate = 28.0;
    this.staminaRegenRate = 30.0;
    this.staminaRegenDelay = 0.85;
    this._regenDelayTimer = 0;
    this.isExhausted = false;
    this.isSprinting = false;
    this.infiniteStamina = false;

    // Estado de animação
    this.facingAngle = Math.PI;
    this._animPhase = 0;
    this._idleTime = 0;

    // Estado de equipamento e ataque/coleta
    this.equippedItemId = null;
    this._swingTimer = 0;
    this._swingDuration = 0.34;
    this._swingStyle = 'chop';
    this._eatTimer = 0;
    this._eatDuration = 0.38;
    this._torchTime = 0;
    this._torchWorldPos = new THREE.Vector3();
    this._toolModels = {};

    this._camForward = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._moveDir = new THREE.Vector3();

    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.facingAngle;

    this._buildAdventurerModel();
    this._buildToolModels();
  }

  _buildAdventurerModel() {
    const flatMat = (color, roughness = 0.84) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness: 0.05,
        flatShading: true,
      });

    const tunicMat = flatMat(0x2b6e82, 0.82);
    const trimMat = flatMat(0xdcb768, 0.65);
    const capeMat = flatMat(0x9e3633, 0.86);
    const leatherMat = flatMat(0x5c3a21, 0.78);
    const bootMat = flatMat(0x382314, 0.85);
    const pantsMat = flatMat(0x454138, 0.88);
    const skinMat = flatMat(0xf1c29b, 0.75);
    const hairMat = flatMat(0x613c24, 0.85);
    const eyeMat = flatMat(0x1f242d, 0.4);

    this.visualRig = new THREE.Group();
    this.mesh.add(this.visualRig);

    // Tronco e túnica medieval
    this.torsoGroup = new THREE.Group();
    this.visualRig.add(this.torsoGroup);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.27), tunicMat);
    chest.position.set(0, 1.08, 0);
    this.torsoGroup.add(chest);

    const tunicSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.31, 0.3, 8),
      tunicMat
    );
    tunicSkirt.position.set(0, 0.75, 0);
    this.torsoGroup.add(tunicSkirt);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.28, 0.11, 8),
      trimMat
    );
    collar.position.set(0, 1.34, 0);
    this.torsoGroup.add(collar);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.085, 0.3), leatherMat);
    belt.position.set(0, 0.84, 0);
    this.torsoGroup.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.04), trimMat);
    buckle.position.set(0, 0.84, 0.15);
    this.torsoGroup.add(buckle);

    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.58, 0.29), leatherMat);
    strap.position.set(0, 1.09, 0);
    strap.rotation.z = 0.52;
    this.torsoGroup.add(strap);

    // Capa articulada em 2 segmentos nas costas (-Z local)
    this.capePivot = new THREE.Group();
    this.capePivot.position.set(0, 1.33, -0.14);
    this.torsoGroup.add(this.capePivot);

    const upperCape = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.035), capeMat);
    upperCape.position.set(0, -0.21, 0);
    this.capePivot.add(upperCape);

    this.lowerCapePivot = new THREE.Group();
    this.lowerCapePivot.position.set(0, -0.41, 0);
    this.capePivot.add(this.lowerCapePivot);

    const lowerCape = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.03), capeMat);
    lowerCape.position.set(0, -0.2, 0);
    this.lowerCapePivot.add(lowerCape);

    // Cabeça e cabelo (+Z local é a frente do rosto)
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 1.38, 0);
    this.torsoGroup.add(this.headPivot);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), skinMat);
    head.position.set(0, 0.2, 0);
    this.headPivot.add(head);

    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.39), hairMat);
    hairTop.position.set(0, 0.34, -0.01);
    this.headPivot.add(hairTop);

    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.26, 0.11), hairMat);
    hairBack.position.set(0, 0.22, -0.16);
    this.headPivot.add(hairBack);

    const hairBangs = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.07), hairMat);
    hairBangs.position.set(0, 0.3, 0.17);
    this.headPivot.add(hairBangs);

    const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.03), eyeMat);
    leftEye.position.set(0.085, 0.2, 0.175);
    this.headPivot.add(leftEye);

    const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.03), eyeMat);
    rightEye.position.set(-0.085, 0.2, 0.175);
    this.headPivot.add(rightEye);

    // Braços
    this.leftArmPivot = this._createArm(tunicMat, leatherMat, skinMat);
    this.leftArmPivot.position.set(0.33, 1.3, 0);
    this.torsoGroup.add(this.leftArmPivot);

    this.rightArmPivot = this._createArm(tunicMat, leatherMat, skinMat);
    this.rightArmPivot.position.set(-0.33, 1.3, 0);
    this.torsoGroup.add(this.rightArmPivot);

    // Ponto de ancoragem para ferramentas e tocha na mão direita
    this.handSocket = new THREE.Group();
    this.handSocket.position.set(0, -0.5, 0.06);
    this.rightArmPivot.add(this.handSocket);

    // Pernas e botas (sola alinhada exatamente em y = 0)
    this.leftLegPivot = this._createLeg(pantsMat, bootMat);
    this.leftLegPivot.position.set(0.14, 0.68, 0);
    this.visualRig.add(this.leftLegPivot);

    this.rightLegPivot = this._createLeg(pantsMat, bootMat);
    this.rightLegPivot.position.set(-0.14, 0.68, 0);
    this.visualRig.add(this.rightLegPivot);

    // Ativa sombras em todas as partes do aventureiro
    this.mesh.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  _createArm(tunicMat, leatherMat, skinMat) {
    const pivot = new THREE.Group();

    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.25, 0.16), tunicMat);
    sleeve.position.set(0, -0.11, 0);
    pivot.add(sleeve);

    const bracer = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.22, 0.135), leatherMat);
    bracer.position.set(0, -0.33, 0);
    pivot.add(bracer);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.12), skinMat);
    hand.position.set(0, -0.49, 0);
    pivot.add(hand);

    return pivot;
  }

  _createLeg(pantsMat, bootMat) {
    const pivot = new THREE.Group();

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.38, 0.17), pantsMat);
    thigh.position.set(0, -0.19, 0);
    pivot.add(thigh);

    const bootShaft = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.23, 0.185), bootMat);
    bootShaft.position.set(0, -0.485, 0);
    pivot.add(bootShaft);

    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.11, 0.26), bootMat);
    bootFoot.position.set(0, -0.625, 0.035);
    pivot.add(bootFoot);

    return pivot;
  }

  _buildToolModels() {
    const flatMat = (color, roughness = 0.82, metalness = 0.06) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        flatShading: true,
      });

    const woodHandleMat = flatMat(0x6e4626, 0.86, 0.02);
    const stoneBladeMat = flatMat(0x8e969c, 0.78, 0.12);
    const stoneEdgeMat = flatMat(0xb2b9be, 0.65, 0.16);
    const wrapMat = flatMat(0x6b8f47, 0.9, 0.02);

    // Machado de Pedra
    const axeGroup = new THREE.Group();
    axeGroup.rotation.x = Math.PI * 0.48;
    const axeHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.036, 0.82, 6),
      woodHandleMat
    );
    axeHandle.position.set(0, 0.25, 0);
    axeGroup.add(axeHandle);

    const axeWrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.1, 6),
      wrapMat
    );
    axeWrap.position.set(0, 0.56, 0);
    axeGroup.add(axeWrap);

    const axeHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.22, 0.2),
      stoneBladeMat
    );
    axeHead.position.set(0, 0.56, 0.1);
    axeGroup.add(axeHead);

    const axeEdge = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.18, 4),
      stoneEdgeMat
    );
    axeEdge.rotation.x = Math.PI * 0.5;
    axeEdge.rotation.z = Math.PI * 0.25;
    axeEdge.scale.set(0.55, 1.0, 1.1);
    axeEdge.position.set(0, 0.56, 0.24);
    axeGroup.add(axeEdge);

    axeGroup.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    axeGroup.visible = false;
    this.handSocket.add(axeGroup);
    this._toolModels.stone_axe = axeGroup;

    // Picareta de Pedra
    const pickGroup = new THREE.Group();
    pickGroup.rotation.x = Math.PI * 0.48;
    const pickHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.027, 0.035, 0.84, 6),
      woodHandleMat
    );
    pickHandle.position.set(0, 0.26, 0);
    pickGroup.add(pickHandle);

    const pickWrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.1, 6),
      wrapMat
    );
    pickWrap.position.set(0, 0.58, 0);
    pickGroup.add(pickWrap);

    const pickCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.085, 0.18),
      stoneBladeMat
    );
    pickCore.position.set(0, 0.59, 0);
    pickGroup.add(pickCore);

    const pickTipFront = new THREE.Mesh(
      new THREE.ConeGeometry(0.048, 0.28, 4),
      stoneEdgeMat
    );
    pickTipFront.rotation.x = Math.PI * 0.58;
    pickTipFront.rotation.z = Math.PI * 0.25;
    pickTipFront.position.set(0, 0.555, 0.2);
    pickGroup.add(pickTipFront);

    const pickTipBack = new THREE.Mesh(
      new THREE.ConeGeometry(0.044, 0.22, 4),
      stoneBladeMat
    );
    pickTipBack.rotation.x = -Math.PI * 0.56;
    pickTipBack.rotation.z = Math.PI * 0.25;
    pickTipBack.position.set(0, 0.56, -0.17);
    pickGroup.add(pickTipBack);

    pickGroup.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    pickGroup.visible = false;
    this.handSocket.add(pickGroup);
    this._toolModels.stone_pickaxe = pickGroup;

    // Espada de Pedra medieval low-poly
    const swordGroup = new THREE.Group();
    swordGroup.rotation.x = Math.PI * 0.45;
    const swordPommel = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.055, 0),
      stoneBladeMat
    );
    swordPommel.position.set(0, -0.06, 0);
    swordGroup.add(swordPommel);

    const swordGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.032, 0.24, 6),
      woodHandleMat
    );
    swordGrip.position.set(0, 0.07, 0);
    swordGroup.add(swordGrip);

    const swordWrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.034, 0.08, 6),
      wrapMat
    );
    swordWrap.position.set(0, 0.06, 0);
    swordGroup.add(swordWrap);

    const swordGuard = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.055, 0.075),
      stoneBladeMat
    );
    swordGuard.position.set(0, 0.2, 0);
    swordGroup.add(swordGuard);

    const swordBladeBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.115, 0.62, 0.032),
      stoneBladeMat
    );
    swordBladeBase.position.set(0, 0.53, 0);
    swordGroup.add(swordBladeBase);

    const swordRidge = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.58, 0.046),
      stoneEdgeMat
    );
    swordRidge.position.set(0, 0.52, 0);
    swordGroup.add(swordRidge);

    const swordTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.22, 4),
      stoneEdgeMat
    );
    swordTip.rotation.y = Math.PI * 0.25;
    swordTip.scale.set(1.0, 1.0, 0.34);
    swordTip.position.set(0, 0.94, 0);
    swordGroup.add(swordTip);

    swordGroup.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    swordGroup.visible = false;
    this.handSocket.add(swordGroup);
    this._toolModels.stone_sword = swordGroup;

    // Tocha medieval com chama estilizada e PointLight quente
    const torchGroup = new THREE.Group();
    torchGroup.rotation.x = Math.PI * 0.48;
    const torchHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.028, 0.62, 6),
      woodHandleMat
    );
    torchHandle.position.set(0, 0.2, 0);
    torchHandle.castShadow = true;
    torchGroup.add(torchHandle);

    const torchHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.048, 0.14, 6),
      new THREE.MeshStandardMaterial({
        color: 0x3b2214,
        emissive: 0xff5a1a,
        emissiveIntensity: 1.5,
        roughness: 0.9,
        flatShading: true,
      })
    );
    torchHead.position.set(0, 0.52, 0);
    torchGroup.add(torchHead);

    this._torchFlameOuter = new THREE.Mesh(
      new THREE.ConeGeometry(0.095, 0.28, 6),
      new THREE.MeshBasicMaterial({
        color: 0xff8524,
        transparent: true,
        opacity: 0.9,
      })
    );
    this._torchFlameOuter.position.set(0, 0.68, 0);
    torchGroup.add(this._torchFlameOuter);

    this._torchFlameInner = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.18, 5),
      new THREE.MeshBasicMaterial({
        color: 0xffe878,
        transparent: true,
        opacity: 0.95,
      })
    );
    this._torchFlameInner.position.set(0, 0.65, 0);
    torchGroup.add(this._torchFlameInner);

    this._torchLight = new THREE.PointLight(0xff943d, 0, 15, 1.75);
    this._torchLight.position.set(0, 0.78, 0);
    this._torchLight.castShadow = false;
    this._torchLight.visible = false;
    torchGroup.add(this._torchLight);

    torchGroup.visible = false;
    this.handSocket.add(torchGroup);
    this._toolModels.torch = torchGroup;
  }

  setEquippedItem(itemId) {
    const nextId = this._toolModels[itemId] ? itemId : null;
    this.equippedItemId = nextId;

    for (const [id, model] of Object.entries(this._toolModels)) {
      model.visible = id === nextId;
    }

    if (this._torchLight) {
      this._torchLight.visible = nextId === 'torch';
      if (nextId !== 'torch') {
        this._torchLight.intensity = 0;
      }
    }
  }

  triggerSwing(style = 'chop') {
    this._swingStyle = style;
    this._swingDuration = style === 'slash' ? 0.26 : 0.34;
    this._swingTimer = this._swingDuration;
  }

  triggerEat() {
    this._eatTimer = this._eatDuration;
  }

  updateEquipment(delta, nightFactor = 0) {
    if (this._swingTimer > 0) {
      this._swingTimer = Math.max(0, this._swingTimer - delta);
    }
    if (this._eatTimer > 0) {
      this._eatTimer = Math.max(0, this._eatTimer - delta);
    }

    if (this.equippedItemId === 'torch' && this._torchLight) {
      this._torchTime += delta;
      const flicker =
        1.0 +
        Math.sin(this._torchTime * 13.7) * 0.12 +
        Math.cos(this._torchTime * 21.3) * 0.08;

      if (this._torchFlameOuter) {
        this._torchFlameOuter.scale.set(
          0.95 + Math.sin(this._torchTime * 11.2) * 0.09,
          flicker,
          0.95 + Math.cos(this._torchTime * 12.6) * 0.09
        );
      }
      if (this._torchFlameInner) {
        this._torchFlameInner.scale.set(
          1.0,
          0.92 + Math.cos(this._torchTime * 17.5) * 0.16,
          1.0
        );
      }

      this._torchLight.intensity = (2.0 + nightFactor * 5.2) * flicker;
      this.mesh.updateMatrixWorld(true);
    }
  }

  getTorchLightInfo() {
    if (this.equippedItemId !== 'torch' || !this._torchLight || !this._torchLight.visible) {
      return null;
    }
    this._torchLight.getWorldPosition(this._torchWorldPos);
    return {
      active: true,
      position: this._torchWorldPos,
      color: this._torchLight.color,
      intensity: this._torchLight.intensity,
    };
  }

  update(delta, input, thirdPersonCamera, collisionSystem, colliders) {
    const axes = input.getMoveAxes();
    const hasMoveInput = axes.forward !== 0 || axes.right !== 0;

    // Direção de movimento no plano XZ relativa à orientação atual da câmera
    this._moveDir.set(0, 0, 0);
    if (hasMoveInput) {
      thirdPersonCamera.getForwardVector(this._camForward);
      thirdPersonCamera.getRightVector(this._camRight);

      this._moveDir
        .addScaledVector(this._camForward, axes.forward)
        .addScaledVector(this._camRight, axes.right);

      if (this._moveDir.lengthSq() > 1e-6) {
        this._moveDir.normalize();
      }
    }

    // Controle de corrida e consumo/regeneração de estamina (sem correr nadando)
    this._updateStamina(delta, hasMoveInput && !this.isSwimming && input.isSprintHeld());

    const waterSpeedMult = this.isSwimming ? 0.65 : this.inWater ? 0.78 : 1.0;
    const targetSpeed = hasMoveInput
      ? (this.isSprinting ? this.sprintSpeed : this.walkSpeed) * waterSpeedMult
      : 0;

    const desiredVx = this._moveDir.x * targetSpeed;
    const desiredVz = this._moveDir.z * targetSpeed;

    const accelRate = this.isGrounded
      ? hasMoveInput
        ? this.groundAcceleration
        : this.groundFriction
      : this.airAcceleration;

    const velAlpha = 1 - Math.exp(-accelRate * delta);
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, desiredVx, velAlpha);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, desiredVz, velAlpha);

    // Pulo responsivo com coyote time curto
    if (this.isGrounded) {
      this._coyoteTimer = 0.1;
    } else {
      this._coyoteTimer = Math.max(0, this._coyoteTimer - delta);
    }

    if (input.consumeJumpPress()) {
      this._jumpBufferTimer = 0.12;
    } else {
      this._jumpBufferTimer = Math.max(0, this._jumpBufferTimer - delta);
    }

    if (this._jumpBufferTimer > 0 && (this._coyoteTimer > 0 || this.isSwimming)) {
      this.velocity.y = this.isSwimming ? this.jumpForce * 0.72 : this.jumpForce;
      this.isGrounded = false;
      this._coyoteTimer = 0;
      this._jumpBufferTimer = 0;
    }

    // Física, gravidade e colisão contra o cenário
    collisionSystem.update(this, colliders, delta);

    // Rotação suave do modelo na direção do deslocamento
    if (hasMoveInput && this._moveDir.lengthSq() > 1e-5) {
      const targetAngle = Math.atan2(this._moveDir.x, this._moveDir.z);
      this.facingAngle = this._lerpAngle(
        this.facingAngle,
        targetAngle,
        1 - Math.exp(-this.turnSpeed * delta)
      );
    }

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.facingAngle;

    this._updateProceduralAnimation(delta);
  }

  _updateStamina(delta, wantsToSprint) {
    if (this.infiniteStamina) {
      this.stamina = this.maxStamina;
      this.isExhausted = false;
      this._regenDelayTimer = 0;
      this.isSprinting = wantsToSprint;
      return;
    }

    if (wantsToSprint && !this.isExhausted && this.stamina > 0) {
      this.isSprinting = true;
      this.stamina = Math.max(0, this.stamina - this.staminaDrainRate * delta);
      this._regenDelayTimer = this.staminaRegenDelay;

      if (this.stamina <= 0) {
        this.isSprinting = false;
        this.isExhausted = true;
        this._regenDelayTimer = 1.15;
      }
      return;
    }

    this.isSprinting = false;

    if (this._regenDelayTimer > 0) {
      this._regenDelayTimer = Math.max(0, this._regenDelayTimer - delta);
      return;
    }

    if (this.stamina < this.maxStamina) {
      this.stamina = Math.min(
        this.maxStamina,
        this.stamina + this.staminaRegenRate * delta
      );
      if (this.isExhausted && this.stamina >= this.maxStamina * 0.22) {
        this.isExhausted = false;
      }
    }
  }

  _updateProceduralAnimation(delta) {
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const speedRatio = Math.min(1, horizSpeed / this.sprintSpeed);
    const animBlend = 1 - Math.exp(-14 * delta);

    this._idleTime += delta;

    let targetLeftLegX = 0;
    let targetRightLegX = 0;
    let targetLeftArmX = 0;
    let targetRightArmX = 0;
    let targetLeftArmZ = 0.06;
    let targetRightArmZ = -0.06;
    let targetRigBob = 0;
    let targetTorsoLean = 0;
    let targetTorsoTwist = 0;

    if (this.isSwimming) {
      // Animação suave de nado na superfície
      const paddleRate = horizSpeed > 0.35 ? 6.8 : 2.2;
      this._animPhase += delta * paddleRate;
      const wave = Math.sin(this._animPhase);
      targetLeftLegX = wave * 0.38;
      targetRightLegX = -wave * 0.38;
      targetLeftArmX = -0.85 + Math.cos(this._animPhase) * 0.45;
      targetRightArmX = -0.85 - Math.cos(this._animPhase) * 0.45;
      targetLeftArmZ = 0.45;
      targetRightArmZ = -0.45;
      targetRigBob = Math.sin(this._idleTime * 2.6) * 0.04;
      targetTorsoLean = horizSpeed > 0.35 ? 0.28 : 0.08;
    } else if (!this.isGrounded) {
      // Pose aérea de salto / queda
      targetLeftLegX = -0.52;
      targetRightLegX = 0.38;
      targetLeftArmX = -0.35;
      targetRightArmX = -0.22;
      targetLeftArmZ = 0.32;
      targetRightArmZ = -0.32;
      targetTorsoLean = THREE.MathUtils.clamp(-this.velocity.y * 0.012, -0.1, 0.16);
    } else if (horizSpeed > 0.25) {
      // Ciclo procedural de caminhada e corrida
      const cycleRate = this.isSprinting ? 13.5 : 9.2;
      this._animPhase += delta * cycleRate * (0.55 + speedRatio * 0.65);

      const strideAmp = this.isSprinting ? 0.85 : 0.54;
      const armAmp = this.isSprinting ? 0.78 : 0.44;
      const wave = Math.sin(this._animPhase);

      targetLeftLegX = wave * strideAmp;
      targetRightLegX = -wave * strideAmp;
      targetLeftArmX = -wave * armAmp;
      targetRightArmX = wave * armAmp;

      targetRigBob = Math.abs(Math.sin(this._animPhase)) * (this.isSprinting ? 0.075 : 0.042);
      targetTorsoLean = this.isSprinting ? 0.15 : 0.05;
      targetTorsoTwist = wave * 0.07;
    } else {
      // Respiração suave em repouso
      const breath = Math.sin(this._idleTime * 2.3);
      targetRigBob = breath * 0.012;
      targetLeftArmX = breath * 0.03;
      targetRightArmX = -breath * 0.03;
    }

    // Pose diferenciada ao segurar tocha ou ferramentas
    if (!this.isSwimming) {
      if (this.equippedItemId === 'torch') {
        targetRightArmX = -0.82;
        targetRightArmZ = -0.14;
      } else if (this.equippedItemId === 'stone_sword') {
        targetRightArmX = Math.min(targetRightArmX, -0.35);
        targetRightArmZ = -0.16;
      } else if (
        this.equippedItemId === 'stone_axe' ||
        this.equippedItemId === 'stone_pickaxe'
      ) {
        targetRightArmX = Math.min(targetRightArmX, -0.22);
      }
    }

    // Sobreposição responsiva de golpe/corte ou consumo de comida no braço direito
    if (this._swingTimer > 0) {
      const p = 1 - this._swingTimer / this._swingDuration;
      let swingPitch = 0;
      let swingYaw = 0;
      let swingRoll = -0.18;

      if (this._swingStyle === 'slash') {
        // Corte diagonal ágil da espada
        if (p < 0.22) {
          const t = p / 0.22;
          swingPitch = THREE.MathUtils.lerp(-0.35, -1.65, t);
          swingRoll = THREE.MathUtils.lerp(-0.16, -0.82, t);
          swingYaw = THREE.MathUtils.lerp(0, -0.38, t);
        } else if (p < 0.58) {
          const t = (p - 0.22) / 0.36;
          const ease = t * t;
          swingPitch = THREE.MathUtils.lerp(-1.65, -0.45, ease);
          swingRoll = THREE.MathUtils.lerp(-0.82, 0.52, ease);
          swingYaw = THREE.MathUtils.lerp(-0.38, 0.42, ease);
        } else {
          const t = (p - 0.58) / 0.42;
          swingPitch = THREE.MathUtils.lerp(-0.45, targetRightArmX, t);
          swingRoll = THREE.MathUtils.lerp(0.52, targetRightArmZ, t);
          swingYaw = THREE.MathUtils.lerp(0.42, 0, t);
        }
      } else if (p < 0.28) {
        const t = p / 0.28;
        swingPitch = THREE.MathUtils.lerp(-0.25, -2.05, t);
        swingYaw = THREE.MathUtils.lerp(0, -0.26, t);
      } else if (p < 0.62) {
        const t = (p - 0.28) / 0.34;
        const ease = t * t;
        swingPitch = THREE.MathUtils.lerp(-2.05, -0.18, ease);
        swingYaw = THREE.MathUtils.lerp(-0.26, 0.24, ease);
      } else {
        const t = (p - 0.62) / 0.38;
        swingPitch = THREE.MathUtils.lerp(-0.18, targetRightArmX, t);
        swingYaw = THREE.MathUtils.lerp(0.24, 0, t);
      }

      this.rightArmPivot.rotation.x = swingPitch;
      this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
        this.rightArmPivot.rotation.z,
        swingRoll,
        0.42
      );
      this.torsoGroup.rotation.y = THREE.MathUtils.lerp(
        this.torsoGroup.rotation.y,
        swingYaw,
        0.45
      );
    } else if (this._eatTimer > 0) {
      const p = 1 - this._eatTimer / this._eatDuration;
      const nibble = Math.sin(p * Math.PI * 3.0) * 0.14;
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(
        this.rightArmPivot.rotation.x,
        -1.55 + nibble,
        0.38
      );
      this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
        this.rightArmPivot.rotation.z,
        0.45,
        0.35
      );
      this.torsoGroup.rotation.y = THREE.MathUtils.lerp(
        this.torsoGroup.rotation.y,
        targetTorsoTwist,
        animBlend
      );
    } else {
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(
        this.rightArmPivot.rotation.x,
        targetRightArmX,
        animBlend
      );
      this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
        this.rightArmPivot.rotation.z,
        targetRightArmZ,
        animBlend
      );
      this.torsoGroup.rotation.y = THREE.MathUtils.lerp(
        this.torsoGroup.rotation.y,
        targetTorsoTwist,
        animBlend
      );
    }

    this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(
      this.leftLegPivot.rotation.x,
      targetLeftLegX,
      animBlend
    );
    this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(
      this.rightLegPivot.rotation.x,
      targetRightLegX,
      animBlend
    );

    this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(
      this.leftArmPivot.rotation.x,
      targetLeftArmX,
      animBlend
    );
    this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(
      this.leftArmPivot.rotation.z,
      targetLeftArmZ,
      animBlend
    );

    this.visualRig.position.y = THREE.MathUtils.lerp(
      this.visualRig.position.y,
      targetRigBob,
      animBlend
    );
    this.torsoGroup.rotation.x = THREE.MathUtils.lerp(
      this.torsoGroup.rotation.x,
      targetTorsoLean,
      animBlend
    );

    // Movimento secundário fluido da capa conforme velocidade e queda
    const fallLift = !this.isGrounded
      ? THREE.MathUtils.clamp(-this.velocity.y * 0.045, -0.08, 0.55)
      : 0;
    const flutter =
      horizSpeed > 0.4
        ? Math.sin(this._animPhase * 2.0) * (0.05 + speedRatio * 0.08)
        : Math.sin(this._idleTime * 1.8) * 0.02;

    const targetCapeAngle = 0.16 + speedRatio * 0.52 + fallLift + flutter;
    const targetLowerCapeAngle =
      0.08 + speedRatio * 0.24 + Math.sin(this._animPhase * 2.0 - 0.9) * (0.08 * speedRatio);

    this.capePivot.rotation.x = THREE.MathUtils.lerp(
      this.capePivot.rotation.x,
      targetCapeAngle,
      1 - Math.exp(-10 * delta)
    );
    this.lowerCapePivot.rotation.x = THREE.MathUtils.lerp(
      this.lowerCapePivot.rotation.x,
      targetLowerCapeAngle,
      1 - Math.exp(-12 * delta)
    );
  }

  _lerpAngle(from, to, alpha) {
    let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return from + diff * alpha;
  }
}
