import * as THREE from 'three';
import { createSeededRandom } from './Noise.js';

const KEYFRAMES = [
  {
    hour: 0.0,
    skyZenith: 0x0b132b,
    skyHorizon: 0x1c2541,
    fogColor: 0x1a243d,
    fogNear: 38,
    fogFar: 138,
    sunColor: 0x9ab4e8,
    sunIntensity: 0.42,
    hemiSky: 0x3b4d78,
    hemiGround: 0x1c251d,
    hemiIntensity: 0.48,
    waterColor: 0x1a3e59,
    exposure: 0.88,
  },
  {
    hour: 5.0,
    skyZenith: 0x1b264f,
    skyHorizon: 0x45496a,
    fogColor: 0x434866,
    fogNear: 40,
    fogFar: 142,
    sunColor: 0xaebde8,
    sunIntensity: 0.45,
    hemiSky: 0x56648c,
    hemiGround: 0x262e23,
    hemiIntensity: 0.56,
    waterColor: 0x244f6e,
    exposure: 0.92,
  },
  {
    hour: 6.5,
    skyZenith: 0x3c6ca8,
    skyHorizon: 0xf2ab72,
    fogColor: 0xe6ad7c,
    fogNear: 44,
    fogFar: 150,
    sunColor: 0xffc682,
    sunIntensity: 1.75,
    hemiSky: 0xf0ba91,
    hemiGround: 0x4f6137,
    hemiIntensity: 0.92,
    waterColor: 0x4a8da8,
    exposure: 1.0,
  },
  {
    hour: 8.5,
    skyZenith: 0x3d88cc,
    skyHorizon: 0x9ad3f5,
    fogColor: 0x9ad3f5,
    fogNear: 48,
    fogFar: 158,
    sunColor: 0xfff0cc,
    sunIntensity: 2.35,
    hemiSky: 0xa6dcff,
    hemiGround: 0x5d7e42,
    hemiIntensity: 1.2,
    waterColor: 0x2c8fb8,
    exposure: 1.04,
  },
  {
    hour: 12.5,
    skyZenith: 0x2f7dc7,
    skyHorizon: 0x9cd8fa,
    fogColor: 0x9cd8fa,
    fogNear: 52,
    fogFar: 165,
    sunColor: 0xfff8e6,
    sunIntensity: 2.65,
    hemiSky: 0xb0e2ff,
    hemiGround: 0x628546,
    hemiIntensity: 1.32,
    waterColor: 0x309cc7,
    exposure: 1.06,
  },
  {
    hour: 16.5,
    skyZenith: 0x3b7ab8,
    skyHorizon: 0xb8d7e8,
    fogColor: 0xb8d3df,
    fogNear: 50,
    fogFar: 160,
    sunColor: 0xffe4b3,
    sunIntensity: 2.25,
    hemiSky: 0xa8d4f0,
    hemiGround: 0x5c753d,
    hemiIntensity: 1.15,
    waterColor: 0x2e8cb0,
    exposure: 1.03,
  },
  {
    hour: 18.2,
    skyZenith: 0x3d4d82,
    skyHorizon: 0xeb8c54,
    fogColor: 0xdd8d5d,
    fogNear: 44,
    fogFar: 148,
    sunColor: 0xffa65e,
    sunIntensity: 1.55,
    hemiSky: 0xe69f73,
    hemiGround: 0x454f30,
    hemiIntensity: 0.85,
    waterColor: 0x3c6b85,
    exposure: 0.98,
  },
  {
    hour: 19.8,
    skyZenith: 0x162142,
    skyHorizon: 0x4e4266,
    fogColor: 0x3c3a59,
    fogNear: 40,
    fogFar: 140,
    sunColor: 0x8ea9de,
    sunIntensity: 0.38,
    hemiSky: 0x4a557d,
    hemiGround: 0x21291f,
    hemiIntensity: 0.52,
    waterColor: 0x1e3f59,
    exposure: 0.9,
  },
  {
    hour: 22.0,
    skyZenith: 0x0b132b,
    skyHorizon: 0x1c2541,
    fogColor: 0x1a243d,
    fogNear: 38,
    fogFar: 138,
    sunColor: 0x9ab4e8,
    sunIntensity: 0.42,
    hemiSky: 0x3b4d78,
    hemiGround: 0x1c251d,
    hemiIntensity: 0.48,
    waterColor: 0x1a3e59,
    exposure: 0.88,
  },
  {
    hour: 24.0,
    skyZenith: 0x0b132b,
    skyHorizon: 0x1c2541,
    fogColor: 0x1a243d,
    fogNear: 38,
    fogFar: 138,
    sunColor: 0x9ab4e8,
    sunIntensity: 0.42,
    hemiSky: 0x3b4d78,
    hemiGround: 0x1c251d,
    hemiIntensity: 0.48,
    waterColor: 0x1a3e59,
    exposure: 0.88,
  },
];

