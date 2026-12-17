import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import {
  type CelModelEntry,
  type Region,
  type RegionPalettes,
} from './model-catalog';
import { celPalette } from '../../domain/color/cel-palette';
import { downloadBlob } from '../../infrastructure/file-io';
import type { WorkerMeshPart } from '../../domain/mesh/glb-parse';
import { intersectPaintedMeshes } from './cel-pick';

const MAX_BRUSH_VERTICES_PER_MESH = 2_000_000;
const MAX_BRUSH_TOTAL_FLOATS = 2_400_000;
const MAX_BRUSH_UNDO_STEPS = 12;
const MAX_USER_TEXTURE_SIDE = 2048;

export type BrushStrokeNotice = 'undo-capped' | 'mesh-too-dense';

export type CelShaderMode = 'cel' | 'nmm-steel' | 'nmm-gold' | 'matte';

export type CustomCelModelSource = {
  name: string;
  ext: 'stl' | 'glb' | 'vrm';
  buffer: ArrayBuffer;
  workerStl?: {
    positions: ArrayBuffer;
    normals: ArrayBuffer;
    indices: ArrayBuffer | null;
    indexIsUint32: boolean;
    rawSize: [number, number, number];
  };
  workerGlb?: WorkerMeshPart[];
};

export type CelModelReadState = {
  palettes: RegionPalettes;
  activePalette: readonly string[];
  activeRegion: Region;
  angle: number;
  elevation: number;
  grayscale: boolean;
  outline: boolean;
  autoRotate: boolean;
  shaderMode?: CelShaderMode;
  freeBrush?: boolean;
  brushColor?: string;
  brushSize?: number;
  onPickRegion?: (region: Region) => void;
  onHoverRegion?: (region: Region | null) => void;
  onBrushStroke?: (
    hasPaint: boolean,
    canUndo?: boolean,
    notice?: BrushStrokeNotice,
  ) => void;
};

export type CelModelCameraHandle = {
  setView: (preset: 'front' | 'top' | 'side') => void;
  zoomBy: (factor: number) => void;
  flipUpAxis: () => void;
  undoBrush: () => void;
  clearBrush: () => void;
  exportGlb: () => Promise<void>;
};

