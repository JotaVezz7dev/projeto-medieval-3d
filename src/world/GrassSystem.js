import * as THREE from 'three';
import { createSeededRandom, hashCoords } from './Noise.js';
import { WATER_LEVEL, classifyBiome, smoothstep } from './BiomeSystem.js';

export const DENSITY_PRESETS = {
  low: { id: 'low', label: 'Baixa', bladesPerCell: 6 },
  medium: { id: 'medium', label: 'Média', bladesPerCell: 13 },
  high: { id: 'high', label: 'Alta', bladesPerCell: 21 },
};

export const GRASS_DEFAULTS = {
  enabled: true,
  bladeHeight: 0.62,
  bladeWidth: 0.078,
  radius: 34,
  density: 'medium',
  baseColor: '#488a36',
  tipColor: '#98d656',
  windStrength: 0.56,
  windSpeed: 1.25,
  windNoiseScale: 0.085,
  windDirectionDeg: 42,
  playerInteraction: true,
};

// Grade ancorada no mundo (World-Snapped Grid): lâminas 100% fixas no solo sem deslizar
const CELL_SIZE = 1.25;
const MAX_BLADES_PER_CELL = 21;
// Capacidade pré-alocada única que comporta até raio 55m no preset Alta sem realocação por frame
const MAX_INSTANCES = 152000;

// Cache toroidal 128x128 células (160m x 160m > diâmetro máx 110m): zero colisões e zero GC ao caminhar
const CACHE_DIM = 128;
const CACHE_MASK = CACHE_DIM - 1;
const CACHE_SLOTS = CACHE_DIM * CACHE_DIM;
const FLOATS_PER_BLADE = 8; // [wx, wy, wz, scaleW, scaleH, angle, colorVar, phaseVar]

