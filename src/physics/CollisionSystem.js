import * as THREE from 'three';

export class CollisionSystem {
  constructor(worldGenerator, options = {}) {
    this.worldGenerator = worldGenerator;
    this.gravity = options.gravity ?? -30.0;
    this.fallGravityMultiplier = options.fallGravityMultiplier ?? 1.18;
    this.maxFallSpeed = options.maxFallSpeed ?? -32.0;
    this.waterLevel = worldGenerator.getWaterLevel();
    this.maxWalkableSlopeY = options.maxWalkableSlopeY ?? 0.68;
    this.maxWaterDepth = options.maxWaterDepth ?? 1.05;

    this._tmpNormal = new THREE.Vector3();
  }

  update(body, colliders, delta) {
    // 1. Integração da gravidade (queda levemente mais firme para evitar pulo flutuante)
    const activeGravity =
      body.velocity.y < 0 ? this.gravity * this.fallGravityMultiplier : this.gravity;
    body.velocity.y = Math.max(body.velocity.y + activeGravity * delta, this.maxFallSpeed);

    // 2. Movimento horizontal + verificação de inclinação + resolução contra colisores
    const prevX = body.position.x;
    const prevZ = body.position.z;
    const prevTerrainY = this.worldGenerator.getTerrainHeight(prevX, prevZ);

    body.position.x += body.velocity.x * delta;
    body.position.z += body.velocity.z * delta;

    this._resolveSlope(body, prevX, prevZ, prevTerrainY);

    for (let pass = 0; pass < 2; pass++) {
      this._resolveHorizontal(body, colliders);
    }

    // 3. Movimento vertical + terreno contínuo + água + topo de ruínas/arcos
    const prevY = body.position.y;
    const nextY = prevY + body.velocity.y * delta;
    this._resolveVertical(body, colliders, prevY, nextY);
  }

  _resolveSlope(body, prevX, prevZ, prevTerrainY) {
    // Estruturas (pisos/rampas) permitem atravessar encostas íngremes abaixo delas
    if (body.onStructure) return;
    // Aplica restrição apenas quando próximo ao solo
    if (!body.isGrounded && body.position.y > prevTerrainY + 0.35) return;

    const newTerrainY = this.worldGenerator.getTerrainHeight(body.position.x, body.position.z);
    if (newTerrainY <= prevTerrainY) return;

    const normal = this.worldGenerator.getTerrainNormal(
      body.position.x,
      body.position.z,
      this._tmpNormal
    );

    if (normal.y >= this.maxWalkableSlopeY) return;

    // Permite deslizar lateralmente ao longo de paredões íngremes sem subir verticalmente
    const hLen = Math.hypot(normal.x, normal.z);
    if (hLen > 1e-4) {
      const nx = normal.x / hLen;
      const nz = normal.z / hLen;

      const moveX = body.position.x - prevX;
      const moveZ = body.position.z - prevZ;
      const intoWall = moveX * nx + moveZ * nz;

      if (intoWall < 0) {
        body.position.x -= intoWall * nx;
        body.position.z -= intoWall * nz;
      }

      const velIntoWall = body.velocity.x * nx + body.velocity.z * nz;
      if (velIntoWall < 0) {
        body.velocity.x -= velIntoWall * nx;
        body.velocity.z -= velIntoWall * nz;
      }

      // Garantia final caso o passo ainda termine em terreno mais alto e íngreme
      const adjustedY = this.worldGenerator.getTerrainHeight(body.position.x, body.position.z);
      if (adjustedY > prevTerrainY + 0.08) {
        body.position.x = prevX;
        body.position.z = prevZ;
      }
    } else {
      body.position.x = prevX;
      body.position.z = prevZ;
    }
  }

  _resolveHorizontal(body, colliders) {
    if (!colliders) return;

    // Pequena folga na base evita enroscar na borda do bloco em que o jogador já está pisando
    const bodyBottom = body.position.y + 0.14;
    const bodyTop = body.position.y + body.height;

    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];

      if (col.type === 'obb') {
        this._resolveCircleVsOBBXZ(body, col, bodyBottom, bodyTop);
        continue;
      }

      if (col.type === 'ramp') {
        this._resolveCircleVsRampXZ(body, col);
        continue;
      }

      if (bodyBottom >= col.maxY || bodyTop <= col.minY) continue;

