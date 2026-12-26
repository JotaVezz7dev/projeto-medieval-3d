import * as THREE from 'three';

export class ThirdPersonCamera {
  constructor(camera) {
    this.camera = camera;

    this.yaw = 0;
    this.pitch = 0.28;

    this.minPitch = -0.18;
    this.maxPitch = 1.16;

    this.baseDistance = 5.4;
    this.minDistance = 1.35;
    this.currentDistance = this.baseDistance;

    this.mouseSensitivity = 0.0023;
    this.pivotSmoothSpeed = 14.0;
    this.positionSmoothSpeed = 18.0;

    this.pivotOffset = new THREE.Vector3(0, 1.45, 0);
    this.currentPivot = new THREE.Vector3(0, 1.45, 0);
    this.currentCameraPos = new THREE.Vector3(0, 3, 6);

    this._desiredPivot = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
    this._desiredCameraPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._initialized = false;
  }

  snapToTarget(targetPosition, getGroundHeight = null) {
    this.currentPivot.copy(targetPosition).add(this.pivotOffset);
    this._computeRayDirection(this._rayDir);
    this.currentDistance = this.baseDistance;
    this.currentCameraPos
      .copy(this.currentPivot)
      .addScaledVector(this._rayDir, this.currentDistance);
    if (getGroundHeight) {
      const minY = Math.max(
        getGroundHeight(this.currentCameraPos.x, this.currentCameraPos.z) + 0.42,
        0.35
      );
      if (this.currentCameraPos.y < minY) {
        this.currentCameraPos.y = minY;
      }
    }
    this.camera.position.copy(this.currentCameraPos);
    this._lookTarget.copy(this.currentPivot);
    this._lookTarget.y += 0.1;
    this.camera.lookAt(this._lookTarget);
    this._initialized = true;
  }

