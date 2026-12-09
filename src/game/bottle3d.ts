import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { VehicleColorKey } from './types';

interface BottlePaletteRgb {
  bright: [number, number, number];
  main: [number, number, number];
  shade: [number, number, number];
  contour: [number, number, number];
}

// Exact pixel-for-pixel match with paletteFor(color) in busSprites.ts (sampled from bus_*_iso_1)
export const CAR_MATCHED_PALETTE: Record<VehicleColorKey, BottlePaletteRgb> = {
  green: { bright: [58, 228, 114], main: [0, 197, 68], shade: [5, 130, 44], contour: [4, 84, 30] },
  purple: { bright: [173, 98, 242], main: [143, 57, 218], shade: [88, 24, 150], contour: [48, 12, 92] },
  brown: { bright: [180, 111, 72], main: [145, 81, 45], shade: [89, 45, 20], contour: [52, 24, 10] },
  white: { bright: [255, 255, 255], main: [236, 233, 232], shade: [170, 182, 200], contour: [84, 100, 120] },
  cyan: { bright: [82, 236, 255], main: [24, 213, 240], shade: [8, 143, 168], contour: [4, 86, 104] },
  orange: { bright: [255, 166, 56], main: [255, 122, 0], shade: [200, 88, 0], contour: [126, 50, 0] },
  red: { bright: [255, 77, 77], main: [229, 30, 30], shade: [160, 16, 16], contour: [100, 6, 6] },
  pink: { bright: [255, 152, 190], main: [248, 115, 162], shade: [184, 52, 102], contour: [110, 22, 58] },
  blue: { bright: [53, 147, 255], main: [2, 107, 224], shade: [6, 64, 150], contour: [4, 38, 96] },
  yellow: { bright: [255, 225, 74], main: [248, 194, 0], shade: [181, 132, 0], contour: [116, 82, 0] },
};

function rgbToHex(rgb: [number, number, number]): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

interface PaletteUniforms {
  uColBright: { value: THREE.Vector3 };
  uColMain: { value: THREE.Vector3 };
  uColShade: { value: THREE.Vector3 };
  uColContour: { value: THREE.Vector3 };
  uColIsWhite: { value: number };
}

interface BottleBakeRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camSide: THREE.PerspectiveCamera;
  camTop: THREE.PerspectiveCamera;
  bottleGroup: THREE.Group;
  sharedMat: THREE.MeshStandardMaterial;
  uniforms: PaletteUniforms;
  envRT: THREE.WebGLRenderTarget;
}

let bakeRig: BottleBakeRig | null | undefined;

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function buildBottleGroup(sharedMat: THREE.MeshStandardMaterial): THREE.Group {
  const group = new THREE.Group();

  // 1. Classic Contoured Soda Bottle Lathe Profile (Y = 0 at base, Y = 2.15 at lip top)
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.02),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.41, 0.03),
    new THREE.Vector2(0.47, 0.14),
    new THREE.Vector2(0.48, 0.38),
    new THREE.Vector2(0.44, 0.62),
    new THREE.Vector2(0.39, 0.84),
    new THREE.Vector2(0.40, 1.02),
    new THREE.Vector2(0.46, 1.24),
    new THREE.Vector2(0.45, 1.44),
    new THREE.Vector2(0.37, 1.62),
    new THREE.Vector2(0.23, 1.79),
    new THREE.Vector2(0.175, 1.92),
    new THREE.Vector2(0.175, 2.01),
    new THREE.Vector2(0.215, 2.03),
    new THREE.Vector2(0.215, 2.07),
    new THREE.Vector2(0.175, 2.08),
    new THREE.Vector2(0.175, 2.15),
    new THREE.Vector2(0.0, 2.15),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 48);
  bodyGeo.computeVertexNormals();
  group.add(new THREE.Mesh(bodyGeo, sharedMat));

  // 2. Subtle molded horizontal glass ribs for crisp 3D depth
  for (const ry of [0.34, 0.50, 1.32]) {
    const rad = ry > 1 ? 0.458 : ry > 0.4 ? 0.465 : 0.482;
    const ribGeo = new THREE.TorusGeometry(rad, 0.013, 10, 48);
    ribGeo.rotateX(Math.PI * 0.5);
    const ribMesh = new THREE.Mesh(ribGeo, sharedMat);
    ribMesh.position.y = ry;
    group.add(ribMesh);
  }

  // 3. Neck Support Ring (exact same solid color)
  const collarGeo = new THREE.CylinderGeometry(0.222, 0.228, 0.048, 36);
  const collarMesh = new THREE.Mesh(collarGeo, sharedMat);
  collarMesh.position.y = 2.05;
  group.add(collarMesh);

  // 4. 3D Crimped Crown Cap (exact same solid color & material as bottle)
  const capGroup = new THREE.Group();
  capGroup.position.y = 2.15;

  const capProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.238, 0.0),
    new THREE.Vector2(0.240, 0.06),
    new THREE.Vector2(0.226, 0.14),
    new THREE.Vector2(0.208, 0.19),
    new THREE.Vector2(0.17, 0.205),
    new THREE.Vector2(0.0, 0.208),
  ];
  const capGeo = new THREE.LatheGeometry(capProfile, 36);
  capGeo.computeVertexNormals();
  capGroup.add(new THREE.Mesh(capGeo, sharedMat));

  const fluteGeo = new THREE.CapsuleGeometry(0.019, 0.10, 4, 8);
  const fluteCount = 16;
  for (let i = 0; i < fluteCount; i++) {
    const ang = (i * Math.PI * 2) / fluteCount;
    const flute = new THREE.Mesh(fluteGeo, sharedMat);
    flute.position.set(Math.cos(ang) * 0.230, 0.075, Math.sin(ang) * 0.230);
    flute.rotation.y = -ang;
    capGroup.add(flute);
  }

  group.add(capGroup);
  return group;
}

