import * as THREE from 'three';
import { WATER_LEVEL } from '../world/BiomeSystem.js';
import { getItem, getRecipe } from './ItemDatabase.js';

export const GRID_SIZE = 3.0;
export const WALL_HEIGHT = 2.6;
export const FLOOR_THICKNESS = 0.28;
export const WALL_THICKNESS = 0.28;
const SNAP_THRESHOLD = 1.85;
const DISMANTLE_RANGE = 4.6;
const MAX_ACTIVE_CAMPFIRE_LIGHTS = 3;

const BUILD_TYPE_TO_ITEM = {
  wood_floor: 'wood_floor',
  wood_wall: 'wood_wall',
  wood_ramp: 'wood_ramp',
  campfire: 'campfire_kit',
};

const BUILD_TYPE_NAMES = {
  wood_floor: 'Piso de Madeira',
  wood_wall: 'Parede de Madeira',
  wood_ramp: 'Rampa de Madeira',
  campfire: 'Fogueira',
};

function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

function localToWorldXZ(cx, cz, lx, lz, cos, sin) {
  return {
    x: cx + lx * cos + lz * sin,
    z: cz - lx * sin + lz * cos,
  };
}

export class BuildingSystem {
  constructor(scene, worldGenerator, inventorySystem, options = {}) {
    this.scene = scene;
    this.worldGenerator = worldGenerator;
    this.inventory = inventorySystem;

    this.onNotify = options.onNotify || (() => {});
    this.onStructureChanged = options.onStructureChanged || (() => {});
    this.onCampfirePlaced = options.onCampfirePlaced || (() => {});
    this.onSpawnParticles = options.onSpawnParticles || (() => {});

    this.freeBuild = false;
    this.showDebugHitboxes = false;

    this.structures = [];
    this.structureGroup = new THREE.Group();
    this.scene.add(this.structureGroup);

    this.debugGroup = new THREE.Group();
    this.debugGroup.visible = false;
    this.scene.add(this.debugGroup);

    this.ghostGroup = new THREE.Group();
    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);

    this.isBuildMode = false;
    this.activeItemId = null;
    this.activeBuildType = null;
    this.manualRotSteps = 0; // Incrementos de 45° (PI/4)
    this.previewValid = false;
    this.previewPos = new THREE.Vector3();
    this.previewRotY = 0;
    this._isSnapped = false;
    this._lastSnapRotY = 0;
    this._campfireAnimTime = 0;
    this._idCounter = 1;

    this.focusedStructure = null;

    this._camForward = new THREE.Vector3();
    this._playerForward = new THREE.Vector3();
    this._tmpNormal = new THREE.Vector3();
    this._campfirePosCache = [];

