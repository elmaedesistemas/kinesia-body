// FaceViewer.tsx
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// A generic 3D head in the studio, in layers like the body: skin, muscles, nerves and bones, from face.kface (the
// same model as the apps). It does a movement with each side going as far as the test measured: green the side that
// moved more, coral the one that fell short; the muscles and nerves under the skin move with it. A tap tells which
// piece is there, and the camera goes to it.

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { FaceMovementId } from "@/lib/face";
import { isJoint, workingPieces, type FaceLayer, type FacePieceId } from "@/lib/faceAnatomy";
import { loadFaceModel, type HeadPart, type Sides } from "@/lib/faceModel";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { painColor } from "@/lib/painMap";
import { openStudio, xrayMaterial } from "../studio/scene";
import { boneMaterial, eyeMaterial, fleshMaterial, gumMaterial, hairMaterial, innerMaterial, skinMaterial, toothMaterial } from "./materials";

export type FaceView = "front" | "right" | "left";

/** The model comes in centimeters; the studio works in meters. */
const CM = 0.01;
const CENTER = new THREE.Vector3(0, 0.02, 0.02);
const DISTANCE = 0.72;
const TURN: Record<FaceView, number> = { front: 0, right: -1.2, left: 1.2 };
const BONE = new THREE.Color("#dbd1bd");
/** Ligaments, discs and the jaw joint's capsule: a pale shade of the app's teal, as on the body. */
const JOINT = new THREE.Color("#8fc7bd");
const SELECTED = new THREE.Color("#7fe9da");
/** What steps back goes towards the studio's dark green. */
const DARK = new THREE.Color(0.05, 0.1, 0.1);
/** One color per branch of the facial nerve, as in the apps; the trigeminal and its twigs, which only feel, in pale cream. */
const NERVES: Record<string, string> = {
  facialTrunk: "#f5d66e", temporal: "#ffb34d", zygomatic: "#ff7db5", buccal: "#8ab5ff", marginal: "#c29cff", cervical: "#9ce37a",
};
/** The color of a piece before the movement and the choice paint it. */
function clayOf(id: string, layer: FaceLayer): THREE.Color {
  if (layer === "nerve") return new THREE.Color(NERVES[id] ?? "#e8e0c7");
  if (layer === "bone") return (isJoint(id) ? JOINT : BONE).clone();
  // Neighbours slightly lighter or darker, so their edges can be told apart.
  let hash = 7;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) % 997;
  const shade = ((hash % 7) - 3) * 0.025;
  return new THREE.Color(0.69 + shade, 0.29 + shade * 0.5, 0.26 + shade * 0.5);
}
/** Muscles and nerves already use green for the side that did it all: the chosen one goes white. */
const CHOSEN = new THREE.Color("#ffffff");
/** The side that moved more. */
const FULL = new THREE.Color("#3fbfae");
const SIDES = ["right", "left"] as const;
/** Where each side's label floats, at the height of the point: beside the face, or in front of it in profile (cm). */
const LABEL_X = 10.4;
const LABEL_Z = 14.5;

/** One go of the movement, in ms: there, hold, back, rest. */
const BEAT = [750, 900, 650, 350];
const TIMES = 3;

/** `isolated`: the chosen piece alone in its layer, the bones as glass around it, so a deep one can be seen whole. */
type Look = { movement: FaceMovementId; sides: Sides; layer: FaceLayer; selected: FacePieceId | null; isolated: boolean };
type Stage = {
  look: (view: FaceView, intro?: boolean) => void;
  /** Does the movement; returns how to stop it. */
  play: (movement: FaceMovementId, sides: Sides) => () => void;
  paint: (look: Look) => void;
  /** Goes to a piece. */
  focus: (id: FacePieceId) => void;
};

