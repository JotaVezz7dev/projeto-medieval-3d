import * as THREE from 'three';

export class Engine {
  constructor(container) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ad3f5);
    this.scene.fog = new THREE.Fog(0x9ad3f5, 48, 158);

    this.camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.1,
      260
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    // Em Three.js r186+, PCFShadowMap + shadow.radius produz sombras suaves sem warnings
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.container.appendChild(this.renderer.domElement);

    this._defaultLightDir = new THREE.Vector3(0.4, 0.85, 0.35).normalize();
    this._setupLights();

    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  get domElement() {
    return this.renderer.domElement;
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xa6dcff, 0x5d7e42, 1.2);
    this.hemiLight.position.set(0, 50, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0cc, 2.35);
    this.sunLight.position.copy(this._defaultLightDir).multiplyScalar(68);
    this.sunLight.castShadow = true;

    // Mapa 1024x1024 com frustum compacto em torno do jogador para manter 60 FPS estáveis
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 165;

    const frustum = 42;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.radius = 2;

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  updateShadowTarget(targetPosition, lightDirection = this._defaultLightDir) {
    // Quantiza X, Y e Z em passos de 2m para evitar cintilação nos texels de sombra
    const snappedX = Math.round(targetPosition.x * 0.5) * 2;
    const snappedY = Math.round(targetPosition.y * 0.5) * 2;
    const snappedZ = Math.round(targetPosition.z * 0.5) * 2;

    this.sunLight.target.position.set(snappedX, snappedY, snappedZ);
    this.sunLight.position.set(
      snappedX + lightDirection.x * 68,
      snappedY + lightDirection.y * 68,
      snappedZ + lightDirection.z * 68
    );
    this.sunLight.target.updateMatrixWorld();
  }

  updateFocusTarget(targetPosition, lightDirection) {
    this.updateShadowTarget(targetPosition, lightDirection);
  }

  _onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(width, height);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
