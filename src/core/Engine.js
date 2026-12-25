import * as THREE from 'three';

export class Engine {
  constructor(container) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.skyHorizonColor = new THREE.Color(0x94d2f6);
    this.skyZenithColor = new THREE.Color(0x3b88cc);

    this.scene.background = this.skyHorizonColor;
    this.scene.fog = new THREE.Fog(0x94d2f6, 46, 148);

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    // Em Three.js r186+, PCFShadowMap + shadow.radius substitui PCFSoftShadowMap para sombras suaves sem warning
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.container.appendChild(this.renderer.domElement);

    this._sunOffset = new THREE.Vector3(44, 66, 34);
    this._setupSkyDome();
    this._setupLights();

    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  get domElement() {
    return this.renderer.domElement;
  }

  _setupSkyDome() {
    // Domo procedural sem texturas externas que funde o horizonte com o fog
    const skyGeo = new THREE.SphereGeometry(210, 24, 16);
    const pos = skyGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tempColor = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, y / 150));
      tempColor.copy(this.skyHorizonColor).lerp(this.skyZenithColor, Math.pow(t, 0.72));
      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;
    }

    skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const skyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });

    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // Disco solar estilizado alinhado com a luz direcional
    const sunDiscGeo = new THREE.CircleGeometry(11, 20);
    const sunDiscMat = new THREE.MeshBasicMaterial({
      color: 0xfff6d6,
      fog: false,
    });
    this.sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
    this.sunDisc.position.copy(this._sunOffset).normalize().multiplyScalar(195);
    this.sunDisc.lookAt(0, 0, 0);
    this.scene.add(this.sunDisc);
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xa3dcff, 0x5c7d41, 1.25);
    this.hemiLight.position.set(0, 50, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0c8, 2.55);
    this.sunLight.position.copy(this._sunOffset);
    this.sunLight.castShadow = true;

    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 175;

    const frustum = 52;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = 2.5;

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  updateFocusTarget(targetPosition) {
    // Quantiza o alvo da sombra em passos de 2m para evitar cintilação nos texels
    const snappedX = Math.round(targetPosition.x * 0.5) * 2;
    const snappedZ = Math.round(targetPosition.z * 0.5) * 2;

    this.sunLight.target.position.set(snappedX, 0, snappedZ);
    this.sunLight.position.set(
      snappedX + this._sunOffset.x,
      this._sunOffset.y,
      snappedZ + this._sunOffset.z
    );

    this.skyDome.position.set(targetPosition.x, 0, targetPosition.z);
    this.sunDisc.position
      .copy(this._sunOffset)
      .normalize()
      .multiplyScalar(195)
      .add(this.skyDome.position);
    this.sunDisc.lookAt(this.skyDome.position);
  }

  _onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
