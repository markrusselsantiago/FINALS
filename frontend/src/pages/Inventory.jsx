import { useState } from "react";
import { Badge, FormDialog, LoadingSpinner, Stats, Table } from "../lib/ui.jsx";
import {
  ACCESSORY_COLORS,
  ACCESSORY_TYPES,
  ALUMINUM_COLORS,
  ALUMINUM_TYPES,
  CATS,
  DEFAULT_UNIT_BY_CATEGORY,
  GLASS_COLORS,
  PWhole,
  Q,
  R4,
  UNITS,
  categoryName,
  exportCsv,
  minStockLevel,
  nextItemCode,
  nid,
  now,
  num,
  str,
  sum,
  unitLabel,
  withLog,
} from "../lib/core.js";
import {
  ACCESSORY_SPECIFICATIONS,
  accessoryDetails,
  itemColor,
  itemDetails,
  itemThickness,
  itemType,
  primaryItem,
  sameInventoryDetails,
  serializeAccessoryDetails,
} from "../lib/inventory-items.js";
import { toast } from "../lib/toast.jsx";

const CUSTOM_TYPE = "__custom_type__";
const CUSTOM_COLOR = "__custom_color__";

function inventoryItemLabel(item) {
  const series = primaryItem(item);
  const description =
    categoryName(item.category) === "Aluminum" ? String(item.description ?? "").trim() : "";
  return description ? `${series} - ${description}` : series;
}

