//
// anatomy.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// Spanish names for the pieces of the 3D body (public/anatomy/body.glb, built by scripts/build-anatomy.mjs, with the
// muscles BodyParts3D lacks added from Z-Anatomy by scripts/add-zanatomy-muscles.mjs) and what each muscle does. Pieces are called `<layer>:<key>:<side>`.
//

export type Layer = "skin" | "muscle" | "bone";
export type PieceSide = "left" | "right" | "center";
export const LAYERS: { key: Layer; label: string }[] = [
  { key: "skin", label: "Piel" },
  { key: "muscle", label: "Músculos" },
  { key: "bone", label: "Huesos" },
];

/** Asked for by the licence, wherever the model is shown. */
export const ANATOMY_CREDIT = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International";
export const ANATOMY_CREDIT_URL = "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html";
/** The muscles BodyParts3D lacks come from Z-Anatomy: its share-alike licence covers the body and its viewer. */
export const ZANATOMY_CREDIT = "Z-Anatomy, CC BY-SA 4.0";
export const ZANATOMY_CREDIT_URL = "https://github.com/Z-Anatomy/The-blend";

/**
 * How deep each muscle lies, from the skin in: 1 superficial, 2 middle, 3 deep. Lets the physio take the outer layers
 * off to reach the deep ones. Same values in the apps' anatomy.json (`depth`).
 */
export const MUSCLE_DEPTH: Record<string, 1 | 2 | 3> = {
  achillesTendon: 1,
  adductorBrevis: 2,
  adductorLongus: 1,
  adductorMagnus: 2,
  anconeus: 1,
  biceps: 1,
  bicepsFemoris: 1,
  brachialis: 2,
  brachioradialis: 1,
  coracobrachialis: 2,
  deepHipRotators: 3,
  deepNeckFlexors: 3,
  deltoidAnterior: 1,
  deltoidMiddle: 1,
  deltoidPosterior: 1,
  diaphragm: 3,
  extensorCarpiRadialis: 1,
  extensorCarpiUlnaris: 1,
  extensorDigitorum: 1,
  extensorDigitorumLongus: 1,
  extensorHallucisLongus: 2,
  externalOblique: 1,
  fibularis: 1,
  fingerFlexors: 2,
  flexorCarpiRadialis: 1,
  flexorCarpiUlnaris: 1,
  flexorDigitorumLongus: 3,
  flexorHallucisLongus: 3,
  flexorPollicisLongus: 3,
  footDorsal: 1,
  footPlantar: 2,
  gastrocnemiusLateral: 1,
  gastrocnemiusMedial: 1,
  gluteusMaximus: 1,
  gluteusMedius: 2,
  gluteusMinimus: 3,
  gracilis: 1,
  handInterossei: 3,
  hypothenar: 1,
  iliacus: 3,
  iliocostalis: 2,
  iliotibialTract: 1,
  infrahyoid: 1,
  infraspinatus: 1,
  intercostals: 2,
  internalOblique: 2,
  latissimusDorsi: 1,
  levatorScapulae: 2,
  longissimus: 2,
  multifidus: 3,
  palmarisLongus: 1,
  pectineus: 2,
  pectoralisMajor: 1,
  pectoralisMinor: 2,
  pelvicFloor: 3,
  piriformis: 3,
  plantaris: 2,
  popliteus: 3,
  pronatorQuadratus: 3,
  pronatorTeres: 1,
  psoas: 3,
  quadratusLumborum: 3,
  rectusAbdominis: 1,
  rectusFemoris: 1,
  rhomboids: 2,
  rotators: 3,
  sartorius: 1,
  scalenes: 2,
  semimembranosus: 2,
  semispinalis: 3,
  semitendinosus: 1,
  serratusAnterior: 1,
  serratusPosterior: 2,
  soleus: 2,
  spinalis: 2,
  splenius: 2,
  sternocleidomastoid: 1,
  subclavius: 2,
  suboccipitals: 3,
  subscapularis: 3,
  supinator: 3,
  suprahyoid: 2,
  supraspinatus: 2,
  tensorFasciaeLatae: 1,
  teresMajor: 1,
  teresMinor: 2,
  thenar: 1,
  thumbExtensors: 2,
  tibialisAnterior: 1,
  tibialisPosterior: 3,
  transversusAbdominis: 3,
  trapeziusLower: 1,
  trapeziusMiddle: 1,
  trapeziusUpper: 1,
  triceps: 1,
  vastusIntermedius: 3,
  vastusLateralis: 1,
  vastusMedialis: 1,
};

/** 1–3 for a muscle piece, 0 for anything else. */
export const muscleDepth = (node: string): number => (node.startsWith("muscle:") ? (MUSCLE_DEPTH[node.split(":")[1]] ?? 1) : 0);