// Converte hex para THREE.Color uma única vez
const PARSED_KEYFRAMES = KEYFRAMES.map((kf) => ({
  hour: kf.hour,
  skyZenith: new THREE.Color(kf.skyZenith),
  skyHorizon: new THREE.Color(kf.skyHorizon),
  fogColor: new THREE.Color(kf.fogColor),
  fogNear: kf.fogNear,
  fogFar: kf.fogFar,
  sunColor: new THREE.Color(kf.sunColor),
  sunIntensity: kf.sunIntensity,
  hemiSky: new THREE.Color(kf.hemiSky),
  hemiGround: new THREE.Color(kf.hemiGround),
  hemiIntensity: kf.hemiIntensity,
  waterColor: new THREE.Color(kf.waterColor),
  exposure: kf.exposure,
}));

export class DayNightCycle {
  constructor(engine) {
    this.engine = engine;
    this.timeOfDay = 9.0; // Começa às 09:00 da manhã
    this.dayDurationSeconds = 600; // ~10 minutos reais por ciclo de 24h
    this.isPaused = false;

    this.activeLightDirection = new THREE.Vector3(0.4, 0.85, 0.35).normalize();
    this.waterColor = new THREE.Color(0x2c8fb8);
    this.nightFactor = 0.0;

    this._sunDir = new THREE.Vector3();
    this._moonDir = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._warmSunTint = new THREE.Color(0xfff7dc);

    this.skyGroup = new THREE.Group();
    this.engine.scene.add(this.skyGroup);

    this._buildSkyDome();
    this._buildCelestialBodies();
    this._buildStars();

    this.update(0, new THREE.Vector3(0, 0, 0));
  }