const GRASS_VERTEX_SHADER = /* glsl */ `
  attribute float aBladeHeight;
  attribute vec3 aOffset;
  attribute vec2 aScale;
  attribute float aAngle;
  attribute vec2 aVariation;

  uniform float uTime;
  uniform float uBladeHeight;
  uniform float uBladeWidth;
  uniform float uRadius;
  uniform float uWindStrength;
  uniform float uWindSpeed;
  uniform float uWindNoiseScale;
  uniform vec2 uWindDirection;
  uniform vec3 uPlayerPos;
  uniform float uPlayerInteraction;

  varying float vHeight;
  varying float vWindGust;
  varying float vColorVar;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vFogDepth;

  vec2 hashGrad2(vec2 p) {
    p = vec2(
      dot(p, vec2(127.1, 311.7)),
      dot(p, vec2(269.5, 183.3))
    );
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }

  // Perlin / Gradient Noise 2D com curva quíntica suave na GPU
  float perlinNoise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

    float n00 = dot(hashGrad2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
    float n10 = dot(hashGrad2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float n01 = dot(hashGrad2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float n11 = dot(hashGrad2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

    return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y);
  }

  void main() {
    // Fade suave nas bordas entre 75% e 100% do raio para eliminar popping no horizonte
    float distToPlayer = length(aOffset.xz - uPlayerPos.xz);
    float edgeFade = 1.0 - smoothstep(uRadius * 0.75, uRadius, distToPlayer);

    if (edgeFade <= 0.001) {
      vHeight = 0.0;
      vWindGust = 0.0;
      vColorVar = aVariation.x;
      vWorldPos = aOffset;
      vWorldNormal = vec3(0.0, 1.0, 0.0);
      vFogDepth = uRadius;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float h = aBladeHeight;
    float finalWidth = uBladeWidth * aScale.x * mix(0.45, 1.0, edgeFade);
    float finalHeight = uBladeHeight * aScale.y * edgeFade;

    // Geometria local já afilada e levemente arqueada em +Z
    vec3 localPos = vec3(
      position.x * finalWidth,
      position.y * finalHeight,
      position.z * finalHeight * 0.42
    );

    float c = cos(aAngle);
    float s = sin(aAngle);
    vec3 rotatedPos = vec3(
      localPos.x * c + localPos.z * s,
      localPos.y,
      -localPos.x * s + localPos.z * c
    );

    vec3 rotatedNormal = normalize(vec3(
      normal.x * c + normal.z * s,
      normal.y,
      -normal.x * s + normal.z * c
    ));

    // Ondas contínuas de vento Perlin 2D deslocadas na direção configurada
    vec2 windDir = normalize(uWindDirection + vec2(1e-5, 0.0));
    vec2 crossDir = vec2(-windDir.y, windDir.x);
    vec2 windTravel = windDir * (uTime * uWindSpeed);

    float n1 = perlinNoise2D(aOffset.xz * uWindNoiseScale - windTravel);
    float n2 = perlinNoise2D(
      aOffset.xz * (uWindNoiseScale * 2.35) - windTravel * 1.35 + vec2(19.7, -11.3)
    );

    float gustWave = clamp(n1 * 1.18 + n2 * 0.55 + 0.48, 0.0, 1.38);
    float flutter = sin(
      uTime * (2.3 + uWindSpeed * 1.85) +
      aVariation.y * 6.2831853 +
      dot(aOffset.xz, windDir) * 0.5
    );

    // Flexão quadrática (base h=0 100% ancorada no solo, ponta h=1 flexiona suavemente)
    float bendProfile = h * h;
    float forwardBend = (0.16 + gustWave * 0.82 + flutter * 0.055) * uWindStrength * finalHeight;
    float lateralSway = (n2 * 0.25 + flutter * 0.045) * uWindStrength * finalHeight;
    vec2 totalDispXZ = (windDir * forwardBend + crossDir * lateralSway) * bendProfile;

    // Interação suave com os pés do jogador (~1.12m de raio)
    if (uPlayerInteraction > 0.5) {
      vec2 fromPlayer = aOffset.xz - uPlayerPos.xz;
      float playerDist = length(fromPlayer);
      const float interactRadius = 1.14;
      if (playerDist < interactRadius) {
        float verticalMask = 1.0 - smoothstep(0.45, 1.75, abs(uPlayerPos.y - aOffset.y));
        float push = (1.0 - smoothstep(0.12, interactRadius, playerDist)) * verticalMask;
        push = push * push * (3.0 - 2.0 * push);
        vec2 pushDir = playerDist > 0.001 ? (fromPlayer / playerDist) : windDir;
        totalDispXZ += pushDir * (push * 0.72 * max(finalHeight, 0.36) * bendProfile);
      }
    }

    // Conservação aproximada de comprimento da lâmina ao inclinar
    float horizDispSq = dot(totalDispXZ, totalDispXZ);
    float verticalDrop = min(finalHeight * 0.5, horizDispSq / max(finalHeight * 1.65, 0.18));

    vec3 worldPos = aOffset + rotatedPos;
    worldPos.xz += totalDispXZ;
    worldPos.y -= verticalDrop;

    vec3 bentNormal = normalize(
      rotatedNormal + vec3(totalDispXZ.x, 0.32, totalDispXZ.y) * (0.65 * h)
    );

    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);

    vHeight = h;
    vWindGust = clamp(gustWave * clamp(uWindStrength * 1.15, 0.0, 1.3), 0.0, 1.3);
    vColorVar = aVariation.x;
    vWorldPos = worldPos;
    vWorldNormal = bentNormal;
    vFogDepth = -mvPosition.z;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const GRASS_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uTipColor;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uHemiSkyColor;
  uniform vec3 uHemiGroundColor;
  uniform float uHemiIntensity;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uCampfirePos;
  uniform vec3 uCampfireColor;
  uniform float uCampfireIntensity;
  uniform vec3 uTorchPos;
  uniform vec3 uTorchColor;
  uniform float uTorchIntensity;
  uniform float uNightFactor;

  varying float vHeight;
  varying float vWindGust;
  varying float vColorVar;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vFogDepth;

  const float INV_PI = 0.3183098861837907;

  void main() {
    // Gradiente vertical estilizado da raiz escura (fundida ao solo) até a ponta vibrante
    float gradT = pow(clamp(vHeight, 0.0, 1.0), 0.85);
    vec3 baseShade = uBaseColor * mix(0.84, 1.08, vColorVar);
    vec3 tipShade = uTipColor * mix(0.88, 1.1, vColorVar);
    vec3 albedo = mix(baseShade, tipShade, gradT);

    // Oclusão sutil na base para dar profundidade de tapete denso
    albedo *= mix(0.85, 1.06, smoothstep(0.0, 0.65, vHeight));

    // Normal estilizada (estilo BotW): raiz acompanha normal vertical do terreno, ponta destaca volume 3D
    vec3 faceN = gl_FrontFacing ? vWorldNormal : -vWorldNormal;
    vec3 bladeN = normalize(vec3(faceN.x * 0.42, abs(faceN.y) + 0.65, faceN.z * 0.42));
    vec3 shadingN = normalize(mix(vec3(0.0, 1.0, 0.0), bladeN, vHeight * 0.76));

    // Luz hemisférica (céu/solo) calibrada com o MeshStandardMaterial do terreno
    float hemiWeight = 0.5 * shadingN.y + 0.5;
    vec3 hemiIrradiance = mix(uHemiGroundColor, uHemiSkyColor, hemiWeight) * uHemiIntensity;

    // Luz direcional (Sol / Lua) com wrap suave para vegetação
    vec3 lightDir = normalize(uSunDirection);
    float wrappedNdotL = clamp(dot(shadingN, lightDir) * 0.72 + 0.28, 0.0, 1.0);
    vec3 sunIrradiance = uSunColor * (uSunIntensity * wrappedNdotL);

    // Translucidez dourada (backlighting) ao olhar contra o sol baixo
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float backLight = pow(max(dot(viewDir, -lightDir), 0.0), 3.2);
    float dayMask = 1.0 - uNightFactor;
    vec3 sss = uSunColor * (uSunIntensity * backLight * 0.34 * vHeight * dayMask);

    // Realce de brilho nas cristas das ondas de vento correndo pela campina
    float windCrest = smoothstep(0.42, 1.08, vWindGust) * vHeight;
    vec3 crestHighlight = mix(uHemiSkyColor, uSunColor, 0.72) * (uSunIntensity * 0.24 * windCrest);

    // Brilho quente da fogueira do marco inicial durante o entardecer/noite
    vec3 fireIrradiance = vec3(0.0);
    if (uCampfireIntensity > 0.01) {
      vec3 toFire = uCampfirePos - vWorldPos;
      float fireDist = length(toFire);
      if (fireDist < 16.0) {
        float distRatio = clamp(1.0 - pow(fireDist / 16.0, 4.0), 0.0, 1.0);
        float atten = (distRatio * distRatio) / (pow(max(fireDist, 0.6), 1.8) + 0.35);
        vec3 fireDir = toFire / max(fireDist, 0.001);
        float fireNdotL = clamp(dot(shadingN, fireDir) * 0.65 + 0.35, 0.0, 1.0);
        fireIrradiance = uCampfireColor * (uCampfireIntensity * atten * fireNdotL);
      }
    }

    // Luz dinâmica quente da Tocha equipada na mão do jogador
    vec3 torchIrradiance = vec3(0.0);
    if (uTorchIntensity > 0.01) {
      vec3 toTorch = uTorchPos - vWorldPos;
      float torchDist = length(toTorch);
      if (torchDist < 15.0) {
        float distRatio = clamp(1.0 - pow(torchDist / 15.0, 4.0), 0.0, 1.0);
        float atten = (distRatio * distRatio) / (pow(max(torchDist, 0.55), 1.65) + 0.3);
        vec3 torchDir = toTorch / max(torchDist, 0.001);
        float torchNdotL = clamp(dot(shadingN, torchDir) * 0.55 + 0.45, 0.0, 1.0);
        torchIrradiance = uTorchColor * (uTorchIntensity * atten * torchNdotL);
      }
    }

    vec3 totalIrradiance =
      hemiIrradiance + sunIrradiance + sss + crestHighlight + fireIrradiance + torchIrradiance;
    vec3 outgoingLight = albedo * totalIrradiance * INV_PI;

    gl_FragColor = vec4(outgoingLight, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>

    // Névoa sincronizada com scene.fog em output color space para fusão exata com terreno e horizonte
    vec3 fogOutColor = linearToOutputTexel(vec4(uFogColor, 1.0)).rgb;
    float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogOutColor, fogFactor);
  }
`;