/** Layers of muscles taken off, from the outside in. */
export type Peel = "all" | "middle" | "deep";
export const PEELS: { key: Peel; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "middle", label: "Sin superficiales" },
  { key: "deep", label: "Solo profundos" },
];
/** Muscles at this depth or shallower are taken off. */
export const peelDepth = (peel: Peel) => (peel === "deep" ? 2 : peel === "middle" ? 1 : 0);

/** name, main action. */
const MUSCLES: Record<string, [name: string, action: string]> = {
  sternocleidomastoid: ["Esternocleidomastoideo", "Inclina la cabeza a su lado y la gira al contrario."],
  suprahyoid: ["Suprahioideos", "Elevan el hioides y ayudan a abrir la boca."],
  infrahyoid: ["Infrahioideos", "Bajan el hioides y la laringe."],
  scalenes: ["Escalenos", "Inclinan el cuello y elevan las primeras costillas."],
  deepNeckFlexors: ["Flexores profundos del cuello", "Flexionan y estabilizan el cuello."],
  suboccipitals: ["Suboccipitales", "Extienden y giran la cabeza en movimientos finos."],
  splenius: ["Esplenio", "Extiende, inclina y gira la cabeza a su lado."],
  levatorScapulae: ["Elevador de la escápula", "Eleva la escápula e inclina el cuello."],
  semispinalis: ["Semiespinoso", "Extiende la cabeza y la columna."],
  trapeziusUpper: ["Trapecio superior", "Eleva la escápula y la gira hacia arriba."],
  trapeziusMiddle: ["Trapecio medio", "Junta la escápula hacia la columna."],
  trapeziusLower: ["Trapecio inferior", "Baja la escápula y la gira hacia arriba."],
  rhomboids: ["Romboides", "Juntan la escápula hacia la columna y la giran hacia abajo."],
  iliocostalis: ["Iliocostal", "Extiende e inclina la columna (erector de la columna)."],
  longissimus: ["Longísimo", "Extiende e inclina la columna (erector de la columna)."],
  spinalis: ["Espinoso", "Extiende la columna (erector de la columna)."],
  rotators: ["Rotadores de la columna", "Giran y estabilizan las vértebras."],
  serratusPosterior: ["Serrato posterior", "Mueve las costillas al respirar."],
  serratusAnterior: ["Serrato anterior", "Lleva la escápula adelante y la gira hacia arriba."],
  externalOblique: ["Oblicuo externo", "Flexiona e inclina el tronco y lo gira al lado contrario."],
  internalOblique: ["Oblicuo interno", "Flexiona e inclina el tronco y lo gira a su mismo lado."],
  transversusAbdominis: ["Transverso del abdomen", "Comprime el abdomen y estabiliza la zona lumbar."],
  rectusAbdominis: ["Recto abdominal", "Flexiona el tronco y sostiene el abdomen."],
  latissimusDorsi: ["Dorsal ancho", "Extiende, aduce y gira hacia dentro el hombro."],
  quadratusLumborum: ["Cuadrado lumbar", "Inclina el tronco a su lado y estabiliza la pelvis y la columna lumbar."],
  multifidus: ["Multífidos", "Estabilizan y extienden las vértebras."],
  intercostals: ["Intercostales", "Mueven las costillas al respirar."],
  diaphragm: ["Diafragma", "Principal músculo de la respiración."],
  pectoralisMajor: ["Pectoral mayor", "Aduce, flexiona y rota el brazo hacia adentro."],
  pectoralisMinor: ["Pectoral menor", "Lleva la escápula adelante y abajo."],
  subclavius: ["Subclavio", "Baja y estabiliza la clavícula."],
  deltoidAnterior: ["Deltoides anterior", "Flexiona el hombro y lo rota hacia adentro."],
  deltoidMiddle: ["Deltoides medio", "Abduce el hombro."],
  deltoidPosterior: ["Deltoides posterior", "Extiende el hombro y lo rota hacia afuera."],
  supraspinatus: ["Supraespinoso", "Inicia la abducción del hombro (manguito rotador)."],
  infraspinatus: ["Infraespinoso", "Rota el hombro hacia afuera (manguito rotador)."],
  teresMajor: ["Redondo mayor", "Aduce, extiende y rota el hombro hacia adentro."],
  teresMinor: ["Redondo menor", "Rota el hombro hacia afuera (manguito rotador)."],
  subscapularis: ["Subescapular", "Rota el hombro hacia adentro (manguito rotador)."],
  coracobrachialis: ["Coracobraquial", "Flexiona y aduce el hombro."],
  brachialis: ["Braquial", "Flexiona el codo."],
  biceps: ["Bíceps braquial", "Flexiona el codo y supina el antebrazo."],
  triceps: ["Tríceps braquial", "Extiende el codo."],
  anconeus: ["Ancóneo", "Ayuda a extender y estabilizar el codo."],
  brachioradialis: ["Braquiorradial", "Flexiona el codo con el antebrazo en posición neutra."],
  supinator: ["Supinador", "Supina el antebrazo."],
  pronatorQuadratus: ["Pronador cuadrado", "Prona el antebrazo."],
  pronatorTeres: ["Pronador redondo", "Prona el antebrazo y ayuda a flexionar el codo."],
  extensorCarpiRadialis: ["Extensores radiales del carpo", "Extienden la muñeca y la desvían al lado radial."],
  extensorCarpiUlnaris: ["Extensor cubital del carpo", "Extiende la muñeca y la desvía al lado cubital."],
  extensorDigitorum: ["Extensores de los dedos", "Extienden los dedos y la muñeca."],
  thumbExtensors: ["Extensores y abductor largo del pulgar", "Extienden y separan el pulgar."],
  flexorCarpiRadialis: ["Flexor radial del carpo", "Flexiona la muñeca y la desvía al lado radial."],
  flexorCarpiUlnaris: ["Flexor cubital del carpo", "Flexiona la muñeca y la desvía al lado cubital."],
  palmarisLongus: ["Palmar largo", "Ayuda a flexionar la muñeca."],
  fingerFlexors: ["Flexores de los dedos", "Flexionan los dedos y la muñeca."],
  flexorPollicisLongus: ["Flexor largo del pulgar", "Flexiona el pulgar."],
  thenar: ["Músculos tenares", "Mueven el pulgar: oposición, abducción, flexión y aducción."],
  hypothenar: ["Músculos hipotenares", "Mueven el meñique."],
  handInterossei: ["Interóseos y lumbricales de la mano", "Separan y juntan los dedos."],
  psoas: ["Psoas mayor", "Flexiona la cadera."],
  iliacus: ["Ilíaco", "Flexiona la cadera."],
  gluteusMaximus: ["Glúteo mayor", "Extiende la cadera y la rota hacia afuera."],
  gluteusMedius: ["Glúteo medio", "Abduce la cadera y nivela la pelvis al caminar."],
  gluteusMinimus: ["Glúteo menor", "Abduce la cadera y la rota hacia adentro."],
  tensorFasciaeLatae: ["Tensor de la fascia lata", "Flexiona y abduce la cadera."],
  iliotibialTract: ["Banda iliotibial", "Estabiliza la cadera y la rodilla por fuera."],
  piriformis: ["Piriforme", "Rota la cadera hacia afuera."],
  deepHipRotators: ["Rotadores profundos de la cadera", "Rotan la cadera hacia afuera y la estabilizan."],
  pelvicFloor: ["Suelo pélvico", "Sostiene los órganos de la pelvis."],
  sartorius: ["Sartorio", "Flexiona la cadera y la rodilla y rota la cadera hacia afuera."],
  rectusFemoris: ["Recto femoral (cuádriceps)", "Extiende la rodilla y flexiona la cadera."],
  vastusLateralis: ["Vasto lateral (cuádriceps)", "Extiende la rodilla."],
  vastusMedialis: ["Vasto medial (cuádriceps)", "Extiende la rodilla y guía la rótula."],
  vastusIntermedius: ["Vasto intermedio (cuádriceps)", "Extiende la rodilla."],
  gracilis: ["Grácil", "Aduce la cadera y flexiona la rodilla."],
  pectineus: ["Pectíneo", "Aduce y flexiona la cadera."],
  adductorLongus: ["Aductor largo", "Aduce la cadera."],
  adductorBrevis: ["Aductor corto", "Aduce la cadera."],
  adductorMagnus: ["Aductor mayor", "Aduce la cadera y ayuda a extenderla."],
  bicepsFemoris: ["Bíceps femoral (isquiotibial)", "Flexiona la rodilla y extiende la cadera."],
  semitendinosus: ["Semitendinoso (isquiotibial)", "Flexiona la rodilla y extiende la cadera."],
  semimembranosus: ["Semimembranoso (isquiotibial)", "Flexiona la rodilla y extiende la cadera."],
  gastrocnemiusLateral: ["Gastrocnemio lateral", "Flexiona el tobillo hacia abajo y ayuda a doblar la rodilla."],
  gastrocnemiusMedial: ["Gastrocnemio medial", "Flexiona el tobillo hacia abajo y ayuda a doblar la rodilla."],
  soleus: ["Sóleo", "Flexiona el tobillo hacia abajo."],
  plantaris: ["Plantar", "Ayuda a flexionar el tobillo hacia abajo."],
  popliteus: ["Poplíteo", "Desbloquea la rodilla al empezar a doblarla."],
  achillesTendon: ["Tendón de Aquiles", "Transmite la fuerza de la pantorrilla al talón."],
  tibialisAnterior: ["Tibial anterior", "Sube la punta del pie e invierte el pie."],
  tibialisPosterior: ["Tibial posterior", "Invierte el pie y sostiene el arco."],
  extensorDigitorumLongus: ["Extensor largo de los dedos del pie", "Extiende los dedos y sube la punta del pie."],
  extensorHallucisLongus: ["Extensor largo del dedo gordo", "Extiende el dedo gordo y sube la punta del pie."],
  fibularis: ["Fibulares (peroneos)", "Evierten el pie y estabilizan el tobillo."],
  flexorDigitorumLongus: ["Flexor largo de los dedos del pie", "Flexiona los dedos del pie."],
  flexorHallucisLongus: ["Flexor largo del dedo gordo", "Flexiona el dedo gordo e impulsa al caminar."],
  footPlantar: ["Músculos de la planta del pie", "Mueven los dedos y sostienen el arco."],
  footDorsal: ["Extensor corto del dedo gordo", "Extiende el dedo gordo."],
};

