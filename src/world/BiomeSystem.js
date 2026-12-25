import * as THREE from 'three';

export const WATER_LEVEL = 0.0;

export const BIOMES = {
  BEACH: { id: 'beach', name: 'Praia' },
  MEADOW: { id: 'meadow', name: 'Campina' },
  FOREST: { id: 'forest', name: 'Floresta Densa' },
  HILLS: { id: 'hills', name: 'Colinas' },
  MOUNTAIN: { id: 'mountain', name: 'Montanhas' },
};

export function smoothstep(edge0, edge1, x) {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-8) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / denom));
  return t * t * (3 - 2 * t);
}

export function classifyBiome(height, moisture, slope) {
  if (height < WATER_LEVEL + 1.35) {
    return BIOMES.BEACH;
  }
  if (height >= 13.5) {
    return BIOMES.MOUNTAIN;
  }
  if (height >= 8.5 || slope > 0.55) {
    return BIOMES.HILLS;
  }
  if (moisture > 0.54) {
    return BIOMES.FOREST;
  }
  return BIOMES.MEADOW;
}

// Cores pré-alocadas para evitar garbage collection durante geração de vértices
const COL_WET_SAND = new THREE.Color(0xa8986b);
const COL_BEACH_SAND = new THREE.Color(0xe0cf99);
const COL_MEADOW_BASE = new THREE.Color(0x66a844);
const COL_MEADOW_SUNLIT = new THREE.Color(0x85bd52);
const COL_MEADOW_SHADE = new THREE.Color(0x51913e);
const COL_FOREST_DEEP = new THREE.Color(0x3a7838);
const COL_FOREST_MOSS = new THREE.Color(0x4a8540);
const COL_HILL_MOSS = new THREE.Color(0x6a7e5c);
const COL_ROCK_GRAY = new THREE.Color(0x7d8582);
const COL_PEAK_SLATE = new THREE.Color(0xa7b0b4);
const COL_PEAK_SNOW = new THREE.Color(0xcfd7db);

const _grassCol = new THREE.Color();
const _forestCol = new THREE.Color();
const _sandCol = new THREE.Color();
const _rockCol = new THREE.Color();
const _peakCol = new THREE.Color();

export function computeTerrainColor(height, moisture, temperature, slope, detail, outColor) {
  // Base de campina vibrante (estilo Zelda: BotW)
  _grassCol.copy(COL_MEADOW_BASE);
  const warmMix = smoothstep(-0.35, 0.55, detail) * 0.55 + temperature * 0.25;
  _grassCol.lerp(COL_MEADOW_SUNLIT, Math.max(0, Math.min(1, warmMix)));
  if (detail < -0.1) {
    _grassCol.lerp(COL_MEADOW_SHADE, Math.min(1, (-detail - 0.1) * 0.8));
  }

  // Transição suave para verde profundo de floresta densa
  _forestCol.copy(COL_FOREST_DEEP).lerp(COL_FOREST_MOSS, smoothstep(-0.4, 0.6, detail));
  const forestBlend = smoothstep(0.47, 0.61, moisture);
  outColor.copy(_grassCol).lerp(_forestCol, forestBlend);

  // Praia / margem arenosa ao redor de WATER_LEVEL
  const wetMix = smoothstep(WATER_LEVEL - 2.2, WATER_LEVEL + 0.35, height);
  _sandCol.copy(COL_WET_SAND).lerp(COL_BEACH_SAND, wetMix);
  const beachBlend = 1.0 - smoothstep(WATER_LEVEL + 0.55, WATER_LEVEL + 2.05, height);
  outColor.lerp(_sandCol, beachBlend);

  // Transição de colinas e encostas íngremes para pedra cinza/esverdeada
  const heightRockMask = smoothstep(7.2, 11.5, height);
  const slopeRockMask = smoothstep(0.38, 0.68, slope);
  const rockMask = Math.max(heightRockMask, slopeRockMask);
  _rockCol.copy(COL_HILL_MOSS).lerp(COL_ROCK_GRAY, Math.max(heightRockMask, slopeRockMask * 0.9));
  outColor.lerp(_rockCol, rockMask);

  // Picos elevados com ardósia clara / toque de neve
  const peakMask = smoothstep(13.5, 18.8, height);
  if (peakMask > 0.001) {
    const snowMask = smoothstep(14.5, 20.0, height) * (1.0 - smoothstep(0.36, 0.65, slope));
    _peakCol.copy(COL_PEAK_SLATE).lerp(COL_PEAK_SNOW, snowMask);
    outColor.lerp(_peakCol, peakMask);
  }

  // Micro-variação orgânica de brilho/calor
  const brightness = 1.0 + detail * 0.06;
  outColor.multiplyScalar(brightness);

  return outColor;
}

const PROP_CONFIGS = {
  beach: {
    oakWeight: 0.0,
    pineWeight: 0.0,
    rockWeight: 0.14,
    bushWeight: 0.08,
    grassCount: 1,
    treeSpacing: 6.5,
  },
  meadow: {
    oakWeight: 0.28,
    pineWeight: 0.06,
    rockWeight: 0.16,
    bushWeight: 0.34,
    grassCount: 9,
    treeSpacing: 6.2,
  },
  forest: {
    oakWeight: 0.56,
    pineWeight: 0.44,
    rockWeight: 0.22,
    bushWeight: 0.68,
    grassCount: 7,
    treeSpacing: 4.3,
  },
  hills: {
    oakWeight: 0.05,
    pineWeight: 0.24,
    rockWeight: 0.52,
    bushWeight: 0.2,
    grassCount: 3,
    treeSpacing: 5.8,
  },
  mountain: {
    oakWeight: 0.0,
    pineWeight: 0.06,
    rockWeight: 0.42,
    bushWeight: 0.04,
    grassCount: 1,
    treeSpacing: 7.2,
  },
};

export function getBiomePropConfig(biomeId) {
  return PROP_CONFIGS[biomeId] ?? PROP_CONFIGS.meadow;
}