export class GrassSystem {
  constructor(scene, worldGenerator, initialOptions = {}) {
    this.scene = scene;
    this.worldGenerator = worldGenerator;

    this.params = {
      ...GRASS_DEFAULTS,
      ...initialOptions,
    };

    this.activeBladeCount = 0;
    this._time = 0;
    this._lastCellX = null;
    this._lastCellZ = null;
    this._lastPlayerX = 0;
    this._lastPlayerZ = 0;
    this._needsRebuild = true;

    this._tmpNormal = new THREE.Vector3();

    // Cache toroidal de vértices de canto (1.25m) para interpolação rápida e contínua de altura
    this._cornerTagGx = new Int32Array(CACHE_SLOTS);
    this._cornerTagGz = new Int32Array(CACHE_SLOTS);
    this._cornerTagValid = new Uint8Array(CACHE_SLOTS);
    this._cornerHeights = new Float32Array(CACHE_SLOTS);

    // Cache toroidal de células para evitar recalcular altura/bioma de células já visitadas
    this._cacheEpoch = 1;
    this._cacheTagEpoch = new Int32Array(CACHE_SLOTS);
    this._cacheTagGx = new Int32Array(CACHE_SLOTS);
    this._cacheTagGz = new Int32Array(CACHE_SLOTS);
    this._cacheCounts = new Uint8Array(CACHE_SLOTS);
    this._cacheBlades = new Float32Array(
      CACHE_SLOTS * MAX_BLADES_PER_CELL * FLOATS_PER_BLADE
    );

    this._initGeometry();
    this._initMaterial();

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    // Desabilita frustum culling para nunca sumir com a grama ao girar a câmera
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.visible = this.params.enabled;
    this.scene.add(this.mesh);
  }

