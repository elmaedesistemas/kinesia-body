// BodyViewer.tsx
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// The 3D body in the studio (see ../studio/scene): tells which piece was touched and shows the pain marks.

"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { muscleDepth, resolveNode, type Layer } from "@/lib/anatomy";
import { painColor, type PainMark } from "@/lib/painMap";
import { openStudio, xrayMaterial } from "../studio/scene";

export type BodyView = "front" | "back" | "right" | "left";
export type BodyPoint = { node: string; x: number; y: number; z: number };

const CENTER = new THREE.Vector3(0, 0.79, 0.09);
const DISTANCE = 3.75;
const DIRECTIONS: Record<BodyView, [number, number, number]> = { front: [0, 0, 1], back: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0] };
/** Clay; ligaments in a pale shade of the app's teal and nerves in gold, so the layers read apart. */
const CLAY: Record<Layer, string> = { skin: "#a8a6a2", muscle: "#a3a19d", bone: "#cfcac0", joint: "#8fc7bd", nerve: "#d8c483" };
const TENDON = "#c4c0b8";
const SELECTED = new THREE.Color("#7fe9da");

/** Grey clay. Neighbouring muscles are slightly lighter or darker, so their edges can be told apart. */
function baseColor(node: string): THREE.Color {
  const [layer, key] = node.split(":") as [Layer, string];
  // Tendons, fascia and bursae are paler than the muscle around them.
  if (layer === "muscle" && (key === "iliotibialTract" || /[Tt]endon/.test(key) || muscleDepth(node) === 0)) return new THREE.Color(TENDON);
  const color = new THREE.Color(CLAY[layer]);
  if (layer === "muscle") {
    const hash = [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7);
    color.offsetHSL(0, 0, ((hash % 11) - 5) * 0.009);
  }
  return color;
}

/**
 * `peel`: muscles this deep or shallower are taken off (0 = none). `isolated`: one muscle shown alone, the others as a
 * faint outline and the skin gone, so a deep muscle can be seen whole.
 */
type Look = { layer: Layer; hidden: ReadonlySet<string>; selected: string | null; marks: PainMark[]; peel: number; isolated: string | null };
type Piece = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/** What React tells the scene to do. */
type Stage = {
  look: (view: BodyView, intro?: boolean) => void;
  focus: (node: string) => BodyPoint | null;
  paint: (look: Look) => void;
  /** Returns how to take them off. */
  placeMarks: (marks: PainMark[]) => () => void;
};