    this._initSharedAssets();
    this._initGhostMeshes();
  }

  _initSharedAssets() {
    const flatMat = (color, roughness = 0.86, metalness = 0.04) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        flatShading: true,
      });

    this._mats = {
      woodLight: flatMat(0xb6824c, 0.84, 0.02),
      woodMid: flatMat(0x8e5d33, 0.88, 0.02),
      woodDark: flatMat(0x5e3a1e, 0.92, 0.02),
      stoneDark: flatMat(0x6b7075, 0.92, 0.04),
      ember: new THREE.MeshStandardMaterial({
        color: 0x3b1a0e,
        emissive: 0xff5a1f,
        emissiveIntensity: 1.6,
        roughness: 0.9,
        flatShading: true,
      }),
      flameOuter: new THREE.MeshBasicMaterial({
        color: 0xff8c2b,
        transparent: true,
        opacity: 0.88,
      }),
      flameInner: new THREE.MeshBasicMaterial({
        color: 0xffe478,
        transparent: true,
        opacity: 0.94,
      }),
      ghostValid: new THREE.MeshBasicMaterial({
        color: 0x3be87a,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      }),
      ghostInvalid: new THREE.MeshBasicMaterial({
        color: 0xff4d4d,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      }),
      ghostEdgeValid: new THREE.LineBasicMaterial({
        color: 0x9bffbc,
        transparent: true,
        opacity: 0.85,
      }),
      ghostEdgeInvalid: new THREE.LineBasicMaterial({
        color: 0xff9e9e,
        transparent: true,
        opacity: 0.85,
      }),
      debugFloor: new THREE.MeshBasicMaterial({
        color: 0x4be0ff,
        wireframe: true,
        transparent: true,
        opacity: 0.5,
      }),
      debugWall: new THREE.MeshBasicMaterial({
        color: 0xffb84d,
        wireframe: true,
        transparent: true,
        opacity: 0.5,
      }),
      debugRamp: new THREE.MeshBasicMaterial({
        color: 0xa4ff5e,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      }),
    };

    const half = GRID_SIZE * 0.5;
    const rampLen = Math.hypot(GRID_SIZE, WALL_HEIGHT);
    const rampAngle = Math.atan2(WALL_HEIGHT, GRID_SIZE);

    this._geos = {
      floorDeck: new THREE.BoxGeometry(GRID_SIZE, FLOOR_THICKNESS, GRID_SIZE),
      floorPlank: new THREE.BoxGeometry(GRID_SIZE - 0.08, 0.055, 0.44),
      floorBeam: new THREE.BoxGeometry(0.18, 0.24, GRID_SIZE),
      floorPost: new THREE.BoxGeometry(0.22, 1.25, 0.22),

      wallPanel: new THREE.BoxGeometry(GRID_SIZE, WALL_HEIGHT + 0.45, WALL_THICKNESS * 0.72),
      wallPost: new THREE.BoxGeometry(0.26, WALL_HEIGHT + 0.55, WALL_THICKNESS + 0.04),
      wallRail: new THREE.BoxGeometry(GRID_SIZE + 0.04, 0.22, WALL_THICKNESS + 0.04),
      wallBrace: new THREE.BoxGeometry(GRID_SIZE * 1.15, 0.14, WALL_THICKNESS * 0.82),

      rampDeck: new THREE.BoxGeometry(GRID_SIZE, 0.2, rampLen),
      rampStep: new THREE.BoxGeometry(GRID_SIZE - 0.12, 0.06, 0.3),
      rampRail: new THREE.BoxGeometry(0.2, 0.28, rampLen),
      rampPost: new THREE.BoxGeometry(0.22, WALL_HEIGHT, 0.22),

      fireStone: new THREE.DodecahedronGeometry(0.22, 0),
      fireLog: new THREE.CylinderGeometry(0.08, 0.09, 1.05, 6),
      fireEmbers: new THREE.CylinderGeometry(0.46, 0.56, 0.12, 8),
      flameOuter: new THREE.ConeGeometry(0.32, 0.85, 6),
      flameInner: new THREE.ConeGeometry(0.18, 0.56, 5),

      ghostFloor: new THREE.BoxGeometry(GRID_SIZE, FLOOR_THICKNESS, GRID_SIZE),
      ghostWall: new THREE.BoxGeometry(GRID_SIZE, WALL_HEIGHT, WALL_THICKNESS),
      ghostRamp: new THREE.BoxGeometry(GRID_SIZE, 0.22, rampLen),
      ghostCampfire: new THREE.CylinderGeometry(0.8, 0.85, 0.65, 10),
    };

    // Guardamos constantes para criação dos visuais
    this._half = half;
    this._rampAngle = rampAngle;
    this._rampLen = rampLen;
  }

  _initGhostMeshes() {
    this._ghostMeshes = {};
    const makeGhost = (type, geo, offsetY, rotX = 0) => {
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(geo, this._mats.ghostValid);
      mesh.position.y = offsetY;
      mesh.rotation.x = rotX;
      mesh.renderOrder = 15;
      group.add(mesh);

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        this._mats.ghostEdgeValid
      );
      edges.position.y = offsetY;
      edges.rotation.x = rotX;
      edges.renderOrder = 16;
      group.add(edges);

      group.visible = false;
      this.ghostGroup.add(group);
      this._ghostMeshes[type] = { group, mesh, edges };
    };

    makeGhost('wood_floor', this._geos.ghostFloor, -FLOOR_THICKNESS * 0.5, 0);
    makeGhost('wood_wall', this._geos.ghostWall, WALL_HEIGHT * 0.5, 0);
    makeGhost('wood_ramp', this._geos.ghostRamp, WALL_HEIGHT * 0.5 - 0.11, -this._rampAngle);
    makeGhost('campfire', this._geos.ghostCampfire, 0.32, 0);
  }

  _createStructureVisual(type) {
    const group = new THREE.Group();
    let flameOuter = null;
    let flameInner = null;
    let light = null;

    if (type === 'wood_floor') {
      const deck = new THREE.Mesh(this._geos.floorDeck, this._mats.woodMid);
      deck.position.set(0, -FLOOR_THICKNESS * 0.5, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      for (let i = -2; i <= 2; i++) {
        const plank = new THREE.Mesh(
          this._geos.floorPlank,
          i % 2 === 0 ? this._mats.woodLight : this._mats.woodMid
        );
        plank.position.set(0, -0.02, i * 0.56);
        plank.receiveShadow = true;
        group.add(plank);
      }

      const beamL = new THREE.Mesh(this._geos.floorBeam, this._mats.woodDark);
      beamL.position.set(-this._half + 0.14, -0.22, 0);
      beamL.castShadow = true;
      group.add(beamL);

      const beamR = new THREE.Mesh(this._geos.floorBeam, this._mats.woodDark);
      beamR.position.set(this._half - 0.14, -0.22, 0);
      beamR.castShadow = true;
      group.add(beamR);

      const postOffsets = [
        [-this._half + 0.18, -this._half + 0.18],
        [this._half - 0.18, -this._half + 0.18],
        [-this._half + 0.18, this._half - 0.18],
        [this._half - 0.18, this._half - 0.18],
      ];
      for (const [px, pz] of postOffsets) {
        const post = new THREE.Mesh(this._geos.floorPost, this._mats.woodDark);
        post.position.set(px, -0.64, pz);
        post.castShadow = true;
        post.receiveShadow = true;
        group.add(post);
      }
    } else if (type === 'wood_wall') {
      const panel = new THREE.Mesh(this._geos.wallPanel, this._mats.woodMid);
      panel.position.set(0, WALL_HEIGHT * 0.5 - 0.225, 0);
      panel.castShadow = true;
      panel.receiveShadow = true;
      group.add(panel);

      for (const px of [-this._half + 0.13, 0, this._half - 0.13]) {
        const post = new THREE.Mesh(this._geos.wallPost, this._mats.woodDark);
        post.position.set(px, WALL_HEIGHT * 0.5 - 0.225, 0);
        post.castShadow = true;
        post.receiveShadow = true;
        group.add(post);
      }

      for (const ry of [0.22, WALL_HEIGHT * 0.5, WALL_HEIGHT - 0.14]) {
        const rail = new THREE.Mesh(this._geos.wallRail, this._mats.woodLight);
        rail.position.set(0, ry, 0);
        rail.castShadow = true;
        rail.receiveShadow = true;
        group.add(rail);
      }

      const brace = new THREE.Mesh(this._geos.wallBrace, this._mats.woodDark);
      brace.position.set(0, WALL_HEIGHT * 0.5, 0);
      brace.rotation.z = Math.atan2(WALL_HEIGHT * 0.72, GRID_SIZE * 0.85);
      brace.castShadow = true;
      group.add(brace);
    } else if (type === 'wood_ramp') {
      const deck = new THREE.Mesh(this._geos.rampDeck, this._mats.woodMid);
      deck.position.set(0, WALL_HEIGHT * 0.5 - 0.1, 0);
      deck.rotation.x = -this._rampAngle;
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      const stepCount = 7;
      for (let i = 0; i < stepCount; i++) {
        const t = (i + 0.5) / stepCount;
        const sz = -this._half + t * GRID_SIZE;
        const sy = t * WALL_HEIGHT - 0.01;
        const step = new THREE.Mesh(
          this._geos.rampStep,
          i % 2 === 0 ? this._mats.woodLight : this._mats.woodMid
        );
        step.position.set(0, sy, sz);
        step.rotation.x = -this._rampAngle * 0.45;
        step.receiveShadow = true;
        group.add(step);
      }

      for (const sx of [-this._half + 0.12, this._half - 0.12]) {
        const rail = new THREE.Mesh(this._geos.rampRail, this._mats.woodDark);
        rail.position.set(sx, WALL_HEIGHT * 0.5 - 0.14, 0);
        rail.rotation.x = -this._rampAngle;
        rail.castShadow = true;
        rail.receiveShadow = true;
        group.add(rail);

        const post = new THREE.Mesh(this._geos.rampPost, this._mats.woodDark);
        post.position.set(sx, WALL_HEIGHT * 0.5 - 0.12, this._half - 0.18);
        post.castShadow = true;
        group.add(post);
      }
    } else if (type === 'campfire') {
      const ringCount = 8;
      const ringRadius = 0.72;
      for (let i = 0; i < ringCount; i++) {
        const a = (i / ringCount) * Math.PI * 2;
        const stone = new THREE.Mesh(this._geos.fireStone, this._mats.stoneDark);
        stone.position.set(Math.cos(a) * ringRadius, 0.08, Math.sin(a) * ringRadius);
        stone.scale.set(1.15, 0.72, 1.05);
        stone.rotation.y = a;
        stone.castShadow = true;
        stone.receiveShadow = true;
        group.add(stone);
      }

      for (let i = 0; i < 3; i++) {
        const log = new THREE.Mesh(this._geos.fireLog, this._mats.woodDark);
        log.position.set(0, 0.14, 0);
        log.rotation.z = Math.PI * 0.46;
        log.rotation.y = (i / 3) * Math.PI + 0.3;
        log.castShadow = true;
        group.add(log);
      }

      const embers = new THREE.Mesh(this._geos.fireEmbers, this._mats.ember);
      embers.position.set(0, 0.05, 0);
      group.add(embers);

      flameOuter = new THREE.Mesh(this._geos.flameOuter, this._mats.flameOuter);
      flameOuter.position.set(0, 0.5, 0);
      group.add(flameOuter);

      flameInner = new THREE.Mesh(this._geos.flameInner, this._mats.flameInner);
      flameInner.position.set(0, 0.42, 0);
      group.add(flameInner);

      light = new THREE.PointLight(0xff8c38, 1.5, 16, 1.8);
      light.position.set(0, 1.05, 0);
      light.castShadow = false;
      group.add(light);
    }

    return { group, flameOuter, flameInner, light };
  }

  _createCollider(type, x, y, z, rotationY) {
    const cos = Math.cos(rotationY);
    const sin = Math.sin(rotationY);

    if (type === 'wood_floor') {
      return {
        type: 'obb',
        cx: x,
        cz: z,
        halfW: GRID_SIZE * 0.5,
        halfD: GRID_SIZE * 0.5,
        minY: y - FLOOR_THICKNESS,
        maxY: y,
        cos,
        sin,
        isFloor: true,
        blockCamera: false,
      };
    }

    if (type === 'wood_wall') {
      return {
        type: 'obb',
        cx: x,
        cz: z,
        halfW: GRID_SIZE * 0.5,
        halfD: WALL_THICKNESS * 0.55,
        minY: y - 0.35,
        maxY: y + WALL_HEIGHT,
        cos,
        sin,
        isFloor: false,
        blockCamera: true,
      };
    }

    if (type === 'wood_ramp') {
      return {
        type: 'ramp',
        cx: x,
        cz: z,
        halfW: GRID_SIZE * 0.5,
        halfD: GRID_SIZE * 0.5,
        baseY: y,
        height: WALL_HEIGHT,
        cos,
        sin,
        thickness: 0.24,
      };
    }

    return {
      type: 'cylinder',
      x,
      z,
      radius: 0.78,
      minY: y - 0.5,
      maxY: y + 0.75,
    };
  }

  _createDebugWireframe(structure) {
    let mesh = null;
    if (structure.type === 'wood_floor') {
      mesh = new THREE.Mesh(this._geos.ghostFloor, this._mats.debugFloor);
      mesh.position.set(structure.x, structure.y - FLOOR_THICKNESS * 0.5, structure.z);
      mesh.rotation.y = structure.rotationY;
    } else if (structure.type === 'wood_wall') {
      mesh = new THREE.Mesh(this._geos.ghostWall, this._mats.debugWall);
      mesh.position.set(structure.x, structure.y + WALL_HEIGHT * 0.5, structure.z);
      mesh.rotation.y = structure.rotationY;
    } else if (structure.type === 'wood_ramp') {
      mesh = new THREE.Mesh(this._geos.ghostRamp, this._mats.debugRamp);
      mesh.position.set(structure.x, structure.y + WALL_HEIGHT * 0.5 - 0.11, structure.z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = structure.rotationY;
      mesh.rotation.x = -this._rampAngle;
    } else {
      mesh = new THREE.Mesh(this._geos.ghostCampfire, this._mats.debugWall);
      mesh.position.set(structure.x, structure.y + 0.32, structure.z);
    }
    this.debugGroup.add(mesh);
    return mesh;
  }

  _spawnStructureInternal({ id, type, x, y, z, rotationY }) {
    const visual = this._createStructureVisual(type);
    visual.group.position.set(x, y, z);
    visual.group.rotation.y = rotationY;
    this.structureGroup.add(visual.group);

    const collider = this._createCollider(type, x, y, z, rotationY);
    const structure = {
      id: id || `str_${this._idCounter++}`,
      type,
      x,
      y,
      z,
      rotationY: normalizeAngle(rotationY),
      mesh: visual.group,
      flameOuter: visual.flameOuter,
      flameInner: visual.flameInner,
      light: visual.light,
      collider,
      debugMesh: null,
    };

    structure.debugMesh = this._createDebugWireframe(structure);
    this.structures.push(structure);
    return structure;
  }

  rotatePreview() {
    if (!this.isBuildMode) return;
    // Incremento de 90° em modo snap, ou 45° quando posicionando livremente
    this.manualRotSteps = (this.manualRotSteps + (this._isSnapped ? 2 : 1)) % 8;
  }

  setFreeBuild(enabled) {
    this.freeBuild = Boolean(enabled);
  }

  setDebugHitboxesVisible(visible) {
    this.showDebugHitboxes = Boolean(visible);
    this.debugGroup.visible = this.showDebugHitboxes;
  }

  _computeSnapCandidate(type, rawX, rawY, rawZ, baseRotY) {
    if (type === 'campfire' || this.structures.length === 0) {
      return null;
    }

    let best = null;
    let bestDistSq = SNAP_THRESHOLD * SNAP_THRESHOLD;
    const half = this._half;
    const flip = Math.floor(this.manualRotSteps / 2) % 2;

    const consider = (x, y, z, rotY, distScale = 1.0) => {
      const dx = x - rawX;
      const dz = z - rawZ;
      const dy = (y - rawY) * 0.45;
      const dSq = (dx * dx + dz * dz + dy * dy) * distScale;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = { x, y, z, rotationY: normalizeAngle(rotY) };
      }
    };

    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      if (s.type === 'campfire') continue;

      const ddx = s.x - rawX;
      const ddz = s.z - rawZ;
      if (ddx * ddx + ddz * ddz > 6.8 * 6.8) continue;

      const cos = Math.cos(s.rotationY);
      const sin = Math.sin(s.rotationY);

      if (s.type === 'wood_floor') {
        if (type === 'wood_floor') {
          const offsets = [
            [GRID_SIZE, 0],
            [-GRID_SIZE, 0],
            [0, GRID_SIZE],
            [0, -GRID_SIZE],
          ];
          for (const [lx, lz] of offsets) {
            const w = localToWorldXZ(s.x, s.z, lx, lz, cos, sin);
            consider(w.x, s.y, w.z, s.rotationY);
          }
        } else if (type === 'wood_wall') {
          const edges = [
            [0, half, 0],
            [0, -half, Math.PI],
            [half, 0, Math.PI * 0.5],
            [-half, 0, -Math.PI * 0.5],
          ];
          for (const [lx, lz, rotOff] of edges) {
            const w = localToWorldXZ(s.x, s.z, lx, lz, cos, sin);
            consider(w.x, s.y, w.z, s.rotationY + rotOff);
          }
        } else if (type === 'wood_ramp') {
          const edges = [
            [0, GRID_SIZE, 0],
            [0, -GRID_SIZE, Math.PI],
            [GRID_SIZE, 0, Math.PI * 0.5],
            [-GRID_SIZE, 0, -Math.PI * 0.5],
          ];
          for (const [lx, lz, rotOff] of edges) {
            const w = localToWorldXZ(s.x, s.z, lx, lz, cos, sin);
            const rotY = flip === 0 ? s.rotationY + rotOff : s.rotationY + rotOff + Math.PI;
            const y = flip === 0 ? s.y : s.y - WALL_HEIGHT;
            consider(w.x, y, w.z, rotY);
          }
        }
      } else if (s.type === 'wood_wall') {
        if (type === 'wood_wall') {
          const sideL = localToWorldXZ(s.x, s.z, -GRID_SIZE, 0, cos, sin);
          const sideR = localToWorldXZ(s.x, s.z, GRID_SIZE, 0, cos, sin);
          consider(sideL.x, s.y, sideL.z, s.rotationY);
          consider(sideR.x, s.y, sideR.z, s.rotationY);
          consider(s.x, s.y + WALL_HEIGHT, s.z, s.rotationY, 1.15);

          // Cantos a 90° nas extremidades da parede
          const c1 = localToWorldXZ(s.x, s.z, half, half, cos, sin);
          const c2 = localToWorldXZ(s.x, s.z, half, -half, cos, sin);
          const c3 = localToWorldXZ(s.x, s.z, -half, half, cos, sin);
          const c4 = localToWorldXZ(s.x, s.z, -half, -half, cos, sin);
          consider(c1.x, s.y, c1.z, s.rotationY + Math.PI * 0.5, 1.25);
          consider(c2.x, s.y, c2.z, s.rotationY - Math.PI * 0.5, 1.25);
          consider(c3.x, s.y, c3.z, s.rotationY + Math.PI * 0.5, 1.25);
          consider(c4.x, s.y, c4.z, s.rotationY - Math.PI * 0.5, 1.25);
        } else if (type === 'wood_floor') {
          const front = localToWorldXZ(s.x, s.z, 0, half, cos, sin);
          const back = localToWorldXZ(s.x, s.z, 0, -half, cos, sin);
          consider(front.x, s.y + WALL_HEIGHT, front.z, s.rotationY);
          consider(back.x, s.y + WALL_HEIGHT, back.z, s.rotationY);
          consider(front.x, s.y, front.z, s.rotationY, 1.18);
          consider(back.x, s.y, back.z, s.rotationY, 1.18);
        }
      } else if (s.type === 'wood_ramp') {
        if (type === 'wood_floor') {
          const topFloor = localToWorldXZ(s.x, s.z, 0, GRID_SIZE, cos, sin);
          const botFloor = localToWorldXZ(s.x, s.z, 0, -GRID_SIZE, cos, sin);
          consider(topFloor.x, s.y + WALL_HEIGHT, topFloor.z, s.rotationY);
          consider(botFloor.x, s.y, botFloor.z, s.rotationY);
        } else if (type === 'wood_ramp') {
          const sideL = localToWorldXZ(s.x, s.z, -GRID_SIZE, 0, cos, sin);
          const sideR = localToWorldXZ(s.x, s.z, GRID_SIZE, 0, cos, sin);
          const nextUp = localToWorldXZ(s.x, s.z, 0, GRID_SIZE, cos, sin);
          consider(sideL.x, s.y, sideL.z, s.rotationY);
          consider(sideR.x, s.y, sideR.z, s.rotationY);
          consider(nextUp.x, s.y + WALL_HEIGHT, nextUp.z, s.rotationY);
        }
      }
    }

    // Se o jogador estiver girando livremente, não quebra caso não haja snap próximo
    void baseRotY;
    return best;
  }

  _validatePlacement(type, x, y, z, rotY, isSnapped, player) {
    // Acima da água
    if (y < WATER_LEVEL + 0.12) {
      return false;
    }

    // Se não estiver encaixado em outra estrutura, valida inclinação do terreno
    if (!isSnapped) {
      this.worldGenerator.getTerrainNormal(x, z, this._tmpNormal);
      const minNormalY = type === 'campfire' ? 0.78 : 0.62;
      if (this._tmpNormal.y < minNormalY) {
        return false;
      }
    }

    // Evita prender o jogador dentro de uma parede ou fogueira
    if (player) {
      const dx = player.position.x - x;
      const dz = player.position.z - z;
      const horizDist = Math.hypot(dx, dz);
      if (type === 'campfire' && horizDist < 1.15 && Math.abs(player.position.y - y) < 1.4) {
        return false;
      }
      if (type === 'wood_wall') {
        const cos = Math.cos(rotY);
        const sin = Math.sin(rotY);
        const pLocalX = dx * cos - dz * sin;
        const pLocalZ = dx * sin + dz * cos;
        if (
          Math.abs(pLocalX) < this._half + 0.25 &&
          Math.abs(pLocalZ) < WALL_THICKNESS * 0.5 + player.radius * 0.85 &&
          player.position.y < y + WALL_HEIGHT - 0.1 &&
          player.position.y + player.height > y + 0.1
        ) {
          return false;
        }
      }
    }

    // Evita sobrepor exatamente outra estrutura do mesmo tipo
    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      if (s.type !== type) continue;
      const dx = s.x - x;
      const dy = s.y - y;
      const dz = s.z - z;
      const threshold = type === 'campfire' ? 1.35 : 0.85;
      if (dx * dx + dz * dz < threshold * threshold && Math.abs(dy) < 0.85) {
        return false;
      }
    }

    return true;
  }

  _findFocusedStructure(player, camera) {
    if (this.structures.length === 0) return null;

    camera.getForwardVector(this._camForward);
    this._playerForward.set(Math.sin(player.facingAngle), 0, Math.cos(player.facingAngle));
    const aimX = this._camForward.x * 0.78 + this._playerForward.x * 0.22;
    const aimZ = this._camForward.z * 0.78 + this._playerForward.z * 0.22;
    const aimLen = Math.hypot(aimX, aimZ) || 1;
    const nxAim = aimX / aimLen;
    const nzAim = aimZ / aimLen;

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      const dx = s.x - player.position.x;
      const dz = s.z - player.position.z;
      const centerY =
        s.type === 'wood_floor'
          ? s.y
          : s.type === 'campfire'
          ? s.y + 0.4
          : s.y + WALL_HEIGHT * 0.5;
      const dy = centerY - (player.position.y + 1.0);
      const dist3 = Math.hypot(dx, dy, dz);
      const maxRange = s.type === 'campfire' ? 3.8 : DISMANTLE_RANGE;
      if (dist3 > maxRange) continue;

      const hDist = Math.hypot(dx, dz) || 1e-4;
      const dot = (dx * nxAim + dz * nzAim) / hDist;
      if (hDist > 1.7 && dot < 0.35) continue;

      const score = dist3 - dot * 1.4;
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }

    return best;
  }

  update(delta, player, camera, dayNightCycle, isGameplayActive) {
    // 1. Anima chamas das fogueiras construídas e ativa PointLight apenas nas mais próximas
    this._campfireAnimTime += delta;
    const nightBoost = dayNightCycle ? dayNightCycle.nightFactor : 0;
    const flickerBase =
      1.0 +
      Math.sin(this._campfireAnimTime * 11.9) * 0.12 +
      Math.cos(this._campfireAnimTime * 18.2) * 0.08;

    const litCandidates = [];
    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      if (s.type !== 'campfire') continue;

      const dx = s.x - player.position.x;
      const dz = s.z - player.position.z;
      const distSq = dx * dx + dz * dz;

      if (distSq < 60 * 60) {
        const phase = i * 1.7;
        const flick =
          1.0 +
          Math.sin(this._campfireAnimTime * 11.3 + phase) * 0.12 +
          Math.cos(this._campfireAnimTime * 17.7 + phase) * 0.08;
        if (s.flameOuter) {
          s.flameOuter.scale.set(
            0.95 + Math.sin(this._campfireAnimTime * 9.1 + phase) * 0.08,
            flick,
            0.95 + Math.cos(this._campfireAnimTime * 10.4 + phase) * 0.08
          );
        }
        if (s.flameInner) {
          s.flameInner.scale.set(
            1.0,
            0.92 + Math.cos(this._campfireAnimTime * 14.5 + phase) * 0.16,
            1.0
          );
        }
      }

      if (s.light) {
        s.light.visible = false;
        if (distSq < 42 * 42) {
          litCandidates.push({ s, distSq });
        }
      }
    }

    litCandidates.sort((a, b) => a.distSq - b.distSq);
    const activeLights = Math.min(MAX_ACTIVE_CAMPFIRE_LIGHTS, litCandidates.length);
    for (let i = 0; i < activeLights; i++) {
      const { s } = litCandidates[i];
      s.light.visible = true;
      s.light.intensity = (1.6 + nightBoost * 5.2) * flickerBase;
    }

    // 2. Detecta modo construção pelo item ativo da hotbar
    const selected = this.inventory.getSelectedItem();
    const isPlaceable = selected?.def?.category === 'placeable' && selected?.def?.buildType;
    this.isBuildMode = Boolean(isPlaceable);
    this.activeItemId = isPlaceable ? selected.itemId : null;
    this.activeBuildType = isPlaceable ? selected.def.buildType : null;

    if (!this.isBuildMode || !isGameplayActive) {
      this.ghostGroup.visible = false;
      this.previewValid = false;
      this.focusedStructure = isGameplayActive
        ? this._findFocusedStructure(player, camera)
        : null;
      return;
    }

    // 3. Calcula posição fantasma à frente do jogador
    camera.getForwardVector(this._camForward);
    const pitchNorm = THREE.MathUtils.clamp((camera.pitch + 0.15) / 1.2, 0, 1);
    const buildDist = THREE.MathUtils.lerp(4.9, 3.4, pitchNorm);

    const rawX = player.position.x + this._camForward.x * buildDist;
    const rawZ = player.position.z + this._camForward.z * buildDist;
    const terrainY = this.worldGenerator.getTerrainHeight(rawX, rawZ);
    const rawY =
      this.activeBuildType === 'wood_floor'
        ? terrainY + 0.24
        : terrainY;

    const baseRotY =
      Math.round(camera.yaw / (Math.PI * 0.25)) * (Math.PI * 0.25) +
      this.manualRotSteps * (Math.PI * 0.25);

    const snap = this._computeSnapCandidate(this.activeBuildType, rawX, rawY, rawZ, baseRotY);
    if (snap) {
      this._isSnapped = true;
      this._lastSnapRotY = snap.rotationY;
      this.previewPos.set(snap.x, snap.y, snap.z);
      this.previewRotY = snap.rotationY;
    } else {
      this._isSnapped = false;
      this.previewPos.set(rawX, rawY, rawZ);
      this.previewRotY = normalizeAngle(baseRotY);
    }

    this.previewValid = this._validatePlacement(
      this.activeBuildType,
      this.previewPos.x,
      this.previewPos.y,
      this.previewPos.z,
      this.previewRotY,
      this._isSnapped,
      player
    );

    this.ghostGroup.visible = true;
    this.ghostGroup.position.copy(this.previewPos);
    this.ghostGroup.rotation.y = this.previewRotY;

    for (const [t, entry] of Object.entries(this._ghostMeshes)) {
      const active = t === this.activeBuildType;
      entry.group.visible = active;
      if (active) {
        entry.mesh.material = this.previewValid
          ? this._mats.ghostValid
          : this._mats.ghostInvalid;
        entry.edges.material = this.previewValid
          ? this._mats.ghostEdgeValid
          : this._mats.ghostEdgeInvalid;
      }
    }

    this.focusedStructure = this._findFocusedStructure(player, camera);
  }

  tryPlace() {
    if (!this.isBuildMode || !this.activeBuildType || !this.activeItemId) {
      return false;
    }
    if (!this.previewValid) {
      this.onNotify('Posição bloqueada para construção', { tone: 'warn' });
      return false;
    }

    if (!this.freeBuild) {
      const removed = this.inventory.removeFromHotbarSlot(
        this.inventory.selectedHotbarIndex,
        1
      );
      if (!removed) {
        this.onNotify('Item insuficiente na barra rápida', { tone: 'warn' });
        return false;
      }
    }

    const structure = this._spawnStructureInternal({
      type: this.activeBuildType,
      x: this.previewPos.x,
      y: this.previewPos.y,
      z: this.previewPos.z,
      rotationY: this.previewRotY,
    });

    const def = getItem(this.activeItemId);
    const label = BUILD_TYPE_NAMES[structure.type] || 'Estrutura';

    this.onSpawnParticles(
      structure.x,
      structure.y + (structure.type === 'wood_floor' ? 0.1 : 0.8),
      structure.z,
      structure.type === 'campfire' ? 'stone' : 'build',
      10,
      3.1
    );

    if (structure.type === 'campfire') {
      this.onCampfirePlaced({ x: structure.x, y: structure.y, z: structure.z });
      this.onNotify('Fogueira acesa! Novo ponto de respawn definido.', {
        icon: def?.icon || null,
        tone: 'craft',
      });
    } else {
      this.onNotify(`Construído: ${label}`, {
        icon: def?.icon || null,
        tone: 'craft',
      });
    }

    this.onStructureChanged();
    return true;
  }

  tryDismantle() {
    const target = this.focusedStructure;
    if (!target) return false;

    const idx = this.structures.indexOf(target);
    if (idx === -1) return false;

    this.structures.splice(idx, 1);
    this.structureGroup.remove(target.mesh);
    if (target.debugMesh) {
      this.debugGroup.remove(target.debugMesh);
    }

    this.onSpawnParticles(
      target.x,
      target.y + 0.65,
      target.z,
      target.type === 'campfire' ? 'stone' : 'build',
      12,
      3.4
    );

    // Reembolsa ~50% dos recursos da receita (mínimo 1 madeira/pedra)
    const itemId = BUILD_TYPE_TO_ITEM[target.type];
    const recipe = itemId ? getRecipe(itemId) : null;
    const refundedParts = [];
    if (recipe) {
      for (let i = 0; i < recipe.ingredients.length; i++) {
        const ing = recipe.ingredients[i];
        const refundCount = Math.max(i === 0 ? 1 : 0, Math.floor(ing.count * 0.5));
        if (refundCount > 0) {
          this.inventory.addItem(ing.itemId, refundCount);
          const ingDef = getItem(ing.itemId);
          refundedParts.push(`+${refundCount} ${ingDef?.name ?? ing.itemId}`);
        }
      }
    }

    const name = BUILD_TYPE_NAMES[target.type] || 'Estrutura';
    this.onNotify(
      refundedParts.length > 0
        ? `Desmontado: ${name} (${refundedParts.join(', ')})`
        : `Desmontado: ${name}`,
      { tone: 'gather' }
    );

    this.focusedStructure = null;
    this.onStructureChanged();
    return true;
  }

  getDismantlePrompt() {
    if (!this.focusedStructure) return null;
    const name = BUILD_TYPE_NAMES[this.focusedStructure.type] || 'Estrutura';
    return { key: 'X', text: `Desmontar ${name}` };
  }

  appendColliders(outArray, refX, refZ, maxDist = 28) {
    const maxDistSq = maxDist * maxDist;
    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      const dx = s.x - refX;
      const dz = s.z - refZ;
      if (dx * dx + dz * dz <= maxDistSq) {
        outArray.push(s.collider);
      }
    }
  }

  getCampfirePositions(includeSpawnCampfire = true) {
    const list = this._campfirePosCache;
    list.length = 0;

    if (includeSpawnCampfire) {
      list.push({
        x: 0,
        y: this.worldGenerator.getTerrainHeight(0, 1.2),
        z: 1.2,
      });
    }

    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      if (s.type === 'campfire') {
        list.push({ x: s.x, y: s.y, z: s.z });
      }
    }

    return list;
  }

  getNearestCampfireLight(playerPos, spawnCampfireLight) {
    let bestLight = spawnCampfireLight && spawnCampfireLight.visible ? spawnCampfireLight : null;
    let bestDistSq = bestLight
      ? playerPos.distanceToSquared(bestLight.position)
      : Infinity;

    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      if (s.type !== 'campfire' || !s.light || !s.light.visible) continue;
      const dx = s.x - playerPos.x;
      const dy = s.y + 1.05 - playerPos.y;
      const dz = s.z - playerPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestLight = s.light;
      }
    }

    return bestLight;
  }

  getStructureCount() {
    return this.structures.length;
  }

  clearAll() {
    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      this.structureGroup.remove(s.mesh);
      if (s.debugMesh) {
        this.debugGroup.remove(s.debugMesh);
      }
    }
    this.structures.length = 0;
    this.focusedStructure = null;
    this.onStructureChanged();
  }

  serialize() {
    return this.structures.map((s) => ({
      id: s.id,
      type: s.type,
      x: Number(s.x.toFixed(3)),
      y: Number(s.y.toFixed(3)),
      z: Number(s.z.toFixed(3)),
      rotationY: Number(s.rotationY.toFixed(4)),
    }));
  }

  deserialize(list) {
    this.clearAll();
    if (!Array.isArray(list)) return;

    const validTypes = new Set(['wood_floor', 'wood_wall', 'wood_ramp', 'campfire']);
    for (let i = 0; i < list.length; i++) {
      const raw = list[i];
      if (!raw || typeof raw !== 'object') continue;
      if (!validTypes.has(raw.type)) continue;
      const x = Number(raw.x);
      const y = Number(raw.y);
      const z = Number(raw.z);
      const rotationY = Number(raw.rotationY);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;

      this._spawnStructureInternal({
        id: typeof raw.id === 'string' ? raw.id : `str_${this._idCounter++}`,
        type: raw.type,
        x,
        y,
        z,
        rotationY: Number.isFinite(rotationY) ? rotationY : 0,
      });
    }
  }
}