export default function Inventory({ db, user, commit, ask }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(CATS[0]);
  const [show, setShow] = useState("");
  const [sort, setSort] = useState("id");
  const [dir, setDir] = useState(1);
  const [modal, setModal] = useState(null); // { item } when open
  const [formCategory, setFormCategory] = useState(CATS[0]);
  const [typeChoice, setTypeChoice] = useState("");
  const [selectedUnitChoice, setSelectedUnitChoice] = useState(DEFAULT_UNIT_BY_CATEGORY[CATS[0]]);
  const [customType, setCustomType] = useState("");
  const [colorChoice, setColorChoice] = useState("");
  const [customColor, setCustomColor] = useState("");
  const [savingItemAction, setSavingItemAction] = useState(null);

  const query = search.trim().toLowerCase();
  const active = db.items.filter((i) => !i.archived);
  const list = db.items
    .filter(
      (i) =>
        (show === "arch" ? i.archived : !i.archived) &&
        (!query || `${i.name}${i.code}${itemType(i)}${itemColor(i)}${itemThickness(i)}${itemDetails(i)}`.toLowerCase().includes(query)) &&
        categoryName(i.category) === category &&
        (show !== "low" || i.quantity <= minStockLevel(i)),
    )
    .sort((a, b) => {
      if (sort === "stock-low" || sort === "stock-high") {
        const direction = sort === "stock-low" ? 1 : -1;
        const statusRank = (item) =>
          item.quantity <= 0 ? 0 : item.quantity <= minStockLevel(item) ? 1 : 2;
        return (
          (statusRank(a) - statusRank(b) || a.quantity - b.quantity) * direction
        );
      }
      const x =
        sort === "category"
          ? categoryName(a.category)
          : sort === "name"
            ? inventoryItemLabel(a)
            : sort === "id"
              ? Number(a.id)
              : a[sort];
      const y =
        sort === "category"
          ? categoryName(b.category)
          : sort === "name"
            ? inventoryItemLabel(b)
            : sort === "id"
              ? Number(b.id)
              : b[sort];
      return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
    });

  const orderValue = ["id", "stock-low", "stock-high"].includes(sort) ? sort : "column";
  const sortBy = (key) => {
    setDir(sort === key && dir === 1 ? -1 : 1);
    setSort(key);
  };
  const detailsLabel =
    category === "Aluminum"
      ? "Color"
      : category === "Glass"
        ? "Thickness (inches)"
        : category === "Accessories"
          ? "Specifications"
          : "Details";

  async function saveItem(it, o) {
    const category = categoryName(o.category);
    const selectedType = o.type === CUSTOM_TYPE ? o.custom_type : o.type;
    const type =
      category === "Aluminum"
        ? str(selectedType, "Aluminum series", 120)
        : category === "Accessories"
          ? str(selectedType, "Accessory type", 120)
          : "";
    const accessorySpecification =
      category === "Accessories" ? ACCESSORY_SPECIFICATIONS[type] : null;
    const previousAccessoryDetails = accessoryDetails(it);
    const sameAccessoryType =
      it && categoryName(it.category) === "Accessories" && itemType(it) === type;
    const accessoryValues = accessorySpecification
      ? Object.fromEntries(
          accessorySpecification.fields.map(({ key, label }) => [
            key,
            str(o[key] ?? "", label, 120, 0),
          ]),
        )
      : {};
    const specifiedAccessoryColor =
      accessoryValues.color || accessoryValues.finish || accessoryValues.meshColor || "";
    const hasAccessoryColorField = Boolean(
      accessorySpecification?.fields.some(({ key }) =>
        ["color", "finish", "meshColor"].includes(key),
      ),
    );
    const legacyDescription =
      previousAccessoryDetails.legacyDescription ||
      (sameAccessoryType && Object.keys(previousAccessoryDetails).length === 0
        ? String(it.description ?? "")
        : "");
    const accessoryDescription = accessorySpecification
      ? serializeAccessoryDetails({
          ...accessoryValues,
          ...(legacyDescription ? { legacyDescription } : {}),
        })
      : it && category === categoryName(it.category) && category === "Accessories"
        ? it.description ?? ""
        : "";
    const color =
      category === "Aluminum"
        ? str(o.color, "Color", 80)
        : category === "Glass"
          ? str(o.color === CUSTOM_COLOR ? o.custom_color : o.color, "Glass color/type", 80)
          : category === "Accessories"
            ? accessorySpecification
              ? specifiedAccessoryColor ||
                (sameAccessoryType && !hasAccessoryColorField
                  ? it.color ?? ""
                  : "")
              : o.color || ""
            : "";
    const thickness =
      category === "Glass"
        ? num(o.thickness, "Glass thickness (inches)", 0.001)
        : category === "Accessories" && accessorySpecification
          ? sameAccessoryType ? it.thickness ?? "" : ""
          : category === "Accessories" && o.thickness !== "" && o.thickness != null
            ? num(o.thickness, "Thickness", 0.1)
          : "";
    const description =
      category === "Aluminum"
        ? str(o.description, "Description", 200, 0)
        : category === "Accessories"
          ? accessoryDescription
          : "";
    let name;
    if (category === "Others") {
      name = str(o.name, "Item name", 120);
    } else if (it && category === categoryName(it.category) && it.name) {
      name = it.name;
    } else if (category === "Aluminum") {
      name = type;
    } else if (category === "Glass") {
      name = `${color} Glass ${Q(thickness)} in`;
    } else {
      name = [type, color, thickness === "" ? "" : `${Q(thickness)} mm`].filter(Boolean).join(" - ");
    }

    const f = {
      name,
      category,
      unit:
        category === "Aluminum"
          ? DEFAULT_UNIT_BY_CATEGORY.Aluminum
          : category === "Glass"
            ? it && categoryName(it.category) === "Glass"
              ? it.unit ?? DEFAULT_UNIT_BY_CATEGORY.Glass
              : DEFAULT_UNIT_BY_CATEGORY.Glass
            : category === "Accessories"
              ? accessorySpecification?.units[0] ??
                (sameAccessoryType
                  ? it.unit ?? DEFAULT_UNIT_BY_CATEGORY.Accessories
                  : DEFAULT_UNIT_BY_CATEGORY.Accessories)
              : o.unit,
      cost_price: num(o.cost_price, "Cost price"),
      type,
      color,
      thickness,
      description,
    };

    if (it) {
      const code = f.category === categoryName(it.category) ? it.code : nextItemCode(db.items, f.category);
      await commit(
        withLog(
          { ...db, items: db.items.map((x) => (x.id === it.id ? { ...x, ...f, code } : x)) },
          user,
          "ITEM_EDIT",
          `${code} ${f.name}`,
        ),
      );
      toast("Item updated.", "ok"); 
      return;
    }

    const quantity = num(o.quantity, "Stock quantity");
    const supplier = str(o.supplier, "Supplier / Source", 120);
    const existing = db.items.find(
      (item) => !item.archived && sameInventoryDetails(item, f),
    );
    if (existing) {
      const totalQuantity = R4(Number(existing.quantity || 0) + quantity);
      const incoming =
        quantity > 0
          ? [
              {
                id: nid(db.tx),
                item_id: existing.id,
                type: "in",
                quantity,
                unit: existing.unit,
                unit_cost: existing.cost_price,
                unit_price: existing.selling_price,
                reason: "Duplicate item merge",
                supplier,
                project_ref: "",
                user: user.name,
                at: now(),
              },
            ]
          : [];
      await commit(
        withLog(
          {
            ...db,
            items: db.items.map((item) =>
              item.id === existing.id ? { ...item, quantity: totalQuantity } : item,
            ),
            tx: [...incoming, ...db.tx],
          },
          user,
          "ITEM_MERGE",
          `${existing.code} ${existing.name}: added ${Q(quantity)} ${unitLabel(existing.unit)}; stock ${Q(totalQuantity)}; value ${PWhole(totalQuantity * existing.cost_price)}`,
        ),
      );
      toast(
        `Matched existing item ${existing.code}. Stock is now ${Q(totalQuantity)} ${unitLabel(existing.unit)}; value ${PWhole(totalQuantity * existing.cost_price)}.`,
        "ok",
      );
      return;
    }

    const historicalSnapshots = db.tx
      .map((movement) => movement.item_snapshot)
      .filter(Boolean);
    const code = nextItemCode([...db.items, ...historicalSnapshots], f.category);
    const nextItemId = db.tx.reduce((next, movement) => {
      const historicalId = Number(movement.item_id);
      return Number.isFinite(historicalId) ? Math.max(next, historicalId + 1) : next;
    }, nid(db.items));
    const item = {
      id: nextItemId,
      ...f,
      code,
      quantity,
      min_stock: 10,
      selling_price: 0,
      archived: 0,
    };
    const opening =
      quantity > 0
        ? [
            {
              id: nid(db.tx), item_id: item.id, type: "in", quantity, unit: item.unit,
              unit_cost: item.cost_price, unit_price: item.selling_price, reason: "Opening stock",
              supplier, project_ref: "", user: user.name, at: now(),
            },
          ]
        : [];
    await commit(
      withLog(
        { ...db, items: [...db.items, item], tx: [...opening, ...db.tx] },
        user,
        "ITEM_ADD",
        `${code} ${f.name}`,
      ),
    );
    toast(`Item added as ${code}.`, "ok");
  }

  async function toggleArchive(it) {
    const archiving = !it.archived;
    if (
      !(await ask(
        archiving
          ? `Archive ${it.name}? Its history is kept, but it will be hidden from stock lists.`
          : `Restore ${it.name}?`,
        archiving ? "Archive" : "Restore",
        archiving,
      ))
    )
      return;
    setSavingItemAction({ id: it.id, action: "archive" });
    try {
      await commit(
        withLog(
          { ...db, items: db.items.map((x) => (x.id === it.id ? { ...x, archived: archiving ? 1 : 0 } : x)) },
          user,
          archiving ? "ITEM_ARCHIVE" : "ITEM_RESTORE",
          it.code,
        ),
      );
    } catch (error) {
      toast(`Could not save your changes: ${error.message}`, "error");
      return;
    } finally {
      setSavingItemAction(null);
    }
    toast(archiving ? "Item archived." : "Item restored.", "ok");
  }

  async function deleteArchivedItem(it) {
    if (!it.archived) return;
    if (
      !(await ask(
        `Delete ${it.name}? The item will be removed permanently, but its stock movement history will be kept.`,
        "Delete",
        true,
      ))
    )
      return;

    setSavingItemAction({ id: it.id, action: "delete" });
    const snapshot = {
      id: it.id,
      code: it.code,
      name: it.name,
      category: categoryName(it.category),
      type: it.type,
      color: it.color,
      thickness: it.thickness,
      description: it.description,
    };
    try {
      await commit(
        withLog(
          {
            ...db,
            items: db.items.filter((item) => item.id !== it.id),
            tx: db.tx.map((movement) =>
              movement.item_id == it.id ? { ...movement, item_snapshot: snapshot } : movement,
            ),
          },
          user,
          "ITEM_DELETE",
          `${it.code} ${it.name}; stock movement history retained`,
        ),
      );
    } catch (error) {
      toast(`Could not delete the item: ${error.message}`, "error");
      return;
    } finally {
      setSavingItemAction(null);
    }
    toast("Item deleted. Stock movement history was kept.", "ok");
  }

  function exportList() {
    exportCsv("inventory.csv", [
      ["Code", "Name", "Category", "Type / series", "Color", "Specifications", "Glass thickness (inches)", "Other thickness (mm)", "Unit", "Quantity", "Cost price", "Value at cost", "Archived"],
      ...list.map((i) => [
        i.code, i.name, categoryName(i.category), itemType(i), itemColor(i), itemDetails(i, true),
        categoryName(i.category) === "Glass" ? itemThickness(i) : "",
        categoryName(i.category) !== "Glass" ? itemThickness(i) : "",
        unitLabel(i.unit), i.quantity, i.cost_price,
        i.quantity * i.cost_price, i.archived ? "Yes" : "No",
      ]),
    ]);
  }

  const fieldsFor = (it, selectedCategory) => {
    const categoryValue = selectedCategory ?? categoryName(it?.category ?? CATS[0]);
    const isSameCategory = !it || categoryValue === categoryName(it.category);
    const typeOptions =
      categoryValue === "Aluminum" ? ALUMINUM_TYPES : categoryValue === "Accessories" ? ACCESSORY_TYPES : null;
    const currentType = isSameCategory ? itemType(it) : "";
    const hasCustomType = Boolean(it && currentType && typeOptions && !typeOptions.includes(currentType));
    const typeValue = it && isSameCategory ? (hasCustomType ? CUSTOM_TYPE : currentType) : typeChoice;
    const customTypeValue = hasCustomType ? currentType : customType;
    const selectedType = typeValue === CUSTOM_TYPE ? customTypeValue : typeValue;
    const accessorySpecification =
      categoryValue === "Accessories" ? ACCESSORY_SPECIFICATIONS[selectedType] : null;
    const storedAccessoryDetails =
      isSameCategory && categoryValue === "Accessories" && currentType === selectedType
        ? accessoryDetails(it)
        : {};
    const hasStoredAccessoryColor = ["color", "finish", "meshColor"].some((key) =>
      Object.prototype.hasOwnProperty.call(storedAccessoryDetails, key),
    );
    const legacyAccessoryColor =
      isSameCategory && categoryValue === "Accessories" && !hasStoredAccessoryColor
        ? itemColor(it)
        : "";
    const accessoryValues = accessorySpecification
      ? Object.fromEntries(
          accessorySpecification.fields.map(({ key }) => [
            key,
            storedAccessoryDetails[key] ??
              (["color", "finish", "meshColor"].includes(key) ? legacyAccessoryColor : ""),
          ]),
        )
      : storedAccessoryDetails;
    const allowedUnits = accessorySpecification?.units ?? UNITS;
    const defaultUnit = accessorySpecification?.units[0] ?? DEFAULT_UNIT_BY_CATEGORY[categoryValue];
    const unitValue = allowedUnits.includes(selectedUnitChoice)
      ? selectedUnitChoice
      : it && categoryValue === categoryName(it.category) && allowedUnits.includes(it.unit)
        ? it.unit
        : defaultUnit;
    const costPriceUnit =
      categoryValue === "Accessories"
        ? accessorySpecification?.units[0] ?? unitValue
        : categoryValue === "Aluminum"
          ? DEFAULT_UNIT_BY_CATEGORY.Aluminum
          : categoryValue === "Glass"
            ? isSameCategory
              ? it?.unit ?? DEFAULT_UNIT_BY_CATEGORY.Glass
              : DEFAULT_UNIT_BY_CATEGORY.Glass
            : unitValue;
    const colorOptions =
      categoryValue === "Aluminum"
        ? ALUMINUM_COLORS
        : categoryValue === "Glass"
          ? GLASS_COLORS
          : categoryValue === "Accessories" && !accessorySpecification
            ? ACCESSORY_COLORS
            : null;
    const currentColor = isSameCategory ? itemColor(it) : "";
    const customGlassColor = categoryValue === "Glass" && currentColor && !GLASS_COLORS.includes(currentColor);
    const colorValue = colorChoice || (customGlassColor ? CUSTOM_COLOR : currentColor);
    const customColorValue = customGlassColor ? currentColor : customColor;

    return [
      ...(categoryValue === "Others" ? [{ l: "Other product *", n: "name", v: it?.name }] : []),
      {
        l: "Category",
        n: "category",
        t: "select",
        o: CATS,
        v: categoryValue,
        onChange: (event) => {
          setFormCategory(event.currentTarget.value);
          setTypeChoice("");
          setCustomType("");
          setColorChoice("");
          setCustomColor("");
          const defaultUnit = DEFAULT_UNIT_BY_CATEGORY[event.currentTarget.value];
          setSelectedUnitChoice(defaultUnit);
        },
      },
      ...(typeOptions
        ? [
            {
              l: categoryValue === "Aluminum" ? "Aluminum series" : "Accessory type",
              n: "type",
              t: "select",
              o: [
                ["", categoryValue === "Aluminum" ? "Select series" : "Select type"],
                ...typeOptions,
                [CUSTOM_TYPE, "Not listed - enter custom type"],
              ],
              v: typeValue,
              required: true,
              onChange: (event) => {
                const nextType = event.currentTarget.value;
                const resolvedType = nextType === CUSTOM_TYPE ? "" : nextType;
                const nextSpecification = ACCESSORY_SPECIFICATIONS[resolvedType];
                const unit = event.currentTarget.form.elements.namedItem("unit");
                const currentUnit = unit?.value || selectedUnitChoice;
                const nextUnit =
                  categoryValue === "Accessories"
                    ? nextSpecification?.units[0] ?? DEFAULT_UNIT_BY_CATEGORY.Accessories
                    : nextSpecification
                      ? nextSpecification.units.includes(currentUnit)
                        ? currentUnit
                        : nextSpecification.units[0]
                      : currentUnit || DEFAULT_UNIT_BY_CATEGORY[categoryValue];
                setSelectedUnitChoice(nextUnit);
                setTypeChoice(nextType);
                if (nextType !== CUSTOM_TYPE) setCustomType("");
              },
              fieldKey: `${categoryValue}-type`,
            },
          ]
        : []),
      ...(typeOptions && typeValue === CUSTOM_TYPE
        ? [
            {
              l: categoryValue === "Aluminum" ? "Custom series / profile *" : "Custom accessory type *",
              n: "custom_type",
              v: customTypeValue,
              maxLength: 120,
              required: true,
              fieldKey: `${categoryValue}-custom-type`,
            },
          ]
        : []),
      ...(accessorySpecification
        ? accessorySpecification.fields.map(({ key, label }) => ({
            l: label,
            n: key,
            v: accessoryValues[key] ?? "",
            maxLength: 120,
            fieldKey: `${categoryValue}-${selectedType}-${key}`,
          }))
        : []),
      ...(categoryValue === "Aluminum"
        ? [
            {
              l: "Item name",
              n: "description",
              v: isSameCategory ? it?.description ?? "" : "",
              maxLength: 200,
              placeholder: "Ex. Bottom Rail",
              fieldKey: `${categoryValue}-description`,
            },
          ]
        : []),
      ...(colorOptions
        ? [
            {
              l: categoryValue === "Aluminum" ? "Aluminum color" : categoryValue === "Glass" ? "Glass color" : "Color",
              n: "color",
              t: "select",
              o: [
                ["", categoryValue === "Accessories" ? "Not specified" : "Select color"],
                ...colorOptions,
                ...(categoryValue === "Glass" ? [[CUSTOM_COLOR, "Not listed - enter custom type"]] : []),
              ],
              v: categoryValue === "Glass" ? colorValue : isSameCategory ? itemColor(it) : "",
              required: categoryValue !== "Accessories",
              onChange: categoryValue === "Glass"
                ? (event) => {
                    setColorChoice(event.currentTarget.value);
                    if (event.currentTarget.value !== CUSTOM_COLOR) setCustomColor("");
                  }
                : undefined,
              fieldKey: `${categoryValue}-color`,
            },
          ]
        : []),
      ...(categoryValue === "Glass" && colorValue === CUSTOM_COLOR
        ? [
            {
              l: "Custom glass color/type *",
              n: "custom_color",
              v: customColorValue,
              required: true,
              maxLength: 80,
              fieldKey: `${categoryValue}-custom-color`,
            },
          ]
        : []),
      ...(categoryValue === "Glass" || (categoryValue === "Accessories" && !accessorySpecification)
        ? [
            {
              l: categoryValue === "Glass" ? "Glass thickness (inches)" : "Thickness",
              n: "thickness",
              t: "number",
              v: isSameCategory ? itemThickness(it) : "",
              min: categoryValue === "Glass" ? "0.001" : "0.1",
              step: "any",
              required: categoryValue === "Glass",
              fieldKey: `${categoryValue}-thickness`,
            },
          ]
        : []),
      ...(categoryValue === "Others"
        ? [
            {
              l: "Unit of measure",
              n: "unit",
              t: "select",
              o: allowedUnits.map((unit) => [unit, unitLabel(unit)]),
              v: unitValue,
              onChange: (event) => setSelectedUnitChoice(event.currentTarget.value),
              fieldKey: `${categoryValue}-${selectedType}-unit`,
            },
          ]
        : []),
      ...(it ? [] : [{ l: "Stock quantity *", n: "quantity", t: "number", v: "", step: "any", required: true }]),
      ...(it ? [] : [{ l: "Supplier / Source *", n: "supplier", v: "", required: true }]),
      {
        l: (
          <span className="cost-price-label">
            Cost price *<span className="cost-price-unit-note"> (Per {unitLabel(costPriceUnit).toLowerCase()})</span>
          </span>
        ),
        n: "cost_price",
        t: "number",
        v: it?.cost_price ?? "",
        step: "0.01",
        required: true,
      },
    ];
  };

  return (
    <>
      <Stats
        items={[
          ["Items shown", list.length],
          ["Low / out of stock", list.filter((i) => !i.archived && i.quantity <= minStockLevel(i)).length, "w"],
          ["Inventory value", PWhole(sum(active, (i) => i.quantity * i.cost_price))],
        ]}
      />

      <div className="bar inventory-filter-bar">
        <label className="fl g search-field">
          Search
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or item code" />
        </label>
        <label className="fl">
          Order
          <select
            value={orderValue}
            onChange={(e) => {
              setSort(e.target.value);
              setDir(1);
            }}
          >
              <option value="id">Default</option>
            <option value="stock-low">Out of stock - OK</option>
            <option value="stock-high">OK - Out of stock</option>
              {orderValue === "column" && (
                <option value="column" disabled>
                  Selected column
                </option>
              )}
          </select>
        </label>
        <label className="fl">
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="fl">
          Show
          <select value={show} onChange={(e) => setShow(e.target.value)}>
            <option value="">All items</option>
            <option value="low">Low stock only</option>
            <option value="arch">Archived only</option>
          </select>
        </label>
        <button
          className="btn"
          onClick={() => {
            setFormCategory(CATS[0]);
            setTypeChoice("");
            setCustomType("");
            setColorChoice("");
            setCustomColor("");
            setSelectedUnitChoice(DEFAULT_UNIT_BY_CATEGORY[CATS[0]]);
            setModal({ item: null });
          }}
        >
          + Add item
        </button>
        <button className="btn s" onClick={exportList}>
          Export CSV
        </button>
      </div>

      <Table
        className="inventory-table"
        cols={[
          { label: "Code", nowrap: true, onSort: () => sortBy("code") },
          { label: category === "Glass" ? "Color" : "Item", onSort: () => sortBy("name") },
          { label: detailsLabel },
          { label: "Category", onSort: () => sortBy("category") },
          { label: "Unit" },
          { label: "In stock", n: true, onSort: () => sortBy("quantity") },
          { label: "Cost", n: true, onSort: () => sortBy("cost_price") },
          { label: "Value", n: true },
          { label: "Status", nowrap: true },
          { label: "" },
        ]}
        rows={list.map((i) => ({
          key: i.id,
          cls: i.archived ? "dim" : undefined,
          cells: [
            i.code,
            inventoryItemLabel(i),
            itemDetails(i, !category),
            categoryName(i.category),
            unitLabel(i.unit),
            <b>{Q(i.quantity)}</b>,
            PWhole(i.cost_price),
            PWhole(i.quantity * i.cost_price),
            i.archived ? (
              <Badge>Archived</Badge>
            ) : i.quantity <= 0 ? (
              <Badge k="d">Out of stock</Badge>
            ) : i.quantity <= minStockLevel(i) ? (
              <Badge k="w">Low stock</Badge>
            ) : (
              <Badge k="ok">OK</Badge>
            ),
            <div className="row">
              {i.archived ? (
                <button
                  className="btn s sm"
                  onClick={() => deleteArchivedItem(i)}
                  disabled={savingItemAction !== null}
                  aria-busy={savingItemAction?.id === i.id || undefined}
                >
                  Delete
                  {savingItemAction?.id === i.id && savingItemAction.action === "delete" && <LoadingSpinner />}
                </button>
              ) : (
                <button
                  className="btn s sm"
                  onClick={() => {
                    const itemCategory = categoryName(i.category);
                    const typeOptions =
                      itemCategory === "Aluminum" ? ALUMINUM_TYPES : itemCategory === "Accessories" ? ACCESSORY_TYPES : null;
                    const currentType = itemType(i);
                    const isCustomType = Boolean(typeOptions && currentType && !typeOptions.includes(currentType));
                    const currentColor = itemColor(i);
                    const isCustomColor = itemCategory === "Glass" && currentColor && !GLASS_COLORS.includes(currentColor);
                    setFormCategory(itemCategory);
                    setTypeChoice(isCustomType ? CUSTOM_TYPE : currentType);
                    setCustomType(isCustomType ? currentType : "");
                    setColorChoice(isCustomColor ? CUSTOM_COLOR : currentColor);
                    setCustomColor(isCustomColor ? currentColor : "");
                    setSelectedUnitChoice(i.unit ?? DEFAULT_UNIT_BY_CATEGORY[categoryName(i.category)]);
                    setModal({ item: i });
                  }}
                >
                  Edit
                </button>
              )}
              <button
                className="btn s sm"
                onClick={() => toggleArchive(i)}
                disabled={savingItemAction !== null}
                aria-busy={savingItemAction?.id === i.id || undefined}
              >
                {i.archived ? "Restore" : "Archive"}
                {savingItemAction?.id === i.id && savingItemAction.action === "archive" && <LoadingSpinner />}
              </button>
            </div>,
          ],
        }))}
        empty="No Items Found."
      />

      {modal && (
        <FormDialog
          key={modal.item ? modal.item.id : "new"}
          title={modal.item ? "Edit item" : "Add item"}
          fields={fieldsFor(modal.item, formCategory)}
          onSubmit={(o) => saveItem(modal.item, o)}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