export function BodyViewer({
  layer,
  view,
  hidden,
  selected,
  focus,
  marks,
  peel = 0,
  isolated = null,
  calm = false,
  onPick,
  onFocused,
}: {
  layer: Layer;
  /** A new object turns the body again, even to the same side. */
  view: { side: BodyView };
  hidden: ReadonlySet<string>;
  selected: string | null;
  /** A piece chosen from the list: the camera goes to it. A new object repeats it. */
  focus: { node: string } | null;
  marks: PainMark[];
  /** Muscle layers taken off from the outside in: 0 none, 1 the superficial ones, 2 also the middle ones. */
  peel?: number;
  /** A muscle shown alone: the others turn into a faint outline and the skin goes. */
  isolated?: string | null;
  /** Inside a page that scrolls: it turns, but the wheel and a vertical swipe move the page. Fixed on mount. */
  calm?: boolean;
  onPick: (point: BodyPoint | null) => void;
  onFocused: (point: BodyPoint) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const pick = useRef(onPick);
  const focused = useRef(onFocused);
  useEffect(() => {
    pick.current = onPick;
    focused.current = onFocused;
  });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let gone = false;
    const pieces = new Map<string, Piece>();
    const studio = openStudio(element, {
      near: 0.35,
      far: 5.5,
      onTap: (under) => {
        const touchable = [...pieces.values()].filter((m) => m.userData.touchable);
        // A fingertip is wider than the gaps between muscles: if it falls in one, take what is right beside it.
        let hit = under(touchable);
        for (const [dx, dy] of [[-8, 0], [8, 0], [0, -8], [0, 8], [-14, 0], [14, 0]]) hit ??= under(touchable, dx, dy);
        pick.current(hit ? { node: hit.object.userData.node as string, x: hit.point.x, y: hit.point.y, z: hit.point.z } : null);
      },
    });
    if (!studio) {
      queueMicrotask(() => setFailed(true));
      return;
    }
    const { scene, camera, controls, render, glide } = studio;
    if (calm) {
      controls.enableZoom = false;
      controls.enablePan = false;
      studio.renderer.domElement.style.touchAction = "pan-y";
    }

    const look = (side: BodyView, intro = false) => {
      // A narrow screen needs more distance for the arms to fit.
      const fit = Math.max(1, 0.5 / camera.aspect);
      const position = CENTER.clone().addScaledVector(new THREE.Vector3(...DIRECTIONS[side]), DISTANCE * fit);
      if (intro) {
        // It opens close to the shoulder and steps back to the whole body.
        controls.target.set(-0.06, 1.22, 0.06);
        camera.position.set(-1.1, 1.4, 0.75);
      }
      glide(CENTER, position, intro ? 1900 : 900);
    };

    const solid = new Map<string, THREE.MeshStandardMaterial>();
    const ghost = xrayMaterial();
    // The other muscles around an isolated one: fainter than the skin's x-ray, so the chosen one stands out.
    const faint = xrayMaterial(0.45);
    const group = new THREE.Group();
    scene.add(group);

    const focus = (asked: string): BodyPoint | null => {
      const node = resolveNode(asked);
      const mesh = pieces.get(node);
      if (!mesh) return null;
      const box = new THREE.Box3().setFromObject(mesh);
      const middle = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3()).length();
      // Seen from the side it sits on: front, back or out.
      const direction = new THREE.Vector3(middle.x * 1.2, 0, middle.z - CENTER.z || 0.01).normalize();
      const position3 = middle.clone().addScaledVector(direction, Math.max(1, size * 3));
      glide(middle, position3);
      // The point of its surface closest to the camera's line of sight.
      const ray = new THREE.Ray(position3.clone(), direction.clone().negate());
      const position = mesh.geometry.getAttribute("position");
      const v = new THREE.Vector3();
      const best = new THREE.Vector3();
      let least = Infinity;
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        const score = ray.distanceSqToPoint(v) * 4 + v.distanceToSquared(position3) * 0.05;
        if (score < least) {
          least = score;
          best.copy(v);
        }
      }
      return { node, x: best.x, y: best.y, z: best.z };
    };

    // The chosen piece also shows through what covers it: most deep muscles can't be seen otherwise.
    const glow = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: SELECTED, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false }),
    );
    glow.visible = false;
    glow.matrixAutoUpdate = false;
    glow.frustumCulled = false;
    scene.add(glow);

    /** What is shown and in which color. */
    const paint = ({ layer, hidden, selected: chosenNode, marks, peel, isolated: isolatedNode }: Look) => {
      // Marks and links saved before 20/12/26 name pieces by older keys.
      const selected = chosenNode && resolveNode(chosenNode);
      const isolated = isolatedNode && resolveNode(isolatedNode);
      const pain = new Map<string, number>();
      for (const m of marks) {
        const node = resolveNode(m.node);
        pain.set(node, Math.max(pain.get(node) ?? 0, m.intensity));
      }
      const alone = isolated && pieces.has(isolated) ? isolated : null;
      for (const [node, mesh] of pieces) {
        const own = node.split(":")[0] as Layer;
        // What is drawn: solid (touchable), as glass (seen, not touched) or not at all.
        let look: "solid" | "glass" | "faint" | "none";
        if (alone) {
          // The chosen piece stays solid, the others of its layer turn into an outline; the bones stay, except
          // around a nerve, where they would hide it.
          const kind = alone.split(":")[0];
          look = node === alone ? "solid"
            : own === kind ? (kind === "muscle" && muscleDepth(node) === 0 ? "none" : "faint")
            : own === "bone" ? (kind === "nerve" ? "faint" : "solid")
            : "none";
        } else if (own === layer) {
          // Peeled muscle layers go (fascia and bursae unless asked for), except the piece chosen.
          const peeled = own === "muscle" && muscleDepth(node) <= peel && node !== selected;
          look = hidden.has(node) || peeled ? "none" : "solid";
        } else if (own === "bone") {
          // Muscles and joints sit on the skeleton; nerves are seen through it (the brain inside the skull).
          look = layer === "muscle" || layer === "joint" ? (hidden.has(node) ? "none" : "solid") : layer === "nerve" ? "faint" : "none";
        } else {
          look = layer === "bone" && own === "skin" ? "glass" : "none";
        }
        mesh.visible = look !== "none";
        mesh.material = look === "glass" ? ghost : look === "faint" ? faint : solid.get(node)!;
        mesh.userData.touchable = look === "solid";
        if (look !== "solid") continue;
        const color = baseColor(node);
        // Skin zones are large: there only the point is colored, not the whole abdomen.
        const intensity = pain.get(node);
        if (intensity !== undefined && own !== "skin") color.lerp(new THREE.Color(painColor(intensity)), 0.7);
        if (node === selected) color.lerp(SELECTED, 0.6);
        const clay = solid.get(node)!;
        clay.color.copy(color);
        clay.emissive.copy(SELECTED);
        clay.emissiveIntensity = node === selected ? 0.12 : 0;
      }
      const chosen = selected ? pieces.get(selected) : undefined;
      glow.visible = !!chosen?.visible && !alone;
      if (chosen) {
        glow.geometry = chosen.geometry;
        glow.matrix.copy(chosen.matrixWorld);
      }
      render();
    };

    const dotShape = new THREE.SphereGeometry(1, 20, 14);
    const placeMarks = (marks: PainMark[]) => {
      const dots = marks.flatMap((m) =>
        // Twice: solid where it is in sight, faint through the body so a mark behind is never missed.
        [true, false].map((through) => {
          const material = new THREE.MeshBasicMaterial({
            color: painColor(m.intensity), transparent: true, opacity: through ? 0.28 : 0.85, depthTest: !through,
          });
          const dot = new THREE.Mesh(dotShape, material);
          dot.position.set(m.x, m.y, m.z);
          dot.scale.setScalar(0.012 + m.intensity * 0.0014);
          dot.renderOrder = through ? 1 : 2;
          group.add(dot);
          return dot;
        }),
      );
      render();
      return () => {
        for (const dot of dots) {
          group.remove(dot);
          dot.material.dispose();
        }
      };
    };

    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(
      "/anatomy/body.glb",
      (gltf) => {
        if (gone) return;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          // three removes the colons from `name`; the original stays in userData.
          const node = String(o.userData.name ?? "");
          if (!node) return;
          if (!o.geometry.getAttribute("normal")) o.geometry.computeVertexNormals();
          const clay = new THREE.MeshStandardMaterial({ color: baseColor(node), roughness: 0.62, side: THREE.DoubleSide });
          o.material = clay;
          solid.set(node, clay);
          o.userData.node = node;
          pieces.set(node, o as Piece);
        });
        scene.add(gltf.scene);
        setStage({ look, focus, paint, placeMarks });
      },
      undefined,
      () => !gone && setFailed(true),
    );

    return () => {
      gone = true;
      pieces.forEach((m) => {
        m.geometry.dispose();
      });
      solid.forEach((m) => m.dispose());
      ghost.dispose();
      faint.dispose();
      dotShape.dispose();
      glow.material.dispose();
      studio.close();
      setStage(null);
    };
  }, [calm]);

  const opened = useRef(false);
  useEffect(() => {
    if (!stage) return;
    stage.look(view.side, !opened.current);
    opened.current = true;
  }, [stage, view]);

  useEffect(() => {
    if (!stage || !focus) return;
    const point = stage.focus(focus.node);
    if (point) focused.current(point);
  }, [stage, focus]);

  useEffect(() => stage?.paint({ layer, hidden, selected, marks, peel, isolated }), [stage, layer, hidden, selected, marks, peel, isolated]);
  useEffect(() => stage?.placeMarks(marks), [stage, marks]);

  return (
    <div className="relative size-full">
      <div ref={host} className={`absolute inset-0 cursor-grab active:cursor-grabbing ${calm ? "touch-pan-y" : "touch-none"}`} role="img" aria-label="Cuerpo en 3D. También puedes elegir la zona en la lista." />
      {!stage && (
        <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/55">
          {failed ? "No pudimos abrir el cuerpo en 3D. Recarga la página o prueba con otro navegador." : "Cargando el cuerpo…"}
        </p>
      )}
    </div>
  );
}
