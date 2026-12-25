import { Noise2D } from './Noise.js';
import {
  WATER_LEVEL,
  smoothstep,
  classifyBiome,
  computeTerrainColor,
} from './BiomeSystem.js';

export class WorldGenerator {
  constructor(seed = 202505) {
    this.seed = seed >>> 0;
    this.waterLevel = WATER_LEVEL;
    this.spawnHeight = 2.4;
    this.spawnFlatRadius = 13.0;
    this.spawnBlendRadius = 28.0;

    this.continentNoise = new Noise2D(this.seed + 101);
    this.hillNoise = new Noise2D(this.seed + 211);
    this.detailNoise = new Noise2D(this.seed + 307);
    this.moistureNoise = new Noise2D(this.seed + 409);
    this.temperatureNoise = new Noise2D(this.seed + 521);
  }

  getWaterLevel() {
    return this.waterLevel;
  }

  getTerrainHeight(x, z) {
    const continent = this.continentNoise.fbm(x * 0.0055, z * 0.0055, 3, 2.0, 0.5);
    const hills = this.hillNoise.fbm(x * 0.015, z * 0.015, 3, 2.0, 0.5);
    const ridge = this.hillNoise.ridged(x * 0.009 + 31.7, z * 0.009 - 17.3, 3, 2.1, 0.5);
    const detail = this.detailNoise.noise2D(x * 0.045, z * 0.045);

    const base = continent * 7.5 + 3.1;
    const mountainMask = smoothstep(0.16, 0.72, continent);
    let rawHeight =
      base +
      hills * 2.8 +
      Math.pow(ridge, 2.2) * 15.0 * mountainMask +
      detail * 0.45;

    // Suaviza fundos muito profundos de lagos/mares
    if (rawHeight < -3.6) {
      rawHeight = -3.6 + (rawHeight + 3.6) * 0.2;
    }

    // Zona inicial segura (spawn): campina relativamente plana acima do nível da água
    const distSq = x * x + z * z;
    if (distSq < this.spawnBlendRadius * this.spawnBlendRadius) {
      const dist = Math.sqrt(distSq);
      const t = smoothstep(this.spawnFlatRadius, this.spawnBlendRadius, dist);
      const safeHeight = this.spawnHeight + detail * 0.12;
      return safeHeight + (rawHeight - safeHeight) * t;
    }

    return rawHeight;
  }

  getTerrainNormal(x, z, outNormal) {
    const eps = 0.35;
    const hL = this.getTerrainHeight(x - eps, z);
    const hR = this.getTerrainHeight(x + eps, z);
    const hD = this.getTerrainHeight(x, z - eps);
    const hU = this.getTerrainHeight(x, z + eps);

    outNormal.set(hL - hR, 2.0 * eps, hD - hU).normalize();
    return outNormal;
  }

  getMoisture(x, z) {
    const raw = this.moistureNoise.fbm01(
      x * 0.0065 + 11.3,
      z * 0.0065 - 7.9,
      3,
      2.0,
      0.5
    );

    const distSq = x * x + z * z;
    if (distSq < 26 * 26) {
      const t = smoothstep(12, 26, Math.sqrt(distSq));
      return 0.32 + (raw - 0.32) * t;
    }
    return raw;
  }

  getTemperature(x, z) {
    return this.temperatureNoise.fbm01(
      x * 0.005 - 19.1,
      z * 0.005 + 23.4,
      2,
      2.0,
      0.5
    );
  }

  getDetailNoise(x, z) {
    return this.detailNoise.noise2D(x * 0.08, z * 0.08);
  }

  getBiomeAt(x, z, precomputedHeight, precomputedSlope) {
    const height =
      precomputedHeight !== undefined
        ? precomputedHeight
        : this.getTerrainHeight(x, z);

    let slope = precomputedSlope;
    if (slope === undefined) {
      const eps = 0.35;
      const dx = this.getTerrainHeight(x + eps, z) - this.getTerrainHeight(x - eps, z);
      const dz = this.getTerrainHeight(x, z + eps) - this.getTerrainHeight(x, z - eps);
      const nx = -dx;
      const ny = 2.0 * eps;
      const nz = -dz;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      slope = 1.0 - ny / len;
    }

    const moisture = this.getMoisture(x, z);
    const temperature = this.getTemperature(x, z);
    const biome = classifyBiome(height, moisture, slope);

    return {
      ...biome,
      height,
      moisture,
      temperature,
      slope,
    };
  }

  getVertexColor(x, z, height, slope, outColor) {
    const moisture = this.getMoisture(x, z);
    const temperature = this.getTemperature(x, z);
    const detail = this.getDetailNoise(x, z);
    return computeTerrainColor(height, moisture, temperature, slope, detail, outColor);
  }

  getSpawnPosition(outVec) {
    return outVec.set(0, this.getTerrainHeight(0, 8), 8);
  }
}