  _initGeometry() {
    // Lâmina curva e afilada de 3 segmentos verticais (7 vértices, 5 triângulos)
    // Raiz levemente abaixo de y=0 (-0.045) com aBladeHeight=0.0 para nunca flutuar em encostas
    const positions = new Float32Array([
      -0.5, -0.045, 0.0, // 0: base esq
      0.5, -0.045, 0.0, // 1: base dir
      -0.37, 0.33, 0.06, // 2: seg 1 esq
      0.37, 0.33, 0.06, // 3: seg 1 dir
      -0.19, 0.67, 0.22, // 4: seg 2 esq
      0.19, 0.67, 0.22, // 5: seg 2 dir
      0.0, 1.0, 0.48, // 6: ponta afilada
    ]);

    // Normais levemente abauladas em "V" para captar volume tridimensional em qualquer ângulo
    const normals = new Float32Array([
      -0.28, 0.22, 0.93,
      0.28, 0.22, 0.93,
      -0.26, 0.3, 0.92,
      0.26, 0.3, 0.92,
      -0.22, 0.4, 0.89,
      0.22, 0.4, 0.89,
      0.0, 0.52, 0.85,
    ]);

    const bladeHeights = new Float32Array([
      0.0,
      0.0,
      0.34,
      0.34,
      0.68,
      0.68,
      1.0,
    ]);

    const indices = [
      0, 1, 2,
      1, 3, 2,
      2, 3, 4,
      3, 5, 4,
      4, 5, 6,
    ];

    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.setIndex(indices);
    instGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    instGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    instGeo.setAttribute('aBladeHeight', new THREE.BufferAttribute(bladeHeights, 1));

    // Buffers tipados pré-alocados uma única vez (reaproveitados sem GC)
    this._offsetArray = new Float32Array(MAX_INSTANCES * 3);
    this._scaleArray = new Float32Array(MAX_INSTANCES * 2);
    this._angleArray = new Float32Array(MAX_INSTANCES);
    this._variationArray = new Float32Array(MAX_INSTANCES * 2);

    this._offsetAttr = new THREE.InstancedBufferAttribute(this._offsetArray, 3);
    this._scaleAttr = new THREE.InstancedBufferAttribute(this._scaleArray, 2);
    this._angleAttr = new THREE.InstancedBufferAttribute(this._angleArray, 1);
    this._variationAttr = new THREE.InstancedBufferAttribute(this._variationArray, 2);

    this._offsetAttr.setUsage(THREE.DynamicDrawUsage);
    this._scaleAttr.setUsage(THREE.DynamicDrawUsage);
    this._angleAttr.setUsage(THREE.DynamicDrawUsage);
    this._variationAttr.setUsage(THREE.DynamicDrawUsage);

    instGeo.setAttribute('aOffset', this._offsetAttr);
    instGeo.setAttribute('aScale', this._scaleAttr);
    instGeo.setAttribute('aAngle', this._angleAttr);
    instGeo.setAttribute('aVariation', this._variationAttr);

    instGeo.instanceCount = 0;
    this.geometry = instGeo;
  }

  _initMaterial() {
    const dirRad = THREE.MathUtils.degToRad(this.params.windDirectionDeg);

    this.uniforms = {
      uTime: { value: 0 },
      uBladeHeight: { value: this.params.bladeHeight },
      uBladeWidth: { value: this.params.bladeWidth },
      uRadius: { value: this.params.radius },
      uBaseColor: { value: new THREE.Color(this.params.baseColor) },
      uTipColor: { value: new THREE.Color(this.params.tipColor) },
      uWindStrength: { value: this.params.windStrength },
      uWindSpeed: { value: this.params.windSpeed },
      uWindNoiseScale: { value: this.params.windNoiseScale },
      uWindDirection: {
        value: new THREE.Vector2(Math.cos(dirRad), Math.sin(dirRad)),
      },
      uPlayerPos: { value: new THREE.Vector3(0, 0, 8) },
      uPlayerInteraction: { value: this.params.playerInteraction ? 1.0 : 0.0 },

      // Iluminação e névoa sincronizadas com Engine + DayNightCycle
      uSunDirection: { value: new THREE.Vector3(0.4, 0.85, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff0cc) },
      uSunIntensity: { value: 2.35 },
      uHemiSkyColor: { value: new THREE.Color(0xa6dcff) },
      uHemiGroundColor: { value: new THREE.Color(0x5d7e42) },
      uHemiIntensity: { value: 1.2 },
      uFogColor: { value: new THREE.Color(0x9ad3f5) },
      uFogNear: { value: 48 },
      uFogFar: { value: 158 },
      uNightFactor: { value: 0 },

      // Fogueira do marco inicial
      uCampfirePos: { value: new THREE.Vector3(0, 3.4, 1.2) },
      uCampfireColor: { value: new THREE.Color(0xff8c38) },
      uCampfireIntensity: { value: 0 },

      // Tocha equipada na mão do jogador
      uTorchPos: { value: new THREE.Vector3(0, 3.4, 8) },
      uTorchColor: { value: new THREE.Color(0xff943d) },
      uTorchIntensity: { value: 0 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: GRASS_VERTEX_SHADER,
      fragmentShader: GRASS_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: true,
    });
  }

