# Kinesia body

The 3D human body of [Kinesia](https://kinesia.one)'s pain map and its 3D face, and the code that draws them on the web
and iOS (Android has the same). In Kinesia, the physio turns the body, peels its muscles layer by layer, taps a muscle,
ligament, nerve or bone and marks where it hurts, how much and how it feels;
on the face, they see each movement of the facial symmetry test done as far as each side went, with the muscles,
nerves and bones below the skin.

This repository exists because part of the model comes from Z-Anatomy, under CC BY-SA 4.0: the model as modified
here, and the code that draws it, are shared under the same licence. The rest of Kinesia is not part of it.

## What is here

| Folder | Contents |
| --- | --- |
| `model/body.glb` | The body as glTF (meshopt compression, quantized positions). 1,677 pieces named `<layer>:<key>:<side>`: 55 skin zones, 655 muscles (with fascia, bursae, tendon sheaths and retinacula), 277 bones, 177 ligaments, discs, menisci and capsules (`joint`), 513 nerves and parts of the brain and spinal cord (`nerve`); sides `left`, `right`, `center`. Meters: x to the patient's left, y up, z to the front. |
| `model/body.kbody` | The same body in a plain binary the phones read without a glTF library (format in `web/scripts/export-native-body.mjs`). |
| `model/anatomy.json` | `pieces`: name, side and main action of every piece, in English and Spanish, and how deep each muscle lies (0 fascia or bursa, 1 superficial, 2 middle, 3 deep). `aliases`: the keys of the earlier body (until 20/12/26) → the piece that took their place. |
| `model/face.kface` | The face for the web and the phones: the ICT-FaceKit head and its movements, with every Z-Anatomy piece of the head and neck (muscles, bones, teeth and cartilages, the jaw joint and its ligaments, the cranial nerves) tied to the skin, so the face's own pieces move with it (format in `ios/FaceModel.swift` and `web/lib/faceModel.ts`; the web serves it gzipped). Centimeters, same axes. |
| `model/faceAnatomy.json` | What each piece of the face is and does, and which work in each movement, in English and Spanish. |
| `web/` | The viewers in three.js, the pain map screen and the face screen (Next.js / React). |
| `web/scripts/` | How the model is built: the whole Z-Anatomy body, fitted segment by segment onto the earlier skeleton so it sits inside the skin zones → `zanatomy/` (steps in its README) and `build-full-body.mjs`; native export → `export-native-body.mjs`; the face → `face/`. The earlier body: `build-anatomy.mjs` (BodyParts3D, where the skin zones come from), `zanatomy-muscles.py` and `add-zanatomy-muscles.mjs`. |
| `ios/` | The native viewers in SceneKit and the pain map and face screens (SwiftUI). |

The screens are copied from Kinesia as they are: they import parts of the app (data access, buttons, colors) that
are not here.

## Credits

- **BodyParts3D**, © The Database Center for Life Science, licensed under
  [CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)
  ([licence](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)). The skin, divided into body zones, and
  the skeleton the rest is fitted onto. Modified: simplified, skin divided into zones.
- **Z-Anatomy** ([Models of human anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy)), itself based on
  BodyParts3D, licensed under
  [CC Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). Every muscle,
  fascia, bursa, bone, ligament, nerve and the brain and spinal cord (the eye and ear left out). Modified: fitted
  segment by segment onto the BodyParts3D skeleton, simplified, nerves made into tubes, names and actions written
  in English and Spanish.

- Face: every Z-Anatomy piece of the head and neck: the muscles of expression, chewing, the eye, the tongue, the
  palate, the pharynx, the larynx and the neck; each bone, the teeth and the cartilages; the jaw joint and its
  ligaments; the cranial nerves, with the facial nerve (VII) cut into its branches. Modified: aligned to the
  BodyParts3D skull, simplified, nerves made into tubes, names and actions written in English and Spanish, everything
  tied to the ICT-FaceKit skin.
- **ICT-FaceKit**, © 2020 USC Institute for Creative Technologies, MIT licence
  ([repository](https://github.com/USC-ICT/ICT-FaceKit)). The generic head and its expressions. Modified: parts kept,
  expressions mixed into the movements of the facial test.

## Licence

Everything in this repository is licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): see [LICENSE](LICENSE).
© 2026 Arcade Studio.
