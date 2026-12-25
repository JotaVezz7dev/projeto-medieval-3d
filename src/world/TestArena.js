import * as THREE from 'three';

export class TestArena {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.colliders = [];

    this._materials = {
      stoneMain: new THREE.MeshStandardMaterial({
        color: 0x8b9096,
        roughness: 0.9,
        metalness: 0.04,
        flatShading: true,
      }),
      stoneDark: new THREE.MeshStandardMaterial({
        color: 0x6d7278,
        roughness: 0.92,
        metalness: 0.04,
        flatShading: true,
      }),
      stoneTrim: new THREE.MeshStandardMaterial({
        color: 0xa4a8ad,
        roughness: 0.85,
        metalness: 0.05,
        flatShading: true,
      }),
      moss: new THREE.MeshStandardMaterial({
        color: 0x5c8f43,
        roughness: 0.88,
        flatShading: true,
      }),
      trunk: new THREE.MeshStandardMaterial({
        color: 0x6b472b,
        roughness: 0.9,
        flatShading: true,
      }),
      foliageWarm: new THREE.MeshStandardMaterial({
        color: 0x5ea343,
        roughness: 0.84,
        flatShading: true,
      }),
      foliageDeep: new THREE.MeshStandardMaterial({
        color: 0x3e7e38,
        roughness: 0.86,
        flatShading: true,
      }),
      foliagePine: new THREE.MeshStandardMaterial({
        color: 0x2f693b,
        roughness: 0.86,
        flatShading: true,
      }),
      wood: new THREE.MeshStandardMaterial({
        color: 0x7a5130,
        roughness: 0.86,
        flatShading: true,
      }),
    };

    this._buildMeadowFloor();
    this._buildDistantHills();
    this._buildPlatformCourse();
    this._buildMedievalRuins();
    this._buildScatteredTreesAndRocks();
    this._buildInstancedGrassTufts();