  initAround(playerPosition) {
    this._lastPlayerX = playerPosition.x;
    this._lastPlayerZ = playerPosition.z;
    this.uniforms.uPlayerPos.value.copy(playerPosition);

    const cellX = Math.floor(playerPosition.x / CELL_SIZE);
    const cellZ = Math.floor(playerPosition.z / CELL_SIZE);
    this._lastCellX = cellX;
    this._lastCellZ = cellZ;
    this._needsRebuild = false;

    this._rebuildInstances(cellX, cellZ);
  }

  update(
    delta,
    playerPosition,
    dayNightCycle,
    engine,
    campfireLight = null,
    torchLight = null
  ) {
    this._time += delta;
    this.uniforms.uTime.value = this._time;
    this.uniforms.uPlayerPos.value.copy(playerPosition);
    this._lastPlayerX = playerPosition.x;
    this._lastPlayerZ = playerPosition.z;

    // Sincroniza iluminação solar/lunar, hemisfério e névoa com o ciclo dia/noite
    if (dayNightCycle) {
      this.uniforms.uSunDirection.value.copy(dayNightCycle.activeLightDirection);
      this.uniforms.uNightFactor.value = dayNightCycle.nightFactor;
    }

    if (engine) {
      this.uniforms.uSunColor.value.copy(engine.sunLight.color);
      this.uniforms.uSunIntensity.value = engine.sunLight.intensity;
      this.uniforms.uHemiSkyColor.value.copy(engine.hemiLight.color);
      this.uniforms.uHemiGroundColor.value.copy(engine.hemiLight.groundColor);
      this.uniforms.uHemiIntensity.value = engine.hemiLight.intensity;

      if (engine.scene.fog) {
        this.uniforms.uFogColor.value.copy(engine.scene.fog.color);
        this.uniforms.uFogNear.value = engine.scene.fog.near;
        this.uniforms.uFogFar.value = engine.scene.fog.far;
      }
    }

    if (campfireLight && campfireLight.visible) {
      this.uniforms.uCampfirePos.value.copy(campfireLight.position);
      this.uniforms.uCampfireColor.value.copy(campfireLight.color);
      this.uniforms.uCampfireIntensity.value = campfireLight.intensity;
    } else {
      this.uniforms.uCampfireIntensity.value = 0.0;
    }

    if (torchLight && torchLight.active && torchLight.intensity > 0.01) {
      this.uniforms.uTorchPos.value.copy(torchLight.position);
      this.uniforms.uTorchColor.value.copy(torchLight.color);
      this.uniforms.uTorchIntensity.value = torchLight.intensity;
    } else {
      this.uniforms.uTorchIntensity.value = 0.0;
    }

    if (!this.params.enabled) {
      return;
    }

    // Atualiza o buffer de instâncias SOMENTE quando o jogador muda de célula na grade mundial
    const cellX = Math.floor(playerPosition.x / CELL_SIZE);
    const cellZ = Math.floor(playerPosition.z / CELL_SIZE);

    if (
      this._needsRebuild ||
      cellX !== this._lastCellX ||
      cellZ !== this._lastCellZ
    ) {
      this._lastCellX = cellX;
      this._lastCellZ = cellZ;
      this._needsRebuild = false;
      this._rebuildInstances(cellX, cellZ);
    }
  }

  _getCornerHeight(ix, iz) {
    const slot = ((iz & CACHE_MASK) << 7) | (ix & CACHE_MASK);
    if (
      this._cornerTagValid[slot] === 1 &&
      this._cornerTagGx[slot] === ix &&
      this._cornerTagGz[slot] === iz
    ) {
      return this._cornerHeights[slot];
    }

    const h = this.worldGenerator.getTerrainHeight(ix * CELL_SIZE, iz * CELL_SIZE);
    this._cornerTagValid[slot] = 1;
    this._cornerTagGx[slot] = ix;
    this._cornerTagGz[slot] = iz;
    this._cornerHeights[slot] = h;
    return h;
  }

