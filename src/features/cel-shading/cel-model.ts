import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import {
  type CelModelEntry,
  type Region,
  type RegionPalettes,
} from './model-catalog';

export type CelModelReadState = {
  palettes: RegionPalettes;
  activePalette: readonly string[];
  activeRegion: Region;
  angle: number;
  elevation: number;
  grayscale: boolean;
  outline: boolean;
  autoRotate: boolean;
  onPickRegion?: (region: Region) => void;
  onHoverRegion?: (region: Region | null) => void;
};

export type CelModelCameraHandle = {
  setView: (preset: 'front' | 'top' | 'side') => void;
  zoomBy: (factor: number) => void;
};

function regionFor(name: string): Region | undefined {
  if (/hair/i.test(name)) return 'hair';
  if (/skin|^body_bake$|^robo_face$/i.test(name)) return 'body';
  if (/cloth|huku|metal|plastic/i.test(name)) return 'clothes';
}

function toon() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tones: { value: Array.from({ length: 5 }, () => new THREE.Color()) },
      light: { value: new THREE.Vector3() },
      grayscale: { value: 0 },
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 surfaceNormal;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        surfaceNormal = transformedNormal;
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
      }
    `,
    fragmentShader: `
      varying vec3 surfaceNormal;
      uniform vec3 light;
      uniform vec3 tones[5];
      uniform float grayscale;
      void main() {
        float shade = dot(normalize(surfaceNormal), light);
        vec3 color = shade < -0.35 ? tones[0] : shade < 0.05 ? tones[1]
          : shade < 0.48 ? tones[2] : shade < 0.78 ? tones[3] : tones[4];
        if (grayscale > 0.5) {
          float luma = dot(color, vec3(0.299, 0.587, 0.114));
          color = vec3(luma);
        }
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createOutlineMaterial(thickness: number) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      thickness: { value: thickness },
      outlineColor: { value: new THREE.Color('#09090b') },
    },
    vertexShader: `
      uniform float thickness;
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        vec3 viewNormal = normalize(normalMatrix * objectNormal);
        mvPosition.xyz += viewNormal * thickness;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 outlineColor;
      void main() {
        gl_FragColor = vec4(outlineColor, 1.0);
      }
    `,
  });
}

