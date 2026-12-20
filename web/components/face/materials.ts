//
// materials.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// How the 3D head looks: skin with pores, lips, redness and short hair; eyes; mouth; fibers of muscle. All of it is
// painted by the graphics card from where each point is on the head at rest, so there are no pictures to download.
//

import * as THREE from "three";

/** Noise and small helpers for every material here. `vRest` is the point at rest, in cm. */
const TOOLS = /* glsl */ `
varying vec3 vRest;
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float cloud(vec3 p) { return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.2; }
float spot(vec3 p, vec3 c, float r) { vec3 d = (p - c) / r; return exp(-dot(d, d)); }
`;

type Paint = {
  /** GLSL before main(). */
  tools?: string;
  /** GLSL that changes `diffuseColor` and may set `float rough`. */
  color: string;
  /** GLSL that bends `normal` (in view space). */
  bump?: string;
  /** Light goes a little into the surface and comes out red, as in skin. */
  soft?: boolean;
  attributes?: string;
  passOn?: string;
};

/** Adds our own paint to one of three's materials. */
function painted<T extends THREE.MeshStandardMaterial>(material: T, name: string, { tools = "", color, bump = "", soft, attributes = "", passOn = "" }: Paint): T {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec3 rest;\nvarying vec3 vRest;\n${attributes}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvRest = rest;\n${passOn}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${TOOLS}\n${tools}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\nfloat rough = roughness;\n${color}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${bump}`);
    if (soft)
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_physical_pars_fragment>",
        THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          "vec3 irradiance = dotNL * directLight.color;",
          "vec3 wrap = vec3(0.34, 0.13, 0.07);\nvec3 irradiance = clamp((vec3(dot(geometryNormal, directLight.direction)) + wrap) / (1.0 + wrap), 0.0, 1.0) * directLight.color;",
        ),
      );
  };
  material.customProgramCacheKey = () => name;
  return material;
}

/** `tint` (rgb and how much) is the measurement, painted over the skin. */
export const skinMaterial = () =>
  painted(new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.52, transparent: true, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color("#ffd9c4") }), "head-skin", {
    soft: true,
    attributes: "attribute vec4 tint;\nvarying vec4 vTint;",
    passOn: "vTint = tint;",
    tools: /* glsl */ `
      varying vec4 vTint;
      float lips(vec3 p) {
        float x = abs(p.x);
        float up = -2.5 + 0.1 * smoothstep(0.0, 0.6, x) - 1.12 * pow(max(x - 0.75, 0.0) / 1.75, 1.5);
        float low = -4.42 + 0.95 * pow(x / 2.5, 2.6);
        float edge = (noise(p * 6.0) - 0.5) * 0.05;
        return smoothstep(-0.08, 0.1, up - p.y + edge) * smoothstep(-0.08, 0.12, p.y - low + edge) * smoothstep(8.6, 9.6, p.z) * smoothstep(2.62, 2.35, x);
      }
      /** Short hair: 1 on the scalp, with a soft irregular border. */
      float scalp(vec3 p) {
        float line = mix(0.6, 7.6, smoothstep(3.0, 6.2, p.z)) + 2.8 * smoothstep(6.0, 8.4, p.z) - 5.4 * smoothstep(-1.0, -5.5, p.z);
        // Around the ear there is none.
        float ear = smoothstep(0.92, 1.12, length(vec2((p.y - 1.0) / 4.1, (p.z + 0.1) / 2.5)));
        return smoothstep(-0.45, 0.6, p.y - line + (cloud(p * 1.6) - 0.5) * 0.8) * mix(1.0, ear, smoothstep(5.0, 6.0, abs(p.x)));
      }
      float relief(vec3 p) {
        float pores = noise(p * 13.0) * 0.6 + noise(p * 27.0) * 0.4;
        float lip = lips(p);
        float hair = scalp(p);
        return mix(mix(pores, noise(vec3(p.x * 8.0, p.y * 1.4, p.z * 2.0)) * 1.7, lip), noise(p * vec3(24.0, 13.0, 24.0)) * 2.4, hair);
      }`,
    color: /* glsl */ `
      vec3 p = vRest;
      vec3 q = vec3(abs(p.x), p.y, p.z);
      vec3 skin = vec3(0.565, 0.335, 0.225);
      float blotch = cloud(p * 0.9) - 0.5;
      skin *= 1.0 + blotch * 0.22 + (noise(p * 5.0) - 0.5) * 0.09 + (noise(p * 18.0) - 0.5) * 0.09;
      float red = spot(q, vec3(4.3, -0.3, 8.8), 2.1) * 0.5 + spot(q, vec3(0.3, 0.3, 12.8), 1.3) * 0.55 + spot(q, vec3(1.2, -0.8, 10.8), 0.8) * 0.4
        + spot(q, vec3(0.0, -6.8, 10.6), 1.4) * 0.25 + smoothstep(7.4, 8.4, q.x) * step(-3.0, p.y) * 0.6;
      skin = mix(skin, skin * vec3(1.14, 0.74, 0.68), clamp(red + blotch * 0.3, 0.0, 1.0));
      float eye = spot(q, vec3(3.1, 3.4, 9.2), 1.75);
      skin = mix(skin, skin * vec3(0.8, 0.68, 0.68), eye * 0.6);
      // Freckles and small marks.
      skin *= 1.0 - smoothstep(0.8, 0.9, noise(p * 2.7 + 11.0)) * smoothstep(0.55, 0.8, noise(p * 7.0)) * 0.28;
      float lip = lips(p);
      vec3 rose = vec3(0.46, 0.155, 0.135) * (0.86 + 0.28 * noise(vec3(p.x * 7.0, p.y * 1.5, p.z)));
      skin = mix(skin, rose, lip * 0.82);
      float hair = scalp(p);
      float strands = noise(p * vec3(26.0, 12.0, 26.0));
      skin = mix(skin, mix(vec3(0.035, 0.024, 0.018), vec3(0.13, 0.085, 0.06), strands), hair * (0.8 + 0.2 * strands));
      rough = mix(mix(0.5 + blotch * 0.12 - 0.1 * spot(q, vec3(0.0, 2.0, 11.5), 2.6), 0.33, lip), 0.8, hair);
      skin = mix(skin, vTint.rgb, vTint.a * 0.62);
      diffuseColor.rgb = skin;
      diffuseColor.a *= smoothstep(-16.5, -11.0, p.y);`,
    bump: /* glsl */ `{
      float e = 0.02;
      float h = relief(vRest);
      vec3 slope = vec3(relief(vRest + vec3(e, 0, 0)) - h, relief(vRest + vec3(0, e, 0)) - h, relief(vRest + vec3(0, 0, e)) - h) / e;
      slope = (viewMatrix * vec4(slope, 0.0)).xyz;
      normal = normalize(normal - (slope - dot(slope, normal) * normal) * 0.017);
    }
    totalEmissiveRadiance += vTint.rgb * vTint.a * 0.2;`,
  });

/** Where the model's eyes are, and how big (cm). They look straight ahead. */
const EYE = { x: 3.095, y: 3.615 };

export const eyeMaterial = () =>
  painted(new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.03 }), "head-eye", {
    color: /* glsl */ `
      vec2 d = vec2(abs(vRest.x) - ${EYE.x}, vRest.y - ${EYE.y});
      float r = length(d);
      float turn = atan(d.y, d.x);
      vec3 white = mix(vec3(0.72, 0.68, 0.64), vec3(0.6, 0.36, 0.31), smoothstep(0.75, 1.5, r));
      float veins = smoothstep(0.62, 0.72, noise(vec3(turn * 7.0, r * 2.2, 3.0))) * smoothstep(0.8, 1.35, r);
      white = mix(white, vec3(0.5, 0.16, 0.13), veins * 0.35);
      float fibers = noise(vec3(turn * 16.0, r * 3.0, 1.0)) * 0.6 + noise(vec3(turn * 34.0, r * 5.0, 5.0)) * 0.4;
      vec3 iris = mix(vec3(0.085, 0.036, 0.014), vec3(0.3, 0.145, 0.055), fibers * smoothstep(0.62, 0.3, r));
      iris *= 1.0 - smoothstep(0.5, 0.61, r) * 0.75;
      diffuseColor.rgb = mix(mix(vec3(0.004), iris, smoothstep(0.225, 0.26, r)), white, smoothstep(0.57, 0.64, r));`,
  });

/** The lining of mouth and eyes: darker the deeper. */
export const innerMaterial = () =>
  painted(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.35, side: THREE.DoubleSide }), "head-inner", {
    color: /* glsl */ `
      float deep = vRest.y > 1.0 ? smoothstep(8.2, 9.2, vRest.z) : smoothstep(7.5, 10.6, vRest.z);
      diffuseColor.rgb = mix(vec3(0.03, 0.006, 0.006), vec3(0.4, 0.15, 0.12), deep);`,
  });

export const gumMaterial = () =>
  painted(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.28 }), "head-gum", {
    color: "diffuseColor.rgb = vec3(0.4, 0.12, 0.11) * (0.8 + 0.4 * noise(vRest * 6.0)) * smoothstep(4.0, 10.0, vRest.z);",
  });

/** In the mouth the back teeth are in the dark; in the skull they aren't. */
export const toothMaterial = (bare: boolean) =>
  painted(new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2 }), bare ? "head-tooth-bare" : "head-tooth", {
    color: `diffuseColor.rgb = vec3(0.66, 0.6, 0.49) * (0.92 + 0.16 * noise(vRest * 3.0))${bare ? "" : " * mix(0.12, 1.0, smoothstep(7.6, 10.4, vRest.z))"};`,
  });

/** Brows and lashes. */
export const hairMaterial = () => new THREE.MeshStandardMaterial({ color: "#2a1a11", roughness: 0.55, side: THREE.DoubleSide });

/** Muscle from face.kface: no fiber direction there, so a soft grain over where it is. `color` is set from outside. */
export const fleshMaterial = () =>
  painted(new THREE.MeshPhysicalMaterial({ roughness: 0.48, clearcoat: 0.3, clearcoatRoughness: 0.5, side: THREE.DoubleSide }), "head-flesh", {
    color: /* glsl */ `diffuseColor.rgb *= 0.8 + 0.34 * cloud(vRest * vec3(3.2, 5.5, 3.2));`,
    bump: /* glsl */ `{
      float f = noise(vRest * 9.0);
      vec3 slope = dFdx(f) * cross(dFdy(-vViewPosition), normal) + dFdy(f) * cross(normal, dFdx(-vViewPosition));
      float area = dot(dFdx(-vViewPosition), cross(dFdy(-vViewPosition), normal));
      normal = normalize(abs(area) * normal - sign(area) * 0.0004 * slope);
    }`,
  });

/** Bone, and with a red color the muscles of the neck. */
export const boneMaterial = () =>
  painted(new THREE.MeshStandardMaterial({ roughness: 0.68, transparent: true, side: THREE.DoubleSide }), "head-bone", {
    color: /* glsl */ `
      float stain = cloud(vRest * 0.8);
      diffuseColor.rgb *= mix(vec3(0.78, 0.68, 0.54), vec3(1.06, 1.02, 0.95), smoothstep(0.25, 0.7, stain)) * (0.94 + 0.12 * noise(vRest * 9.0));
      diffuseColor.a *= smoothstep(-15.0, -10.5, vRest.y);`,
  });
