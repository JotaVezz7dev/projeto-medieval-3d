import * as THREE from 'three';

export class Player {
  constructor(startPosition = new THREE.Vector3(0, 0, 10)) {
    this.position = startPosition.clone();
    this.velocity = new THREE.Vector3(0, 0, 0);

    // Dimensões do cilindro físico (y = 0 na sola das botas)
    this.radius = 0.42;
    this.height = 1.82;
    this.isGrounded = true;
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

    // Estado de animação
    this.facingAngle = Math.PI;
    this._animPhase = 0;
    this._idleTime = 0;

    this._camForward = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._moveDir = new THREE.Vector3();

    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.facingAngle;

    this._buildAdventurerModel();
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
    this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(
      this.rightArmPivot.rotation.x,
      targetRightArmX,
      animBlend
    );
    this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(
      this.leftArmPivot.rotation.z,
      targetLeftArmZ,
      animBlend
    );
    this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
      this.rightArmPivot.rotation.z,
      targetRightArmZ,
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
    this.torsoGroup.rotation.y = THREE.MathUtils.lerp(
      this.torsoGroup.rotation.y,
      targetTorsoTwist,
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