  _populateCellCache(gx, gz, slotIndex, bladesPerCell) {
    this._cacheTagEpoch[slotIndex] = this._cacheEpoch;
    this._cacheTagGx[slotIndex] = gx;
    this._cacheTagGz[slotIndex] = gz;

    // Alturas nos 4 cantos da célula mundial (reaproveitadas entre células vizinhas)
    const h00 = this._getCornerHeight(gx, gz);
    const h10 = this._getCornerHeight(gx + 1, gz);
    const h01 = this._getCornerHeight(gx, gz + 1);
    const h11 = this._getCornerHeight(gx + 1, gz + 1);

    const maxCornerY = Math.max(h00, h10, h01, h11);
    const minCornerY = Math.min(h00, h10, h01, h11);

    // Descarta rapidamente células inteiras na água/praia baixa ou no topo rochoso das montanhas
    if (maxCornerY <= WATER_LEVEL + 1.32 || minCornerY >= 13.55) {
      this._cacheCounts[slotIndex] = 0;
      return 0;
    }

    const centerWX = (gx + 0.5) * CELL_SIZE;
    const centerWZ = (gz + 0.5) * CELL_SIZE;
    const centerWY = (h00 + h10 + h01 + h11) * 0.25;

    // Consulta normal e bioma no WorldGenerator (1x por célula de 1.25m para zero engasgos)
    this.worldGenerator.getTerrainNormal(centerWX, centerWZ, this._tmpNormal);
    if (this._tmpNormal.y < 0.78) {
      this._cacheCounts[slotIndex] = 0;
      return 0;
    }

    const slope = 1.0 - this._tmpNormal.y;
    const cellBiome = this.worldGenerator.getBiomeAt(
      centerWX,
      centerWZ,
      centerWY,
      slope
    );
    const patchNoise = this.worldGenerator.getDetailNoise(
      centerWX * 0.45,
      centerWZ * 0.45
    );
    const slopeT = smoothstep(0.78, 0.87, this._tmpNormal.y);

    const rand = createSeededRandom(
      hashCoords(gx, gz, 733, this.worldGenerator.seed)
    );

    const basePtr = slotIndex * MAX_BLADES_PER_CELL * FLOATS_PER_BLADE;
    const data = this._cacheBlades;
    let written = 0;

    for (let i = 0; i < bladesPerCell; i++) {
      // Sorteios em ordem fixa para determinismo 100% independente
      const jx = rand();
      const jz = rand();
      const densityRoll = rand();
      const widthRand = rand();
      const heightRand = rand();
      const angleRand = rand();
      const colorRand = rand();
      const phaseRand = rand();

      const wx = (gx + jx) * CELL_SIZE;
      const wz = (gz + jz) * CELL_SIZE;

      // Clareira ao redor da fogueira (0, 1.2), origem (0, 0) e pilares do marco inicial
      const dfx = wx;
      const dfz = wz - 1.2;
      const fireDistSq = dfx * dfx + dfz * dfz;
      if (fireDistSq < 2.25 * 2.25 || wx * wx + wz * wz < 1.75 * 1.75) {
        continue;
      }
      if (Math.abs(Math.abs(wx) - 2.4) < 0.96 && Math.abs(wz + 2.5) < 0.96) {
        continue;
      }
      const dRuinL = (wx + 5.2) * (wx + 5.2) + (wz + 1.2) * (wz + 1.2);
      const dRuinR = (wx - 5.1) * (wx - 5.1) + (wz + 3.4) * (wz + 3.4);
      if (dRuinL < 0.75 * 0.75 || dRuinR < 0.7 * 0.7) {
        continue;
      }

      // Altura interpolada bilinearmente dentro da célula de 1.25m (precisão sub-centimétrica)
      const wy =
        (h00 * (1 - jx) + h10 * jx) * (1 - jz) +
        (h01 * (1 - jx) + h11 * jx) * jz;

      // Apenas acima de WATER_LEVEL + 0.35, evitando Praia e Montanhas
      if (wy <= WATER_LEVEL + 0.35) {
        continue;
      }

      const bladeBiome = classifyBiome(wy, cellBiome.moisture, slope);
      if (bladeBiome.id === 'beach' || bladeBiome.id === 'mountain') {
        continue;
      }

      let prob = 1.0;
      let heightMult = 1.0;
      let colorVar = 0.5;

      if (bladeBiome.id === 'meadow') {
        prob = 1.0;
        heightMult = 0.86 + heightRand * 0.42;
        colorVar = 0.42 + colorRand * 0.58;
      } else if (bladeBiome.id === 'forest') {
        prob = 0.94;
        heightMult = 0.82 + heightRand * 0.38;
        colorVar = 0.08 + colorRand * 0.46;
      } else if (bladeBiome.id === 'hills') {
        // Densidade reduzida e grama mais baixa nas Colinas
        prob = 0.36;
        heightMult = 0.48 + heightRand * 0.3;
        colorVar = 0.25 + colorRand * 0.46;
      }

      // Transições orgânicas suaves junto à margem de areia, encostas e linha alpina
      const shoreT = smoothstep(WATER_LEVEL + 1.35, WATER_LEVEL + 2.35, wy);
      prob *= 0.35 + 0.65 * shoreT;
      heightMult *= 0.52 + 0.48 * shoreT;

      const alpineT = 1.0 - smoothstep(11.2, 13.5, wy);
      prob *= alpineT;
      heightMult *= 0.5 + 0.5 * alpineT;

      prob *= 0.42 + 0.58 * slopeT;
      heightMult *= 0.62 + 0.38 * slopeT;

      if (fireDistSq < 3.6 * 3.6) {
        const fireT = smoothstep(2.25, 3.6, Math.sqrt(fireDistSq));
        prob *= 0.45 + 0.55 * fireT;
        heightMult *= 0.45 + 0.55 * fireT;
      }

      if (densityRoll > prob) {
        continue;
      }

      heightMult *= 0.92 + patchNoise * 0.16;

      const ptr = basePtr + written * FLOATS_PER_BLADE;
      data[ptr] = wx;
      data[ptr + 1] = wy;
      data[ptr + 2] = wz;
      data[ptr + 3] = 0.82 + widthRand * 0.38;
      data[ptr + 4] = heightMult;
      data[ptr + 5] = angleRand * Math.PI * 2;
      data[ptr + 6] = colorVar;
      data[ptr + 7] = phaseRand;
      written++;
    }

    this._cacheCounts[slotIndex] = written;
    return written;
  }

