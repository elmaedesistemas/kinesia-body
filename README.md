# Kinesia body

The 3D human body of [Kinesia](https://kinesia.one)'s pain map and its 3D face, and the code that draws them on the web
and iOS (Android comes next). In Kinesia, the physio turns the body, taps a muscle and marks where it hurts, how much and how it feels;
on the face, they see each movement of the facial symmetry test done as far as each side went, with the muscles,
nerves and bones below the skin.

This repository exists because part of the model comes from Z-Anatomy, under CC BY-SA 4.0: the model as modified
here, and the code that draws it, are shared under the same licence. The rest of Kinesia is not part of it.

## What is here

| Folder | Contents |
| --- | --- |
| `model/body.glb` | The body as glTF (meshopt compression, quantized positions). 360 pieces named `<layer>:<key>:<side>`, layers `skin`, `muscle`, `bone`, sides `left`, `right`, `center`. Meters: x to the patient's left, y up, z to the front. |
| `model/body.kbody` | The same body in a plain binary the phones read without a glTF library (format in `web/scripts/export-native-body.mjs`). |
| `model/anatomy.json` | Name, side and main action of every piece, in English and Spanish. |
| `model/face.kface` | The face for the web and the phones: the ICT-FaceKit head and its movements, with Z-Anatomy's face muscles, facial and trigeminal nerves and skull bones tied to the skin, so they move with it (format in `ios/FaceModel.swift` and `web/lib/faceModel.ts`; the web serves it gzipped). Centimeters, same axes. |
| `model/faceAnatomy.json` | What each piece of the face is and does, and which work in each movement, in English and Spanish. |
| `web/` | The viewers in three.js, the pain map screen and the face screen (Next.js / React). |
| `web/scripts/` | How the model is built: BodyParts3D → `build-anatomy.mjs`; muscles BodyParts3D lacks, from Z-Anatomy, placed on its skeleton → `zanatomy-muscles.py` (Blender) and `add-zanatomy-muscles.mjs`; native export → `export-native-body.mjs`; the face → `face/`. |
| `ios/` | The native viewers in SceneKit and the pain map and face screens (SwiftUI). |

The screens are copied from Kinesia as they are: they import parts of the app (data access, buttons, colors) that
are not here.

## Credits

- **BodyParts3D**, © The Database Center for Life Science, licensed under
  [CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)
  ([licence](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)). Modified: parts merged by muscle and side,
  simplified, skin divided into body zones.
- **Z-Anatomy** ([The blend](https://github.com/Z-Anatomy/The-blend)), licensed under
  [CC Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). Used for the
  latissimus dorsi, rectus abdominis, internal oblique, transversus abdominis, quadratus lumborum, multifidus,
  intercostals and diaphragm. Modified: aligned to the BodyParts3D skeleton, merged by muscle and side, simplified.

- Face: Z-Anatomy's facial muscles, facial nerve (VII) and its branches, trigeminal nerve (V) and skull bones.
  Modified: aligned to the BodyParts3D skull, simplified, nerves made into tubes and grouped by branch, everything
  tied to the ICT-FaceKit skin.
- **ICT-FaceKit**, © 2020 USC Institute for Creative Technologies, MIT licence
  ([repository](https://github.com/USC-ICT/ICT-FaceKit)). The generic head and its expressions. Modified: parts kept,
  expressions mixed into the movements of the facial test.

## Licence

Everything in this repository is licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): see [LICENSE](LICENSE).
© 2026 Arcade Studio.
