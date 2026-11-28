import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { internalAction, internalMutation } from "./_generated/server";

import type { Id } from "./_generated/dataModel";

/**
 * Melanias Cosmetics catalog, copied from the previous website (melanias-cosmetics.netlify.app).
 * Downloads each product photo into Convex storage, then creates the categories and products.
 *
 *   npx convex run importCatalog:run                  # add/update these products, keep the others
 *   npx convex run importCatalog:run '{"replace":true}' # delete every existing product & category first
 *
 * Running it again is safe: products are matched by slug and updated, photos are re-downloaded.
 */

const writeRef = makeFunctionReference<"mutation", { replace: boolean; images: Record<string, Id<"_storage">> }, number>("importCatalog:write");

const CATEGORIES: [string, string, string][] = [
  ["visage", "الوجه", "Visage"],
  ["corps", "الجسم", "Corps"],
  ["cheveux", "الشعر والرموش", "Cheveux & cils"],
  ["packs", "المجموعات", "Packs"],
];

type Row = { slug: string; cat: string; fr: string; ar: string; shape: string; tint: string; price: number; inStock: boolean; desc?: string; image?: string; sortOrder: number };

const PRODUCTS: Row[] = [
  {
    "slug": "creme-hydratante-multivitamines",
    "cat": "visage",
    "fr": "Crème hydratante multivitamines",
    "ar": "كريمة ترطيب متعددة الفيتامينات",
    "shape": "jar",
    "tint": "sage",
    "price": 1000,
    "inStock": true,
    "desc": "créme hydratante nourissante a base huile d'amande douce et vitamine B5 et E ,superb hydratation (sans parfum) طريقة الاستعمال: كل يوم صباحاً ومساءاً",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FCr%C3%A9me%20hydratante%20multits%20vitamine?alt=media&token=b1d1489e-865a-4d78-bb9b-f2e5ed46dae4",
    "sortOrder": 0
  },
  {
    "slug": "shampooing-romarin",
    "cat": "cheveux",
    "fr": "Shampooing au romarin",
    "ar": "شامبو إكليل الجبل",
    "shape": "tube",
    "tint": "sage",
    "price": 1300,
    "inStock": false,
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FShampooing%20Romarin?alt=media&token=70c5cfbd-f5d4-40a7-93d8-09805a394975",
    "sortOrder": 1
  },
  {
    "slug": "pack-cheveux",
    "cat": "packs",
    "fr": "Pack cheveux",
    "ar": "مجموعة الشعر",
    "shape": "jar",
    "tint": "sand",
    "price": 2500,
    "inStock": false,
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FPack%20cheveux?alt=media&token=e5b66b43-32d3-499c-99b9-7b6563d4a544",
    "sortOrder": 2
  },
  {
    "slug": "pack-corps",
    "cat": "packs",
    "fr": "Pack corps",
    "ar": "مجموعة الجسم",
    "shape": "jar",
    "tint": "rose",
    "price": 9250,
    "inStock": true,
    "desc": "Gommage corporel moussant + claro+ deodorant + lip tint كريمة تفتيح حجم كبير لشخصين 2000da",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FPack%20corp?alt=media&token=92eea360-492e-4c96-9054-0dc3af95da94",
    "sortOrder": 3
  },
  {
    "slug": "pack-visage",
    "cat": "packs",
    "fr": "Pack visage",
    "ar": "مجموعة الوجه",
    "shape": "jar",
    "tint": "rose",
    "price": 7000,
    "inStock": true,
    "desc": "مجموعة تتكون من : 🎀سيروم من اختيارك(فيتامين سي او حمض الساليسيليك) 🎀كريمة ترطيب متعددة الفيتامينات 🎀كريمة واقية من الشمس 🎀غسول ساليسليك 🎀مورد خدود وشفاه",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FPack%20visage?alt=media&token=3eb28a11-f5fa-4576-97b4-910cbae8a9dd",
    "sortOrder": 4
  },
  {
    "slug": "creme-solaire-minerale",
    "cat": "visage",
    "fr": "Crème solaire minérale",
    "ar": "كريمة واقية من الشمس",
    "shape": "tube",
    "tint": "sand",
    "price": 1300,
    "inStock": true,
    "desc": "créme solaire minérale a base huile de carotte (beta carottaine) et des vitamines et l'acide kojique pour une peau lumineuse",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FCr%C3%A9me%20solaire?alt=media&token=ef5a975d-32fb-4fe5-aac8-cb21f5c0513b",
    "sortOrder": 5
  },
  {
    "slug": "claro-serum-eclaircissant",
    "cat": "corps",
    "fr": "Claro sérum éclaircissant",
    "ar": "كلارو سيروم التفتيح",
    "shape": "dropper",
    "tint": "sand",
    "price": 1400,
    "inStock": true,
    "desc": "كريمة مصنوعة بزيت الليمون وزيت الورد وزيت عرق السوس مع خلاصة عرق السوس و حمض الجليكوليك ومستخلص عرق السوس ،خاصية قوية في التفتيح وتقشير الجلد الميت ،تستعمل على البشرة والجسم للبشرات التي تعاني من مشاكل الدسة والكلف وحروق الشمس ، للجسم:الاستعمال كل يوم الاكواع ،الركب، الرقبة والمناطق الحساسة الوجه: مرتين الى ثلاث مرات في الاسبوع مساءاً.",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FClaro%20serum%20eclaircissant?alt=media&token=6c945a38-9a0e-47eb-9f46-17a6be501b09",
    "sortOrder": 6
  },
  {
    "slug": "huile-ralentit-pousse-poils",
    "cat": "corps",
    "fr": "Huile ralentissant la pousse des poils",
    "ar": "زيت بديل الليزر لإبطاء نمو الشعر",
    "shape": "dropper",
    "tint": "plum",
    "price": 1300,
    "inStock": true,
    "desc": "زيت بديل الليزر",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FHuile%20ralenti%20pousse%20des%20poiles?alt=media&token=70c1f97b-b94c-4895-a13d-0f0c74bb186e",
    "sortOrder": 7
  },
  {
    "slug": "gommage-corporel-moussant",
    "cat": "corps",
    "fr": "Gommage corporel moussant",
    "ar": "مقشر الجسم الرغوي",
    "shape": "jar",
    "tint": "rose",
    "price": 1100,
    "inStock": true,
    "desc": "مقشر غني بنسبة عالية من اليوريا لعلاج جلد الاوزة وترطيب فائق",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FGommage%20corporelle%20moussant?alt=media&token=9e149168-d48d-4145-a23c-303ee93c9495",
    "sortOrder": 8
  },
  {
    "slug": "serum-vitamine-c-acide-kojique",
    "cat": "visage",
    "fr": "Sérum vitamine C et acide kojique",
    "ar": "سيروم فيتامين سي وحمض الكوجيك",
    "shape": "dropper",
    "tint": "sand",
    "price": 1500,
    "inStock": true,
    "desc": "سيروم فيتامين سي مستقر، مضاد للأكسدة ،يضوي الوجه ويقوم بترطيبه وتوحيده طريقة الاستعمال: صباحاً ثلاث مرات في الاسبوع",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FSrum%20vitamine%20c%20et%20l%E2%80%99acide%20kojique?alt=media&token=6d5686d6-3332-4858-bb82-e5e5839b1187",
    "sortOrder": 9
  },
  {
    "slug": "masque-nila-bleu",
    "cat": "visage",
    "fr": "Masque nila bleu",
    "ar": "ماسك النيلة الزرقاء",
    "shape": "jar",
    "tint": "sky",
    "price": 1000,
    "inStock": false,
    "desc": "ماسك النيلة الزرقاء والطين الابيض ، يقضي على الرؤوس السوداء و الاثار الذهنية غني بالزيت الاساسي ليمون يعمل على تفتيح البشرة وترطيبها طريقة الاستعمال: مرتين في الاسبوع يوضع لمدة 15 دقيقة",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FMasque%20nila%20bleu?alt=media&token=d8406921-bb96-47e6-8d1d-e66ef4380c59",
    "sortOrder": 10
  },
  {
    "slug": "creme-deodorante-lovely-dove",
    "cat": "corps",
    "fr": "Crème déodorante parfum Lovely Dove",
    "ar": "كريمة مضادة للعرق بعطر Lovely Dove",
    "shape": "jar",
    "tint": "rose",
    "price": 950,
    "inStock": true,
    "desc": "كريمة مضادة للعرق تدوم اكثر من 24h مصنوعة بزيت عرق السوس وزيت الورد للتفتيح .",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2F%20Cr%C3%A9me%20deodorante%20parfum%20lovely%20dove?alt=media&token=15ea1c0d-d187-4c06-b003-4c433e274aed",
    "sortOrder": 11
  },
  {
    "slug": "gel-nettoyant",
    "cat": "visage",
    "fr": "Gel nettoyant",
    "ar": "غسول منظف للوجه",
    "shape": "tube",
    "tint": "sky",
    "price": 1600,
    "inStock": true,
    "desc": "يفتح المسام المسدودة ويمنع ظهور الرؤوس السوداء والبيضاء. يقشر البشرة بلطف ويزيل خلايا الجلد الميتة. يقلل الالتهابات المرتبطة بحبّ الشباب. ينظّم إفراز الزيوت للبشرة الدهنية. يساعد في توحيد لون البشرة مع الاستخدام المنتظم. للاستعمال كل يوم مرة واحدة",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FGel%20nettoyant?alt=media&token=fd3f7bfb-bc8f-4c8e-a08f-83a3071397a8",
    "sortOrder": 12
  },
  {
    "slug": "lip-tint",
    "cat": "visage",
    "fr": "Lip tint",
    "ar": "مورد الخدود والشفاه",
    "shape": "tube",
    "tint": "rose",
    "price": 750,
    "inStock": true,
    "desc": "مورد خدود وشفاه بحمض الهيالورونيك",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FLip%20tint%20?alt=media&token=4402d450-a375-46d5-b740-517ee09fb8c5",
    "sortOrder": 13
  },
  {
    "slug": "creme-anti-acne",
    "cat": "visage",
    "fr": "Crème anti-acné",
    "ar": "كريمة ضد حب الشباب",
    "shape": "jar",
    "tint": "sage",
    "price": 1500,
    "inStock": false,
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FCreme%20anti%20acn%C3%A9?alt=media&token=a3fc25fe-b359-4bb8-8f4e-ff3be71563ed",
    "sortOrder": 14
  },
  {
    "slug": "serum-salicylique-hyaluronique",
    "cat": "visage",
    "fr": "Sérum acide salicylique et hyaluronique",
    "ar": "سيروم الساليسيليك والهيالورونيك",
    "shape": "dropper",
    "tint": "sky",
    "price": 1600,
    "inStock": true,
    "desc": "احصل على توازن مثالي بين التقشير والتنظيف (من الساليسيليك) والترطيب (من الهيالورونيك). يمنع تهيج البشرة لأن الهيالورونيك يعوض الجفاف. يناسب البشرة الدهنية والمختلطة والمعرضة للحبوب. ⚠️ طريقة الاستخدام: استعمليه مرة واحدة يومياً (يفضل مساءً). بعد تنظيف الوجه، ضعي كمية صغيرة من السيروم على بشرة جافة. يمكن وضع مرطب خفيف بعده لتثبيت الترطيب. استخدمي واقي شمس صباحاً لأن الساليسيليك قد يجعل البشرة أكثر حساسية للشمس.",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2F%20Serum%20salysilic%20et%20hyaluronic?alt=media&token=668ec01c-dcfb-42f9-8882-2616f1bbdfcb",
    "sortOrder": 15
  },
  {
    "slug": "beurre-corporel",
    "cat": "corps",
    "fr": "Beurre corporel",
    "ar": "زبدة الجسم",
    "shape": "jar",
    "tint": "sand",
    "price": 900,
    "inStock": false,
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2F%20Beurre%20corporelle?alt=media&token=5c29e742-5bac-4a91-b7f8-260df855274b",
    "sortOrder": 16
  },
  {
    "slug": "masque-raiponce",
    "cat": "cheveux",
    "fr": "Masque Raiponce",
    "ar": "ماسك رابونزل للشعر",
    "shape": "jar",
    "tint": "plum",
    "price": 1400,
    "inStock": false,
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2F%20Masque%20Raiponce?alt=media&token=27d5fd70-5409-433d-9d41-e17d368b012a",
    "sortOrder": 17
  },
  {
    "slug": "masque-gommage-figue-barbarie",
    "cat": "visage",
    "fr": "Masque et gommage aux figues de Barbarie",
    "ar": "ماسك ومقشر بالتين الشوكي",
    "shape": "jar",
    "tint": "plum",
    "price": 1000,
    "inStock": false,
    "desc": "Gommage pour visage au figues de barbarie",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FMasque%20et%20gommage?alt=media&token=24f20efa-f5c4-4d3d-ae34-a3a69284f621",
    "sortOrder": 18
  },
  {
    "slug": "serum-retinol-collagene-marin",
    "cat": "visage",
    "fr": "Sérum rétinol et collagène marin",
    "ar": "سيروم الريتينول والكولاجين البحري",
    "shape": "dropper",
    "tint": "sky",
    "price": 1600,
    "inStock": true,
    "desc": "سيروم ريتينول والكولاجين البحري: 🪼 يرطب البشرة 🪼 يحفز انتاج الكولاجبن 🪼يقضي على الخطوط الدقيقة",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FSerum%20retinol%20et%20collag%C3%A9ne%20marin?alt=media&token=26ae7cb6-9ebc-4ad7-b9eb-74951de0c557",
    "sortOrder": 19
  },
  {
    "slug": "eau-de-rose",
    "cat": "visage",
    "fr": "Eau de rose",
    "ar": "ماء الورد",
    "shape": "dropper",
    "tint": "rose",
    "price": 600,
    "inStock": true,
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FEau%20de%20rose?alt=media&token=b187b560-8186-487d-87b4-9c729a5c6c1f",
    "sortOrder": 20
  },
  {
    "slug": "serum-niacinamide-hyaluronique",
    "cat": "visage",
    "fr": "Sérum niacinamide et acide hyaluronique",
    "ar": "سيروم النياسيناميد وحمض الهيالورونيك",
    "shape": "dropper",
    "tint": "sage",
    "price": 1700,
    "inStock": true,
    "desc": "🔹 تفتيح وتوحيد لون البشرة تدريجيًا. 🔹 ترطيب عميق ومظهر ناعم ومشرق. 🔹 تقليل آثار الحبوب والبقع. 🔹 إشراقة صحية دون بهتان أو دهون زائدة 💡 طريقة الاستخدام المثالية نظّفي الوجه جيدًا بالغسول المناسب. ضعي بضع قطرات من السيروم على بشرة رطبة قليلًا. دلكي بلطف حتى الامتصاص. استخدمي مرطبًا خفيفًا بعده. صباحًا: ضعي واقي شمس دائمًا بعد السيروم. يمكن استخدام السيروم مرة يوميًا في البداية، ثم صباحًا ومساءً عند تحمّل البشرة.",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FSerum%20niacinamide%20et%20l%E2%80%99acide%20hyaluronique?alt=media&token=8c19e3a8-a527-4cd9-abe9-f6dd2096e543",
    "sortOrder": 21
  },
  {
    "slug": "pack-eclaircissant",
    "cat": "packs",
    "fr": "Pack éclaircissant",
    "ar": "مجموعة التفتيح",
    "shape": "jar",
    "tint": "sand",
    "price": 5200,
    "inStock": true,
    "desc": "مجموعة التفتيح تتكون من غسول لحمض الجليكوليك والفا اربوتين سيروم نياسيناميد و الفا اربوتين و حمض الهيالورونيك كريمة كلارو للتفتيح",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2Fpack%20eclaircissant?alt=media&token=7fdc5ed3-c79b-4313-b819-021f323208d4",
    "sortOrder": 22
  },
  {
    "slug": "gel-nettoyant-glycolique-alpha-arbutin",
    "cat": "visage",
    "fr": "Gel nettoyant acide glycolique et alpha arbutin",
    "ar": "غسول حمض الجليكوليك والألفا أربوتين",
    "shape": "tube",
    "tint": "sand",
    "price": 1700,
    "inStock": true,
    "desc": "gel nettoyant a base acide glycolique et alpha arbutin",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FGel%20nettoayant%20a%20base%20acide%20glycolique%20et%20alpha%20arbutin?alt=media&token=35272db4-f56a-4538-8661-1a026ac13560",
    "sortOrder": 23
  },
  {
    "slug": "creme-20-uree",
    "cat": "corps",
    "fr": "Crème 20 % urée",
    "ar": "كريمة 20% يوريا",
    "shape": "jar",
    "tint": "sky",
    "price": 1500,
    "inStock": true,
    "desc": "كريمة جلد الوزة",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FCr%C3%A9me%2020%25%20urr%C3%A9?alt=media&token=97ec0948-f351-4860-9873-8781f26acf60",
    "sortOrder": 24
  },
  {
    "slug": "huile-de-rose",
    "cat": "visage",
    "fr": "Huile de rose pure",
    "ar": "زيت الورد الأصلي",
    "shape": "dropper",
    "tint": "rose",
    "price": 1500,
    "inStock": true,
    "desc": "زيت تفتيح البشرة",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2F%D8%B2%D9%8A%D8%AA%20%D8%A7%D9%84%D9%88%D8%B1%D8%AF%20%D8%A7%D9%84%D8%A7%D8%B5%D9%84%D9%8A?alt=media&token=e787fb3b-3a90-41e6-9971-a020b9192b47",
    "sortOrder": 25
  },
  {
    "slug": "brume-corps-cheveux",
    "cat": "corps",
    "fr": "Brume corps & cheveux",
    "ar": "بخاخ معطّر للجسم والشعر",
    "shape": "tube",
    "tint": "plum",
    "price": 1300,
    "inStock": true,
    "desc": "Kayali vanille& flower by kenzo",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FBrume%20corp%20%26%20cheveux?alt=media&token=9f7d0ee3-2ff2-4848-b1d7-cc20d85f5bd6",
    "sortOrder": 26
  },
  {
    "slug": "gel-nettoyant-peau-sensible",
    "cat": "visage",
    "fr": "Gel nettoyant peau sensible",
    "ar": "غسول للبشرة الحساسة",
    "shape": "tube",
    "tint": "plum",
    "price": 1700,
    "inStock": true,
    "desc": "باللافندر وخلاصة الوفيرا",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FGel%20nettoyant%20peau%20sensible?alt=media&token=45c5bded-33b1-46d9-b5ad-c44da37627fc",
    "sortOrder": 27
  },
  {
    "slug": "serum-acide-azelaique-10",
    "cat": "visage",
    "fr": "Sérum acide azélaïque 10 %",
    "ar": "سيروم حمض الأزيليك 10%",
    "shape": "dropper",
    "tint": "sage",
    "price": 1900,
    "inStock": true,
    "desc": "سيروم لعلاج الحبوب وآثارها (سيكاتريس).",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2FSerum%2010%25%20azela%C3%AFque?alt=media&token=9833eb65-ca42-43b8-977c-f8af9de1bc79",
    "sortOrder": 28
  },
  {
    "slug": "huile-pousse-cheveux",
    "cat": "cheveux",
    "fr": "Huile de pousse et densité cheveux",
    "ar": "زيت تكثيف وتطويل الشعر",
    "shape": "dropper",
    "tint": "sand",
    "price": 1300,
    "inStock": true,
    "desc": "خلطة من الزيوت",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2F%D8%B2%D9%8A%D8%AA%20%D8%AA%D9%83%D8%AB%D9%8A%D9%81%20%D9%88%D8%AA%D8%B7%D9%88%D9%8A%D9%84%20%D8%A7%D9%84%D8%B4%D8%B9%D8%B1?alt=media&token=63513adf-5653-4a45-bf28-67f3fae94c20",
    "sortOrder": 29
  },
  {
    "slug": "huile-cils-sourcils",
    "cat": "cheveux",
    "fr": "Huile pousse cils et sourcils",
    "ar": "زيت تكثيف وتطويل الرموش والحواجب",
    "shape": "dropper",
    "tint": "sage",
    "price": 950,
    "inStock": true,
    "desc": "خلطة لتطويل الرموش والحواجب",
    "image": "https://firebasestorage.googleapis.com/v0/b/cherries-beauty-59b00.appspot.com/o/images%2F%D8%B2%D9%8A%D8%AA%20%D8%AA%D9%83%D8%AB%D9%8A%D9%81%20%D9%88%D8%AA%D8%B7%D9%88%D9%8A%D9%84%20%D8%A7%D9%84%D8%B1%D9%85%D9%88%D8%B4%20%D9%88%D8%A7%D9%84%D8%AD%D9%88%D8%A7%D8%AC%D8%A8?alt=media&token=06e23391-8dd7-4167-87ad-477d1129500c",
    "sortOrder": 30
  }
];