  _rebuildInstances(centerCellX, centerCellZ) {
    if (!this.params.enabled) {
      this.activeBladeCount = 0;
      this.geometry.instanceCount = 0;
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;

    const preset =
      DENSITY_PRESETS[this.params.density] ?? DENSITY_PRESETS.medium;
    const bladesPerCell = preset.bladesPerCell;

    // Margem de 1.6 célula garante que lâminas até 100% de uRadius estejam presentes enquanto o jogador caminha dentro da célula
    const coverRadius = this.params.radius + CELL_SIZE * 1.6;
    const coverRadiusSq = coverRadius * coverRadius;
    const cellSpan = Math.ceil(coverRadius / CELL_SIZE);

    const anchorX = (centerCellX + 0.5) * CELL_SIZE;
    const anchorZ = (centerCellZ + 0.5) * CELL_SIZE;

    const offsets = this._offsetArray;
    const scales = this._scaleArray;
    const angles = this._angleArray;
    const variations = this._variationArray;
    const cacheData = this._cacheBlades;
    const epoch = this._cacheEpoch;

    let count = 0;

    for (let dz = -cellSpan; dz <= cellSpan; dz++) {
      const gz = centerCellZ + dz;
      const cz = (gz + 0.5) * CELL_SIZE;
      const diffZ = cz - anchorZ;
      const diffZSq = diffZ * diffZ;
      const rowSlot = (gz & CACHE_MASK) << 7;

      for (let dx = -cellSpan; dx <= cellSpan; dx++) {
        const gx = centerCellX + dx;
        const cx = (gx + 0.5) * CELL_SIZE;
        const diffX = cx - anchorX;

        if (diffX * diffX + diffZSq > coverRadiusSq) {
          continue;
        }

        const slotIndex = rowSlot | (gx & CACHE_MASK);
        let cellCount = 0;

        if (
          this._cacheTagEpoch[slotIndex] === epoch &&
          this._cacheTagGx[slotIndex] === gx &&
          this._cacheTagGz[slotIndex] === gz
        ) {
          cellCount = this._cacheCounts[slotIndex];
        } else {
          cellCount = this._populateCellCache(gx, gz, slotIndex, bladesPerCell);
        }

        if (cellCount === 0) continue;

        const basePtr = slotIndex * MAX_BLADES_PER_CELL * FLOATS_PER_BLADE;
        for (let b = 0; b < cellCount; b++) {
          if (count >= MAX_INSTANCES) break;

          const src = basePtr + b * FLOATS_PER_BLADE;
          const i3 = count * 3;
          const i2 = count * 2;

          offsets[i3] = cacheData[src];
          offsets[i3 + 1] = cacheData[src + 1];
          offsets[i3 + 2] = cacheData[src + 2];

          scales[i2] = cacheData[src + 3];
          scales[i2 + 1] = cacheData[src + 4];

          angles[count] = cacheData[src + 5];

          variations[i2] = cacheData[src + 6];
          variations[i2 + 1] = cacheData[src + 7];

          count++;
        }

        if (count >= MAX_INSTANCES) break;
      }

      if (count >= MAX_INSTANCES) break;
    }

    this.activeBladeCount = count;
    this.geometry.instanceCount = count;

    this._markAttributeUpdated(this._offsetAttr, count * 3);
    this._markAttributeUpdated(this._scaleAttr, count * 2);
    this._markAttributeUpdated(this._angleAttr, count);
    this._markAttributeUpdated(this._variationAttr, count * 2);
  }

  _markAttributeUpdated(attr, floatCount) {
    if (typeof attr.clearUpdateRanges === 'function') {
      attr.clearUpdateRanges();
      if (floatCount > 0) {
        attr.addUpdateRange(0, floatCount);
      }
    }
    attr.needsUpdate = true;
  }

  setEnabled(enabled) {
    const next = Boolean(enabled);
    if (this.params.enabled === next) return;
    this.params.enabled = next;
    this.mesh.visible = next;

    if (!next) {
      this.activeBladeCount = 0;
      this.geometry.instanceCount = 0;
    } else {
      const cellX = Math.floor(this._lastPlayerX / CELL_SIZE);
      const cellZ = Math.floor(this._lastPlayerZ / CELL_SIZE);
      this._lastCellX = cellX;
      this._lastCellZ = cellZ;
      this._needsRebuild = false;
      this._rebuildInstances(cellX, cellZ);
    }
  }

  setBladeHeight(value) {
    this.params.bladeHeight = value;
    this.uniforms.uBladeHeight.value = value;
  }

  setBladeWidth(value) {
    this.params.bladeWidth = value;
    this.uniforms.uBladeWidth.value = value;
  }

  setRadius(value) {
    const clamped = THREE.MathUtils.clamp(value, 16, 55);
    if (this.params.radius === clamped) return;
    this.params.radius = clamped;
    this.uniforms.uRadius.value = clamped;

    if (this.params.enabled && this._lastCellX !== null) {
      this._rebuildInstances(this._lastCellX, this._lastCellZ);
    } else {
      this._needsRebuild = true;
    }
  }

  setDensityPreset(presetId) {
    if (!DENSITY_PRESETS[presetId] || this.params.density === presetId) return;
    this.params.density = presetId;
    this._cacheEpoch += 1;

    if (this.params.enabled && this._lastCellX !== null) {
      this._rebuildInstances(this._lastCellX, this._lastCellZ);
    } else {
      this._needsRebuild = true;
    }
  }

  setBaseColor(hexString) {
    this.params.baseColor = hexString;
    this.uniforms.uBaseColor.value.set(hexString);
  }

  setTipColor(hexString) {
    this.params.tipColor = hexString;
    this.uniforms.uTipColor.value.set(hexString);
  }

  setWindStrength(value) {
    this.params.windStrength = value;
    this.uniforms.uWindStrength.value = value;
  }

  setWindSpeed(value) {
    this.params.windSpeed = value;
    this.uniforms.uWindSpeed.value = value;
  }

  setWindNoiseScale(value) {
    this.params.windNoiseScale = value;
    this.uniforms.uWindNoiseScale.value = value;
  }

  setWindDirection(degrees) {
    this.params.windDirectionDeg = degrees;
    const rad = THREE.MathUtils.degToRad(degrees);
    this.uniforms.uWindDirection.value.set(Math.cos(rad), Math.sin(rad));
  }

  setPlayerInteraction(enabled) {
    this.params.playerInteraction = Boolean(enabled);
    this.uniforms.uPlayerInteraction.value = this.params.playerInteraction ? 1.0 : 0.0;
  }

  resetDefaults() {
    const prevDensity = this.params.density;
    Object.assign(this.params, GRASS_DEFAULTS);

    this.uniforms.uBladeHeight.value = this.params.bladeHeight;
    this.uniforms.uBladeWidth.value = this.params.bladeWidth;
    this.uniforms.uRadius.value = this.params.radius;
    this.uniforms.uBaseColor.value.set(this.params.baseColor);
    this.uniforms.uTipColor.value.set(this.params.tipColor);
    this.uniforms.uWindStrength.value = this.params.windStrength;
    this.uniforms.uWindSpeed.value = this.params.windSpeed;
    this.uniforms.uWindNoiseScale.value = this.params.windNoiseScale;
    this.setWindDirection(this.params.windDirectionDeg);
    this.uniforms.uPlayerInteraction.value = this.params.playerInteraction ? 1.0 : 0.0;

    if (prevDensity !== this.params.density) {
      this._cacheEpoch += 1;
    }

    this.mesh.visible = this.params.enabled;
    if (this._lastCellX !== null) {
      this._rebuildInstances(this._lastCellX, this._lastCellZ);
    } else {
      this._needsRebuild = true;
    }
  }

  getActiveBladeCount() {
    return this.params.enabled ? this.activeBladeCount : 0;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
