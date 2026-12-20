# Full body from Z-Anatomy

How `public/anatomy/body.glb`, the apps' `body.kbody` and `anatomy.json` are built (since 20/12/26). Only needed to
rebuild the model. Work files (the Blender scene, the exported meshes) live outside the repo, e.g. in
`research/body/work`.

1. Z-Anatomy.zip from https://github.com/Z-Anatomy/Models-of-human-anatomy, unzip `Startup.blend`.
2. `Blender -b --disable-autoexec --factory-startup Startup.blend --python ../zanatomy-muscles.py -- <old body.kbody> work/zmuscles`
   (the trunk fit, `work/zmuscles.A.npy`).
3. `Blender -b --disable-autoexec --factory-startup Startup.blend --python export.py -- work/zmuscles.A.npy work/raw.bin`
4. `python align.py work <old body.kbody>` (per-segment fit onto the old skeleton → `work/aligned.bin`).
5. `python keys.py work` (Z-Anatomy name → node, `work/keys.json`).
6. Names and actions in `names/*.json` (written by hand, en and es).
7. `node ../build-full-body.mjs work/aligned.bin work/keys.json <old body.kbody> ../../public/anatomy/body.glb`
   and `node ../export-native-body.mjs ../../public/anatomy/body.glb <body.kbody>`.
8. `python depth.py work <body.kbody>` (how many muscles cover each muscle → `work/cover.json`).
9. `python make_anatomy.py work <apps anatomy.json> ../../src/lib/bodyAnatomy.json`

Python needs numpy, scipy and trimesh. Z-Anatomy, CC BY-SA 4.0; based on BodyParts3D, CC BY 4.0. The output is
shared under CC BY-SA 4.0.
