import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSeededRandom, hashCoords } from './Noise.js';
import { WATER_LEVEL, getBiomePropConfig } from './BiomeSystem.js';

export const CHUNK_SIZE = 48;
export const CHUNK_SEGMENTS = 24;
export const LOAD_RADIUS = 3;
export const UNLOAD_RADIUS = 4;

const MAX_CHUNKS_PER_FRAME = 2;

function prepareGeo(geo) {
  let result = geo;
  if (result.index) {
    result = result.toNonIndexed();
    geo.dispose();
  }
  if (result.attributes.uv) {
    result.deleteAttribute('uv');
  }
  result.computeVertexNormals();
  return result;
}

export class ChunkManager {
  constructor(scene, worldGenerator, harvestedIds = new Set()) {
    this.scene = scene;
    this.worldGenerator = worldGenerator;
    this.harvestedIds = harvestedIds;

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.chunks = new Map();
    this._loadQueue = [];
    this._lastPlayerChunkX = null;
    this._lastPlayerChunkZ = null;
    this._nearbyColliders = [];
    this._nearbyResources = [];
    this.landmarkColliders = [];

    this._waterTime = 0;
    this._campfireTime = 0;
    this._tmpNormal = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._dummy = new THREE.Object3D();

    // Utilitários pré-alocados para remoção e tremor de impacto sem GC
    this._zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    this._shakePos = new THREE.Vector3();
    this._shakeQuat = new THREE.Quaternion();
    this._shakeScale = new THREE.Vector3();
    this._shakeEuler = new THREE.Euler();
    this._shakeDeltaQuat = new THREE.Quaternion();
    this._shakeMat = new THREE.Matrix4();

    this._initSharedAssets();
    this._setupWater();
    this._buildSpawnLandmark();
  }