function getBakeRig(): BottleBakeRig | null {
  if (bakeRig !== undefined) return bakeRig;
  try {
    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(1);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.05);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x263248, 1.0);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
    keyLight.position.set(-2.6, 5.2, 3.8);
    scene.add(keyLight);

    const uniforms: PaletteUniforms = {
      uColBright: { value: new THREE.Vector3(1, 0.33, 0.3) },
      uColMain: { value: new THREE.Vector3(0.93, 0.17, 0.14) },
      uColShade: { value: new THREE.Vector3(0.64, 0.08, 0.05) },
      uColContour: { value: new THREE.Vector3(0.41, 0.04, 0.03) },
      uColIsWhite: { value: 0 },
    };

    // Palette-locked 3D studio PBR shader on MeshStandardMaterial:
    // preserves 100% exact car sRGB hue & saturation across bottle & cap with smooth 3D GLB shading.
    const sharedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.02,
      envMapIntensity: 0.25,
    });
    sharedMat.customProgramCacheKey = () => 'bottle_palette_locked_v1';
    sharedMat.onBeforeCompile = (shader) => {
      shader.uniforms.uColBright = uniforms.uColBright;
      shader.uniforms.uColMain = uniforms.uColMain;
      shader.uniforms.uColShade = uniforms.uColShade;
      shader.uniforms.uColContour = uniforms.uColContour;
      shader.uniforms.uColIsWhite = uniforms.uColIsWhite;

      shader.vertexShader =
        `varying float vBottleWorldY;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n  vBottleWorldY = (modelMatrix * vec4(transformed, 1.0)).y;`
        );

      shader.fragmentShader =
        `uniform vec3 uColBright;\nuniform vec3 uColMain;\nuniform vec3 uColShade;\nuniform vec3 uColContour;\nuniform float uColIsWhite;\nvarying float vBottleWorldY;\n` +
        shader.fragmentShader
          .replace(
            '#include <opaque_fragment>',
            `
            vec3 bn = normalize(vNormal);
            vec3 bv = normalize(vViewPosition);
            vec3 bl = normalize(vec3(-0.42, 0.72, 0.58));
            vec3 br = normalize(vec3(0.62, 0.24, 0.45));

            float ndl = dot(bn, bl) * 0.5 + 0.5;
            float fill = max(0.0, dot(bn, br)) * 0.14;
            float lit = clamp(pow(ndl, 0.92) + fill, 0.0, 1.0);

            // Subtle 3D AO crease right under cap/neck collar (y ~ 2.13) so cap reads distinctly in same color
            float capCrease = 1.0 - 0.24 * exp(-pow((vBottleWorldY - 2.13) * 16.0, 2.0));
            float baseGradient = 0.90 + 0.10 * smoothstep(0.0, 1.1, vBottleWorldY);
            float shadeT = clamp(lit * capCrease * baseGradient, 0.0, 1.0);

            vec3 pCol = shadeT < 0.46
              ? mix(uColShade, uColMain, smoothstep(0.04, 0.46, shadeT))
              : mix(uColMain, uColBright, smoothstep(0.46, 0.90, shadeT));

            vec3 bh = normalize(bl + bv);
            float spec = pow(max(dot(bn, bh), 0.0), 26.0);
            pCol = mix(pCol, uColBright, spec * 0.58);

            float ndv = clamp(dot(bn, bv), 0.0, 1.0);
            float rimDark = pow(1.0 - ndv, 2.5);
            pCol = mix(pCol, uColContour, rimDark * 0.46);

            float glint = pow(max(dot(bn, bh), 0.0), 76.0);
            vec3 glintTarget = mix(uColBright, vec3(1.0), uColIsWhite > 0.5 ? 0.38 : 0.22);
            pCol = mix(pCol, glintTarget, glint * 0.25);

            gl_FragColor = vec4(clamp(pCol, 0.0, 1.0), 1.0);
            `
          )
          .replace('#include <tonemapping_fragment>', '')
          .replace('#include <colorspace_fragment>', '');
    };

    const bottleGroup = buildBottleGroup(sharedMat);
    scene.add(bottleGroup);

    const camSide = new THREE.PerspectiveCamera(26, 160 / 256, 0.1, 30);
    camSide.position.set(1.1, 3.1, 5.15);
    camSide.lookAt(0, 1.15, 0);

    const camTop = new THREE.PerspectiveCamera(25, 1, 0.1, 30);
    camTop.position.set(0.34, 3.05, 1.95);
    camTop.lookAt(0, 1.15, 0);

    bakeRig = {
      renderer,
      scene,
      camSide,
      camTop,
      bottleGroup,
      sharedMat,
      uniforms,
      envRT,
    };
    return bakeRig;
  } catch {
    bakeRig = null;
    return null;
  }
}