export function mountCelModel(
  host: HTMLElement,
  entry: CelModelEntry,
  read: () => CelModelReadState,
  updateStatus: (status: 'loading' | 'ready' | 'error') => void,
  cameraHandleRef?: { current: CelModelCameraHandle | null },
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x71798b, 1.65));
  const keyLight = new THREE.DirectionalLight(0xfff2dc, 2.1);
  scene.add(keyLight);
  scene.add(keyLight.target);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableZoom = true;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotateSpeed = 1.6;
  const viewLight = new THREE.Vector3();
  const replacements = new Map<string, THREE.ShaderMaterial>();
  const painted: Array<{
    mesh: THREE.Mesh;
    original: THREE.Material[];
    bands: Array<
      { regionKey: string; shader: THREE.ShaderMaterial } | undefined
    >;
    multiple: boolean;
  }> = [];
  const paintedMap = new Map<THREE.Mesh, (typeof painted)[number]>();
  const paintedMeshes: THREE.Mesh[] = [];
  const validZones = new Set<Region>(entry.zones.map((zone) => zone.id));
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const outlines: THREE.Mesh[] = [];
  let outlineMaterial: THREE.ShaderMaterial | undefined;
  let modelCenter = new THREE.Vector3();
  let modelExtent = 1;
  let stopped = false;
  let needsRender = true;
  let firstFrame = true;
  controls.addEventListener('change', () => {
    needsRender = true;
  });
  let model: THREE.Object3D | undefined;
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    needsRender = true;
  });
  resize.observe(host);

  function positionCamera(preset: 'front' | 'top' | 'side') {
    controls.target.copy(modelCenter);
    if (preset === 'top') {
      camera.position.set(
        modelCenter.x,
        modelCenter.y + modelExtent * 2.25,
        modelCenter.z + modelExtent * 0.28,
      );
    } else if (preset === 'side') {
      camera.position.set(
        modelCenter.x + modelExtent * 2.1,
        modelCenter.y + modelExtent * 0.18,
        modelCenter.z + modelExtent * 0.2,
      );
    } else {
      camera.position.set(
        modelCenter.x + modelExtent * (entry.id === 'pixiv' ? 0.1 : 0.37),
        modelCenter.y + modelExtent * (entry.id === 'diorama' ? 0.62 : 0.13),
        modelCenter.z + modelExtent * 2.1,
      );
    }
    controls.update();
    needsRender = true;
  }

  if (cameraHandleRef) {
    cameraHandleRef.current = {
      setView: positionCamera,
      zoomBy: (factor) => {
        const offset = camera.position.clone().sub(controls.target);
        const distance = THREE.MathUtils.clamp(
          offset.length() * factor,
          controls.minDistance,
          controls.maxDistance,
        );
        offset.setLength(distance);
        camera.position.copy(controls.target).add(offset);
        controls.update();
        needsRender = true;
      },
    };
  }

  function attach(next: THREE.Object3D) {
    if (stopped) {
      VRMUtils.deepDispose(next);
      return;
    }
    model = next;
    next.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(next);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const extent = Math.max(size.y, size.x, size.z, 0.1);
    modelCenter = center;
    modelExtent = extent;
    camera.near = extent * 0.01;
    camera.far = extent * 16;
    camera.updateProjectionMatrix();
    controls.minDistance = extent * 0.6;
    controls.maxDistance = extent * 5.2;
    positionCamera('front');

    outlineMaterial = createOutlineMaterial(extent * 0.0045);

    next.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.userData.isOutline) return;
      const multiple = Array.isArray(object.material);
      const original = multiple
        ? (object.material as THREE.Material[])
        : [object.material as THREE.Material];
      const bands = original.map((material) => {
        const regionKey =
          (object.userData.paintRegion as string | undefined) ??
          regionFor(material.name);
        if (!regionKey) return;
        let shader = replacements.get(regionKey);
        if (!shader) {
          shader = toon();
          replacements.set(regionKey, shader);
        }
        return { regionKey, shader };
      });
      if (bands.some(Boolean)) {
        const entryItem = { mesh: object, original, bands, multiple };
        painted.push(entryItem);
        paintedMap.set(object, entryItem);
        paintedMeshes.push(object);
      }

      if (!object.geometry.attributes.normal) {
        object.geometry.computeVertexNormals();
      }
      const outlineMesh =
        object instanceof THREE.SkinnedMesh
          ? new THREE.SkinnedMesh(object.geometry, outlineMaterial)
          : new THREE.Mesh(object.geometry, outlineMaterial);
      if (
        outlineMesh instanceof THREE.SkinnedMesh &&
        object instanceof THREE.SkinnedMesh
      ) {
        outlineMesh.bind(object.skeleton, object.bindMatrix);
      }
      outlineMesh.userData.isOutline = true;
      outlineMesh.visible = false;
      outlineMesh.matrixAutoUpdate = false;
      outlineMesh.position.set(0, 0, 0);
      outlineMesh.rotation.set(0, 0, 0);
      outlineMesh.scale.set(1, 1, 1);
      object.add(outlineMesh);
      outlines.push(outlineMesh);
    });
    previousPalettes = undefined;
    needsRender = true;
    scene.add(next);
  }

  let previousPalettes: RegionPalettes | undefined;
  let previousActivePalette: readonly string[] | undefined;
  let previousRegion: Region | undefined;
  let previousAngle: number | undefined;
  let previousElevation: number | undefined;
  let previousGrayscale: boolean | undefined;
  let previousOutline: boolean | undefined;

  renderer.setAnimationLoop(() => {
    const {
      palettes,
      activePalette,
      activeRegion,
      angle,
      elevation,
      grayscale,
      outline,
      autoRotate,
    } = read();
    controls.autoRotate = autoRotate;
    if (autoRotate) {
      controls.update();
      needsRender = true;
    } else if (controls.enableDamping) {
      controls.update();
    }

    if (
      !needsRender &&
      angle === previousAngle &&
      elevation === previousElevation &&
      grayscale === previousGrayscale &&
      outline === previousOutline &&
      activeRegion === previousRegion &&
      activePalette === previousActivePalette &&
      palettes === previousPalettes
    )
      return;
    needsRender = false;
    previousAngle = angle;
    previousElevation = elevation;
    previousGrayscale = grayscale;
    previousOutline = outline;
    camera.updateMatrixWorld();

    const az = THREE.MathUtils.degToRad(angle);
    const el = THREE.MathUtils.degToRad(elevation);
    const dir = new THREE.Vector3(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az),
    ).normalize();

    keyLight.target.position.copy(controls.target);
    keyLight.position
      .copy(controls.target)
      .addScaledVector(dir, modelExtent * 4);
    viewLight.copy(dir).transformDirection(camera.matrixWorldInverse);

    for (const [regionKey, material] of replacements) {
      const colors = palettes[regionKey as Region];
      material.uniforms.light!.value.copy(viewLight);
      material.uniforms.grayscale!.value = grayscale ? 1 : 0;
      if (
        colors &&
        (previousPalettes !== palettes ||
          previousActivePalette !== activePalette ||
          previousRegion !== activeRegion)
      ) {
        const tones = material.uniforms.tones!.value as THREE.Color[];
        tones.forEach((tone, index) => tone.set(colors[index] ?? '#808080'));
      }
    }

    if (
      previousPalettes !== palettes ||
      previousActivePalette !== activePalette ||
      previousRegion !== activeRegion
    ) {
      for (const { mesh, original, bands, multiple } of painted) {
        const materials = original.map((value, index) => {
          const band = bands[index];
          if (!band) return value;
          return palettes[band.regionKey as Region] ? band.shader : value;
        });
        mesh.material = multiple ? materials : materials[0]!;
      }
      previousPalettes = palettes;
      previousActivePalette = activePalette;
      previousRegion = activeRegion;
    }

    for (const mesh of outlines) {
      mesh.visible = outline;
    }

    renderer.render(scene, camera);
    if (model && firstFrame) {
      firstFrame = false;
      updateStatus('ready');
    }
  });

  const gltfLoader = new GLTFLoader();
  gltfLoader.register((parser) => new VRMLoaderPlugin(parser));

  void Promise.allSettled(
    entry.parts.map(async (part) => {
      const { userData, scene: modelScene } = await gltfLoader.loadAsync(
        '/artwork/cel-3d/' + part.file,
      );
      const vrm = userData.vrm;
      if (vrm) {
        VRMUtils.rotateVRM0(vrm);
        const left = vrm.humanoid.getNormalizedBoneNode('leftUpperArm');
        const right = vrm.humanoid.getNormalizedBoneNode('rightUpperArm');
        if (left && right) {
          left.rotation.z = -1.22;
          right.rotation.z = 1.22;
          vrm.update(0);
        }
      }
      if (part.region)
        modelScene.traverse((node) => {
          node.userData.paintRegion = part.region;
        });
      if (entry.parts.length > 1) {
        modelScene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(modelScene);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const scale =
          (part.scale ?? 1) / Math.max(size.x, size.y, size.z, 0.01);
        modelScene.scale.setScalar(scale);
        modelScene.position.set(
          (part.x ?? 0) - center.x * scale,
          -box.min.y * scale,
          (part.z ?? 0) - center.z * scale,
        );
      }
      return modelScene;
    }),
  ).then((results) => {
    const group = new THREE.Group();
    for (const result of results)
      if (result.status === 'fulfilled') group.add(result.value);
    if (results.some((result) => result.status === 'rejected')) {
      VRMUtils.deepDispose(group);
      if (!stopped) updateStatus('error');
      return;
    }
    if (entry.id === 'diorama') {
      const platform = new THREE.Mesh(
        new THREE.CylinderGeometry(1.8, 1.87, 0.15, 64),
        new THREE.MeshStandardMaterial({ color: '#36343b', roughness: 0.9 }),
      );
      platform.scale.z = 0.76;
      platform.position.y = -0.075;
      platform.userData.paintRegion = 'base';
      group.add(platform);
    }
    attach(group);
  });

  function onKey(event: KeyboardEvent) {
    const step = 0.24;
    const move = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[event.key];
    if (move) {
      event.preventDefault();
      const [horizontal, vertical] = move as [number, number];
      const offset = camera.position.clone().sub(controls.target);
      const orbit = new THREE.Spherical().setFromVector3(offset);
      orbit.theta += horizontal;
      orbit.phi += vertical;
      orbit.makeSafe();
      camera.position.setFromSpherical(orbit).add(controls.target);
      controls.update();
      needsRender = true;
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      cameraHandleRef?.current?.zoomBy(0.85);
    } else if (event.key === '-') {
      event.preventDefault();
      cameraHandleRef?.current?.zoomBy(1.18);
    }
  }
  function pickRegionAt(clientX: number, clientY: number): Region | null {
    if (!model || !paintedMeshes.length || entry.zones.length <= 1) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(paintedMeshes, false);
    for (const hit of hits) {
      const mesh = hit.object as THREE.Mesh;
      const item = paintedMap.get(mesh);
      const faceIdx = hit.face?.materialIndex ?? 0;
      const candidate =
        (mesh.userData.paintRegion as string | undefined) ??
        item?.bands[faceIdx]?.regionKey ??
        item?.bands.find(Boolean)?.regionKey;
      if (candidate && validZones.has(candidate as Region)) {
        return candidate as Region;
      }
    }
    return null;
  }

  let downX = 0;
  let downY = 0;
  let pointerDown = false;
  let lastHover: Region | null = null;

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    pointerDown = true;
    downX = event.clientX;
    downY = event.clientY;
  }

  function onPointerMove(event: PointerEvent) {
    if (entry.zones.length <= 1) return;
    const hovered = pickRegionAt(event.clientX, event.clientY);
    renderer.domElement.style.cursor = hovered ? 'pointer' : '';
    if (hovered !== lastHover) {
      lastHover = hovered;
      read().onHoverRegion?.(hovered);
    }
  }

  function onPointerLeave() {
    renderer.domElement.style.cursor = '';
    if (lastHover !== null) {
      lastHover = null;
      read().onHoverRegion?.(null);
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (!pointerDown || event.button !== 0) return;
    pointerDown = false;
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return;
    const picked = pickRegionAt(event.clientX, event.clientY);
    if (picked) {
      read().onPickRegion?.(picked);
    }
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  host.addEventListener('keydown', onKey);
  return () => {
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    host.removeEventListener('keydown', onKey);
    if (cameraHandleRef) cameraHandleRef.current = null;
    stopped = true;
    resize.disconnect();
    renderer.setAnimationLoop(null);
    controls.dispose();
    for (const { mesh, original, multiple } of painted) {
      mesh.material = multiple ? original : original[0]!;
    }
    if (model) VRMUtils.deepDispose(model);
    replacements.forEach((material) => material.dispose());
    outlineMaterial?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