const shaderModeToIndex: Record<CelShaderMode, number> = {
  cel: 0,
  'nmm-steel': 1,
  'nmm-gold': 2,
  matte: 3,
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
      shaderMode: { value: 0 },
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec4 paintOverlay;
      varying vec3 surfaceNormal;
      varying vec3 vViewPos;
      varying vec4 vPaintOverlay;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        surfaceNormal = transformedNormal;
        vPaintOverlay = paintOverlay;
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 surfaceNormal;
      varying vec3 vViewPos;
      varying vec4 vPaintOverlay;
      uniform vec3 light;
      uniform vec3 tones[5];
      uniform float grayscale;
      uniform float shaderMode;
      void main() {
        vec3 N = normalize(surfaceNormal);
        vec3 L = normalize(light);
        vec3 V = normalize(vViewPos);
        float shade = dot(N, L);
        float diffuse01 = clamp(shade * 0.5 + 0.5, 0.0, 1.0);

        vec3 color;
        if (shaderMode < 0.5) {
          color = shade < -0.35 ? tones[0] : shade < 0.05 ? tones[1]
            : shade < 0.48 ? tones[2] : shade < 0.78 ? tones[3] : tones[4];
        } else if (shaderMode < 1.5) {
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 34.0);
          float rimBounce = smoothstep(-0.65, -0.15, shade) * 0.28 * (1.0 - smoothstep(0.0, 0.35, shade));
          vec3 steelDark = mix(tones[0], vec3(0.08, 0.11, 0.17), 0.65);
          vec3 steelMid = mix(tones[2], vec3(0.42, 0.48, 0.58), 0.55);
          vec3 steelHigh = mix(tones[4], vec3(0.95, 0.97, 1.0), 0.68);
          float band = smoothstep(-0.2, 0.55, shade);
          color = mix(steelDark, steelMid, band) + steelMid * rimBounce;
          if (spec > 0.22) color = mix(color, steelHigh, smoothstep(0.22, 0.58, spec));
        } else if (shaderMode < 2.5) {
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 22.0);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5) * 0.25;
          float bounce = smoothstep(-0.7, -0.15, shade) * 0.36 * (1.0 - smoothstep(0.0, 0.4, shade));
          vec3 goldDark = vec3(0.22, 0.12, 0.03);
          vec3 goldMid = mix(tones[2], vec3(0.84, 0.61, 0.16), 0.78);
          vec3 goldHigh = vec3(1.0, 0.94, 0.68);
          color = mix(goldDark, goldMid, smoothstep(-0.3, 0.52, shade)) + vec3(0.72, 0.46, 0.12) * bounce + goldMid * fresnel;
          if (spec > 0.16) color = mix(color, goldHigh, smoothstep(0.16, 0.52, spec));
        } else {
          float wrap = clamp((shade + 0.45) / 1.45, 0.0, 1.0);
          vec3 darkTint = tones[0];
          vec3 midTint = tones[2];
          vec3 lightTint = tones[3];
          color = wrap < 0.5
            ? mix(darkTint, midTint, wrap * 2.0)
            : mix(midTint, lightTint, (wrap - 0.5) * 2.0);
        }

        if (vPaintOverlay.a > 0.005) {
          float lightGain = shaderMode < 0.5
            ? (shade < -0.35 ? 0.50 : shade < 0.05 ? 0.68 : shade < 0.48 ? 0.88 : shade < 0.78 ? 0.98 : 1.06)
            : (0.44 + 0.58 * diffuse01);
          vec3 brushed = vPaintOverlay.rgb * lightGain;
          float surfaceLuma = dot(color, vec3(0.299, 0.587, 0.114));
          float brushLuma = dot(vPaintOverlay.rgb, vec3(0.299, 0.587, 0.114));
          if (surfaceLuma > 0.78 && brushLuma > 0.62) {
            brushed = mix(brushed, brushed * vec3(0.82, 0.84, 0.88), 0.45);
          }
          if (shaderMode >= 0.5 && shaderMode < 2.5) {
            vec3 H2 = normalize(L + V);
            float sp = pow(max(dot(N, H2), 0.0), 30.0);
            if (sp > 0.24) brushed = mix(brushed, vec3(0.98), smoothstep(0.24, 0.6, sp));
          }
          color = mix(color, brushed, clamp(vPaintOverlay.a, 0.0, 1.0));
        }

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

function ensurePaintOverlay(geometry: THREE.BufferGeometry) {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count > MAX_BRUSH_VERTICES_PER_MESH) return undefined;
  const existing = geometry.getAttribute('paintOverlay');
  if (existing instanceof THREE.BufferAttribute) return existing;
  const attr = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4);
  geometry.setAttribute('paintOverlay', attr);
  return attr;
}

type MeshSpatialGrid = {
  cellSize: number;
  cells: Map<string, number[]>;
};

const meshSpatialGrids = new WeakMap<THREE.BufferGeometry, MeshSpatialGrid>();

function getSpatialGrid(
  geometry: THREE.BufferGeometry,
  cellSize: number,
): MeshSpatialGrid | undefined {
  const cached = meshSpatialGrids.get(geometry);
  if (cached) return cached;
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count === 0) return undefined;
  const cells = new Map<string, number[]>();
  const inv = 1 / cellSize;
  for (let i = 0; i < pos.count; i += 1) {
    const cx = Math.floor(pos.getX(i) * inv);
    const cy = Math.floor(pos.getY(i) * inv);
    const cz = Math.floor(pos.getZ(i) * inv);
    const key = `${cx},${cy},${cz}`;
    let bucket = cells.get(key);
    if (!bucket) {
      bucket = [];
      cells.set(key, bucket);
    }
    bucket.push(i);
  }
  const grid = { cellSize, cells };
  meshSpatialGrids.set(geometry, grid);
  return grid;
}

