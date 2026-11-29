import { GLASS_COLORS, Q, categoryName } from "./core.js";

const SHORT_TYPE_LABELS = {
  "798 Series - Sliding Windows (Classic)": "798 Series",
  "900 Series - Sliding Windows and Doors (Designer)": "900 Series",
  "38 Series - Casement and Awning (Classic)": "38 Series",
  "50 Series - Casement and Awning (Commercial)": "50 Series",
  "45 Profile - High-rise Casement and Swing Door": "45 Profile",
  "75 Series - Swing Door and Office Partition": "75 Series",
  "Other Aluminum Profile": "Other Profile",
  "Rollers (panel, screen, steel, plastic, spline)": "Rollers",
  "Guides, clips, brackets and screen parts": "Guides",
  "Guides / brackets": "Guides",
  "Locks (center, flush, auto and multi-lock)": "Locks",
  "Handles (cam, door, screen and push bar)": "Handles",
  "Gaskets, mohair and vinyl": "Gaskets",
  "Gaskets / seals": "Gaskets",
  "Hinges and patch fittings": "Hinges",
  "Hinges / patches": "Hinges",
  "Door closers and floor hinges": "Door closers",
  "Screen mesh and screen hardware": "Screens",
  "Screens / mesh": "Screens",
  "Sealants and glazing supplies": "Sealants",
  "Sealants / glazing": "Sealants",
  "Screws, rivets and fasteners": "Fasteners",
  "Glass cutters and installation tools": "Tools",
  "Other Accessory": "Other accessory",
};

const SHORT_COLOR_LABELS = {
  "#1001 - Wood Finish 1": "Wood 1",
  "#1002 - Wood Finish 2": "Wood 2",
  "#1003 - Wood Finish 3": "Wood 3",
  "#2001 - Matte Gray": "Matte Gray",
  "#2002 - Glossy Gray": "Glossy Gray",
  "#3001 - Brown": "Brown",
  "#4001 - Matte Black": "Matte Black",
  "#5001 - White": "White",
};

export function itemThickness(item) {
  if (!item) return "";
  if (item.thickness !== undefined && item.thickness !== null && item.thickness !== "") return item.thickness;
  if (categoryName(item.category) !== "Glass") return "";
  const match = /\b(\d+(?:\.\d+)?)\s*mm\b/i.exec(item.name || "");
  return match ? Number(match[1]) : "";
}

export function itemColor(item) {
  if (!item) return "";
  if (item.color) return SHORT_COLOR_LABELS[item.color] || item.color;
  const name = String(item.name || "").toLowerCase();
  if (categoryName(item.category) === "Aluminum") {
    if (/\bwhite\b/.test(name)) return "White";
    if (/\bblack\b/.test(name)) return "Matte Black";
  }
  if (categoryName(item.category) === "Glass") {
    return GLASS_COLORS.find((color) => name.includes(color.toLowerCase())) || "";
  }
  return "";
}

export function itemType(item) {
  if (!item) return "";
  if (item.type) return SHORT_TYPE_LABELS[item.type] || item.type;
  if (categoryName(item.category) !== "Accessories") return "";
  const name = String(item.name || "").toLowerCase();
  const matches = [
    [/\broller\b|\btrack\b/, "Rollers"],
    [/\bguide\b|\bclip\b/, "Guides"],
    [/\bbracket\b/, "Brackets"],
    [/\block\b/, "Locks"],
    [/\bhandle\b|\bpush bar\b/, "Handles"],
    [/\bgasket\b|\brubber\b|\bmohair\b|\bvinyl\b/, "Gaskets"],
    [/\bseal\b/, "Seals"],
    [/\bhinge\b/, "Hinges"],
    [/\bpatch\b/, "Patches"],
    [/\bcloser\b/, "Door closers"],
    [/\bscreen\b/, "Screens"],
    [/\bmesh\b/, "Mesh"],
    [/\bsealant\b|\bsilicone\b/, "Sealants"],
    [/\bglazing\b/, "Glazing"],
    [/\bscrew\b|\brivet\b/, "Fasteners"],
    [/\bglass cutter\b|\bdrill bit\b|\bgrinding stone\b/, "Tools"],
  ];
  return matches.find(([pattern]) => pattern.test(name))?.[1] || "";
}

export function primaryItem(item) {
  const category = categoryName(item.category);
  if (category === "Aluminum") return itemType(item) || "Series not set";
  if (category === "Glass") return itemColor(item) || "Color not set";
  if (category === "Accessories") return itemType(item) || "Type not set";
  return item.name || "Other item";
}

export function itemDetails(item, includeLabels = false) {
  const category = categoryName(item.category);
  const color = itemColor(item);
  const thickness = itemThickness(item);
  const thicknessText = thickness === "" ? "" : `${Q(thickness)} mm`;
  if (category === "Aluminum") return includeLabels ? `Color: ${color || "not set"}` : color || "Color not set";
  if (category === "Glass")
    return includeLabels ? `Thickness: ${thicknessText || "not set"}` : thicknessText || "Thickness not set";
  if (category === "Accessories") {
    const details = [
      color && (includeLabels ? `Color: ${color}` : color),
      thicknessText && (includeLabels ? `Thickness: ${thicknessText}` : thicknessText),
    ].filter(Boolean);
    return details.length ? details.join(" · ") : "Not specified";
  }
  const details = [
    color && (includeLabels ? `Color: ${color}` : color),
    thicknessText && (includeLabels ? `Thickness: ${thicknessText}` : thicknessText),
  ].filter(Boolean);
  return details.length ? details.join(" · ") : "—";
}
