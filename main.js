import * as THREE from 'three';

const heroEl = document.getElementById('hero');
const canvas = document.getElementById('hero-canvas');
const preloaderEl = document.getElementById('preloader');
const preloaderCount = document.getElementById('preloader-count');
const ringProgress = document.getElementById('ring-progress');
const revealBtn = document.getElementById('reveal-btn');
const revealLabel = document.getElementById('reveal-label');
const navbar = document.getElementById('navbar');

const RING_CIRCUMFERENCE = 2 * Math.PI * 52;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / window.innerHeight,
  0.1,
  50
);
const BASE_CAMERA_Z = 3.35;
camera.position.set(0, 0.02, BASE_CAMERA_Z);

const portraitGroup = new THREE.Group();
scene.add(portraitGroup);

// State & animation targets
const pointer = { x: 0, y: 0 };
let isRevealed = false;
let revealProgress = 0; // 0 = 3D dot sculpture, 1 = real portrait
let introProgress = 0; // 0 = vortex, 1 = assembled bust
let introActive = false;

let pointsMaterial = null;
let photoMaterial = null;
let portraitPlaneWidth = 2.85;

function setPreloader(pct) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  preloaderCount.textContent = String(clamped).padStart(3, '0');
  const offset = RING_CIRCUMFERENCE * (1 - clamped / 100);
  ringProgress.style.strokeDashoffset = String(offset);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function buildHeroPortrait(colorImg, depthImg) {
  const sampleW = 420;
  const aspect = colorImg.width / colorImg.height;
  const sampleH = Math.round(sampleW / aspect);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = sampleW;
  colorCanvas.height = sampleH;
  const cCtx = colorCanvas.getContext('2d');
  cCtx.drawImage(colorImg, 0, 0, sampleW, sampleH);
  const colorData = cCtx.getImageData(0, 0, sampleW, sampleH).data;

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = sampleW;
  depthCanvas.height = sampleH;
  const dCtx = depthCanvas.getContext('2d');
  dCtx.drawImage(depthImg, 0, 0, sampleW, sampleH);
  const depthData = dCtx.getImageData(0, 0, sampleW, sampleH).data;

  const planeHeight = 2.12;
  const planeWidth = planeHeight * aspect;
  portraitPlaneWidth = planeWidth;
  const depthScale = 0.36;

  const getLum = (ix, iy) => {
    const cx = Math.max(0, Math.min(sampleW - 1, ix));
    const cy = Math.max(0, Math.min(sampleH - 1, iy));
    const i = (cy * sampleW + cx) * 4;
    return (0.299 * colorData[i] + 0.587 * colorData[i + 1] + 0.114 * colorData[i + 2]) / 255;
  };

  const getAlpha = (ix, iy) => {
    if (ix < 0 || ix >= sampleW || iy < 0 || iy >= sampleH) return 0;
    return colorData[(iy * sampleW + ix) * 4 + 3] / 255;
  };

  const positions = [];
  const brightness = [];
  const seeds = [];

  for (let iy = 0; iy < sampleH; iy++) {
    const v = 1 - iy / (sampleH - 1);
    for (let ix = 0; ix < sampleW; ix++) {
      const idx = (iy * sampleW + ix) * 4;
      const alpha = colorData[idx + 3] / 255;
      if (alpha < 0.25) continue;

      const u = ix / (sampleW - 1);
      const x = (u - 0.5) * planeWidth;
      const y = (v - 0.5) * planeHeight - 0.08;
      const d = depthData[idx] / 255;
      const z = (d - 0.35) * depthScale;

      const lum = getLum(ix, iy);
      // Local contrast sharpening so facial features (eyes, brows, nose, beard) stay crisp
      const avgNeighbor =
        (getLum(ix - 1, iy) + getLum(ix + 1, iy) + getLum(ix, iy - 1) + getLum(ix, iy + 1)) * 0.25;
      const sharpened = Math.max(0.22, Math.min(1.0, lum + (lum - avgNeighbor) * 1.6 + 0.14));
      let contrasted = Math.pow(sharpened, 0.85);

      // Silhouette rim highlight so dark areas like the cap brim and crown stand out clearly
      const minNeighborAlpha = Math.min(
        getAlpha(ix - 2, iy),
        getAlpha(ix + 2, iy),
        getAlpha(ix, iy - 2),
        getAlpha(ix, iy + 2)
      );
      if (minNeighborAlpha < 0.2) {
        contrasted = Math.max(contrasted, 0.72);
      }

      // Fade dots gently near the bottom edge
      const bottomFade = Math.min(1.0, Math.max(0.0, v / 0.14));

      positions.push(x, y, z);
      brightness.push(contrasted * alpha * bottomFade);
      seeds.push(Math.random(), Math.random(), Math.random());
    }
  }

  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  pointGeo.setAttribute('aBrightness', new THREE.Float32BufferAttribute(brightness, 1));
  pointGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 3));

  pointsMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntro: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uViewportScale: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aBrightness;
      attribute vec3 aSeed;

      uniform float uTime;
      uniform float uIntro;
      uniform float uReveal;
      uniform float uPixelRatio;
      uniform float uViewportScale;

      varying float vBrightness;
      varying float vAlpha;

      void main() {
        vec3 targetPos = position;

        // Particle vortex swirl during intro (uIntro: 0 -> 1)
        float invIntro = 1.0 - uIntro;
        float angle = aSeed.x * 6.28318 + invIntro * (5.0 + aSeed.y * 4.0);
        float radius = (0.35 + aSeed.z * 2.2) * pow(invIntro, 1.35);
        vec3 vortexPos = vec3(
          targetPos.x * uIntro + cos(angle) * radius,
          targetPos.y * uIntro + sin(angle) * radius * 0.72,
          targetPos.z * uIntro + (aSeed.y - 0.5) * 2.4 * invIntro
        );

        // Subtle dissolve burst when revealing real portrait
        vec3 burstDir = normalize(vec3(aSeed.x - 0.5, aSeed.y - 0.45, aSeed.z - 0.2));
        vec3 finalPos = vortexPos + burstDir * (uReveal * 0.55);

        // Gentle organic shimmer
        finalPos.z += sin(uTime * 1.6 + aSeed.x * 12.0) * 0.004 * (1.0 - uReveal);

        vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float baseSize = mix(2.5, 5.2, aBrightness) * uPixelRatio * uViewportScale;
        gl_PointSize = baseSize * (1.0 / -mvPosition.z) * (1.0 - uReveal * 0.45);

        vBrightness = aBrightness;
        vAlpha = smoothstep(0.0, 0.2, uIntro) * (1.0 - uReveal);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vBrightness;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float dist = length(uv);
        if (dist > 0.5) discard;

        float core = smoothstep(0.5, 0.2, dist);
        vec3 shadowOrange = vec3(0.42, 0.08, 0.02);
        vec3 midOrange = vec3(1.0, 0.28, 0.07);
        vec3 highlightAmber = vec3(1.0, 0.76, 0.42);

        vec3 col = vBrightness < 0.45
          ? mix(shadowOrange, midOrange, vBrightness / 0.45)
          : mix(midOrange, highlightAmber, (vBrightness - 0.45) / 0.55);

        float alpha = core * vAlpha * mix(0.48, 1.0, vBrightness);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const pointCloud = new THREE.Points(pointGeo, pointsMaterial);
  portraitGroup.add(pointCloud);

  // Real photographic portrait mesh aligned identically in 3D space
  const colorTex = new THREE.Texture(colorImg);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.needsUpdate = true;

  const depthTex = new THREE.Texture(depthImg);
  depthTex.needsUpdate = true;

  const photoGeo = new THREE.PlaneGeometry(planeWidth, planeHeight, 128, 96);
  photoGeo.translate(0, -0.08, 0);

  photoMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uColorMap: { value: colorTex },
      uDepthMap: { value: depthTex },
      uDepthScale: { value: depthScale },
      uReveal: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform sampler2D uDepthMap;
      uniform float uDepthScale;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        float d = texture2D(uDepthMap, uv).r;
        vec3 displaced = position + vec3(0.0, 0.0, (d - 0.35) * uDepthScale);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uColorMap;
      uniform float uReveal;
      varying vec2 vUv;

      void main() {
        vec4 texel = texture2D(uColorMap, vUv);
        float bottomFade = smoothstep(0.0, 0.14, vUv.y);
        float alpha = texel.a * bottomFade * uReveal;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(texel.rgb, alpha);
      }
    `,
  });

  const photoMesh = new THREE.Mesh(photoGeo, photoMaterial);
  portraitGroup.add(photoMesh);
  updateHeroLayout();
}

function updateHeroLayout() {
  const width = heroEl.clientWidth || window.innerWidth;
  const height = heroEl.clientHeight || window.innerHeight;
  const viewAspect = width / Math.max(1, height);

  camera.aspect = viewAspect;

  // On portrait phones (aspect < 1), pull camera back so the entire PNG portrait fits horizontally
  const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
  let targetZ = BASE_CAMERA_Z;
  if (viewAspect < 1.0) {
    const targetHorizontalSpan = portraitPlaneWidth * 1.08;
    const neededVisibleHeight = targetHorizontalSpan / Math.max(0.35, viewAspect);
    targetZ = Math.max(BASE_CAMERA_Z, neededVisibleHeight / (2 * Math.tan(halfFovRad)));
    portraitGroup.position.y = 0.12;
  } else {
    portraitGroup.position.y = 0;
  }

  camera.position.z = targetZ;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);

  if (pointsMaterial) {
    const pixelRatio = Math.min(window.devicePixelRatio, 2);
    pointsMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const heightScale = height / 900;
    const depthCompensation = targetZ / BASE_CAMERA_Z;
    pointsMaterial.uniforms.uViewportScale.value = Math.max(
      0.8,
      Math.min(3.5, heightScale * depthCompensation)
    );
  }
}

async function init() {
  let simPct = 0;
  const simTimer = setInterval(() => {
    simPct = Math.min(88, simPct + 7);
    setPreloader(simPct);
  }, 45);

  try {
    const [colorImg, depthImg] = await Promise.all([
      loadImage('./assets/portrait_cutout.png'),
      loadImage('./assets/depth_cutout.png'),
    ]);

    clearInterval(simTimer);
    buildHeroPortrait(colorImg, depthImg);
    setPreloader(100);

    setTimeout(() => {
      preloaderEl.classList.add('hidden');
      heroEl.classList.add('intro-ready');
      introActive = true;
    }, 280);
  } catch (err) {
    clearInterval(simTimer);
    console.error('Failed to initialize 3D portrait:', err);
    preloaderCount.textContent = 'ERR';
  }
}

window.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
});

revealBtn.addEventListener('click', () => {
  isRevealed = !isRevealed;
  heroEl.classList.toggle('revealed', isRevealed);
  revealBtn.setAttribute('aria-pressed', String(isRevealed));
  revealLabel.textContent = isRevealed ? 'BACK TO DOTS' : 'REVEAL';
});

window.addEventListener('scroll', () => {
  const threshold = window.innerHeight * 0.65;
  navbar.classList.toggle('visible', window.scrollY > threshold);
});

window.addEventListener('resize', updateHeroLayout);
updateHeroLayout();

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  if (introActive && introProgress < 1) {
    introProgress = Math.min(1, introProgress + dt * 1.15);
  }

  // Ease intro smoothly
  const easedIntro = 1 - Math.pow(1 - introProgress, 3);

  const targetReveal = isRevealed ? 1 : 0;
  revealProgress += (targetReveal - revealProgress) * Math.min(1, dt * 5.2);

  if (pointsMaterial) {
    pointsMaterial.uniforms.uTime.value = elapsed;
    pointsMaterial.uniforms.uIntro.value = easedIntro;
    pointsMaterial.uniforms.uReveal.value = revealProgress;
  }
  if (photoMaterial) {
    photoMaterial.uniforms.uReveal.value = revealProgress;
  }

  // Cursor-tracking 3D rotation + subtle idle breathing
  const targetRotY = pointer.x * 0.22 + Math.sin(elapsed * 0.7) * 0.03;
  const targetRotX = -pointer.y * 0.14 + Math.cos(elapsed * 0.5) * 0.02;

  portraitGroup.rotation.y += (targetRotY - portraitGroup.rotation.y) * 0.07;
  portraitGroup.rotation.x += (targetRotX - portraitGroup.rotation.x) * 0.07;

  renderer.render(scene, camera);
}

init();
animate();