    this.scene.add(this.group);
  }

  _buildMeadowFloor() {
    const size = 180;
    const segments = 90;
    const groundGeo = new THREE.PlaneGeometry(size, size, segments, segments);
    groundGeo.rotateX(-Math.PI / 2);

    const pos = groundGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const lushGreen = new THREE.Color(0x5e9944);
    const sunlitGreen = new THREE.Color(0x7cb352);
    const cloverShadow = new THREE.Color(0x497e3d);
    const trailEarth = new THREE.Color(0x917e59);
    const temp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      // Variação orgânica suave entre tons de verde da campina
      const n1 = Math.sin(x * 0.08) * Math.cos(z * 0.08);
      const n2 = Math.sin((x + z) * 0.17) * 0.5 + 0.5;

      temp.copy(lushGreen);
      if (n1 > 0.1) {
        temp.lerp(sunlitGreen, Math.min(1, n1 * 0.85));
      } else {
        temp.lerp(cloverShadow, Math.min(1, -n1 * 0.75));
      }
      temp.lerp(sunlitGreen, n2 * 0.18);

      // Trilha sutil de terra batida ligando o spawn às plataformas e ruínas
      const distToMainPath = Math.abs(x - Math.sin(z * 0.12) * 1.4);
      if (z > -16 && z < 20 && distToMainPath < 3.4) {
        const pathFactor = 1 - distToMainPath / 3.4;
        temp.lerp(trailEarth, pathFactor * 0.62);
      }

      colors[i * 3] = temp.r;
      colors[i * 3 + 1] = temp.g;
      colors[i * 3 + 2] = temp.b;
    }

    groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const groundMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });

    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  _buildDistantHills() {
    const hillMat = new THREE.MeshStandardMaterial({
      color: 0x548b44,
      roughness: 0.95,
      flatShading: true,
    });

    const hillCount = 18;
    for (let i = 0; i < hillCount; i++) {
      const angle = (i / hillCount) * Math.PI * 2;
      const dist = 94 + (i % 3) * 10;
      const radius = 18 + (i % 4) * 6;

      const hillGeo = new THREE.DodecahedronGeometry(radius, 1);
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.position.set(
        Math.cos(angle) * dist,
        radius * 0.28 - 4,
        Math.sin(angle) * dist
      );
      hill.scale.set(1.4, 0.58, 1.2);
      hill.rotation.y = angle;
      hill.receiveShadow = true;
      this.group.add(hill);
    }
  }

  _buildPlatformCourse() {
    // Circuito progressivo de degraus e plataformas logo à frente do ponto inicial
    this._addPlatformBlock(0, 1.6, 3.4, 0.72, 2.8);
    this._addPlatformBlock(0, -2.1, 3.8, 1.48, 3.2);
    this._addPlatformBlock(0, -6.4, 4.4, 2.25, 3.8);
    this._addPlatformBlock(4.8, -6.4, 3.6, 3.0, 3.6);

    // Pequeno degrau lateral alternativo perto das ruínas
    this._addPlatformBlock(-5.2, -3.5, 2.6, 0.95, 2.6);

    // Marco medieval de madeira/pedra no topo da plataforma mais alta
    const bannerPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 2.3, 6),
      this._materials.wood
    );
    bannerPole.position.set(5.9, 4.15, -7.5);
    bannerPole.castShadow = true;
    this.group.add(bannerPole);

    const pennant = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.42, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0xc9493b,
        roughness: 0.8,
        flatShading: true,
      })
    );
    pennant.position.set(5.45, 4.95, -7.5);
    pennant.castShadow = true;
    this.group.add(pennant);
  }

  _addPlatformBlock(x, z, width, height, depth) {
    const baseHeight = Math.max(0.15, height - 0.14);
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.14, baseHeight, depth - 0.14),
      this._materials.stoneMain
    );
    base.position.set(x, baseHeight * 0.5, z);
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    const topSlab = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.14, depth),
      this._materials.stoneTrim
    );
    topSlab.position.set(x, height - 0.07, z);
    topSlab.castShadow = true;
    topSlab.receiveShadow = true;
    this.group.add(topSlab);

    const mossPatch = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.42, 0.03, depth * 0.38),
      this._materials.moss
    );
    mossPatch.position.set(x - width * 0.16, height + 0.01, z + depth * 0.14);
    mossPatch.receiveShadow = true;
    this.group.add(mossPatch);

    this.colliders.push({
      type: 'box',
      minX: x - width * 0.5,
      maxX: x + width * 0.5,
      minY: 0,
      maxY: height,
      minZ: z - depth * 0.5,
      maxZ: z + depth * 0.5,
    });
  }

  _buildMedievalRuins() {
    // Muros antigos em ruínas no quadrante oeste
    this._addWallSegment(-13.5, -5.0, 0.9, 2.7, 7.2);
    this._addWallSegment(-10.2, -8.8, 5.8, 1.35, 0.9);
    this._addWallSegment(-15.5, 1.8, 4.4, 1.9, 0.9);

    // Arco de pedra medieval (permite passar e pular por baixo)
    this._addWallSegment(12.0, -2.5, 1.1, 3.8, 1.1);
    this._addWallSegment(16.2, -2.5, 1.1, 3.8, 1.1);

    const lintelWidth = 5.8;
    const lintelHeight = 0.75;
    const lintelDepth = 1.3;
    const lintelX = 14.1;
    const lintelMinY = 3.8;
    const lintelZ = -2.5;

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(lintelWidth, lintelHeight, lintelDepth),
      this._materials.stoneDark
    );
    lintel.position.set(lintelX, lintelMinY + lintelHeight * 0.5, lintelZ);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    this.group.add(lintel);

    this.colliders.push({
      type: 'box',
      minX: lintelX - lintelWidth * 0.5,
      maxX: lintelX + lintelWidth * 0.5,
      minY: lintelMinY,
      maxY: lintelMinY + lintelHeight,
      minZ: lintelZ - lintelDepth * 0.5,
      maxZ: lintelZ + lintelDepth * 0.5,
    });

    // Colunas quebradas
    this._addStonePillar(-9.5, 3.5, 0.58, 2.4);
    this._addStonePillar(-13.2, -11.5, 0.62, 3.1);
    this._addStonePillar(16.2, 3.0, 0.55, 1.4);
  }

  _addWallSegment(x, z, width, height, depth) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      this._materials.stoneDark
    );
    wall.position.set(x, height * 0.5, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.group.add(wall);

    // Merlões low-poly decorativos no topo de muros maiores
    const span = Math.max(width, depth);
    if (span >= 4.0 && height >= 1.8) {
      const alongX = width > depth;
      const count = Math.floor(span / 1.6);
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) * 0.5) * 1.5;
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(
            alongX ? 0.85 : width * 1.06,
            0.35,
            alongX ? depth * 1.06 : 0.85
          ),
          this._materials.stoneTrim
        );
        cap.position.set(
          alongX ? x + offset : x,
          height + 0.17,
          alongX ? z : z + offset
        );
        cap.castShadow = true;
        cap.receiveShadow = true;
        this.group.add(cap);
      }
    }

    this.colliders.push({
      type: 'box',
      minX: x - width * 0.5,
      maxX: x + width * 0.5,
      minY: 0,
      maxY: height,
      minZ: z - depth * 0.5,
      maxZ: z + depth * 0.5,
    });
  }

  _addStonePillar(x, z, radius, height) {
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.92, radius, height, 8),
      this._materials.stoneMain
    );
    pillar.position.set(x, height * 0.5, z);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    this.group.add(pillar);

    this.colliders.push({
      type: 'cylinder',
      x,
      z,
      radius,
      minY: 0,
      maxY: height,
    });
  }

  _buildScatteredTreesAndRocks() {
    // Posições curadas + anel externo procedural determinístico
    const treeSpots = [
      [-8.5, 13.0, 'oak', 1.1],
      [9.5, 12.5, 'oak', 1.0],
      [14.5, 10.0, 'pine', 1.15],
      [-17.5, 11.5, 'pine', 1.2],
      [-21.0, -2.5, 'oak', 1.25],
      [-18.5, -16.0, 'pine', 1.1],
      [-6.5, -17.5, 'oak', 1.05],
      [7.5, -16.5, 'pine', 1.2],
      [19.5, -11.0, 'oak', 1.15],
      [22.5, 1.5, 'pine', 1.05],
    ];

    let seed = 4217;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2 + rand() * 0.2;
      const dist = 27 + rand() * 38;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      const kind = i % 2 === 0 ? 'oak' : 'pine';
      const scale = 0.9 + rand() * 0.55;
      treeSpots.push([tx, tz, kind, scale]);
    }

    for (const [x, z, kind, scale] of treeSpots) {
      if (kind === 'oak') {
        this._addOakTree(x, z, scale);
      } else {
        this._addPineTree(x, z, scale);
      }
    }

    const rockSpots = [
      [-5.5, 6.8, 0.85],
      [6.4, 5.2, 0.75],
      [10.8, -9.2, 1.15],
      [-10.8, -14.2, 1.05],
      [17.5, 7.2, 1.3],
      [-19.2, 6.5, 0.95],
      [3.2, -13.8, 0.9],
      [-3.5, 19.0, 1.2],
    ];

    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + 0.35;
      const dist = 22 + rand() * 42;
      rockSpots.push([
        Math.cos(angle) * dist,
        Math.sin(angle) * dist,
        0.8 + rand() * 0.9,
      ]);
    }

    for (const [x, z, scale] of rockSpots) {
      this._addBoulder(x, z, scale, rand() * Math.PI);
    }
  }

  _addOakTree(x, z, scale = 1) {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);

    const trunkRadius = 0.36 * scale;
    const trunkHeight = 2.5 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(trunkRadius * 0.72, trunkRadius, trunkHeight, 7),
      this._materials.trunk
    );
    trunk.position.y = trunkHeight * 0.5;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);

    const mainCrown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.65 * scale, 0),
      this._materials.foliageWarm
    );
    mainCrown.position.set(0, trunkHeight + 1.05 * scale, 0);
    mainCrown.castShadow = true;
    mainCrown.receiveShadow = true;
    tree.add(mainCrown);

    const sideCrownA = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.15 * scale, 0),
      this._materials.foliageDeep
    );
    sideCrownA.position.set(0.95 * scale, trunkHeight + 0.7 * scale, 0.45 * scale);
    sideCrownA.castShadow = true;
    tree.add(sideCrownA);

    const sideCrownB = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.05 * scale, 0),
      this._materials.foliageDeep
    );
    sideCrownB.position.set(-0.85 * scale, trunkHeight + 0.8 * scale, -0.5 * scale);
    sideCrownB.castShadow = true;
    tree.add(sideCrownB);

    this.group.add(tree);

    this.colliders.push({
      type: 'cylinder',
      x,
      z,
      radius: trunkRadius * 1.05,
      minY: 0,
      maxY: trunkHeight + 1.5 * scale,
    });
  }

  _addPineTree(x, z, scale = 1) {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);

    const trunkRadius = 0.3 * scale;
    const trunkHeight = 1.6 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(trunkRadius * 0.75, trunkRadius, trunkHeight, 6),
      this._materials.trunk
    );
    trunk.position.y = trunkHeight * 0.5;
    trunk.castShadow = true;
    tree.add(trunk);

    const tiers = [
      { r: 1.65, h: 2.2, y: 2.1 },
      { r: 1.3, h: 1.95, y: 3.35 },
      { r: 0.9, h: 1.7, y: 4.45 },
    ];

    for (const tier of tiers) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(tier.r * scale, tier.h * scale, 7),
        this._materials.foliagePine
      );
      cone.position.y = tier.y * scale;
      cone.castShadow = true;
      cone.receiveShadow = true;
      tree.add(cone);
    }

    this.group.add(tree);

    this.colliders.push({
      type: 'cylinder',
      x,
      z,
      radius: trunkRadius * 1.3,
      minY: 0,
      maxY: 4.8 * scale,
    });
  }

  _addBoulder(x, z, scale = 1, rotY = 0) {
    const radius = 0.95 * scale;
    const height = 1.05 * scale;

    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(radius, 0),
      this._materials.stoneDark
    );
    rock.position.set(x, height * 0.42, z);
    rock.scale.set(1.08, 0.74, 0.96);
    rock.rotation.set(0.2, rotY, -0.15);
    rock.castShadow = true;
    rock.receiveShadow = true;
    this.group.add(rock);

    this.colliders.push({
      type: 'cylinder',
      x,
      z,
      radius: radius * 0.86,
      minY: 0,
      maxY: height * 0.85,
    });
  }

  _buildInstancedGrassTufts() {
    // Tufos de grama estilizados renderizados em 1 único draw call para percepção de movimento
    const tuftCount = 340;
    const bladeGeo = new THREE.ConeGeometry(0.12, 0.42, 4);
    bladeGeo.translate(0, 0.21, 0);

    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x73ad4c,
      roughness: 0.88,
      flatShading: true,
    });

    const instancedGrass = new THREE.InstancedMesh(bladeGeo, bladeMat, tuftCount);
    instancedGrass.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let seed = 9187;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    let placed = 0;
    let attempts = 0;
    while (placed < tuftCount && attempts < tuftCount * 3) {
      attempts++;
      const gx = (rand() - 0.5) * 110;
      const gz = (rand() - 0.5) * 110;

      // Mantém a área imediata das plataformas limpa
      if (Math.abs(gx) < 7 && gz > -10 && gz < 5) continue;

      dummy.position.set(gx, 0, gz);
      dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
      const s = 0.75 + rand() * 0.85;
      dummy.scale.set(s, s * (0.85 + rand() * 0.5), s);
      dummy.updateMatrix();

      instancedGrass.setMatrixAt(placed, dummy.matrix);
      placed++;
    }

    instancedGrass.count = placed;
    this.group.add(instancedGrass);
  }
}
