//
// bodyPieces.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// Every piece in public/anatomy/body.glb, for the list next to the 3D body. Update it with the model.
//

export const BODY_PIECES: string[] = (
  "bone:c1:center bone:c2:center bone:c3:center bone:c4:center " +
  "bone:c5:center bone:c6:center bone:c7:center bone:calcaneus:left " +
  "bone:calcaneus:right bone:carpus:left bone:carpus:right bone:clavicle:left " +
  "bone:clavicle:right bone:discC2:center bone:discC3:center bone:discC4:center " +
  "bone:discC5:center bone:discC6:center bone:discC7:center bone:discL1:center " +
  "bone:discL2:center bone:discL3:center bone:discL4:center bone:discL5:center " +
  "bone:discT10:center bone:discT11:center bone:discT12:center bone:discT1:center " +
  "bone:discT2:center bone:discT3:center bone:discT4:center bone:discT5:center " +
  "bone:discT6:center bone:discT7:center bone:discT8:center bone:discT9:center " +
  "bone:femur:left bone:femur:right bone:fibula:left bone:fibula:right " +
  "bone:fingers:left bone:fingers:right bone:hipBone:left bone:hipBone:right " +
  "bone:humerus:left bone:humerus:right bone:l1:center bone:l2:center " +
  "bone:l3:center bone:l4:center bone:l5:center bone:mandible:center " +
  "bone:metacarpals:left bone:metacarpals:right bone:metatarsals:left bone:metatarsals:right " +
  "bone:patella:left bone:patella:right bone:radius:left bone:radius:right " +
  "bone:rib10:left bone:rib10:right bone:rib11:left bone:rib11:right " +
  "bone:rib12:left bone:rib12:right bone:rib1:left bone:rib1:right " +
  "bone:rib2:left bone:rib2:right bone:rib3:left bone:rib3:right " +
  "bone:rib4:left bone:rib4:right bone:rib5:left bone:rib5:right " +
  "bone:rib6:left bone:rib6:right bone:rib7:left bone:rib7:right " +
  "bone:rib8:left bone:rib8:right bone:rib9:left bone:rib9:right " +
  "bone:sacrum:center bone:scapula:left bone:scapula:right bone:skull:center " +
  "bone:sternum:center bone:t10:center bone:t11:center bone:t12:center " +
  "bone:t1:center bone:t2:center bone:t3:center bone:t4:center " +
  "bone:t5:center bone:t6:center bone:t7:center bone:t8:center " +
  "bone:t9:center bone:talus:left bone:talus:right bone:tarsus:left " +
  "bone:tarsus:right bone:tibia:left bone:tibia:right bone:toes:left " +
  "bone:toes:right bone:ulna:left bone:ulna:right muscle:achillesTendon:left " +
  "muscle:achillesTendon:right muscle:adductorBrevis:left muscle:adductorBrevis:right muscle:adductorLongus:left " +
  "muscle:adductorLongus:right muscle:adductorMagnus:left muscle:adductorMagnus:right muscle:anconeus:left " +
  "muscle:anconeus:right muscle:biceps:left muscle:biceps:right muscle:bicepsFemoris:left " +
  "muscle:bicepsFemoris:right muscle:brachialis:left muscle:brachialis:right muscle:brachioradialis:left " +
  "muscle:brachioradialis:right muscle:coracobrachialis:left muscle:coracobrachialis:right muscle:deepHipRotators:left " +
  "muscle:deepHipRotators:right muscle:deepNeckFlexors:left muscle:deepNeckFlexors:right muscle:deltoidAnterior:left " +
  "muscle:deltoidAnterior:right muscle:deltoidMiddle:left muscle:deltoidMiddle:right muscle:deltoidPosterior:left " +
  "muscle:deltoidPosterior:right muscle:diaphragm:center muscle:extensorCarpiRadialis:left muscle:extensorCarpiRadialis:right " +
  "muscle:extensorCarpiUlnaris:left muscle:extensorCarpiUlnaris:right muscle:extensorDigitorum:left muscle:extensorDigitorum:right " +
  "muscle:extensorDigitorumLongus:left muscle:extensorDigitorumLongus:right muscle:extensorHallucisLongus:left muscle:extensorHallucisLongus:right " +
  "muscle:externalOblique:left muscle:externalOblique:right muscle:fibularis:left muscle:fibularis:right " +
  "muscle:fingerFlexors:left muscle:fingerFlexors:right muscle:flexorCarpiRadialis:left muscle:flexorCarpiRadialis:right " +
  "muscle:flexorCarpiUlnaris:left muscle:flexorCarpiUlnaris:right muscle:flexorDigitorumLongus:left muscle:flexorDigitorumLongus:right " +
  "muscle:flexorHallucisLongus:left muscle:flexorHallucisLongus:right muscle:flexorPollicisLongus:left muscle:flexorPollicisLongus:right " +
  "muscle:footDorsal:left muscle:footDorsal:right muscle:footPlantar:left muscle:footPlantar:right " +
  "muscle:gastrocnemiusLateral:left muscle:gastrocnemiusLateral:right muscle:gastrocnemiusMedial:left muscle:gastrocnemiusMedial:right " +
  "muscle:gluteusMaximus:left muscle:gluteusMaximus:right muscle:gluteusMedius:left muscle:gluteusMedius:right " +
  "muscle:gluteusMinimus:left muscle:gluteusMinimus:right muscle:gracilis:left muscle:gracilis:right " +
  "muscle:handInterossei:left muscle:handInterossei:right muscle:hypothenar:left muscle:hypothenar:right " +
  "muscle:iliacus:left muscle:iliacus:right muscle:iliocostalis:left muscle:iliocostalis:right " +
  "muscle:iliotibialTract:left muscle:iliotibialTract:right muscle:infrahyoid:left muscle:infrahyoid:right " +
  "muscle:infraspinatus:left muscle:infraspinatus:right muscle:intercostals:left muscle:intercostals:right " +
  "muscle:internalOblique:left muscle:internalOblique:right muscle:latissimusDorsi:left muscle:latissimusDorsi:right " +
  "muscle:levatorScapulae:left muscle:levatorScapulae:right muscle:longissimus:left muscle:longissimus:right " +
  "muscle:multifidus:left muscle:multifidus:right muscle:palmarisLongus:left muscle:palmarisLongus:right " +
  "muscle:pectineus:left muscle:pectineus:right muscle:pectoralisMajor:left muscle:pectoralisMajor:right " +
  "muscle:pectoralisMinor:left muscle:pectoralisMinor:right muscle:pelvicFloor:left muscle:piriformis:left " +
  "muscle:piriformis:right muscle:plantaris:left muscle:plantaris:right muscle:popliteus:left " +
  "muscle:popliteus:right muscle:pronatorQuadratus:left muscle:pronatorQuadratus:right muscle:pronatorTeres:left " +
  "muscle:pronatorTeres:right muscle:psoas:left muscle:psoas:right muscle:quadratusLumborum:left " +
  "muscle:quadratusLumborum:right muscle:rectusAbdominis:left muscle:rectusAbdominis:right muscle:rectusFemoris:left " +
  "muscle:rectusFemoris:right muscle:rhomboids:left muscle:rhomboids:right muscle:rotators:left " +
  "muscle:rotators:right muscle:sartorius:left muscle:sartorius:right muscle:scalenes:left " +
  "muscle:scalenes:right muscle:semimembranosus:left muscle:semimembranosus:right muscle:semispinalis:left " +
  "muscle:semispinalis:right muscle:semitendinosus:left muscle:semitendinosus:right muscle:serratusAnterior:left " +
  "muscle:serratusAnterior:right muscle:serratusPosterior:left muscle:serratusPosterior:right muscle:soleus:left " +
  "muscle:soleus:right muscle:spinalis:left muscle:spinalis:right muscle:splenius:left " +
  "muscle:splenius:right muscle:sternocleidomastoid:left muscle:sternocleidomastoid:right muscle:subclavius:left " +
  "muscle:subclavius:right muscle:suboccipitals:left muscle:suboccipitals:right muscle:subscapularis:left " +
  "muscle:subscapularis:right muscle:supinator:left muscle:supinator:right muscle:suprahyoid:left " +
  "muscle:suprahyoid:right muscle:supraspinatus:left muscle:supraspinatus:right muscle:tensorFasciaeLatae:left " +
  "muscle:tensorFasciaeLatae:right muscle:teresMajor:left muscle:teresMajor:right muscle:teresMinor:left " +
  "muscle:teresMinor:right muscle:thenar:left muscle:thenar:right muscle:thumbExtensors:left " +
  "muscle:thumbExtensors:right muscle:tibialisAnterior:left muscle:tibialisAnterior:right muscle:tibialisPosterior:left " +
  "muscle:tibialisPosterior:right muscle:transversusAbdominis:left muscle:transversusAbdominis:right muscle:trapeziusLower:left " +
  "muscle:trapeziusLower:right muscle:trapeziusMiddle:left muscle:trapeziusMiddle:right muscle:trapeziusUpper:left " +
  "muscle:trapeziusUpper:right muscle:triceps:left muscle:triceps:right muscle:vastusIntermedius:left " +
  "muscle:vastusIntermedius:right muscle:vastusLateralis:left muscle:vastusLateralis:right muscle:vastusMedialis:left " +
  "muscle:vastusMedialis:right skin:abdomen:left skin:abdomen:right skin:ankle:left " +
  "skin:ankle:right skin:armBack:left skin:armBack:right skin:armFront:left " +
  "skin:armFront:right skin:buttock:left skin:buttock:right skin:calf:left " +
  "skin:calf:right skin:chest:left skin:chest:right skin:elbow:left " +
  "skin:elbow:right skin:face:center skin:foot:left skin:foot:right " +
  "skin:forearmBack:left skin:forearmBack:right skin:forearmFront:left skin:forearmFront:right " +
  "skin:groin:left skin:groin:right skin:hand:left skin:hand:right " +
  "skin:head:center skin:heel:left skin:heel:right skin:hip:left " +
  "skin:hip:right skin:kneeBack:left skin:kneeBack:right skin:kneeFront:left " +
  "skin:kneeFront:right skin:lowBack:left skin:lowBack:right skin:neckBack:center " +
  "skin:neckFront:center skin:sacrum:center skin:scapula:left skin:scapula:right " +
  "skin:shin:left skin:shin:right skin:shoulder:left skin:shoulder:right " +
  "skin:thighBack:left skin:thighBack:right skin:thighFront:left skin:thighFront:right " +
  "skin:upperBack:left skin:upperBack:right skin:wrist:left skin:wrist:right "
).trim().split(" ");