  update(targetPosition, mouseDelta, colliders, delta, getGroundHeight = null) {
    if (!this._initialized) {
      this.snapToTarget(targetPosition, getGroundHeight);
    }

    // Rotação orbital controlada pelo mouse via Pointer Lock
    this.yaw -= mouseDelta.x * this.mouseSensitivity;
    this.pitch += mouseDelta.y * this.mouseSensitivity;
    this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch));

    // Suavização exponencial independente de FPS para o pivô de acompanhamento
    this._desiredPivot.copy(targetPosition).add(this.pivotOffset);
    const pivotAlpha = 1 - Math.exp(-this.pivotSmoothSpeed * delta);
    this.currentPivot.lerp(this._desiredPivot, pivotAlpha);

    this._computeRayDirection(this._rayDir);

    // Aproxima sutilmente quando olhando muito para cima próximo ao solo
    let idealDist = this.baseDistance;
    if (this.pitch < 0.08) {
      const t = (0.08 - this.pitch) / (0.08 - this.minPitch);
      idealDist = THREE.MathUtils.lerp(this.baseDistance, 3.6, t);
    }

    // Ajuste automático de distância contra o terreno contínuo e obstáculos sólidos
    const safeDist = this._computeSafeDistance(
      this.currentPivot,
      this._rayDir,
      idealDist,
      colliders,
      getGroundHeight
    );
    const distSpeed = safeDist < this.currentDistance ? 24.0 : 7.5;
    const distAlpha = 1 - Math.exp(-distSpeed * delta);
    this.currentDistance = THREE.MathUtils.lerp(this.currentDistance, safeDist, distAlpha);

    this._desiredCameraPos
      .copy(this.currentPivot)
      .addScaledVector(this._rayDir, this.currentDistance);

    // Garantia final para a lente nunca atravessar o relevo ou afundar sob a água
    const floorAtCam = getGroundHeight
      ? Math.max(getGroundHeight(this._desiredCameraPos.x, this._desiredCameraPos.z) + 0.42, 0.35)
      : 0.35;
    if (this._desiredCameraPos.y < floorAtCam) {
      this._desiredCameraPos.y = floorAtCam;
    }

    const posAlpha = 1 - Math.exp(-this.positionSmoothSpeed * delta);
    this.currentCameraPos.lerp(this._desiredCameraPos, posAlpha);

    this.camera.position.copy(this.currentCameraPos);
    this._lookTarget.copy(this.currentPivot);
    this._lookTarget.y += 0.1;
    this.camera.lookAt(this._lookTarget);
  }

  _computeRayDirection(out) {
    const cosPitch = Math.cos(this.pitch);
    out.set(
      cosPitch * Math.sin(this.yaw),
      Math.sin(this.pitch),
      cosPitch * Math.cos(this.yaw)
    );
    out.normalize();
  }

  _computeSafeDistance(origin, dir, maxDist, colliders, getGroundHeight) {
    let bestDist = maxDist;

    if (getGroundHeight) {
      // Amostragem leve ao longo do raio para evitar que colinas encubram a lente
      const samples = 6;
      for (let s = 1; s <= samples; s++) {
        const dist = (bestDist * s) / samples;
        const sx = origin.x + dir.x * dist;
        const sy = origin.y + dir.y * dist;
        const sz = origin.z + dir.z * dist;
        const minCamY = Math.max(getGroundHeight(sx, sz) + 0.42, 0.35);
        if (sy < minCamY) {
          bestDist = Math.max(this.minDistance, dist - 0.35);
          break;
        }
      }
    } else if (dir.y < -1e-4) {
      const groundHitDist = (0.36 - origin.y) / dir.y;
      if (groundHitDist > 0 && groundHitDist < bestDist) {
        bestDist = groundHitDist;
      }
    }

    if (!colliders) {
      return Math.max(this.minDistance, bestDist);
    }

    const margin = 0.24;

    // Raycast analítico contra caixas (muros/ruínas) e OBBs (paredes construídas)
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];

      if (col.type === 'box') {
        if (col.maxY - col.minY < 1.1) continue;

        const hit = this._intersectRayAABB(
          origin,
          dir,
          col.minX - margin,
          col.maxX + margin,
          col.minY - margin,
          col.maxY + margin,
          col.minZ - margin,
          col.maxZ + margin,
          bestDist
        );

        if (hit !== null && hit < bestDist) {
          bestDist = hit;
        }
      } else if (col.type === 'obb') {
        if (col.blockCamera === false || col.maxY - col.minY < 1.1) continue;

        const oxW = origin.x - col.cx;
        const ozW = origin.z - col.cz;
        const localOrigin = {
          x: oxW * col.cos - ozW * col.sin,
          y: origin.y,
          z: oxW * col.sin + ozW * col.cos,
        };
        const localDir = {
          x: dir.x * col.cos - dir.z * col.sin,
          y: dir.y,
          z: dir.x * col.sin + dir.z * col.cos,
        };

        const hit = this._intersectRayAABB(
          localOrigin,
          localDir,
          -col.halfW - margin,
          col.halfW + margin,
          col.minY - margin,
          col.maxY + margin,
          -col.halfD - margin,
          col.halfD + margin,
          bestDist
        );

        if (hit !== null && hit < bestDist) {
          bestDist = hit;
        }
      }
    }

    return Math.max(this.minDistance, bestDist);
  }

  _intersectRayAABB(origin, dir, minX, maxX, minY, maxY, minZ, maxZ, maxDist) {
    let tMin = 0;
    let tMax = maxDist;

    const axes = [
      [origin.x, dir.x, minX, maxX],
      [origin.y, dir.y, minY, maxY],
      [origin.z, dir.z, minZ, maxZ],
    ];

    for (let i = 0; i < 3; i++) {
      const [o, d, bMin, bMax] = axes[i];
      if (Math.abs(d) < 1e-6) {
        if (o < bMin || o > bMax) return null;
      } else {
        let t1 = (bMin - o) / d;
        let t2 = (bMax - o) / d;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return null;
      }
    }

    return tMin > 0.05 ? tMin : null;
  }

  getForwardVector(target) {
    return target.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  getRightVector(target) {
    return target.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }
}
