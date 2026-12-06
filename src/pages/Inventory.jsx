import { useState } from "react";
import { Badge, FormDialog, Stats, Table } from "../lib/ui.jsx";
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
import { itemColor, itemDetails, itemThickness, itemType, primaryItem } from "../lib/inventory-items.js";
import { toast } from "../lib/toast.jsx";

const CUSTOM_TYPE = "__custom_type__";

export default function Inventory({ db, user, commit, ask }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(CATS[0]);
  const [show, setShow] = useState("");
  const [sort, setSort] = useState("id");
  const [dir, setDir] = useState(1);
  const [modal, setModal] = useState(null); // { item } when open
  const [formCategory, setFormCategory] = useState(CATS[0]);
  const [typeChoice, setTypeChoice] = useState("");
  const [customType, setCustomType] = useState("");

  const query = search.trim().toLowerCase();
  const active = db.items.filter((i) => !i.archived);
  const list = db.items
    .filter(
      (i) =>
        (show === "arch" ? i.archived : !i.archived) &&
        (!query || `${i.name}${i.code}${itemType(i)}${itemColor(i)}${itemThickness(i)}`.toLowerCase().includes(query)) &&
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
            ? primaryItem(a)
            : sort === "id"
              ? Number(a.id)
              : a[sort];
      const y =
        sort === "category"
          ? categoryName(b.category)
          : sort === "name"
            ? primaryItem(b)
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
        ? "Thickness"
        : category === "Accessories"
          ? "Color / thickness"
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
    const color =
      category === "Aluminum" || category === "Glass"
        ? str(o.color, "Color", 80)
        : category === "Accessories"
          ? o.color || ""
          : "";
    const thickness =
      category === "Glass"
        ? num(o.thickness, "Glass thickness", 0.1)
        : category === "Accessories" && o.thickness !== "" && o.thickness != null
          ? num(o.thickness, "Thickness", 0.1)
          : "";
    let name;
    if (category === "Others") {
      name = str(o.name, "Item name", 120);
    } else if (it && category === categoryName(it.category) && it.name) {
      name = it.name;
    } else if (category === "Aluminum") {
      name = type;
    } else if (category === "Glass") {
      name = `${color} Glass ${Q(thickness)} mm`;
    } else {
      name = [type, color, thickness === "" ? "" : `${Q(thickness)} mm`].filter(Boolean).join(" - ");
    }

    const f = {
      name,
      category,
      unit: o.unit,
      cost_price: num(o.cost_price, "Cost price"),
      type,
      color,
      thickness,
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
    const code = nextItemCode(db.items, f.category);
    const item = {
      id: nid(db.items),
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
    }
    toast(archiving ? "Item archived." : "Item restored.", "ok");
  }

  function exportList() {
    exportCsv("inventory.csv", [
      ["Code", "Name", "Category", "Type / series", "Color", "Thickness (mm)", "Unit", "Quantity", "Cost price", "Value at cost", "Archived"],
      ...list.map((i) => [
        i.code, i.name, categoryName(i.category), itemType(i), itemColor(i), itemThickness(i), i.unit, i.quantity, i.cost_price,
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
    const colorOptions =
      categoryValue === "Aluminum"
        ? ALUMINUM_COLORS
        : categoryValue === "Glass"
          ? GLASS_COLORS
          : categoryValue === "Accessories"
            ? ACCESSORY_COLORS
            : null;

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
          const unit = event.currentTarget.form.elements.namedItem("unit");
          const defaultUnit = DEFAULT_UNIT_BY_CATEGORY[event.currentTarget.value];
          if (unit && defaultUnit) unit.value = defaultUnit;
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
                setTypeChoice(event.currentTarget.value);
                if (event.currentTarget.value !== CUSTOM_TYPE) setCustomType("");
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
      ...(colorOptions
        ? [
            {
              l: categoryValue === "Aluminum" ? "Aluminum color" : categoryValue === "Glass" ? "Glass color" : "Color",
              n: "color",
              t: "select",
              o: [["", categoryValue === "Accessories" ? "Not specified" : "Select color"], ...colorOptions],
              v: isSameCategory ? itemColor(it) : "",
              required: categoryValue !== "Accessories",
              fieldKey: `${categoryValue}-color`,
            },
          ]
        : []),
      ...(categoryValue === "Glass" || categoryValue === "Accessories"
        ? [
            {
              l: categoryValue === "Glass" ? "Glass thickness" : "Thickness",
              n: "thickness",
              t: "number",
              v: isSameCategory ? itemThickness(it) : "",
              min: "0.1",
              step: "any",
              required: categoryValue === "Glass",
              fieldKey: `${categoryValue}-thickness`,
            },
          ]
        : []),
      {
        l: "Unit of measure",
        n: "unit",
        t: "select",
        o: UNITS.map((unit) => [unit, unitLabel(unit)]),
        v: it?.unit ?? DEFAULT_UNIT_BY_CATEGORY[categoryValue],
      },
      ...(it ? [] : [{ l: "Stock quantity *", n: "quantity", t: "number", v: "", step: "any", required: true }]),
      ...(it ? [] : [{ l: "Supplier / Source *", n: "supplier", v: "", required: true }]),
      { l: "Cost price *", n: "cost_price", t: "number", v: it?.cost_price ?? "", step: "0.01", required: true },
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
          { label: "Item", onSort: () => sortBy("name") },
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
            primaryItem(i),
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
              <button
                className="btn s sm"
                onClick={() => {
                  const itemCategory = categoryName(i.category);
                  const typeOptions =
                    itemCategory === "Aluminum" ? ALUMINUM_TYPES : itemCategory === "Accessories" ? ACCESSORY_TYPES : null;
                  const currentType = itemType(i);
                  const isCustomType = Boolean(typeOptions && currentType && !typeOptions.includes(currentType));
                  setFormCategory(itemCategory);
                  setTypeChoice(isCustomType ? CUSTOM_TYPE : currentType);
                  setCustomType(isCustomType ? currentType : "");
                  setModal({ item: i });
                }}
              >
                Edit
              </button>
              <button className="btn s sm" onClick={() => toggleArchive(i)}>
                {i.archived ? "Restore" : "Archive"}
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