export const run = internalAction({
  args: { replace: v.optional(v.boolean()) },
  handler: async (ctx, { replace }) => {
    const images: Record<string, Id<"_storage">> = {};
    const failed: string[] = [];
    for (const p of PRODUCTS) {
      if (!p.image) continue;
      try {
        const res = await fetch(p.image);
        if (!res.ok) throw new Error("HTTP " + res.status);
        images[p.slug] = await ctx.storage.store(await res.blob());
      } catch (e) {
        failed.push(p.slug + " (" + String((e as Error).message || e) + ")");
      }
    }
    const n: number = await ctx.runMutation(writeRef, { replace: !!replace, images });
    return `Imported ${n} products, ${Object.keys(images).length} photos.` + (failed.length ? " Photos that failed: " + failed.join(", ") : "");
  },
});

export const write = internalMutation({
  args: { replace: v.boolean(), images: v.record(v.string(), v.id("_storage")) },
  handler: async (ctx, { replace, images }) => {
    if (replace) {
      for (const p of await ctx.db.query("products").collect()) {
        for (const img of p.images) await ctx.storage.delete(img);
        await ctx.db.delete(p._id);
      }
      for (const c of await ctx.db.query("categories").collect()) await ctx.db.delete(c._id);
    }
    const cats: Record<string, Id<"categories">> = {};
    for (let i = 0; i < CATEGORIES.length; i++) {
      const [slug, ar, fr] = CATEGORIES[i];
      const old = await ctx.db.query("categories").withIndex("by_slug", (q) => q.eq("slug", slug)).first();
      if (old) { await ctx.db.patch(old._id, { name: { ar, fr }, sortOrder: i }); cats[slug] = old._id; }
      else cats[slug] = await ctx.db.insert("categories", { slug, name: { ar, fr }, sortOrder: i });
    }
    for (const p of PRODUCTS) {
      const doc = {
        slug: p.slug, name: { ar: p.ar, fr: p.fr }, price: p.price, categoryId: cats[p.cat],
        desc: p.desc ? { ar: p.desc, fr: p.desc } : undefined,
        images: images[p.slug] ? [images[p.slug]] : [],
        shape: p.shape, tint: p.tint, active: p.inStock, sortOrder: p.sortOrder,
      };
      const old = await ctx.db.query("products").withIndex("by_slug", (q) => q.eq("slug", p.slug)).first();
      if (old) {
        for (const img of old.images) if (!doc.images.includes(img)) await ctx.storage.delete(img);
        await ctx.db.patch(old._id, doc);
      } else {
        await ctx.db.insert("products", { ...doc, trackStock: false, stock: 0, lowAt: 5 });
      }
    }
    return PRODUCTS.length;
  },
});