      if (col.type === 'cylinder') {
        this._resolveCircleVsCylinder(body, col);
      } else if (col.type === 'box') {
        this._resolveCircleVsBoxXZ(body, col);
      }
    }
  }

  _resolveCircleVsOBBXZ(body, obb, bodyBottom, bodyTop) {
    if (bodyBottom >= obb.maxY || bodyTop <= obb.minY) return;

    // Permite subir suavemente do chão para cima de pisos sem pular
    if (obb.isFloor && obb.maxY - body.position.y <= 0.38 && obb.maxY >= body.position.y - 0.1) {
      return;
    }

    const dxW = body.position.x - obb.cx;
    const dzW = body.position.z - obb.cz;
    const lx = dxW * obb.cos - dzW * obb.sin;
    const lz = dxW * obb.sin + dzW * obb.cos;

    const closestX = Math.max(-obb.halfW, Math.min(lx, obb.halfW));
    const closestZ = Math.max(-obb.halfD, Math.min(lz, obb.halfD));
    const dx = lx - closestX;
    const dz = lz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq >= body.radius * body.radius) return;

    let pushLocalX = 0;
    let pushLocalZ = 0;
    let nLocalX = 0;
    let nLocalZ = 0;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      nLocalX = dx / dist;
      nLocalZ = dz / dist;
      const overlap = body.radius - dist;
      pushLocalX = nLocalX * overlap;
      pushLocalZ = nLocalZ * overlap;
    } else {
      const penLeft = lx + obb.halfW;
      const penRight = obb.halfW - lx;
      const penBack = lz + obb.halfD;
      const penFront = obb.halfD - lz;
      const minPen = Math.min(penLeft, penRight, penBack, penFront);

      if (minPen === penLeft) {
        pushLocalX = -(penLeft + body.radius);
        nLocalX = -1;
      } else if (minPen === penRight) {
        pushLocalX = penRight + body.radius;
        nLocalX = 1;
      } else if (minPen === penBack) {
        pushLocalZ = -(penBack + body.radius);
        nLocalZ = -1;
      } else {
        pushLocalZ = penFront + body.radius;
        nLocalZ = 1;
      }
    }

    // Transforma empurrão e normal de volta para o espaço mundial
    const pushWorldX = pushLocalX * obb.cos + pushLocalZ * obb.sin;
    const pushWorldZ = -pushLocalX * obb.sin + pushLocalZ * obb.cos;
    const nx = nLocalX * obb.cos + nLocalZ * obb.sin;
    const nz = -nLocalX * obb.sin + nLocalZ * obb.cos;

    body.position.x += pushWorldX;
    body.position.z += pushWorldZ;

    const velAlongNormal = body.velocity.x * nx + body.velocity.z * nz;
    if (velAlongNormal < 0) {
      body.velocity.x -= velAlongNormal * nx;
      body.velocity.z -= velAlongNormal * nz;
    }
  }

  _resolveCircleVsRampXZ(body, ramp) {
    const dxW = body.position.x - ramp.cx;
    const dzW = body.position.z - ramp.cz;
    const lx = dxW * ramp.cos - dzW * ramp.sin;
    const lz = dxW * ramp.sin + dzW * ramp.cos;

    if (Math.abs(lx) > ramp.halfW + body.radius || Math.abs(lz) > ramp.halfD + body.radius) {
      return;
    }

    const t = THREE.MathUtils.clamp((lz + ramp.halfD) / (2 * ramp.halfD), 0, 1);
    const surfaceY = ramp.baseY + t * ramp.height;
    const thickness = ramp.thickness ?? 0.24;

    // Só bloqueia horizontalmente quando o corpo está claramente abaixo da superfície (lado/baixo da rampa)
    const isBelowSurface = body.position.y < surfaceY - 0.62;
    const hitsSlabVertical =
      body.position.y + body.height > surfaceY - thickness &&
      body.position.y < surfaceY - 0.15;

    if (!isBelowSurface || !hitsSlabVertical) return;

    const closestX = Math.max(-ramp.halfW, Math.min(lx, ramp.halfW));
    const closestZ = Math.max(-ramp.halfD, Math.min(lz, ramp.halfD));
    const dx = lx - closestX;
    const dz = lz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq >= body.radius * body.radius) return;

    let pushLocalX = 0;
    let pushLocalZ = 0;
    let nLocalX = 0;
    let nLocalZ = 0;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      nLocalX = dx / dist;
      nLocalZ = dz / dist;
      const overlap = body.radius - dist;
      pushLocalX = nLocalX * overlap;
      pushLocalZ = nLocalZ * overlap;
    } else {
      const penLeft = lx + ramp.halfW;
      const penRight = ramp.halfW - lx;
      const penBack = lz + ramp.halfD;
      const penFront = ramp.halfD - lz;
      const minPen = Math.min(penLeft, penRight, penBack, penFront);
      if (minPen === penLeft) {
        pushLocalX = -(penLeft + body.radius);
        nLocalX = -1;
      } else if (minPen === penRight) {
        pushLocalX = penRight + body.radius;
        nLocalX = 1;
      } else if (minPen === penBack) {
        pushLocalZ = -(penBack + body.radius);
        nLocalZ = -1;
      } else {
        pushLocalZ = penFront + body.radius;
        nLocalZ = 1;
      }
    }

    const pushWorldX = pushLocalX * ramp.cos + pushLocalZ * ramp.sin;
    const pushWorldZ = -pushLocalX * ramp.sin + pushLocalZ * ramp.cos;
    const nx = nLocalX * ramp.cos + nLocalZ * ramp.sin;
    const nz = -nLocalX * ramp.sin + nLocalZ * ramp.cos;

    body.position.x += pushWorldX;
    body.position.z += pushWorldZ;

    const velAlongNormal = body.velocity.x * nx + body.velocity.z * nz;
    if (velAlongNormal < 0) {
      body.velocity.x -= velAlongNormal * nx;
      body.velocity.z -= velAlongNormal * nz;
    }
  }

  _resolveCircleVsCylinder(body, col) {
    const dx = body.position.x - col.x;
    const dz = body.position.z - col.z;
    const minDist = body.radius + col.radius;
    const distSq = dx * dx + dz * dz;

    if (distSq >= minDist * minDist) return;

    const dist = Math.sqrt(distSq);
    const nx = dist > 1e-5 ? dx / dist : 1;
    const nz = dist > 1e-5 ? dz / dist : 0;
    const overlap = minDist - dist;

    body.position.x += nx * overlap;
    body.position.z += nz * overlap;

    // Remove apenas a componente de velocidade contra a normal para permitir deslizar
    const velAlongNormal = body.velocity.x * nx + body.velocity.z * nz;
    if (velAlongNormal < 0) {
      body.velocity.x -= velAlongNormal * nx;
      body.velocity.z -= velAlongNormal * nz;
    }
  }

  _resolveCircleVsBoxXZ(body, box) {
    const closestX = Math.max(box.minX, Math.min(body.position.x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(body.position.z, box.maxZ));
    const dx = body.position.x - closestX;
    const dz = body.position.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq >= body.radius * body.radius) return;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = body.radius - dist;

      body.position.x += nx * overlap;
      body.position.z += nz * overlap;

      const velAlongNormal = body.velocity.x * nx + body.velocity.z * nz;
      if (velAlongNormal < 0) {
        body.velocity.x -= velAlongNormal * nx;
        body.velocity.z -= velAlongNormal * nz;
      }
    } else {
      // Centro do cilindro entrou na AABB: expulsa pelo eixo de menor penetração
      const penLeft = body.position.x - box.minX;
      const penRight = box.maxX - body.position.x;
      const penBack = body.position.z - box.minZ;
      const penFront = box.maxZ - body.position.z;
      const minPen = Math.min(penLeft, penRight, penBack, penFront);

      if (minPen === penLeft) {
        body.position.x = box.minX - body.radius;
        if (body.velocity.x > 0) body.velocity.x = 0;
      } else if (minPen === penRight) {
        body.position.x = box.maxX + body.radius;
        if (body.velocity.x < 0) body.velocity.x = 0;
      } else if (minPen === penBack) {
        body.position.z = box.minZ - body.radius;
        if (body.velocity.z > 0) body.velocity.z = 0;
      } else {
        body.position.z = box.maxZ + body.radius;
        if (body.velocity.z < 0) body.velocity.z = 0;
      }
    }
  }

  _resolveVertical(body, colliders, prevY, nextY) {
    const terrainY = this.worldGenerator.getTerrainHeight(body.position.x, body.position.z);
    const floatFloorY = this.waterLevel - this.maxWaterDepth;
    const effectiveFloorY = Math.max(terrainY, floatFloorY);

    let landedY = -Infinity;
    let landedOnStructure = false;
    let hitCeiling = false;
    let ceilingY = nextY;

    // Acompanha terreno descendente suavemente sem quicar
    const stepDownSnap = body.isGrounded && body.velocity.y <= 0 ? 0.28 : 0.0;
    if (nextY <= effectiveFloorY + stepDownSnap) {
      landedY = effectiveFloorY;
    }

    const footRadius = body.radius * 0.85;

    if (colliders) {
      for (let i = 0; i < colliders.length; i++) {
        const col = colliders[i];

        if (col.type === 'ramp') {
          const dxW = body.position.x - col.cx;
          const dzW = body.position.z - col.cz;
          const lx = dxW * col.cos - dzW * col.sin;
          const lz = dxW * col.sin + dzW * col.cos;

          if (
            Math.abs(lx) <= col.halfW + footRadius * 0.65 &&
            Math.abs(lz) <= col.halfD + footRadius * 0.65
          ) {
            const t = THREE.MathUtils.clamp((lz + col.halfD) / (2 * col.halfD), 0, 1);
            const surfaceY = col.baseY + t * col.height;
            const thickness = col.thickness ?? 0.24;

            const downSnap = body.isGrounded ? 0.58 : 0.08;
            if (
              body.velocity.y <= 0 &&
              prevY >= surfaceY - 0.62 &&
              nextY <= surfaceY + downSnap
            ) {
              if (surfaceY > landedY) {
                landedY = surfaceY;
                landedOnStructure = true;
              }
            }

            if (
              body.velocity.y > 0 &&
              prevY + body.height <= surfaceY - thickness + 0.22 &&
              nextY + body.height > surfaceY - thickness
            ) {
              hitCeiling = true;
              ceilingY = Math.min(ceilingY, surfaceY - thickness - body.height);
            }
          }
          continue;
        }

        if (!this._overlapsFootprintXZ(body.position.x, body.position.z, footRadius, col)) {
          continue;
        }

        // Aterrissagem ou permanência sobre o topo de pisos, arcos e estruturas
        const isFloor = Boolean(col.isFloor);
        const stepUpTol = isFloor ? 0.38 : 0.14;
        const groundSnap = body.isGrounded ? (isFloor ? 0.14 : 0.06) : (isFloor ? 0.04 : 0.0);
        if (
          body.velocity.y <= 0 &&
          prevY >= col.maxY - stepUpTol &&
          nextY <= col.maxY + groundSnap
        ) {
          if (col.maxY > landedY) {
            landedY = col.maxY;
            landedOnStructure = true;
          }
        }

        // Colisão da cabeça na parte inferior de estruturas suspensas
        if (
          body.velocity.y > 0 &&
          prevY + body.height <= col.minY + 0.12 &&
          nextY + body.height > col.minY
        ) {
          hitCeiling = true;
          ceilingY = Math.min(ceilingY, col.minY - body.height);
        }
      }
    }

    if (landedY > -Infinity) {
      body.position.y = landedY;
      body.velocity.y = 0;
      body.isGrounded = true;
      body.onStructure = landedOnStructure;
    } else if (hitCeiling) {
      body.position.y = ceilingY;
      body.velocity.y = 0;
      body.isGrounded = false;
      body.onStructure = false;
    } else {
      body.position.y = nextY;
      body.isGrounded = false;
      body.onStructure = false;
    }

    // Atualiza estado de água/flutuação do jogador
    const waterDepth = Math.max(0, this.waterLevel - terrainY);
    body.waterDepth = waterDepth;
    body.inWater = body.position.y < this.waterLevel - 0.12 && waterDepth > 0.12;
    body.isSwimming =
      body.position.y <= floatFloorY + 0.08 && waterDepth >= this.maxWaterDepth - 0.05;
  }

  _overlapsFootprintXZ(px, pz, radius, col) {
    if (col.type === 'cylinder') {
      const dx = px - col.x;
      const dz = pz - col.z;
      const sumR = radius + col.radius;
      return dx * dx + dz * dz < sumR * sumR;
    }

    if (col.type === 'box') {
      const closestX = Math.max(col.minX, Math.min(px, col.maxX));
      const closestZ = Math.max(col.minZ, Math.min(pz, col.maxZ));
      const dx = px - closestX;
      const dz = pz - closestZ;
      return dx * dx + dz * dz < radius * radius;
    }

    if (col.type === 'obb') {
      const dxW = px - col.cx;
      const dzW = pz - col.cz;
      const lx = dxW * col.cos - dzW * col.sin;
      const lz = dxW * col.sin + dzW * col.cos;
      const closestX = Math.max(-col.halfW, Math.min(lx, col.halfW));
      const closestZ = Math.max(-col.halfD, Math.min(lz, col.halfD));
      const dx = lx - closestX;
      const dz = lz - closestZ;
      return dx * dx + dz * dz < radius * radius;
    }

    return false;
  }
}
