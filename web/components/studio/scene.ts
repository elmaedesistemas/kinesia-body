//
// scene.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// The dark studio where the 3D body and the 3D face stand: lights, a camera that glides, taps told apart from
// drags. It draws only when something changes, so it doesn't use battery while the physio reads.
//

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type Studio = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  /** Draws once, in the next frame. */
  render: () => void;
  /** Takes the camera around to `position`, looking at `target`. Touching the canvas stops it. */
  glide: (target: THREE.Vector3, position: THREE.Vector3, ms?: number) => void;
  /** The person asked their device for less motion. */
  still: boolean;
  close: () => void;
};

/** A tap, with a way to ask what is under it or a few pixels away. */
export type Tap = (under: (objects: THREE.Object3D[], dx?: number, dy?: number) => THREE.Intersection | undefined) => void;

/** null = this device has no WebGL. */
export function openStudio(element: HTMLElement, { onTap, onDraw, near, far }: { onTap: Tap; onDraw?: (camera: THREE.PerspectiveCamera) => void; near: number; far: number }): Studio | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  canvas.style.display = "block";
  element.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#dfe8ea", "#0b1012", 0.55));
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 20);
  // The lights travel with the camera: one main light from above, and two behind that draw the silhouette.
  const lamp = (color: string, power: number, x: number, y: number, z: number) => {
    const light = new THREE.DirectionalLight(color, power);
    light.position.set(x, y, z);
    camera.add(light, light.target);
    light.target.position.set(0, 0, -4);
  };
  lamp("#fff6ec", 2.5, -2.6, 2.6, -0.6);
  lamp("#9fc4d6", 2.6, 3.4, 1.2, -7);
  lamp("#8fd6cc", 1.5, -3.6, 0.2, -7);
  scene.add(camera);

  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = near;
  controls.maxDistance = far;
  controls.enableDamping = false;

  const draw = () => {
    // Whoever places labels over the canvas, or hides something from this angle, does it now.
    camera.updateMatrixWorld();
    onDraw?.(camera);
    renderer.render(scene, camera);
  };
  let gone = false;
  let queued = 0;
  const render = () => {
    if (queued || gone) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      draw();
    });
  };
  controls.addEventListener("change", render);

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let gliding = 0;
  const stop = () => cancelAnimationFrame(gliding);
  const glide: Studio["glide"] = (target, position, ms = 900) => {
    stop();
    const from = { target: controls.target.clone(), at: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)) };
    const to = new THREE.Spherical().setFromVector3(position.clone().sub(target));
    // The short way around.
    const turn = THREE.MathUtils.euclideanModulo(to.theta - from.at.theta + Math.PI, Math.PI * 2) - Math.PI;
    const began = performance.now();
    const step = () => {
      const t = still ? 1 : Math.min(1, Math.max(0, (performance.now() - began) / ms));
      const k = 1 - (1 - t) ** 4;
      controls.target.lerpVectors(from.target, target, k);
      const at = new THREE.Spherical(
        THREE.MathUtils.lerp(from.at.radius, to.radius, k),
        THREE.MathUtils.lerp(from.at.phi, to.phi, k),
        from.at.theta + turn * k,
      );
      camera.position.setFromSpherical(at).add(controls.target);
      controls.update();
      draw();
      if (t < 1 && !gone) gliding = requestAnimationFrame(step);
    };
    step();
  };

  const observer = new ResizeObserver(() => resize());
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = element;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // On a wide screen the texts go on the left: the figure moves to the middle of what is left.
    if (w >= 900 && window.innerWidth >= 1024) camera.setViewOffset(w, h, -w * 0.15, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    render();
  };
  observer.observe(element);
  resize();

  // A tap picks; a drag turns the figure.
  let down: { x: number; y: number } | null = null;
  const start = (e: PointerEvent) => {
    stop();
    down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
  };
  const end = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    down = null;
    const rect = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    onTap((objects, dx = 0, dy = 0) => {
      const x = ((e.clientX + dx - rect.left) / rect.width) * 2 - 1;
      const y = -((e.clientY + dy - rect.top) / rect.height) * 2 + 1;
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      return ray.intersectObjects(objects, false)[0];
    });
  };
  canvas.addEventListener("wheel", stop, { passive: true });
  canvas.addEventListener("pointerdown", start);
  canvas.addEventListener("pointerup", end);

  return {
    renderer, scene, camera, controls, render, glide, still,
    close: () => {
      gone = true;
      cancelAnimationFrame(queued);
      stop();
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

/** The skin as an outline of light around the bones, like an X-ray. */
export function xrayMaterial(strength = 1) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying float rim; void main() {
      vec4 p = modelViewMatrix * vec4(position, 1.0);
      rim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz)));
      gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying float rim; void main() { gl_FragColor = vec4(0.62, 0.72, 0.76, (0.05 + 0.42 * pow(rim, 2.4)) * ${strength.toFixed(2)}); }`,
  });
}