function drawFallbackBottle2D(canvas: HTMLCanvasElement, color: VehicleColorKey, isTopDown: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const pal = CAR_MATCHED_PALETTE[color];
  const brightHex = rgbToHex(pal.bright);
  const mainHex = rgbToHex(pal.main);
  const shadeHex = rgbToHex(pal.shade);
  const contourHex = rgbToHex(pal.contour);
  const cx = w * 0.5;
  const cy = h * 0.5;

  if (isTopDown) {
    const g = ctx.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, 38);
    g.addColorStop(0, brightHex);
    g.addColorStop(0.55, mainHex);
    g.addColorStop(1, shadeHex);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = contourHex;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fillStyle = mainHex;
    ctx.fill();
    ctx.stroke();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(cx - 15, 40);
  ctx.lineTo(cx + 15, 40);
  ctx.bezierCurveTo(cx + 17, 62, cx + 36, 76, cx + 42, 104);
  ctx.bezierCurveTo(cx + 46, 124, cx + 34, 138, cx + 34, 152);
  ctx.bezierCurveTo(cx + 34, 168, cx + 47, 182, cx + 45, 214);
  ctx.quadraticCurveTo(cx + 43, 238, cx + 22, 240);
  ctx.lineTo(cx - 22, 240);
  ctx.quadraticCurveTo(cx - 43, 238, cx - 45, 214);
  ctx.bezierCurveTo(cx - 47, 182, cx - 34, 168, cx - 34, 152);
  ctx.bezierCurveTo(cx - 34, 138, cx - 46, 124, cx - 42, 104);
  ctx.bezierCurveTo(cx - 36, 76, cx - 17, 62, cx - 15, 40);
  ctx.closePath();

  const grad = ctx.createLinearGradient(cx - 44, 48, cx + 44, 224);
  grad.addColorStop(0, brightHex);
  grad.addColorStop(0.5, mainHex);
  grad.addColorStop(1, shadeHex);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = contourHex;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(cx - 21, 16, 42, 24, 7);
  ctx.fillStyle = mainHex;
  ctx.fill();
  ctx.stroke();
}