  _buildSkyDome() {
    const skyGeo = new THREE.SphereGeometry(210, 24, 16);
    this._skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x3b88cc) },
      uHorizonColor: { value: new THREE.Color(0x94d2f6) },
      uSunDirection: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
      uSunGlowColor: { value: new THREE.Color(0xffe9b5) },
      uSunGlowStrength: { value: 0.45 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this._skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDirection;
        uniform vec3 uSunGlowColor;
        uniform float uSunGlowStrength;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.65));

          float sunDot = max(dot(dir, normalize(uSunDirection)), 0.0);
          float halo = pow(sunDot, 10.0) * 0.35 + pow(sunDot, 64.0) * 0.45;
          sky += uSunGlowColor * halo * uSunGlowStrength;

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.renderOrder = -10;
    this.skyGroup.add(this.skyDome);
  }

  _buildCelestialBodies() {
    const sunGeo = new THREE.CircleGeometry(10, 20);
    this.sunMat = new THREE.MeshBasicMaterial({
      color: 0xfff5cf,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 1.0,
    });
    this.sunDisc = new THREE.Mesh(sunGeo, this.sunMat);
    this.sunDisc.renderOrder = -5;
    this.skyGroup.add(this.sunDisc);

    const moonGeo = new THREE.CircleGeometry(6.5, 16);
    this.moonMat = new THREE.MeshBasicMaterial({
      color: 0xdce7ff,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.0,
    });
    this.moonDisc = new THREE.Mesh(moonGeo, this.moonMat);
    this.moonDisc.renderOrder = -5;
    this.skyGroup.add(this.moonDisc);
  }

  _buildStars() {
    const count = 350;
    const positions = new Float32Array(count * 3);
    const rand = createSeededRandom(88421);

    for (let i = 0; i < count; i++) {
      // Distribuição uniforme no hemisfério superior
      const theta = rand() * Math.PI * 2;
      const cosPhi = 0.14 + rand() * 0.86;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const r = 190;

      positions[i * 3] = Math.cos(theta) * sinPhi * r;
      positions[i * 3 + 1] = cosPhi * r;
      positions[i * 3 + 2] = Math.sin(theta) * sinPhi * r;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    this.starMat = new THREE.PointsMaterial({
      color: 0xeef4ff,
      size: 1.85,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.0,
      fog: false,
      depthWrite: false,
    });

    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.renderOrder = -8;
    this.skyGroup.add(this.stars);
  }

  advanceHours(hours) {
    this.timeOfDay = (((this.timeOfDay + hours) % 24) + 24) % 24;
  }

  setTimeOfDay(hours) {
    if (!Number.isFinite(hours)) return;
    this.timeOfDay = (((hours % 24) + 24) % 24);
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
  }

  getFormattedTime() {
    const totalMinutes = Math.floor(this.timeOfDay * 60) % (24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  update(delta, playerPosition) {
    if (delta > 0 && !this.isPaused) {
      this.timeOfDay = (this.timeOfDay + (delta / this.dayDurationSeconds) * 24) % 24;
    }

    // Encontra o par de keyframes ao redor da hora atual
    let a = PARSED_KEYFRAMES[0];
    let b = PARSED_KEYFRAMES[1];
    for (let i = 0; i < PARSED_KEYFRAMES.length - 1; i++) {
      if (this.timeOfDay >= PARSED_KEYFRAMES[i].hour && this.timeOfDay <= PARSED_KEYFRAMES[i + 1].hour) {
        a = PARSED_KEYFRAMES[i];
        b = PARSED_KEYFRAMES[i + 1];
        break;
      }
    }

    const span = Math.max(0.0001, b.hour - a.hour);
    const rawT = Math.max(0, Math.min(1, (this.timeOfDay - a.hour) / span));
    // Interpolação cosseno para transições suaves
    const t = 0.5 - 0.5 * Math.cos(rawT * Math.PI);

    // Órbita do sol (06:00 nasce, 12:00 zênite, 18:00 se põe) e lua oposta
    const sunAngle = ((this.timeOfDay - 6.0) / 24.0) * Math.PI * 2;
    this._sunDir
      .set(Math.cos(sunAngle), Math.sin(sunAngle), 0.36)
      .normalize();
    this._moonDir.copy(this._sunDir).negate();

    // Direção ativa da DirectionalLight (sol de dia, lua à noite)
    const isDayLight = this._sunDir.y > 0.02;
    if (isDayLight) {
      this.activeLightDirection.copy(this._sunDir);
      if (this.activeLightDirection.y < 0.16) {
        this.activeLightDirection.y = 0.16;
        this.activeLightDirection.normalize();
      }
    } else {
      this.activeLightDirection.copy(this._moonDir);
      if (this.activeLightDirection.y < 0.22) {
        this.activeLightDirection.y = 0.22;
        this.activeLightDirection.normalize();
      }
    }

    // Fator noturno suave [0 = dia, 1 = noite]
    this.nightFactor = THREE.MathUtils.clamp((0.08 - this._sunDir.y) / 0.24, 0, 1);

    // Atualiza cores e intensidades no Engine
    const skyZenith = this._skyUniforms.uZenithColor.value;
    const skyHorizon = this._skyUniforms.uHorizonColor.value;
    skyZenith.copy(a.skyZenith).lerp(b.skyZenith, t);
    skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, t);

    this._tmpColor.copy(a.fogColor).lerp(b.fogColor, t);
    this.engine.scene.fog.color.copy(this._tmpColor);
    this.engine.scene.fog.near = THREE.MathUtils.lerp(a.fogNear, b.fogNear, t);
    this.engine.scene.fog.far = THREE.MathUtils.lerp(a.fogFar, b.fogFar, t);
    this.engine.scene.background.copy(this._tmpColor);

    this.engine.sunLight.color.copy(a.sunColor).lerp(b.sunColor, t);
    this.engine.sunLight.intensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);

    this.engine.hemiLight.color.copy(a.hemiSky).lerp(b.hemiSky, t);
    this.engine.hemiLight.groundColor.copy(a.hemiGround).lerp(b.hemiGround, t);
    this.engine.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);

    this.engine.renderer.toneMappingExposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);
    this.waterColor.copy(a.waterColor).lerp(b.waterColor, t);

    // Uniformes do halo solar
    this._skyUniforms.uSunDirection.value.copy(this._sunDir);
    this._skyUniforms.uSunGlowColor.value.copy(this.engine.sunLight.color);
    this._skyUniforms.uSunGlowStrength.value = THREE.MathUtils.clamp(
      (this._sunDir.y + 0.12) * 1.6,
      0,
      1
    );

    // Posição e visibilidade de sol, lua e estrelas
    this.skyGroup.position.set(playerPosition.x, 0, playerPosition.z);

    this.sunDisc.position.copy(this._sunDir).multiplyScalar(192);
    this.sunDisc.lookAt(this.skyGroup.position);
    this.sunMat.color.copy(this.engine.sunLight.color).lerp(this._warmSunTint, 0.35);
    const sunOpacity = THREE.MathUtils.clamp((this._sunDir.y + 0.08) / 0.16, 0, 1);
    this.sunMat.opacity = sunOpacity;
    this.sunDisc.visible = sunOpacity > 0.01;

    this.moonDisc.position.copy(this._moonDir).multiplyScalar(192);
    this.moonDisc.lookAt(this.skyGroup.position);
    const moonOpacity = THREE.MathUtils.clamp((this._moonDir.y + 0.04) / 0.18, 0, 0.92);
    this.moonMat.opacity = moonOpacity;
    this.moonDisc.visible = moonOpacity > 0.01;

    const starOpacity = THREE.MathUtils.clamp((this.nightFactor - 0.12) / 0.65, 0, 0.92);
    this.starMat.opacity = starOpacity;
    this.stars.visible = starOpacity > 0.01;
  }
}
