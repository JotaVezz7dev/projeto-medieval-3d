export class CollisionSystem {
  constructor(options = {}) {
    this.gravity = options.gravity ?? -30.0;
    this.fallGravityMultiplier = options.fallGravityMultiplier ?? 1.18;
    this.maxFallSpeed = options.maxFallSpeed ?? -32.0;
    this.groundLevel = options.groundLevel ?? 0.0;
    this.arenaLimit = options.arenaLimit ?? 76.0;
  }

  update(body, colliders, delta) {
    // 1. Integração da gravidade (queda levemente mais firme para evitar pulo flutuante)
    const activeGravity =
      body.velocity.y < 0 ? this.gravity * this.fallGravityMultiplier : this.gravity;
    body.velocity.y = Math.max(body.velocity.y + activeGravity * delta, this.maxFallSpeed);

    // 2. Movimento horizontal + resolução contra cilindros (árvores/pedras) e AABBs (blocos/muros)
    body.position.x += body.velocity.x * delta;
    body.position.z += body.velocity.z * delta;

    for (let pass = 0; pass < 2; pass++) {
      this._resolveHorizontal(body, colliders);
    }

    // 3. Movimento vertical + detecção contínua de chão, topo de plataformas e teto
    const prevY = body.position.y;
    const nextY = prevY + body.velocity.y * delta;
    this._resolveVertical(body, colliders, prevY, nextY);

    // 4. Limite perimetral da arena
    body.position.x = Math.max(-this.arenaLimit, Math.min(this.arenaLimit, body.position.x));
    body.position.z = Math.max(-this.arenaLimit, Math.min(this.arenaLimit, body.position.z));
  }

  _resolveHorizontal(body, colliders) {
    // Pequena folga na base evita enroscar na borda do bloco em que o jogador já está pisando
    const bodyBottom = body.position.y + 0.12;
    const bodyTop = body.position.y + body.height;

    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      if (bodyBottom >= col.maxY || bodyTop <= col.minY) continue;

      if (col.type === 'cylinder') {
        this._resolveCircleVsCylinder(body, col);
      } else if (col.type === 'box') {
        this._resolveCircleVsBoxXZ(body, col);
      }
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
    let landedY = -Infinity;
    let hitCeiling = false;
    let ceilingY = nextY;

    if (nextY <= this.groundLevel) {
      landedY = this.groundLevel;
    }

    const footRadius = body.radius * 0.85;

    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      if (!this._overlapsFootprintXZ(body.position.x, body.position.z, footRadius, col)) {
        continue;
      }

      // Aterrissagem ou permanência sobre o topo de plataformas/degraus
      const groundSnap = body.isGrounded ? 0.06 : 0.0;
      if (
        body.velocity.y <= 0 &&
        prevY >= col.maxY - 0.14 &&
        nextY <= col.maxY + groundSnap
      ) {
        if (col.maxY > landedY) {
          landedY = col.maxY;
        }
      }

      // Colisão da cabeça na parte inferior de blocos suspensos
      if (
        body.velocity.y > 0 &&
        prevY + body.height <= col.minY + 0.12 &&
        nextY + body.height > col.minY
      ) {
        hitCeiling = true;
        ceilingY = Math.min(ceilingY, col.minY - body.height);
      }
    }

    if (landedY > -Infinity) {
      body.position.y = landedY;
      body.velocity.y = 0;
      body.isGrounded = true;
    } else if (hitCeiling) {
      body.position.y = ceilingY;
      body.velocity.y = 0;
      body.isGrounded = false;
    } else {
      body.position.y = nextY;
      body.isGrounded = false;
    }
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

    return false;
  }
}