function copyTrimmedBottleToCanvas(
  srcCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  contourHex: string,
  anchorBottomRatio: number,
  topMarginRatio: number
): void {
  const tw = targetCanvas.width;
  const th = targetCanvas.height;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const probe = document.createElement('canvas');
  probe.width = srcCanvas.width;
  probe.height = srcCanvas.height;
  const pCtx = probe.getContext('2d');
  if (!pCtx) {
    ctx.drawImage(srcCanvas, 0, 0, tw, th);
    return;
  }
  pCtx.drawImage(srcCanvas, 0, 0);
  const imgData = pCtx.getImageData(0, 0, probe.width, probe.height);
  const d = imgData.data;
  let minX = probe.width;
  let minY = probe.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < probe.height; y++) {
    for (let x = 0; x < probe.width; x++) {
      if (d[(y * probe.width + x) * 4 + 3] > 14) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    ctx.drawImage(srcCanvas, 0, 0, tw, th);
    return;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const maxDstH = th * (anchorBottomRatio - topMarginRatio);
  const maxDstW = tw * 0.72;
  const scale = Math.min(maxDstW / cropW, maxDstH / cropH);
  const dstW = cropW * scale;
  const dstH = cropH * scale;
  const dstX = (tw - dstW) * 0.5;
  const dstY = th * anchorBottomRatio - dstH;

  ctx.save();
  ctx.shadowColor = contourHex;
  ctx.shadowBlur = 1.8;
  ctx.drawImage(srcCanvas, minX, minY, cropW, cropH, dstX, dstY, dstW, dstH);
  ctx.restore();
  ctx.drawImage(srcCanvas, minX, minY, cropW, cropH, dstX, dstY, dstW, dstH);
}

function applyPaletteUniforms(rig: BottleBakeRig, color: VehicleColorKey): void {
  const pal = CAR_MATCHED_PALETTE[color];
  rig.uniforms.uColBright.value.set(pal.bright[0] / 255, pal.bright[1] / 255, pal.bright[2] / 255);
  rig.uniforms.uColMain.value.set(pal.main[0] / 255, pal.main[1] / 255, pal.main[2] / 255);
  rig.uniforms.uColShade.value.set(pal.shade[0] / 255, pal.shade[1] / 255, pal.shade[2] / 255);
  rig.uniforms.uColContour.value.set(pal.contour[0] / 255, pal.contour[1] / 255, pal.contour[2] / 255);
  rig.uniforms.uColIsWhite.value = color === 'white' ? 1 : 0;
}

const sideBottleCache = new Map<VehicleColorKey, HTMLCanvasElement>();
const topBottleCache = new Map<VehicleColorKey, HTMLCanvasElement>();

export function bake3dBottleSprite(color: VehicleColorKey): HTMLCanvasElement {
  const existing = sideBottleCache.get(color);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 256;

  const rig = getBakeRig();
  if (!rig) {
    drawFallbackBottle2D(canvas, color, false);
    sideBottleCache.set(color, canvas);
    return canvas;
  }

  applyPaletteUniforms(rig, color);
  rig.renderer.setSize(320, 512, false);
  rig.camSide.aspect = 320 / 512;
  rig.camSide.updateProjectionMatrix();
  rig.renderer.render(rig.scene, rig.camSide);

  const contour = rgbToHex(CAR_MATCHED_PALETTE[color].contour);
  copyTrimmedBottleToCanvas(rig.renderer.domElement, canvas, contour, 240 / 256, 16 / 256);
  sideBottleCache.set(color, canvas);
  return canvas;
}

export function bake3dBottleTopSprite(color: VehicleColorKey): HTMLCanvasElement {
  const existing = topBottleCache.get(color);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;

  const rig = getBakeRig();
  if (!rig) {
    drawFallbackBottle2D(canvas, color, true);
    topBottleCache.set(color, canvas);
    return canvas;
  }

  applyPaletteUniforms(rig, color);
  rig.renderer.setSize(192, 192, false);
  rig.camTop.aspect = 1;
  rig.camTop.updateProjectionMatrix();
  rig.renderer.render(rig.scene, rig.camTop);

  const contour = rgbToHex(CAR_MATCHED_PALETTE[color].contour);
  copyTrimmedBottleToCanvas(rig.renderer.domElement, canvas, contour, 0.90, 0.10);
  topBottleCache.set(color, canvas);
  return canvas;
}
