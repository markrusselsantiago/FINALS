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
  "Door closers": "Door Closers",
  "Door closers and floor hinges": "Door Closers",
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

const ACCESSORY_DETAILS_PREFIX = "__nick_accessory_details_v1__:";

export const ACCESSORY_SPECIFICATIONS = {
  Rollers: {
    fields: [{ key: "rollerType", label: "Roller Type" }],
    units: ["piece"],
  },
  Guides: {
    fields: [{ key: "guideType", label: "Guide Type" }],
    units: ["piece"],
  },
  Brackets: {
    fields: [{ key: "bracketType", label: "Bracket Type" }],
    units: ["piece"],
  },
  Locks: {
    fields: [{ key: "lockType", label: "Lock Type" }],
    units: ["piece"],
  },
  Handles: {
    fields: [{ key: "handleType", label: "Handle Type" }],
    units: ["piece"],
  },
  Gaskets: {
    fields: [{ key: "gasketType", label: "Gasket Type" }],
    units: ["meter"],
  },
  Seals: {
    fields: [{ key: "sealType", label: "Seal Type" }],
    units: ["meter"],
  },
  Hinges: {
    fields: [{ key: "hingeType", label: "Hinge Type" }],
    units: ["piece"],
  },
  Patches: {
    fields: [{ key: "patchType", label: "Patch Type" }],
    units: ["piece"],
  },
  "Door Closers": {
    fields: [{ key: "closerType", label: "Closer Type" }],
    units: ["piece"],
  },
  Screens: {
    fields: [{ key: "meshMaterial", label: "Mesh Material" }],
    units: ["piece"],
  },
  Mesh: {
    fields: [{ key: "meshMaterial", label: "Mesh Material" }],
    units: ["meter"],
  },
  Sealants: {
    fields: [{ key: "sealantType", label: "Sealant Type" }],
    units: ["tube"],
  },
  Glazing: {
    fields: [{ key: "glazingType", label: "Glazing Type" }],
    units: ["meter"],
  },
  Fasteners: {
    fields: [{ key: "fastenerType", label: "Fastener Type" }],
    units: ["piece"],
  },
  Tools: {
    fields: [{ key: "toolType", label: "Tool Type" }],
    units: ["piece"],
  },
};

export function accessoryDetails(item) {
  const description = String(item?.description ?? "");
  if (!description.startsWith(ACCESSORY_DETAILS_PREFIX)) return {};
  try {
    const details = JSON.parse(description.slice(ACCESSORY_DETAILS_PREFIX.length));
    if (!details || typeof details !== "object" || Array.isArray(details)) return {};
    const storedDetails = { ...details };
    delete storedDetails.material;
    const specification = ACCESSORY_SPECIFICATIONS[itemType(item)];
    if (!specification) {
      delete storedDetails.meshMaterial;
      return storedDetails;
    }
    const allowedKeys = new Set([
      ...specification.fields.map(({ key }) => key),
      "legacyDescription",
    ]);
    return Object.fromEntries(
      Object.entries(storedDetails).filter(([key]) => allowedKeys.has(key)),
    );
  } catch (error) {
    if (error instanceof SyntaxError) return {};
    throw error;
  }
}

export function serializeAccessoryDetails(details) {
  return `${ACCESSORY_DETAILS_PREFIX}${JSON.stringify(details)}`;
}