export function FaceViewer({
  movement, sides, run, layer, selected, isolated = false, view, labels, onPick,
}: {
  movement: FaceMovementId;
  /** How far each side goes, 0 to 1. */
  sides: Sides;
  /** A new number does the movement again. */
  run: number;
  layer: FaceLayer;
  selected: FacePieceId | null;
  /** The selected piece shown alone (see `Look`). */
  isolated?: boolean;
  view: { side: FaceView };
  /** What each side did, written beside it. null = no labels. */
  labels: Record<keyof Sides, ReactNode> | null;
  onPick: (piece: FacePieceId | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const pick = useRef(onPick);
  const tagRight = useRef<HTMLDivElement>(null);
  const tagLeft = useRef<HTMLDivElement>(null);
  useEffect(() => {
    pick.current = onPick;
  });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let gone = false;
    const touchable: THREE.Object3D[] = [];
    let labelY = 0;
    /** Each side's marks, so the ones behind the face can go. */
    const behind: { sign: number; parts: THREE.Object3D[] }[] = [];
    const spot = new THREE.Vector3();
    const studio = openStudio(element, {
      onDraw: (camera) => {
        const { clientWidth: w, clientHeight: h } = element;
        const turn = Math.atan2(camera.position.x, camera.position.z);
        const hid = behind.map((b) => turn * b.sign < -0.45);
        behind.forEach((b, i) => b.parts.forEach((p) => p.layers.set(hid[i] ? 1 : 0)));
        for (const [tag, sign] of [[tagRight.current, -1], [tagLeft.current, 1]] as const) {
          if (!tag) continue;
          const [beside, ahead] = [LABEL_X * Math.abs(Math.cos(turn)), LABEL_Z * Math.abs(Math.sin(turn))];
          const across = sign * beside * Math.cos(turn) - ahead * Math.sin(turn);
          spot.set(sign * beside, labelY, ahead).multiplyScalar(CM).project(camera);
          // Its inner edge rests on the spot, kept inside the canvas.
          const x = ((spot.x + 1) / 2) * w;
          const left = Math.min(w - tag.offsetWidth - 8, Math.max(8, across < 0 ? x - tag.offsetWidth : x));
          tag.style.transform = `translate(${left}px, ${((1 - spot.y) / 2) * h - tag.offsetHeight / 2}px)`;
          // The far side can't be seen, so its label goes; neither is it shown over the face.
          tag.style.opacity = turn * sign < -0.45 || Math.abs(across) < 7.5 ? "0" : "1";
        }
      },
      near: 0.2,
      far: 0.9,
      onTap: (under) => {
        const shown = touchable.filter((o) => o.visible && o.userData.touchable);
        let hit = under(shown);
        // Nerves are thinner than a fingertip.
        for (const d of [6, 12]) for (const [x, y] of [[-d, 0], [d, 0], [0, -d], [0, d]]) hit ??= under(shown, x, y);
        pick.current((hit?.object.userData.id as FacePieceId | undefined) ?? null);
      },
    });
    if (!studio) {
      queueMicrotask(() => setFailed(true));
      return;
    }
    const { renderer, scene, camera, controls, render, glide, still } = studio;
    controls.minPolarAngle = 0.7;
    controls.maxPolarAngle = 2.2;
    // The weaker side can be the one in shadow: a soft light from there keeps it readable.
    const fill = new THREE.DirectionalLight("#e6efec", 1.1);
    fill.position.set(2.6, 0.4, 0.5);
    fill.target.position.set(0, 0, -1);
    camera.add(fill, fill.target);
    const trash: { dispose: () => void }[] = [];
    // A room to reflect: without it eyes and lips look dry.
    const room = new THREE.PMREMGenerator(renderer);
    const reflections = room.fromScene(new RoomEnvironment(), 0.04);
    room.dispose();
    trash.push(reflections);
    scene.environment = reflections.texture;
    scene.environmentIntensity = 0.32;
    const keep = <T extends { dispose: () => void }>(thing: T): T => {
      trash.push(thing);
      return thing;
    };

    /** On a phone the controls sit over the top of the stage, and a narrow stage needs more room: a bit further back. */
    const fitting = () => Math.max(element.clientWidth < 600 ? 1.14 : 1, 0.72 / camera.aspect);
    const look = (side: FaceView, intro = false) => {
      const fit = fitting();
      const at = (turn: number, distance: number) => CENTER.clone().add(new THREE.Vector3(Math.sin(turn), 0.04, Math.cos(turn)).multiplyScalar(distance));
      if (intro) {
        controls.target.copy(CENTER);
        camera.position.copy(at(-0.8, 0.34));
      }
      glide(CENTER, at(TURN[side], DISTANCE * fit), intro ? 1700 : 900);
    };

    loadFaceModel("/anatomy/face.kface.gz")
      .then((groups) => {
        if (gone) return;
        const rig = groups.find((g) => g.id === "head");
        if (!rig?.parts || !rig.measured) throw new Error("face.kface: no head");
        const { parts, measured } = rig;
        const count = rig.rest.length / 3;
        const head = new THREE.Group();
        head.scale.setScalar(CM);
        scene.add(head);
        // One set of points for the whole head; each part has its triangles and its material.
        const position = new THREE.BufferAttribute(rig.rest.slice(), 3);
        const restAt = new THREE.BufferAttribute(rig.rest, 3);
        const tint = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
        const part = (name: HeadPart, paint: THREE.Material) => {
          const shape = keep(new THREE.BufferGeometry());
          const [start, many] = parts[name];
          shape.setAttribute("position", position);
          shape.setAttribute("rest", restAt);
          shape.setAttribute("tint", tint);
          shape.setIndex(new THREE.BufferAttribute(rig.triangles.slice(start * 3, (start + many) * 3), 1));
          shape.computeVertexNormals();
          const mesh = new THREE.Mesh(shape, keep(paint));
          mesh.frustumCulled = false;
          head.add(mesh);
          return mesh;
        };
        const skin = part("skin", skinMaterial());
        const inner = part("inner", innerMaterial());
        const gums = part("gums", gumMaterial());
        const teeth = part("teeth", toothMaterial(false));
        const bare = part("teeth", toothMaterial(true));
        const eyes = part("eyes", eyeMaterial());
        const veil = keep(xrayMaterial(0.5));
        const ghost = new THREE.Mesh(skin.geometry, veil);
        ghost.frustumCulled = false;
        ghost.renderOrder = 4;
        head.add(ghost);

        // The hair of brows and lashes, and what is under the skin: each piece moves with the face.
        const pieces = groups.filter((g) => g !== rig).map((group) => {
          const shape = keep(new THREE.BufferGeometry());
          const at = new THREE.BufferAttribute(group.rest.slice(), 3);
          shape.setAttribute("position", at);
          shape.setAttribute("rest", new THREE.BufferAttribute(group.rest, 3));
          shape.setIndex(new THREE.BufferAttribute(group.triangles, 1));
          shape.computeVertexNormals();
          const hair = group.id === "hair";
          const paint = keep(
            hair ? hairMaterial() : group.layer === "muscle" ? fleshMaterial() : group.layer === "bone" ? boneMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.38 }),
          );
          const mesh = new THREE.Mesh(shape, paint);
          mesh.frustumCulled = false;
          mesh.userData.id = group.id;
          head.add(mesh);
          // A nerve under a muscle or a bone still shows, faintly, so the whole branch can be followed.
          let through: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
          if (group.layer === "nerve") {
            through = new THREE.Mesh(shape, keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthTest: false, depthWrite: false })));
            through.frustumCulled = false;
            through.renderOrder = 7;
            head.add(through);
          }
          if (!hair) touchable.push(mesh);
          return { group, at, shape, mesh, paint, through, hair, clay: hair ? null : clayOf(group.id, group.layer) };
        });

        const ball = keep(new THREE.SphereGeometry(1, 24, 16));
        // On each side: the way the point goes, how far it got, and a ring where the whole movement ends.
        const rod = keep(new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0));
        const over = (color: string | THREE.Color, opacity = 1) => keep(new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false }));
        const ringShape = keep(new THREE.TorusGeometry(0.3, 0.045, 12, 40));
        const marks = SIDES.map((side) => {
          const paint = over("#ffffff");
          const marked = {
            way: new THREE.Mesh(rod, over("#ffffff", 0.35)),
            done: new THREE.Mesh(rod, paint),
            end: new THREE.Mesh(ringShape, over("#ffffff", 0.9)),
            dot: new THREE.Mesh(ball, paint),
          };
          marked.dot.scale.setScalar(0.19);
          const group = new THREE.Group();
          Object.values(marked).forEach((p, i) => {
            p.renderOrder = 3 + i;
            group.add(p);
          });
          behind.push({ sign: side === "left" ? 1 : -1, parts: Object.values(marked) });
          head.add(group);
          return { side, paint, group, ...marked };
        });
        const whole = new Float32Array(count * 3);
        let wholeOf: FaceMovementId | null = null;
        const point = (from: ArrayLike<number>, i: number) => new THREE.Vector3(from[i * 3], from[i * 3 + 1], from[i * 3 + 2] + 0.2);
        const UP = new THREE.Vector3(0, 1, 0);
        const stretch = (bar: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, width: number) => {
          const way = to.clone().sub(from);
          const length = way.length();
          bar.visible = length > 0.02;
          bar.position.copy(from);
          bar.scale.set(width, length, width);
          if (bar.visible) bar.quaternion.setFromUnitVectors(UP, way.normalize());
        };
        const placeMarks = (movement: FaceMovementId) => {
          if (wholeOf !== movement) {
            rig.pose(movement, { left: 1, right: 1 }, whole);
            wholeOf = movement;
          }
          for (const m of marks) {
            const i = measured[movement][m.side];
            const [from, to, now] = [point(rig.rest, i), point(whole, i), point(position.array, i)];
            stretch(m.way, from, to, 0.045);
            stretch(m.done, from, now, 0.085);
            m.end.position.copy(to);
            m.dot.position.copy(now);
          }
          labelY = (rig.rest[measured[movement].left * 3 + 1] + whole[measured[movement].left * 3 + 1]) / 2;
        };

        /** The pose on screen, so pieces that come into view take it too. */
        let now: { movement: FaceMovementId; sides: Sides } = { movement: "face.smile", sides: { left: 0, right: 0 } };
        const followSkin = () => {
          for (const p of pieces) {
            if (!p.mesh.visible || !p.group.moves) continue;
            p.group.pose(now.movement, now.sides, p.at.array as Float32Array);
            p.at.needsUpdate = true;
            p.shape.computeVertexNormals();
            p.shape.boundingSphere = null;
          }
        };
        const pose = (movement: FaceMovementId, sides: Sides, amount: number) => {
          now = { movement, sides: { left: sides.left * amount, right: sides.right * amount } };
          rig.pose(movement, now.sides, position.array as Float32Array);
          position.needsUpdate = true;
          skin.geometry.computeVertexNormals();
          placeMarks(movement);
          followSkin();
          render();
        };

        const play: Stage["play"] = (movement, sides) => {
          if (still || (sides.left === 0 && sides.right === 0)) {
            pose(movement, sides, 1);
            return () => {};
          }
          const beat = BEAT.reduce((a, b) => a + b);
          const began = performance.now();
          let frame = 0;
          const ease = (t: number) => t * t * (3 - 2 * t);
          const step = () => {
            const t = Math.max(0, performance.now() - began);
            const [go, hold, back] = BEAT;
            const last = t >= beat * (TIMES - 1);
            const at = last ? t - beat * (TIMES - 1) : t % beat;
            const amount = at < go ? ease(at / go) : last || at < go + hold ? 1 : at < go + hold + back ? 1 - ease((at - go - hold) / back) : 0;
            pose(movement, sides, amount);
            if (!(last && at >= go)) frame = requestAnimationFrame(step);
          };
          step();
          return () => cancelAnimationFrame(frame);
        };

        const headShown: Record<FaceLayer, THREE.Object3D[]> = {
          skin: [skin, inner, gums, teeth, eyes], muscle: [ghost, eyes, bare], nerve: [ghost, eyes, bare], bone: [ghost, eyes, bare],
        };
        const headParts = [skin, inner, gums, teeth, bare, eyes, ghost];
        const paint: Stage["paint"] = ({ movement, sides, layer, selected, isolated }) => {
          const alone = isolated && selected ? selected : null;
          // Alone, the eyeballs go too: the eye's own muscles reach into them.
          for (const o of headParts) o.visible = headShown[layer].includes(o) && !(alone && o === eyes);
          const top = Math.max(sides.left, sides.right);
          // Green on the side that moved more; coral on the one that fell short, deeper the less it moved.
          const short = { left: top ? 1 - sides.left / top : 1, right: top ? 1 - sides.right / top : 1 };
          const tone = { left: FULL, right: FULL };
          for (const side of SIDES) if (short[side] > 0.1) tone[side] = new THREE.Color(painColor(3 + short[side] * 7));
          const working = new Set(workingPieces(layer, movement));
          for (const p of pieces) {
            const own = p.group.layer;
            p.mesh.visible = p.hair
              ? layer === "skin"
              : layer === "muscle" ? own === "muscle" || own === "bone" : layer === "nerve" ? own !== "skin" : layer === "bone" && own === "bone";
            if (alone && own === layer && p.group.id !== alone) p.mesh.visible = false;
            if (p.through) p.through.visible = p.mesh.visible;
            // Bones answer a tap under the muscles too, not under the nerves: there a tap between nerves would reach them.
            p.mesh.userData.touchable = own === layer || (own === "bone" && layer === "muscle" && !alone);
            if (!p.clay || !p.mesh.visible) continue;
            const color = p.clay.clone();
            // In the nerves layer the muscles stay as a dim, see-through map, so the branches under them show.
            // Around an isolated piece the bones turn to glass too, so one inside the skull or behind the jaw shows.
            const dim = (layer === "nerve" && own === "muscle") || (!!alone && own === "bone" && layer !== "bone");
            if (dim) color.lerp(DARK, 0.72);
            // Behind the nerves the bone steps back too.
            if (layer === "nerve" && own === "bone") color.multiplyScalar(0.5);
            // Each branch keeps its own color; those that don't work in the movement fade.
            if (own === "nerve" && working.size && !working.has(p.group.id)) color.lerp(DARK, 0.55);
            if (working.has(p.group.id) && own === layer) color.lerp(tone[p.group.side ?? "left"], 0.85);
            const chosen = p.group.id === selected;
            // Alone it keeps its own color: whitened, it would be lost behind the glass bone.
            if (chosen && !alone) color.lerp(own === "bone" ? SELECTED : CHOSEN, 0.6);
            // What wasn't chosen steps back, so the eye goes to the piece.
            else if (selected && own === layer) color.lerp(DARK, 0.5);
            const material = p.paint as THREE.MeshStandardMaterial;
            material.color.copy(color);
            material.transparent = dim;
            material.opacity = dim ? 0.38 : 1;
            if (material instanceof THREE.MeshPhysicalMaterial) material.clearcoat = dim ? 0 : 0.3;
            material.depthWrite = !dim;
            p.mesh.renderOrder = dim ? 6 : 0;
            // Nerves glow a little in their own color, so they read against the dark muscles; in the bone layer
            // the bone is lit as it is.
            if (own === "nerve") {
              material.emissive.copy(color).multiplyScalar(chosen ? 0.55 : 0.32);
              p.through?.material.color.copy(color);
            } else material.emissive.setScalar(chosen && own === "muscle" ? 0.14 : 0);
          }
          for (const m of marks) {
            m.group.visible = layer === "skin";
            m.paint.color.copy(tone[m.side]);
          }
          const moves = (i: number) => Math.hypot(whole[i * 3] - rig.rest[i * 3], whole[i * 3 + 1] - rig.rest[i * 3 + 1], whole[i * 3 + 2] - rig.rest[i * 3 + 2]);
          placeMarks(movement);
          followSkin();
          let most = 0;
          for (let i = 0; i < count; i++) most = Math.max(most, moves(i));
          for (let i = 0; i < count; i++) {
            // The skin that takes part in the movement, without a hard line down the middle of the face.
            const x = rig.rest[i * 3];
            const t = tone[x > 0 ? "left" : "right"];
            tint.setXYZW(i, t.r, t.g, t.b, most ? THREE.MathUtils.smoothstep(moves(i) / most, 0.2, 0.95) * 0.75 * THREE.MathUtils.smoothstep(Math.abs(x), 0, 0.9) : 0);
          }
          tint.needsUpdate = true;
          render();
        };

        // Turns towards the chosen piece and comes closer, so a small muscle or a thin branch can be seen.
        const box = new THREE.Box3();
        const focus: Stage["focus"] = (id) => {
          const chosen = pieces.filter((p) => p.group.id === id && p.mesh.visible);
          if (!chosen.length) return;
          box.makeEmpty();
          for (const p of chosen) {
            p.shape.computeBoundingBox();
            box.union(p.shape.boundingBox!);
          }
          const center = box.getCenter(new THREE.Vector3()).multiplyScalar(CM);
          const size = box.getSize(new THREE.Vector3()).length() * CM;
          // Both sides of a piece: from the front. One piece in the middle or far to one side: from that side.
          const sideways = chosen.length === 1 && Math.abs(center.x) > 0.03 ? Math.sign(center.x) * 0.9 : 0;
          const facing = chosen.length === 1 ? sideways : Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z) * 0.4;
          const distance = THREE.MathUtils.clamp(size * 3.4, 0.36, DISTANCE) * fitting();
          glide(center, center.clone().add(new THREE.Vector3(Math.sin(facing), 0.06, Math.cos(facing)).multiplyScalar(distance)), 900);
        };
        setStage({ look, play, paint, focus });
      })
      .catch(() => !gone && setFailed(true));

    return () => {
      gone = true;
      trash.forEach((t) => t.dispose());
      studio.close();
      setStage(null);
    };
  }, []);

  const opened = useRef(false);
  useEffect(() => {
    if (!stage) return;
    stage.look(view.side, !opened.current);
    opened.current = true;
  }, [stage, view]);

  const { left, right } = sides;
  useEffect(() => stage?.paint({ movement, sides: { left, right }, layer, selected, isolated }), [stage, movement, left, right, layer, selected, isolated]);
  useEffect(() => stage?.play(movement, { left, right }), [stage, movement, left, right, run]);
  useEffect(() => {
    if (selected) stage?.focus(selected);
  }, [stage, selected, layer]);

  return (
    <div className="relative size-full">
      <div ref={host} className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing" role="img" aria-label="Cabeza genérica en 3D que hace el movimiento elegido. Los resultados y las piezas también están en la lista." />
      {labels && stage && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div ref={tagRight} className="absolute top-0 left-0 text-right transition-opacity">{labels.right}</div>
          <div ref={tagLeft} className="absolute top-0 left-0 transition-opacity">{labels.left}</div>
        </div>
      )}
      {!stage && (
        <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/55">
          {failed ? "No pudimos abrir la cara en 3D. Recarga la página o prueba con otro navegador." : "Cargando la cara…"}
        </p>
      )}
    </div>
  );
}