function clampSceneTextures(root: THREE.Object3D, maxSide = MAX_USER_TEXTURE_SIDE) {
  const seen = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const value of Object.values(mat)) {
        if (!(value instanceof THREE.Texture) || seen.has(value)) continue;
        seen.add(value);
        const img = value.image as
          | { width?: number; height?: number }
          | undefined;
        if (!img || !img.width || !img.height) continue;
        if (Math.max(img.width, img.height) <= maxSide) continue;
        const scale = maxSide / Math.max(img.width, img.height);
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img as CanvasImageSource, 0, 0, targetW, targetH);
            value.image = canvas;
            value.needsUpdate = true;
          }
        } catch {
          // Non-drawImage sources keep original texture if resize is unsupported.
        }
      }
    }
  });
}

export function mountCelModel(
  host: HTMLElement,
  entry: CelModelEntry,
  read: () => CelModelReadState,
  updateStatus: (status: 'loading' | 'ready' | 'error') => void,
  cameraHandleRef?: { current: CelModelCameraHandle | null },
  customSource?: CustomCelModelSource,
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
  let customPivot: THREE.Group | undefined;
  let customPitchStep = 0;
  let previousFreeBrush: boolean | undefined;
  const brushHistory: Array<Map<THREE.Mesh, Float32Array>> = [];
  let pendingBrushNotice: BrushStrokeNotice | undefined;

  function hasAnyBrushPaint(): boolean {
    return paintedMeshes.some((mesh) => {
      const attr = mesh.geometry.getAttribute('paintOverlay');
      if (!(attr instanceof THREE.BufferAttribute)) return false;
      const arr = attr.array as Float32Array;
      for (let i = 3; i < arr.length; i += 4) {
        if ((arr[i] ?? 0) > 0.005) return true;
      }
      return false;
    });
  }

  function pushBrushSnapshot() {
    let totalFloats = 0;
    for (const mesh of paintedMeshes) {
      const attr = mesh.geometry.getAttribute('paintOverlay');
      if (attr instanceof THREE.BufferAttribute) totalFloats += attr.array.length;
    }
    if (totalFloats === 0) return;
    if (totalFloats > MAX_BRUSH_TOTAL_FLOATS) {
      pendingBrushNotice = 'mesh-too-dense';
      return;
    }
    const snap = new Map<THREE.Mesh, Float32Array>();
    for (const mesh of paintedMeshes) {
      const attr = mesh.geometry.getAttribute('paintOverlay');
      if (attr instanceof THREE.BufferAttribute) {
        snap.set(mesh, new Float32Array(attr.array as Float32Array));
      }
    }
    brushHistory.push(snap);
    if (brushHistory.length > MAX_BRUSH_UNDO_STEPS) {
      brushHistory.shift();
      pendingBrushNotice = 'undo-capped';
    }
  }

  function undoBrush() {
    const snap = brushHistory.pop();
    if (!snap) return;
    for (const mesh of paintedMeshes) {
      const prev = snap.get(mesh);
      const attr = mesh.geometry.getAttribute('paintOverlay');
      if (prev && attr instanceof THREE.BufferAttribute) {
        (attr.array as Float32Array).set(prev);
        attr.needsUpdate = true;
      }
    }
    needsRender = true;
    read().onBrushStroke?.(hasAnyBrushPaint(), brushHistory.length > 0);
  }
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

  function clearBrush() {
    brushHistory.length = 0;
    for (const mesh of paintedMeshes) {
      const attr = mesh.geometry.getAttribute('paintOverlay');
      if (attr instanceof THREE.BufferAttribute) {
        (attr.array as Float32Array).fill(0);
        attr.needsUpdate = true;
      }
    }
    needsRender = true;
    read().onBrushStroke?.(false, false);
  }

  function syncCustomOrientation() {
    if (!customPivot) return;
    const angles = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
    customPivot.position.set(0, 0, 0);
    customPivot.rotation.set(angles[customPitchStep % 4] ?? 0, 0, 0);
    customPivot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(customPivot);
    const center = box.getCenter(new THREE.Vector3());
    customPivot.position.set(-center.x, -box.min.y, -center.z);
    if (model) {
      model.updateMatrixWorld(true);
      const fullBox = new THREE.Box3().setFromObject(model);
      modelCenter = fullBox.getCenter(new THREE.Vector3());
      const size = fullBox.getSize(new THREE.Vector3());
      modelExtent = Math.max(size.y, size.x, size.z, 0.1);
      positionCamera('front');
    }
  }

  function flipUpAxis() {
    if (!customPivot) return;
    customPitchStep = (customPitchStep + 1) % 4;
    syncCustomOrientation();
  }

  async function exportGlb() {
    if (!model) return;
    const { GLTFExporter } = await import(
      'three/examples/jsm/exporters/GLTFExporter.js'
    );
    const exportRoot = new THREE.Group();
    const fallbackPalette = read().activePalette;
    const baseHex = fallbackPalette[2] ?? '#ff6b4a';

    for (const mesh of paintedMeshes) {
      const clonedGeom = mesh.geometry.clone();
      const overlay = clonedGeom.getAttribute('paintOverlay');
      const pos = clonedGeom.getAttribute('position');
      if (pos) {
        const colors = new Float32Array(pos.count * 3);
        const item = paintedMap.get(mesh);
        const rKey = (mesh.userData.paintRegion as Region | undefined) ??
          (item?.bands.find(Boolean)?.regionKey as Region | undefined);
        const rPalette = rKey ? read().palettes[rKey] : undefined;
        const regColor = new THREE.Color(rPalette?.[2] ?? baseHex);
        const brushColorTmp = new THREE.Color();
        for (let i = 0; i < pos.count; i++) {
          let r = regColor.r;
          let g = regColor.g;
          let b = regColor.b;
          if (overlay instanceof THREE.BufferAttribute) {
            const w = overlay.getW(i);
            if (w > 0.005) {
              brushColorTmp.setRGB(
                overlay.getX(i),
                overlay.getY(i),
                overlay.getZ(i),
              );
              r = THREE.MathUtils.lerp(r, brushColorTmp.r, w);
              g = THREE.MathUtils.lerp(g, brushColorTmp.g, w);
              b = THREE.MathUtils.lerp(b, brushColorTmp.b, w);
            }
          }
          colors[i * 3] = r;
          colors[i * 3 + 1] = g;
          colors[i * 3 + 2] = b;
        }
        clonedGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
      });
      const outMesh = new THREE.Mesh(clonedGeom, mat);
      outMesh.name = mesh.name || 'painted_part';
      mesh.updateWorldMatrix(true, false);
      outMesh.applyMatrix4(mesh.matrixWorld);
      exportRoot.add(outMesh);
    }

    const exporter = new GLTFExporter();
    const glb = await exporter.parseAsync(exportRoot, { binary: true });
    exportRoot.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    });
    const blob = new Blob([glb as ArrayBuffer], {
      type: 'model/gltf-binary',
    });
    const fileStem = (customSource?.name ?? entry.id).replace(
      /[^a-z0-9_-]/gi,
      '-',
    );
    downloadBlob(blob, `pincel-guia-${fileStem}.glb`);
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
      flipUpAxis,
      undoBrush,
      clearBrush,
      exportGlb,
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
      ensurePaintOverlay(object.geometry);
      const multiple = Array.isArray(object.material);
      const original = multiple
        ? (object.material as THREE.Material[])
        : [object.material as THREE.Material];
      const bands = original.map((material) => {
        const regionKey =
          (object.userData.paintRegion as string | undefined) ??
          regionFor(material.name) ??
          (customSource ? 'body' : undefined);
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
  let previousShaderMode: CelShaderMode | undefined;

  const fallbackPalettes: Partial<Record<Region, string[]>> = Object.fromEntries(
    entry.zones.map((zone) => [
      zone.id,
      celPalette(zone.original, 0.8, 0).map(({ hex }) => hex),
    ]),
  );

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
      shaderMode = 'cel',
      freeBrush = false,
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
      shaderMode === previousShaderMode &&
      freeBrush === previousFreeBrush &&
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
    previousShaderMode = shaderMode;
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

    const forceShaderAcrossModel =
      shaderMode !== 'cel' || freeBrush || grayscale || Boolean(customSource);

    for (const [regionKey, material] of replacements) {
      const colors =
        palettes[regionKey as Region] ??
        (customSource || regionKey === activeRegion
          ? activePalette
          : fallbackPalettes[regionKey as Region]);
      material.uniforms.light!.value.copy(viewLight);
      material.uniforms.grayscale!.value = grayscale ? 1 : 0;
      material.uniforms.shaderMode!.value = shaderModeToIndex[shaderMode];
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
      previousRegion !== activeRegion ||
      previousFreeBrush !== freeBrush ||
      shaderMode !== 'cel' ||
      grayscale
    ) {
      for (const { mesh, original, bands, multiple } of painted) {
        const materials = original.map((value, index) => {
          const band = bands[index];
          if (!band) return value;
          return palettes[band.regionKey as Region] || forceShaderAcrossModel
            ? band.shader
            : value;
        });
        mesh.material = multiple ? materials : materials[0]!;
      }
      previousPalettes = palettes;
      previousActivePalette = activePalette;
      previousRegion = activeRegion;
      previousFreeBrush = freeBrush;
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

  if (customSource) {
    if (customSource.ext === 'stl' && customSource.workerStl) {
      const { positions, normals, indices, indexIsUint32, rawSize } =
        customSource.workerStl;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(positions), 3),
      );
      geometry.setAttribute(
        'normal',
        new THREE.BufferAttribute(new Float32Array(normals), 3),
      );
      if (indices) {
        const indexArray = indexIsUint32
          ? new Uint32Array(indices)
          : new Uint16Array(indices);
        geometry.setIndex(new THREE.BufferAttribute(indexArray, 1));
      }
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color: '#c4c2bd', roughness: 0.78 }),
      );
      mesh.userData.paintRegion = 'body';
      const pivot = new THREE.Group();
      pivot.add(mesh);
      customPivot = pivot;
      customPitchStep = rawSize[2] > rawSize[1] * 1.25 ? 1 : 0;
      const angles = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
      pivot.rotation.set(angles[customPitchStep] ?? 0, 0, 0);
      pivot.updateMatrixWorld(true);
      const orientedBox = new THREE.Box3().setFromObject(pivot);
      const orientedCenter = orientedBox.getCenter(new THREE.Vector3());
      pivot.position.set(
        -orientedCenter.x,
        -orientedBox.min.y,
        -orientedCenter.z,
      );
      const group = new THREE.Group();
      group.add(pivot);
      attach(group);
    } else if (customSource.ext === 'stl') {
      void import('three/examples/jsm/loaders/STLLoader.js')
        .then(async ({ STLLoader }) => {
          if (stopped) return;
          await new Promise((resolve) => requestAnimationFrame(resolve));
          if (stopped) return;
          let geometry = new STLLoader().parse(customSource.buffer);
          const posAttr = geometry.getAttribute('position');
          if (!posAttr || posAttr.count === 0) {
            geometry.dispose();
            updateStatus('error');
            return;
          }
          if (posAttr.count <= 450_000) {
            geometry.deleteAttribute('normal');
            const welded = mergeVertices(geometry, 1e-4);
            geometry.dispose();
            geometry = welded;
          }
          geometry.center();
          geometry.computeBoundingBox();
          const rawSize = new THREE.Vector3();
          geometry.boundingBox?.getSize(rawSize);
          geometry.computeVertexNormals();
          const mesh = new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: '#c4c2bd', roughness: 0.78 }),
          );
          mesh.userData.paintRegion = 'body';
          const pivot = new THREE.Group();
          pivot.add(mesh);
          customPivot = pivot;
          customPitchStep = rawSize.z > rawSize.y * 1.25 ? 1 : 0;
          const angles = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
          pivot.rotation.set(angles[customPitchStep] ?? 0, 0, 0);
          pivot.updateMatrixWorld(true);
          const orientedBox = new THREE.Box3().setFromObject(pivot);
          const orientedCenter = orientedBox.getCenter(new THREE.Vector3());
          pivot.position.set(
            -orientedCenter.x,
            -orientedBox.min.y,
            -orientedCenter.z,
          );
          const group = new THREE.Group();
          group.add(pivot);
          attach(group);
        })
        .catch(() => {
          if (!stopped) updateStatus('error');
        });
    } else if (customSource.workerGlb) {
      const modelScene = new THREE.Group();
      for (const part of customSource.workerGlb) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array(part.positions), 3),
        );
        geometry.setAttribute(
          'normal',
          new THREE.BufferAttribute(new Float32Array(part.normals), 3),
        );
        if (part.indices) {
          const indexArray = part.indexIsUint32
            ? new Uint32Array(part.indices)
            : new Uint16Array(part.indices);
          geometry.setIndex(new THREE.BufferAttribute(indexArray, 1));
        }
        const [r, g, b] = part.color;
        const material = new THREE.MeshStandardMaterial({
          name: part.materialName,
          color: new THREE.Color(r, g, b),
          roughness: 0.78,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = part.name;
        mesh.userData.paintRegion = 'body';
        modelScene.add(mesh);
      }
      const pivot = new THREE.Group();
      pivot.add(modelScene);
      customPivot = pivot;
      customPitchStep = 0;
      pivot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(pivot);
      const center = box.getCenter(new THREE.Vector3());
      pivot.position.set(-center.x, -box.min.y, -center.z);
      const group = new THREE.Group();
      group.add(pivot);
      attach(group);
    } else {
      const gltfLoader = new GLTFLoader();
      gltfLoader.register((parser) => new VRMLoaderPlugin(parser));
      void gltfLoader
        .parseAsync(customSource.buffer, '')
        .then(({ userData, scene: modelScene }) => {
          if (stopped) return;
          const vrm = userData.vrm;
          if (vrm) VRMUtils.rotateVRM0(vrm);
          clampSceneTextures(modelScene);
          modelScene.traverse((node) => {
            if (node instanceof THREE.Mesh && !node.userData.paintRegion) {
              node.userData.paintRegion = 'body';
            }
          });
          const pivot = new THREE.Group();
          pivot.add(modelScene);
          customPivot = pivot;
          customPitchStep = 0;
          pivot.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(pivot);
          const center = box.getCenter(new THREE.Vector3());
          pivot.position.set(-center.x, -box.min.y, -center.z);
          const group = new THREE.Group();
          group.add(pivot);
          attach(group);
        })
        .catch(() => {
          if (!stopped) updateStatus('error');
        });
    }
  } else {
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
  }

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

  const paintBrushTmpColor = new THREE.Color();
  const paintLocalPoint = new THREE.Vector3();
  const paintVertexPos = new THREE.Vector3();
  const worldScale = new THREE.Vector3();

  function paintBrushAt(clientX: number, clientY: number): boolean {
    if (!model || !paintedMeshes.length) return false;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointerNdc, camera);
    // BVH picking: O(log n) nodes per pointermove instead of scanning
    // every triangle of every painted mesh.
    const hit = intersectPaintedMeshes(paintedMeshes, raycaster.ray)[0];
    if (!hit) return false;

    const { brushColor, brushSize = 1, activePalette } = read();
    paintBrushTmpColor.set(brushColor ?? activePalette[2] ?? '#ff6b4a');
    const worldRadius = Math.max(0.01, modelExtent * 0.036 * brushSize);
    const mesh = hit.mesh;
    mesh.updateWorldMatrix(true, false);
    mesh.getWorldScale(worldScale);
    const scaleFactor = Math.max(
      0.001,
      Math.min(worldScale.x, worldScale.y, worldScale.z),
    );
    const localRadius = worldRadius / scaleFactor;
    const localRadiusSq = localRadius * localRadius;
    paintLocalPoint.copy(hit.point);
    mesh.worldToLocal(paintLocalPoint);

    const pos = mesh.geometry.getAttribute('position');
    const overlay = ensurePaintOverlay(mesh.geometry);
    if (!pos || !overlay) {
      read().onBrushStroke?.(hasAnyBrushPaint(), brushHistory.length > 0, 'mesh-too-dense');
      return false;
    }

    const baseCell = Math.max(modelExtent * 0.055 / scaleFactor, localRadius * 0.85, 0.005);
    const grid = getSpatialGrid(mesh.geometry, baseCell);
    if (!grid) return false;

    const inv = 1 / grid.cellSize;
    const minCx = Math.floor((paintLocalPoint.x - localRadius) * inv);
    const maxCx = Math.floor((paintLocalPoint.x + localRadius) * inv);
    const minCy = Math.floor((paintLocalPoint.y - localRadius) * inv);
    const maxCy = Math.floor((paintLocalPoint.y + localRadius) * inv);
    const minCz = Math.floor((paintLocalPoint.z - localRadius) * inv);
    const maxCz = Math.floor((paintLocalPoint.z + localRadius) * inv);

    let touched = false;
    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cy = minCy; cy <= maxCy; cy += 1) {
        for (let cz = minCz; cz <= maxCz; cz += 1) {
          const indices = grid.cells.get(`${cx},${cy},${cz}`);
          if (!indices) continue;
          for (const i of indices) {
            paintVertexPos.fromBufferAttribute(pos, i);
            const distSq = paintVertexPos.distanceToSquared(paintLocalPoint);
            if (distSq <= localRadiusSq) {
              const falloff = 1 - Math.sqrt(distSq) / localRadius;
              const alpha = THREE.MathUtils.clamp(0.42 + falloff * 0.58, 0, 1);
              const prevW = overlay.getW(i);
              const newW = Math.max(prevW, alpha);
              const blend = prevW < 0.01 ? 1 : alpha;
              const r = THREE.MathUtils.lerp(
                overlay.getX(i),
                paintBrushTmpColor.r,
                blend,
              );
              const g = THREE.MathUtils.lerp(
                overlay.getY(i),
                paintBrushTmpColor.g,
                blend,
              );
              const b = THREE.MathUtils.lerp(
                overlay.getZ(i),
                paintBrushTmpColor.b,
                blend,
              );
              overlay.setXYZW(i, r, g, b, newW);
              touched = true;
            }
          }
        }
      }
    }
    if (touched) {
      overlay.needsUpdate = true;
      needsRender = true;
      read().onBrushStroke?.(true, brushHistory.length > 0, pendingBrushNotice);
    }
    return true;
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
    const hits = intersectPaintedMeshes(paintedMeshes, raycaster.ray);
    for (const hit of hits) {
      const mesh = hit.mesh;
      const item = paintedMap.get(mesh);
      const faceIdx = hit.materialIndex;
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
  let isBrushing = false;
  let lastHover: Region | null = null;

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    pointerDown = true;
    downX = event.clientX;
    downY = event.clientY;
    if (read().freeBrush) {
      pushBrushSnapshot();
      isBrushing = paintBrushAt(event.clientX, event.clientY);
      if (isBrushing) {
        controls.enabled = false;
      } else {
        brushHistory.pop();
      }
    }
  }

  function onPointerMove(event: PointerEvent) {
    if (read().freeBrush) {
      renderer.domElement.style.cursor = 'crosshair';
      if (isBrushing && pointerDown) {
        paintBrushAt(event.clientX, event.clientY);
      }
      return;
    }
    if (entry.zones.length <= 1) {
      renderer.domElement.style.cursor = '';
      return;
    }
    const hovered = pickRegionAt(event.clientX, event.clientY);
    renderer.domElement.style.cursor = hovered ? 'pointer' : '';
    if (hovered !== lastHover) {
      lastHover = hovered;
      read().onHoverRegion?.(hovered);
    }
  }

  function onPointerLeave() {
    renderer.domElement.style.cursor = '';
    if (isBrushing) {
      isBrushing = false;
      controls.enabled = true;
    }
    pointerDown = false;
    if (lastHover !== null) {
      lastHover = null;
      read().onHoverRegion?.(null);
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (event.button !== 0) return;
    if (isBrushing) {
      isBrushing = false;
      pointerDown = false;
      controls.enabled = true;
      return;
    }
    if (!pointerDown) return;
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