  _initSharedAssets() {
    // Tronco de carvalho (base em -0.35 para nunca flutuar em declives)
    const oakTrunk = new THREE.CylinderGeometry(0.24, 0.37, 2.7, 6);
    oakTrunk.translate(0, 1.0, 0);
    this.oakTrunkGeo = prepareGeo(oakTrunk);

    // Copa de carvalho (3 volumes low-poly mesclados)
    const oakMain = new THREE.DodecahedronGeometry(1.55, 0);
    oakMain.translate(0, 3.35, 0);
    const oakSideA = new THREE.DodecahedronGeometry(1.08, 0);
    oakSideA.translate(0.9, 2.95, 0.42);
    const oakSideB = new THREE.DodecahedronGeometry(0.98, 0);
    oakSideB.translate(-0.82, 3.05, -0.45);
    this.oakCrownGeo = mergeGeometries([
      prepareGeo(oakMain),
      prepareGeo(oakSideA),
      prepareGeo(oakSideB),
    ]);

    // Tronco de pinheiro
    const pineTrunk = new THREE.CylinderGeometry(0.19, 0.31, 1.9, 6);
    pineTrunk.translate(0, 0.6, 0);
    this.pineTrunkGeo = prepareGeo(pineTrunk);

    // Copa de pinheiro (3 cones empilhados)
    const p1 = new THREE.ConeGeometry(1.62, 2.15, 7);
    p1.translate(0, 2.15, 0);
    const p2 = new THREE.ConeGeometry(1.26, 1.95, 7);
    p2.translate(0, 3.35, 0);
    const p3 = new THREE.ConeGeometry(0.86, 1.7, 7);
    p3.translate(0, 4.45, 0);
    this.pineCrownGeo = mergeGeometries([
      prepareGeo(p1),
      prepareGeo(p2),
      prepareGeo(p3),
    ]);

    // Rocha estilizada
    const rock = new THREE.DodecahedronGeometry(0.95, 0);
    rock.scale(1.12, 0.74, 0.96);
    rock.translate(0, 0.22, 0);
    this.rockGeo = prepareGeo(rock);

    // Arbusto
    const b1 = new THREE.DodecahedronGeometry(0.48, 0);
    b1.translate(0, 0.34, 0);
    const b2 = new THREE.DodecahedronGeometry(0.38, 0);
    b2.translate(0.34, 0.24, 0.14);
    const b3 = new THREE.DodecahedronGeometry(0.35, 0);
    b3.translate(-0.28, 0.22, -0.18);
    this.bushGeo = mergeGeometries([
      prepareGeo(b1),
      prepareGeo(b2),
      prepareGeo(b3),
    ]);

    // Graveto caído (elevado o suficiente para ficar visível acima da grama)
    const stMain = new THREE.CylinderGeometry(0.048, 0.068, 1.05, 5);
    stMain.rotateZ(Math.PI * 0.44);
    stMain.translate(0, 0.24, 0);
    const stFork = new THREE.CylinderGeometry(0.032, 0.045, 0.46, 5);
    stFork.rotateZ(-0.52);
    stFork.rotateY(0.55);
    stFork.translate(0.18, 0.34, 0.08);
    this.stickGeo = mergeGeometries([
      prepareGeo(stMain),
      prepareGeo(stFork),
    ]);

    // Aglomerado de pedrinhas soltas (visível acima da grama rasteira)
    const pb1 = new THREE.DodecahedronGeometry(0.24, 0);
    pb1.scale(1.15, 0.85, 0.95);
    pb1.translate(-0.08, 0.16, 0.04);
    const pb2 = new THREE.DodecahedronGeometry(0.17, 0);
    pb2.scale(1.05, 0.78, 1.1);
    pb2.translate(0.2, 0.12, -0.06);
    const pb3 = new THREE.DodecahedronGeometry(0.15, 0);
    pb3.scale(1.1, 0.72, 0.9);
    pb3.translate(0.06, 0.11, 0.18);
    this.pebbleGeo = mergeGeometries([
      prepareGeo(pb1),
      prepareGeo(pb2),
      prepareGeo(pb3),
    ]);

    // Materiais compartilhados entre todos os chunks
    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.02,
    });
    this.trunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.03,
      flatShading: true,
    });
    this.foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
      flatShading: true,
    });
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    });
    this.stickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    });

    // Paleta pré-alocada para variação orgânica via instanceColor
    this._oakTrunkPalette = [
      new THREE.Color(0x6d472a),
      new THREE.Color(0x5e3c23),
      new THREE.Color(0x785032),
    ];
    this._pineTrunkPalette = [
      new THREE.Color(0x543823),
      new THREE.Color(0x472e1c),
      new THREE.Color(0x614029),
    ];
    this._oakCrownPalette = [
      new THREE.Color(0x5da642),
      new THREE.Color(0x74b54a),
      new THREE.Color(0x488a3a),
      new THREE.Color(0x6ca13c),
    ];
    this._pineCrownPalette = [
      new THREE.Color(0x2f6b3e),
      new THREE.Color(0x275935),
      new THREE.Color(0x3a7a47),
    ];
    this._rockPalette = [
      new THREE.Color(0x7d8388),
      new THREE.Color(0x6c7275),
      new THREE.Color(0x8d928e),
      new THREE.Color(0x727a72),
    ];
    this._bushPalette = [
      new THREE.Color(0x4c913b),
      new THREE.Color(0x3e7d36),
      new THREE.Color(0x5fa143),
    ];
    this._stickPalette = [
      new THREE.Color(0x8a5b32),
      new THREE.Color(0x9c6a3b),
      new THREE.Color(0x7a4e2a),
    ];
    this._pebblePalette = [
      new THREE.Color(0xa6adb2),
      new THREE.Color(0x9aa3a8),
      new THREE.Color(0xb5bab8),
    ];
  }

  _setupWater() {
    const waterSize = 384;
    const waterSegments = 24;
    const waterGeo = new THREE.PlaneGeometry(
      waterSize,
      waterSize,
      waterSegments,
      waterSegments
    );
    waterGeo.rotateX(-Math.PI / 2);

    const pos = waterGeo.attributes.position;
    this._waterBaseX = new Float32Array(pos.count);
    this._waterBaseZ = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      this._waterBaseX[i] = pos.getX(i);
      this._waterBaseZ[i] = pos.getZ(i);
    }

    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x2c8fb8,
      roughness: 0.22,
      metalness: 0.14,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = WATER_LEVEL;
    this.waterMesh.receiveShadow = true;
    this.waterMesh.castShadow = false;
    this.waterMesh.renderOrder = 1;
    this.scene.add(this.waterMesh);
  }

  _buildSpawnLandmark() {
    const landmark = new THREE.Group();
    const stoneMain = new THREE.MeshStandardMaterial({
      color: 0x8b9094,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true,
    });
    const stoneDark = new THREE.MeshStandardMaterial({
      color: 0x6b7075,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    });
    const stoneTrim = new THREE.MeshStandardMaterial({
      color: 0xa4a9ab,
      roughness: 0.86,
      metalness: 0.04,
      flatShading: true,
    });
    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x5c9643,
      roughness: 0.88,
      flatShading: true,
    });
    const logMat = new THREE.MeshStandardMaterial({
      color: 0x593720,
      roughness: 0.92,
      flatShading: true,
    });

    // Arco de pedra medieval como marco visual da origem (0, -2.5)
    const archZ = -2.5;
    const archY = this.worldGenerator.getTerrainHeight(0, archZ);
    const leftX = -2.4;
    const rightX = 2.4;
    const pillarW = 1.15;
    const pillarD = 1.15;
    const pillarH = 4.2;

    const addArchPillar = (px) => {
      const pBaseY = this.worldGenerator.getTerrainHeight(px, archZ) - 0.35;
      const totalH = archY + pillarH - pBaseY;

      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(pillarW, totalH, pillarD),
        stoneDark
      );
      pillar.position.set(px, pBaseY + totalH * 0.5, archZ);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      landmark.add(pillar);

      const pedestal = new THREE.Mesh(
        new THREE.BoxGeometry(pillarW + 0.28, 0.55, pillarD + 0.28),
        stoneMain
      );
      pedestal.position.set(px, pBaseY + 0.45, archZ);
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      landmark.add(pedestal);

      this.landmarkColliders.push({
        type: 'box',
        minX: px - pillarW * 0.5,
        maxX: px + pillarW * 0.5,
        minY: pBaseY,
        maxY: archY + pillarH,
        minZ: archZ - pillarD * 0.5,
        maxZ: archZ + pillarD * 0.5,
      });
    };

    addArchPillar(leftX);
    addArchPillar(rightX);

    const lintelW = 6.4;
    const lintelH = 0.85;
    const lintelD = 1.38;
    const lintelMinY = archY + pillarH - 0.1;

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(lintelW, lintelH, lintelD),
      stoneMain
    );
    lintel.position.set(0, lintelMinY + lintelH * 0.5, archZ);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    landmark.add(lintel);

    const keystone = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.05, 1.52),
      stoneTrim
    );
    keystone.position.set(0, lintelMinY + lintelH * 0.56, archZ);
    keystone.castShadow = true;
    keystone.receiveShadow = true;
    landmark.add(keystone);

    const mossPatch = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.14, 0.9),
      mossMat
    );
    mossPatch.position.set(-1.35, lintelMinY + lintelH + 0.03, archZ + 0.15);
    mossPatch.receiveShadow = true;
    landmark.add(mossPatch);

    this.landmarkColliders.push({
      type: 'box',
      minX: -lintelW * 0.5,
      maxX: lintelW * 0.5,
      minY: lintelMinY,
      maxY: lintelMinY + lintelH,
      minZ: archZ - lintelD * 0.5,
      maxZ: archZ + lintelD * 0.5,
    });

    // Pedras de ruína quebradas ao lado do arco
    const ruinPillarLeft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.52, 1.75, 7),
      stoneMain
    );
    const rpLY = this.worldGenerator.getTerrainHeight(-5.2, -1.2);
    ruinPillarLeft.position.set(-5.2, rpLY + 0.72, -1.2);
    ruinPillarLeft.castShadow = true;
    ruinPillarLeft.receiveShadow = true;
    landmark.add(ruinPillarLeft);
    this.landmarkColliders.push({
      type: 'cylinder',
      x: -5.2,
      z: -1.2,
      radius: 0.52,
      minY: rpLY - 0.5,
      maxY: rpLY + 1.6,
    });

    const ruinPillarRight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, 1.15, 7),
      stoneDark
    );
    const rpRY = this.worldGenerator.getTerrainHeight(5.1, -3.4);
    ruinPillarRight.position.set(5.1, rpRY + 0.42, -3.4);
    ruinPillarRight.castShadow = true;
    ruinPillarRight.receiveShadow = true;
    landmark.add(ruinPillarRight);
    this.landmarkColliders.push({
      type: 'cylinder',
      x: 5.1,
      z: -3.4,
      radius: 0.48,
      minY: rpRY - 0.5,
      maxY: rpRY + 1.0,
    });

    // Fogueira medieval acesa à frente do arco (0, 1.2)
    const fireX = 0;
    const fireZ = 1.2;
    const fireY = this.worldGenerator.getTerrainHeight(fireX, fireZ);

    const ringCount = 8;
    const ringRadius = 0.72;
    const fireStoneGeo = new THREE.DodecahedronGeometry(0.22, 0);
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2;
      const sx = fireX + Math.cos(a) * ringRadius;
      const sz = fireZ + Math.sin(a) * ringRadius;
      const s = new THREE.Mesh(fireStoneGeo, stoneDark);
      s.position.set(sx, fireY + 0.08, sz);
      s.scale.set(1.15, 0.72, 1.05);
      s.rotation.y = a;
      s.castShadow = true;
      s.receiveShadow = true;
      landmark.add(s);
    }

    const logGeo = new THREE.CylinderGeometry(0.08, 0.09, 1.05, 6);
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(logGeo, logMat);
      log.position.set(fireX, fireY + 0.14, fireZ);
      log.rotation.z = Math.PI * 0.46;
      log.rotation.y = (i / 3) * Math.PI + 0.3;
      log.castShadow = true;
      landmark.add(log);
    }

    const emberMat = new THREE.MeshStandardMaterial({
      color: 0x3b1a0e,
      emissive: 0xff5a1f,
      emissiveIntensity: 1.6,
      roughness: 0.9,
      flatShading: true,
    });
    const embers = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.56, 0.12, 8),
      emberMat
    );
    embers.position.set(fireX, fireY + 0.05, fireZ);
    landmark.add(embers);

    this._flameOuter = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.85, 6),
      new THREE.MeshBasicMaterial({
        color: 0xff8c2b,
        transparent: true,
        opacity: 0.88,
      })
    );
    this._flameOuter.position.set(fireX, fireY + 0.5, fireZ);
    landmark.add(this._flameOuter);

    this._flameInner = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.56, 5),
      new THREE.MeshBasicMaterial({
        color: 0xffe478,
        transparent: true,
        opacity: 0.94,
      })
    );
    this._flameInner.position.set(fireX, fireY + 0.42, fireZ);
    landmark.add(this._flameInner);

    this._campfireLight = new THREE.PointLight(0xff8c38, 1.5, 16, 1.8);
    this._campfireLight.position.set(fireX, fireY + 1.05, fireZ);
    this._campfireLight.castShadow = false;
    landmark.add(this._campfireLight);

    this.landmarkColliders.push({
      type: 'cylinder',
      x: fireX,
      z: fireZ,
      radius: 0.78,
      minY: fireY - 0.5,
      maxY: fireY + 0.75,
    });

    this.spawnLandmark = landmark;
    this.scene.add(this.spawnLandmark);
  }

  getChunkCoords(x, z) {
    return {
      cx: Math.floor(x / CHUNK_SIZE),
      cz: Math.floor(z / CHUNK_SIZE),
    };
  }

  _chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  initAround(x, z) {
    const { cx: pcx, cz: pcz } = this.getChunkCoords(x, z);
    this._lastPlayerChunkX = pcx;
    this._lastPlayerChunkZ = pcz;

    for (let dz = -LOAD_RADIUS; dz <= LOAD_RADIUS; dz++) {
      for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = this._chunkKey(cx, cz);
        if (!this.chunks.has(key)) {
          this._buildChunk(cx, cz);
        }
      }
    }

    this.waterMesh.position.x = pcx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
    this.waterMesh.position.z = pcz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
  }

  update(playerX, playerZ, delta, dayNightCycle) {
    const { cx: pcx, cz: pcz } = this.getChunkCoords(playerX, playerZ);

    if (pcx !== this._lastPlayerChunkX || pcz !== this._lastPlayerChunkZ) {
      this._lastPlayerChunkX = pcx;
      this._lastPlayerChunkZ = pcz;

      // Descarrega chunks distantes fazendo .dispose() para evitar vazamento de memória
      for (const [key, chunk] of this.chunks.entries()) {
        if (
          Math.abs(chunk.cx - pcx) > UNLOAD_RADIUS ||
          Math.abs(chunk.cz - pcz) > UNLOAD_RADIUS
        ) {
          this._unloadChunk(key);
        }
      }

      // Reconstroi fila ordenada pelos chunks mais próximos
      this._loadQueue.length = 0;
      for (let dz = -LOAD_RADIUS; dz <= LOAD_RADIUS; dz++) {
        for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          const key = this._chunkKey(cx, cz);
          if (!this.chunks.has(key)) {
            this._loadQueue.push({
              cx,
              cz,
              distSq: dx * dx + dz * dz,
            });
          }
        }
      }
      this._loadQueue.sort((a, b) => a.distSq - b.distSq);

      // Mantém o plano de água centralizado no chunk atual do jogador
      this.waterMesh.position.x = pcx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
      this.waterMesh.position.z = pcz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
    }

    // Limita geração a no máximo 2 chunks por frame para manter 60 FPS estáveis
    let built = 0;
    while (this._loadQueue.length > 0 && built < MAX_CHUNKS_PER_FRAME) {
      const next = this._loadQueue.shift();
      const key = this._chunkKey(next.cx, next.cz);
      if (!this.chunks.has(key)) {
        this._buildChunk(next.cx, next.cz);
        built++;
      }
    }

    // Atualiza cor e ondulação suave da água
    this._waterTime += delta;
    if (dayNightCycle) {
      this.waterMat.color.copy(dayNightCycle.waterColor);
    }

    const waterPos = this.waterMesh.geometry.attributes.position;
    const t = this._waterTime;
    const baseWX = this.waterMesh.position.x;
    const baseWZ = this.waterMesh.position.z;
    for (let i = 0; i < waterPos.count; i++) {
      const wx = baseWX + this._waterBaseX[i];
      const wz = baseWZ + this._waterBaseZ[i];
      const wave =
        Math.sin(wx * 0.14 + t * 1.4) * 0.08 +
        Math.cos(wz * 0.12 + t * 1.1) * 0.06;
      waterPos.setY(i, wave);
    }
    waterPos.needsUpdate = true;

    // Animação da fogueira do spawn quando próximo da origem
    const originDistSq = playerX * playerX + playerZ * playerZ;
    if (originDistSq < 60 * 60) {
      this._campfireTime += delta;
      const flicker =
        1.0 +
        Math.sin(this._campfireTime * 11.3) * 0.12 +
        Math.cos(this._campfireTime * 17.7) * 0.08;
      this._flameOuter.scale.set(
        0.95 + Math.sin(this._campfireTime * 9.1) * 0.08,
        flicker,
        0.95 + Math.cos(this._campfireTime * 10.4) * 0.08
      );
      this._flameInner.scale.set(
        1.0,
        0.92 + Math.cos(this._campfireTime * 14.5) * 0.16,
        1.0
      );

      const nightBoost = dayNightCycle ? dayNightCycle.nightFactor : 0;
      this._campfireLight.intensity = (1.6 + nightBoost * 5.2) * flicker;
      this._campfireLight.visible = true;
    } else {
      this._campfireLight.visible = false;
    }
  }

  _buildChunk(cx, cz) {
    const key = this._chunkKey(cx, cz);
    const originX = cx * CHUNK_SIZE;
    const originZ = cz * CHUNK_SIZE;

    const group = new THREE.Group();
    group.position.set(originX, 0, originZ);

    // 1. Malha do terreno usando a mesma getTerrainHeight/getTerrainNormal nas bordas (sem frestas)
    const terrainGeo = new THREE.PlaneGeometry(
      CHUNK_SIZE,
      CHUNK_SIZE,
      CHUNK_SEGMENTS,
      CHUNK_SEGMENTS
    );
    terrainGeo.rotateX(-Math.PI / 2);
    terrainGeo.translate(CHUNK_SIZE * 0.5, 0, CHUNK_SIZE * 0.5);

    const pos = terrainGeo.attributes.position;
    const normals = terrainGeo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const wx = originX + pos.getX(i);
      const wz = originZ + pos.getZ(i);

      const wy = this.worldGenerator.getTerrainHeight(wx, wz);
      pos.setY(i, wy);

      this.worldGenerator.getTerrainNormal(wx, wz, this._tmpNormal);
      normals.setXYZ(i, this._tmpNormal.x, this._tmpNormal.y, this._tmpNormal.z);

      const slope = 1.0 - this._tmpNormal.y;
      this.worldGenerator.getVertexColor(wx, wz, wy, slope, this._tmpColor);
      colors[i * 3] = this._tmpColor.r;
      colors[i * 3 + 1] = this._tmpColor.g;
      colors[i * 3 + 2] = this._tmpColor.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeBoundingBox();
    terrainGeo.computeBoundingSphere();

    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = false;
    group.add(terrainMesh);

    // 2. Geração determinística de objetos com InstancedMesh + metadados prontos para Fase 3
    const rand = createSeededRandom(
      hashCoords(cx, cz, 101, this.worldGenerator.seed)
    );

    const oakTransforms = [];
    const oakTrunkColors = [];
    const oakCrownColors = [];

    const pineTransforms = [];
    const pineTrunkColors = [];
    const pineCrownColors = [];

    const rockTransforms = [];
    const rockColors = [];

    const bushTransforms = [];
    const bushColors = [];

    const stickTransforms = [];
    const stickColors = [];

    const pebbleTransforms = [];
    const pebbleColors = [];

    const oakResources = [];
    const pineResources = [];
    const rockResources = [];
    const bushResources = [];
    const stickResources = [];
    const pebbleResources = [];

    const colliders = [];
    const resources = [];
    const occupied = [];

    const isOccupied = (lx, lz, minDist) => {
      const minSq = minDist * minDist;
      for (let i = 0; i < occupied.length; i++) {
        const o = occupied[i];
        const dx = lx - o.x;
        const dz = lz - o.z;
        if (dx * dx + dz * dz < minSq) return true;
      }
      return false;
    };

    // Grade jittered 8x8 -> até 64 candidatos bem distribuídos por chunk
    const cells = 8;
    const cellSize = CHUNK_SIZE / cells;
    let resIndex = 0;

    for (let gz = 0; gz < cells; gz++) {
      for (let gx = 0; gx < cells; gx++) {
        const lx = (gx + 0.15 + rand() * 0.7) * cellSize;
        const lz = (gz + 0.15 + rand() * 0.7) * cellSize;
        const wx = originX + lx;
        const wz = originZ + lz;

        // Mantém a clareira central do spawn livre ao redor do arco/fogueira
        if (wx * wx + wz * wz < 13.5 * 13.5) continue;

        const wy = this.worldGenerator.getTerrainHeight(wx, wz);
        if (wy < WATER_LEVEL + 0.25) continue;

        this.worldGenerator.getTerrainNormal(wx, wz, this._tmpNormal);
        const slope = 1.0 - this._tmpNormal.y;
        const biome = this.worldGenerator.getBiomeAt(wx, wz, wy, slope);
        const cfg = getBiomePropConfig(biome.id);

        const roll = rand();
        const oakEnd = cfg.oakWeight;
        const pineEnd = oakEnd + cfg.pineWeight;
        const rockEnd = pineEnd + cfg.rockWeight;
        const bushEnd = rockEnd + cfg.bushWeight;

        if (roll < oakEnd && slope < 0.46) {
          if (isOccupied(lx, lz, cfg.treeSpacing)) continue;
          const scale = 0.85 + rand() * 0.5;
          const rotX = (rand() - 0.5) * 0.06;
          const rotY = rand() * Math.PI * 2;
          const rotZ = (rand() - 0.5) * 0.06;
          const scaleY = scale * (0.92 + rand() * 0.2);
          const trunkCol = this._oakTrunkPalette[Math.floor(rand() * this._oakTrunkPalette.length)];
          const crownCol = this._oakCrownPalette[Math.floor(rand() * this._oakCrownPalette.length)];
          const radius = 0.4 * scale;
          const id = `${cx}_${cz}_t_${resIndex++}`;

          occupied.push({ x: lx, z: lz, r: radius + 1.2 });
          if (this.harvestedIds.has(id)) continue;

          this._dummy.position.set(lx, wy, lz);
          this._dummy.rotation.set(rotX, rotY, rotZ);
          this._dummy.scale.set(scale, scaleY, scale);
          this._dummy.updateMatrix();
          const baseMatrix = this._dummy.matrix.clone();
          const idx = oakTransforms.length;
          oakTransforms.push(baseMatrix);
          oakTrunkColors.push(trunkCol);
          oakCrownColors.push(crownCol);

          const collider = {
            type: 'cylinder',
            x: wx,
            z: wz,
            radius,
            minY: wy - 0.5,
            maxY: wy + 3.2 * scale,
          };
          colliders.push(collider);
          const res = {
            id,
            type: 'tree',
            variant: 'oak',
            x: wx,
            y: wy,
            z: wz,
            radius,
            scale,
            hp: 100,
            maxHp: 100,
            chunkKey: key,
            baseMatrix,
            collider,
            meshRefs: [],
            instanceIndex: idx,
            harvested: false,
          };
          resources.push(res);
          oakResources.push(res);
        } else if (roll < pineEnd && slope < 0.52) {
          if (isOccupied(lx, lz, cfg.treeSpacing * 0.9)) continue;
          const scale = 0.85 + rand() * 0.55;
          const rotX = (rand() - 0.5) * 0.05;
          const rotY = rand() * Math.PI * 2;
          const rotZ = (rand() - 0.5) * 0.05;
          const scaleY = scale * (0.92 + rand() * 0.25);
          const trunkCol = this._pineTrunkPalette[Math.floor(rand() * this._pineTrunkPalette.length)];
          const crownCol = this._pineCrownPalette[Math.floor(rand() * this._pineCrownPalette.length)];
          const radius = 0.36 * scale;
          const id = `${cx}_${cz}_t_${resIndex++}`;

          occupied.push({ x: lx, z: lz, r: radius + 1.1 });
          if (this.harvestedIds.has(id)) continue;

          this._dummy.position.set(lx, wy, lz);
          this._dummy.rotation.set(rotX, rotY, rotZ);
          this._dummy.scale.set(scale, scaleY, scale);
          this._dummy.updateMatrix();
          const baseMatrix = this._dummy.matrix.clone();
          const idx = pineTransforms.length;
          pineTransforms.push(baseMatrix);
          pineTrunkColors.push(trunkCol);
          pineCrownColors.push(crownCol);

          const collider = {
            type: 'cylinder',
            x: wx,
            z: wz,
            radius,
            minY: wy - 0.5,
            maxY: wy + 4.8 * scale,
          };
          colliders.push(collider);
          const res = {
            id,
            type: 'tree',
            variant: 'pine',
            x: wx,
            y: wy,
            z: wz,
            radius,
            scale,
            hp: 100,
            maxHp: 100,
            chunkKey: key,
            baseMatrix,
            collider,
            meshRefs: [],
            instanceIndex: idx,
            harvested: false,
          };
          resources.push(res);
          pineResources.push(res);
        } else if (roll < rockEnd && slope < 0.65) {
          if (isOccupied(lx, lz, 3.0)) continue;
          const scale = 0.65 + rand() * 0.95;
          const rotX = (rand() - 0.5) * 0.3;
          const rotY = rand() * Math.PI * 2;
          const rotZ = (rand() - 0.5) * 0.3;
          const sx = scale * (0.88 + rand() * 0.3);
          const sy = scale * (0.78 + rand() * 0.42);
          const sz = scale * (0.88 + rand() * 0.3);
          const rockCol = this._rockPalette[Math.floor(rand() * this._rockPalette.length)];
          const radius = 0.85 * scale;
          const id = `${cx}_${cz}_r_${resIndex++}`;

          occupied.push({ x: lx, z: lz, r: radius + 0.6 });
          if (this.harvestedIds.has(id)) continue;

          this._dummy.position.set(lx, wy - 0.08 * scale, lz);
          this._dummy.rotation.set(rotX, rotY, rotZ);
          this._dummy.scale.set(sx, sy, sz);
          this._dummy.updateMatrix();
          const baseMatrix = this._dummy.matrix.clone();
          const idx = rockTransforms.length;
          rockTransforms.push(baseMatrix);
          rockColors.push(rockCol);

          const collider = {
            type: 'cylinder',
            x: wx,
            z: wz,
            radius,
            minY: wy - 0.5,
            maxY: wy + 0.95 * scale,
          };
          colliders.push(collider);
          const res = {
            id,
            type: 'rock',
            variant: 'boulder',
            x: wx,
            y: wy,
            z: wz,
            radius,
            scale,
            hp: 100,
            maxHp: 100,
            chunkKey: key,
            baseMatrix,
            collider,
            meshRefs: [],
            instanceIndex: idx,
            harvested: false,
          };
          resources.push(res);
          rockResources.push(res);
        } else if (roll < bushEnd && slope < 0.48) {
          if (isOccupied(lx, lz, 1.8)) continue;
          const scale = 0.72 + rand() * 0.58;
          const rotY = rand() * Math.PI * 2;
          const sy = scale * (0.85 + rand() * 0.25);
          const bushCol = this._bushPalette[Math.floor(rand() * this._bushPalette.length)];
          const id = `${cx}_${cz}_b_${resIndex++}`;

          if (this.harvestedIds.has(id)) continue;

          this._dummy.position.set(lx, wy - 0.04, lz);
          this._dummy.rotation.set(0, rotY, 0);
          this._dummy.scale.set(scale, sy, scale);
          this._dummy.updateMatrix();
          const baseMatrix = this._dummy.matrix.clone();
          const idx = bushTransforms.length;
          bushTransforms.push(baseMatrix);
          bushColors.push(bushCol);

          const res = {
            id,
            type: 'bush',
            variant: 'shrub',
            x: wx,
            y: wy,
            z: wz,
            radius: 0.55 * scale,
            scale,
            hp: 1,
            maxHp: 1,
            chunkKey: key,
            baseMatrix,
            collider: null,
            meshRefs: [],
            instanceIndex: idx,
            harvested: false,
          };
          resources.push(res);
          bushResources.push(res);
        }
      }
    }

    // 3. Passada determinística separada para coletáveis de chão (gravetos e pedrinhas)
    const pickupRand = createSeededRandom(
      hashCoords(cx, cz, 209, this.worldGenerator.seed)
    );
    const pCells = 4;
    const pCellSize = CHUNK_SIZE / pCells;
    let pickupIdx = 0;

    for (let pz = 0; pz < pCells; pz++) {
      for (let px = 0; px < pCells; px++) {
        const lx = (px + 0.16 + pickupRand() * 0.68) * pCellSize;
        const lz = (pz + 0.16 + pickupRand() * 0.68) * pCellSize;
        const wx = originX + lx;
        const wz = originZ + lz;
        const roll = pickupRand();
        const rotY = pickupRand() * Math.PI * 2;
        const tilt = (pickupRand() - 0.5) * 0.14;
        const scale = 0.88 + pickupRand() * 0.34;
        const colorPick = pickupRand();

        // Evita apenas o centro imediato do arco/fogueira para deixar gravetos/pedrinhas por perto
        if (wx * wx + wz * wz < 5.5 * 5.5) continue;

        const wy = this.worldGenerator.getTerrainHeight(wx, wz);
        if (wy < WATER_LEVEL + 0.35) continue;

        this.worldGenerator.getTerrainNormal(wx, wz, this._tmpNormal);
        const slope = 1.0 - this._tmpNormal.y;
        if (slope > 0.55) continue;

        const biome = this.worldGenerator.getBiomeAt(wx, wz, wy, slope);
        if (biome.id !== 'meadow' && biome.id !== 'forest' && biome.id !== 'hills') {
          continue;
        }
        if (isOccupied(lx, lz, 1.35)) continue;

        const stickChance = biome.id === 'forest' ? 0.52 : biome.id === 'meadow' ? 0.38 : 0.24;
        const pebbleChance = biome.id === 'hills' ? 0.48 : biome.id === 'meadow' ? 0.32 : 0.22;

        if (roll < stickChance) {
          const id = `${cx}_${cz}_s_${pickupIdx++}`;
          if (this.harvestedIds.has(id)) continue;

          this._dummy.position.set(lx, wy, lz);
          this._dummy.rotation.set(tilt, rotY, tilt * 0.6);
          this._dummy.scale.set(scale, scale, scale);
          this._dummy.updateMatrix();
          const baseMatrix = this._dummy.matrix.clone();
          const idx = stickTransforms.length;
          stickTransforms.push(baseMatrix);
          stickColors.push(
            this._stickPalette[Math.floor(colorPick * this._stickPalette.length)]
          );

          const res = {
            id,
            type: 'stick',
            variant: 'twig',
            x: wx,
            y: wy + 0.22,
            z: wz,
            radius: 0.45 * scale,
            scale,
            hp: 1,
            maxHp: 1,
            chunkKey: key,
            baseMatrix,
            collider: null,
            meshRefs: [],
            instanceIndex: idx,
            harvested: false,
          };
          resources.push(res);
          stickResources.push(res);
        } else if (roll < stickChance + pebbleChance) {
          const id = `${cx}_${cz}_p_${pickupIdx++}`;
          if (this.harvestedIds.has(id)) continue;

          this._dummy.position.set(lx, wy, lz);
          this._dummy.rotation.set(0, rotY, 0);
          this._dummy.scale.set(scale, scale, scale);
          this._dummy.updateMatrix();
          const baseMatrix = this._dummy.matrix.clone();
          const idx = pebbleTransforms.length;
          pebbleTransforms.push(baseMatrix);
          pebbleColors.push(
            this._pebblePalette[Math.floor(colorPick * this._pebblePalette.length)]
          );

          const res = {
            id,
            type: 'pebble',
            variant: 'stones',
            x: wx,
            y: wy + 0.16,
            z: wz,
            radius: 0.42 * scale,
            scale,
            hp: 1,
            maxHp: 1,
            chunkKey: key,
            baseMatrix,
            collider: null,
            meshRefs: [],
            instanceIndex: idx,
            harvested: false,
          };
          resources.push(res);
          pebbleResources.push(res);
        }
      }
    }

    const instancedMeshes = [];
    const addInstanced = (geo, mat, matrices, colorsList, castShadow, receiveShadow) => {
      if (matrices.length === 0) return null;
      const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      for (let i = 0; i < matrices.length; i++) {
        mesh.setMatrixAt(i, matrices[i]);
        mesh.setColorAt(i, colorsList[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
      mesh.computeBoundingSphere();
      group.add(mesh);
      instancedMeshes.push(mesh);
      return mesh;
    };

    const attachMeshRef = (list, mesh) => {
      if (!mesh) return;
      for (let i = 0; i < list.length; i++) {
        list[i].meshRefs.push({ mesh, index: list[i].instanceIndex });
      }
    };

    const oakTrunkMesh = addInstanced(this.oakTrunkGeo, this.trunkMat, oakTransforms, oakTrunkColors, true, true);
    const oakCrownMesh = addInstanced(this.oakCrownGeo, this.foliageMat, oakTransforms, oakCrownColors, true, true);
    attachMeshRef(oakResources, oakTrunkMesh);
    attachMeshRef(oakResources, oakCrownMesh);

    const pineTrunkMesh = addInstanced(this.pineTrunkGeo, this.trunkMat, pineTransforms, pineTrunkColors, true, true);
    const pineCrownMesh = addInstanced(this.pineCrownGeo, this.foliageMat, pineTransforms, pineCrownColors, true, true);
    attachMeshRef(pineResources, pineTrunkMesh);
    attachMeshRef(pineResources, pineCrownMesh);

    const rockMesh = addInstanced(this.rockGeo, this.rockMat, rockTransforms, rockColors, true, true);
    attachMeshRef(rockResources, rockMesh);

    const bushMesh = addInstanced(this.bushGeo, this.foliageMat, bushTransforms, bushColors, false, true);
    attachMeshRef(bushResources, bushMesh);

    const stickMesh = addInstanced(this.stickGeo, this.stickMat, stickTransforms, stickColors, false, true);
    attachMeshRef(stickResources, stickMesh);

    const pebbleMesh = addInstanced(this.pebbleGeo, this.rockMat, pebbleTransforms, pebbleColors, false, true);
    attachMeshRef(pebbleResources, pebbleMesh);

    this.worldGroup.add(group);
    this.chunks.set(key, {
      cx,
      cz,
      group,
      terrainGeometry: terrainGeo,
      instancedMeshes,
      colliders,
      resources,
    });
  }

  _unloadChunk(key) {
    const chunk = this.chunks.get(key);
    if (!chunk) return;

    this.worldGroup.remove(chunk.group);
    chunk.terrainGeometry.dispose();
    for (let i = 0; i < chunk.instancedMeshes.length; i++) {
      chunk.instancedMeshes[i].dispose();
    }
    this.chunks.delete(key);
  }

  getNearbyColliders(x, z) {
    const { cx: pcx, cz: pcz } = this.getChunkCoords(x, z);
    const out = this._nearbyColliders;
    out.length = 0;

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const chunk = this.chunks.get(this._chunkKey(pcx + dx, pcz + dz));
        if (!chunk) continue;
        const list = chunk.colliders;
        for (let i = 0; i < list.length; i++) {
          out.push(list[i]);
        }
      }
    }

    // Inclui os colisores do marco medieval inicial quando perto de (0, 0)
    if (x * x + z * z < 36 * 36) {
      for (let i = 0; i < this.landmarkColliders.length; i++) {
        out.push(this.landmarkColliders[i]);
      }
    }

    return out;
  }

  getNearbyResources(x, z) {
    const { cx: pcx, cz: pcz } = this.getChunkCoords(x, z);
    const out = this._nearbyResources;
    out.length = 0;

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const chunk = this.chunks.get(this._chunkKey(pcx + dx, pcz + dz));
        if (!chunk) continue;
        const list = chunk.resources;
        for (let i = 0; i < list.length; i++) {
          const res = list[i];
          if (!res.harvested) {
            out.push(res);
          }
        }
      }
    }

    return out;
  }

  applyResourceShake(resource, offsetX, offsetZ, tiltX, tiltZ) {
    if (!resource || resource.harvested || !resource.meshRefs) return;

    const isReset =
      offsetX === 0 && offsetZ === 0 && tiltX === 0 && tiltZ === 0;

    if (isReset) {
      this._shakeMat.copy(resource.baseMatrix);
    } else {
      resource.baseMatrix.decompose(
        this._shakePos,
        this._shakeQuat,
        this._shakeScale
      );
      this._shakePos.x += offsetX;
      this._shakePos.z += offsetZ;
      this._shakeEuler.set(tiltX, 0, tiltZ);
      this._shakeDeltaQuat.setFromEuler(this._shakeEuler);
      this._shakeQuat.multiply(this._shakeDeltaQuat);
      this._shakeMat.compose(this._shakePos, this._shakeQuat, this._shakeScale);
    }

    for (let i = 0; i < resource.meshRefs.length; i++) {
      const ref = resource.meshRefs[i];
      if (!ref.mesh) continue;
      ref.mesh.setMatrixAt(ref.index, this._shakeMat);
      ref.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  removeResource(resource) {
    if (!resource || resource.harvested) return false;
    resource.harvested = true;
    this.harvestedIds.add(resource.id);

    if (resource.meshRefs) {
      for (let i = 0; i < resource.meshRefs.length; i++) {
        const ref = resource.meshRefs[i];
        if (!ref.mesh) continue;
        ref.mesh.setMatrixAt(ref.index, this._zeroMatrix);
        ref.mesh.instanceMatrix.needsUpdate = true;
      }
    }

    const chunk = this.chunks.get(resource.chunkKey);
    if (chunk) {
      if (resource.collider) {
        const colIdx = chunk.colliders.indexOf(resource.collider);
        if (colIdx !== -1) {
          chunk.colliders.splice(colIdx, 1);
        }
      }
      const resIdx = chunk.resources.indexOf(resource);
      if (resIdx !== -1) {
        chunk.resources.splice(resIdx, 1);
      }
    }

    return true;
  }

  reloadAllChunks(playerX, playerZ) {
    const keys = Array.from(this.chunks.keys());
    for (let i = 0; i < keys.length; i++) {
      this._unloadChunk(keys[i]);
    }
    this._loadQueue.length = 0;
    this._lastPlayerChunkX = null;
    this._lastPlayerChunkZ = null;
    this.initAround(playerX, playerZ);
  }

  getCampfireLight() {
    return this._campfireLight || null;
  }
}
