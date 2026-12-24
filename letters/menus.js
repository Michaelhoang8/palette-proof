// Phrases the drawing app shows next to each other, where two the same would leave the reader guessing.
const L = (...names) => names.map((n) => `labels.${n}`);
export const MENUS = [
  L("bringForward", "sendToBack", "bringToFront", "sendBackward"),
  L("thin", "bold", "extraBold"),
  L("architect", "artist", "cartoonist"),
  L("hachure", "zigzag", "crossHatch", "solid"),
  L("sharp", "round"),
  L("small", "medium", "large", "veryLarge"),
  L("left", "center", "right"),
  L("alignTop", "alignBottom", "alignLeft", "alignRight"),
  L("chartType_bar", "chartType_line", "chartType_radar", "chartType_plaintext"),
  L("strokeStyle_solid", "strokeStyle_dashed", "strokeStyle_dotted"),
  L("arrowtype_sharp", "arrowtype_round", "arrowtype_elbowed"),
];
/** Every other set of names like arrowhead_bar, arrowhead_circle. */
export function menusFor(source) {
  const sets = {};
  for (const k of Object.keys(source)) {
    const m = k.match(/^(.*?)_(.+)$/);
    if (m) (sets[m[1]] ??= []).push(k);
  }
  return [...MENUS, ...Object.values(sets).filter((g) => g.length > 1)].map((g) => g.filter((k) => source[k]));
}