export function itemThickness(item) {
  if (!item) return "";
  if (item.thickness !== undefined && item.thickness !== null && item.thickness !== "") return item.thickness;
  if (categoryName(item.category) !== "Glass") return "";
  const inchesMatch = /\b(\d+(?:\.\d+)?)\s*(?:in(?:ches)?\b|")/i.exec(item.name || "");
  if (inchesMatch) return Number(inchesMatch[1]);
  const millimetersMatch = /\b(\d+(?:\.\d+)?)\s*mm\b/i.exec(item.name || "");
  return millimetersMatch ? Number(millimetersMatch[1]) / 25.4 : "";
}

export function itemColor(item) {
  if (!item) return "";
  if (categoryName(item.category) === "Accessories") {
    const details = accessoryDetails(item);
    const specifiedColor = details.color || details.finish || details.meshColor;
    if (specifiedColor) return specifiedColor;
  }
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
    [/\bcloser\b/, "Door Closers"],
    [/\bscreen\b/, "Screens"],
    [/\bmesh\b/, "Mesh"],
    [/\bsealant\b|\bsilicone\b/, "Sealants"],
    [/\bglazing\b/, "Glazing"],
    [/\bscrew\b|\brivet\b/, "Fasteners"],
    [/\bglass cutter\b|\bdrill bit\b|\bgrinding stone\b/, "Tools"],
  ];
  return matches.find(([pattern]) => pattern.test(name))?.[1] || "";
}

export function sameInventoryDetails(item, candidate) {
  if (!item || !candidate || categoryName(item.category) !== categoryName(candidate.category)) return false;
  const category = categoryName(candidate.category);
  const normalize = (value) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  if (
    normalize(item.unit) !== normalize(candidate.unit) ||
    Number(item.cost_price) !== Number(candidate.cost_price)
  )
    return false;

  const sameOptionalNumber = (left, right) => {
    const leftMissing = left === "" || left == null;
    const rightMissing = right === "" || right == null;
    return leftMissing === rightMissing && (leftMissing || Number(left) === Number(right));
  };
  const itemTypeValue = (value) =>
    itemType(value) ||
    (category === "Aluminum" ? itemType({ category, type: value.name }) || value.name : "");
  const sameType = normalize(itemTypeValue(item)) === normalize(itemTypeValue(candidate));
  const sameColor =
    normalize(itemColor(item)) === normalize(itemColor({ category, color: candidate.color }));

  if (category === "Aluminum")
    return sameType && sameColor && normalize(item.description) === normalize(candidate.description);
  if (category === "Glass")
    return sameColor && sameOptionalNumber(itemThickness(item), candidate.thickness);
  if (category === "Accessories") {
    const itemDetails = accessoryDetails(item);
    const candidateDetails = accessoryDetails(candidate);
    const keys = new Set([...Object.keys(itemDetails), ...Object.keys(candidateDetails)]);
    const matchesAccessoryDetails = [...keys].every(
      (key) => normalize(itemDetails[key]) === normalize(candidateDetails[key]),
    );
    return sameType && normalize(item.color) === normalize(candidate.color) &&
      sameOptionalNumber(item.thickness, candidate.thickness) && matchesAccessoryDetails;
  }
  return normalize(item.name) === normalize(candidate.name);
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
  const glassThicknessText = thickness === "" ? "" : `${Q(thickness)} in`;
  if (category === "Aluminum") return includeLabels ? `Color: ${color || "not set"}` : color || "Color not set";
  if (category === "Glass")
    return includeLabels
      ? `Thickness: ${glassThicknessText || "not set"}`
      : glassThicknessText || "Thickness not set";
  if (category === "Accessories") {
    const accessoryMetadata = accessoryDetails(item);
    const specification = ACCESSORY_SPECIFICATIONS[itemType(item)];
    const specifiedDetails = specification
      ? specification.fields
          .map(({ key, label }) => {
            const value = String(accessoryMetadata[key] ?? "").trim();
            return value ? `${label}: ${value}` : "";
          })
          .filter(Boolean)
      : [];
    if (accessoryMetadata.legacyDescription) {
      specifiedDetails.push(`Description: ${String(accessoryMetadata.legacyDescription).trim()}`);
    }
    if (specifiedDetails.length) return specifiedDetails.join(" · ");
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

export function itemFromMovement(movement, items) {
  return items.find((item) => item.id == movement.item_id) || movement.item_snapshot || {};
}