const BONES: Record<string, string> = {
  skull: "Cráneo", mandible: "Mandíbula", sternum: "Esternón", sacrum: "Sacro", hipBone: "Hueso coxal", clavicle: "Clavícula",
  scapula: "Escápula", humerus: "Húmero", radius: "Radio", ulna: "Cúbito (ulna)", carpus: "Carpo", metacarpals: "Metacarpianos",
  fingers: "Falanges de la mano", femur: "Fémur", patella: "Rótula", tibia: "Tibia", fibula: "Peroné (fíbula)", talus: "Astrágalo",
  calcaneus: "Calcáneo", tarsus: "Tarso", metatarsals: "Metatarsianos", toes: "Falanges del pie",
};

const ZONES: Record<string, string> = {
  head: "Cabeza", face: "Cara", neckFront: "Cuello, por delante", neckBack: "Nuca", shoulder: "Hombro", scapula: "Zona de la escápula",
  chest: "Pecho", abdomen: "Abdomen", upperBack: "Espalda alta y media", lowBack: "Zona lumbar", sacrum: "Zona sacra", buttock: "Glúteo",
  hip: "Cadera, por fuera", groin: "Ingle", armFront: "Brazo, por delante", armBack: "Brazo, por detrás", elbow: "Codo",
  forearmFront: "Antebrazo, por delante", forearmBack: "Antebrazo, por detrás", wrist: "Muñeca", hand: "Mano",
  thighFront: "Muslo, por delante", thighBack: "Muslo, por detrás", kneeFront: "Rodilla, por delante", kneeBack: "Rodilla, por detrás",
  shin: "Espinilla", calf: "Pantorrilla", ankle: "Tobillo", heel: "Talón", foot: "Pie",
};

const NEXT_VERTEBRA: Record<string, string> = { C7: "T1", T12: "L1", L5: "S1" };

function boneName(key: string): string | null {
  if (BONES[key]) return BONES[key];
  if (/^[ctl]\d+$/.test(key)) return `Vértebra ${key.toUpperCase()}`;
  const rib = key.match(/^rib(\d+)$/);
  if (rib) return `Costilla ${rib[1]}`;
  const disc = key.match(/^disc([CTL])(\d+)$/);
  if (disc) {
    const upper = disc[1] + disc[2];
    return `Disco ${upper}–${NEXT_VERTEBRA[upper] ?? disc[1] + (Number(disc[2]) + 1)}`;
  }
  return null;
}

const SIDES: Record<PieceSide, string | null> = { left: "izquierdo", right: "derecho", center: null };

export type PieceInfo = { layer: Layer; key: string; side: PieceSide; name: string; sideLabel: string | null; action: string | null };

/** null = not a piece of the body: also how the server checks what it is asked to save. */
export function pieceInfo(node: string): PieceInfo | null {
  const [layer, key, side, extra] = node.split(":");
  if (extra !== undefined || !key || !(side in SIDES)) return null;
  const has = (table: object) => Object.prototype.hasOwnProperty.call(table, key);
  const name =
    layer === "muscle" ? (has(MUSCLES) ? MUSCLES[key][0] : null)
    : layer === "bone" ? boneName(key)
    : layer === "skin" ? (has(ZONES) ? ZONES[key] : null)
    : null;
  if (!name) return null;
  return {
    layer: layer as Layer,
    key,
    side: side as PieceSide,
    name,
    sideLabel: SIDES[side as PieceSide] ? `lado ${SIDES[side as PieceSide]}` : null,
    action: layer === "muscle" ? MUSCLES[key][1] : null,
  };
}
