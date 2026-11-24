import { useState } from "react";
import { Badge, FormDialog, Stats, Table } from "../lib/ui.jsx";
import { CATS, P, Q, UNITS, bad, exportCsv, nid, now, num, str, sum, withLog } from "../lib/core.js";
import { toast } from "../lib/toast.jsx";

export default function Inventory({ db, user, commit, ask }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [show, setShow] = useState("");
  const [sort, setSort] = useState("name");
  const [dir, setDir] = useState(1);
  const [modal, setModal] = useState(null); // { item } when open

  const query = search.trim().toLowerCase();
  const active = db.items.filter((i) => !i.archived);
  const list = db.items
    .filter(
      (i) =>
        (show === "arch" || !i.archived) &&
        (!query || (i.name + i.code).toLowerCase().includes(query)) &&
        (!category || i.category === category) &&
        (show !== "low" || i.quantity <= i.min_stock),
    )
    .sort((a, b) => {
      const x = a[sort], y = b[sort];
      return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
    });

  const sortBy = (key) => {
    setDir(sort === key && dir === 1 ? -1 : 1);
    setSort(key);
  };

  function saveItem(it, o) {
    const f = {
      code: str(o.code, "Item code", 40),
      name: str(o.name, "Item name", 120),
      category: o.category,
      unit: o.unit,
      min_stock: num(o.min_stock, "Minimum stock"),
      cost_price: num(o.cost_price, "Cost price"),
      selling_price: num(o.selling_price, "Selling price"),
    };
    if (db.items.some((x) => x.id !== it?.id && x.code.toLowerCase() === f.code.toLowerCase()))
      bad("That item code already exists.");

    if (it) {
      commit(
        withLog(
          { ...db, items: db.items.map((x) => (x.id === it.id ? { ...x, ...f } : x)) },
          user,
          "ITEM_EDIT",
          `${f.code} ${f.name}`,
        ),
      );
      toast("Item updated.", "ok");
      return;
    }

    const quantity = num(o.quantity, "Starting quantity", 0, 0);
    const item = { id: nid(db.items), ...f, quantity, archived: 0 };
    const opening =
      quantity > 0
        ? [
            {
              id: nid(db.tx), item_id: item.id, type: "in", quantity, unit: item.unit,
              unit_cost: item.cost_price, unit_price: item.selling_price, reason: "Opening stock",
              supplier: "", project_ref: "", user: user.name, at: now(),
            },
          ]
        : [];
    commit(
      withLog(
        { ...db, items: [...db.items, item], tx: [...opening, ...db.tx] },
        user,
        "ITEM_ADD",
        `${f.code} ${f.name}`,
      ),
    );
    toast("Item added.", "ok");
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
    commit(
      withLog(
        { ...db, items: db.items.map((x) => (x.id === it.id ? { ...x, archived: archiving ? 1 : 0 } : x)) },
        user,
        archiving ? "ITEM_ARCHIVE" : "ITEM_RESTORE",
        it.code,
      ),
    );
    toast(archiving ? "Item archived." : "Item restored.", "ok");
  }

  function exportList() {
    exportCsv("inventory.csv", [
      ["Code", "Name", "Category", "Unit", "Quantity", "Min stock", "Cost price", "Selling price", "Value at cost", "Archived"],
      ...list.map((i) => [
        i.code, i.name, i.category, i.unit, i.quantity, i.min_stock, i.cost_price, i.selling_price,
        i.quantity * i.cost_price, i.archived ? "Yes" : "No",
      ]),
    ]);
  }

  const fieldsFor = (it) => [
    { l: "Item code *", n: "code", v: it?.code, maxLength: 40, placeholder: "ALU-001" },
    { l: "Item name *", n: "name", v: it?.name },
    { l: "Category", n: "category", t: "select", o: CATS, v: it?.category },
    { l: "Unit of measure", n: "unit", t: "select", o: UNITS, v: it?.unit },
    { l: "Minimum stock", n: "min_stock", t: "number", v: it?.min_stock ?? 0, step: "any" },
    ...(it ? [] : [{ l: "Starting quantity", n: "quantity", t: "number", v: 0, step: "any" }]),
    { l: "Cost price (₱)", n: "cost_price", t: "number", v: it?.cost_price ?? 0, step: "0.01" },
    { l: "Selling price (₱)", n: "selling_price", t: "number", v: it?.selling_price ?? 0, step: "0.01" },
  ];

  return (
    <>
      <Stats
        items={[
          ["Items shown", list.length],
          ["Low / out of stock", list.filter((i) => !i.archived && i.quantity <= i.min_stock).length, "w"],
          ["Inventory value (cost)", P(sum(active, (i) => i.quantity * i.cost_price))],
          ["Inventory value (selling)", P(sum(active, (i) => i.quantity * i.selling_price))],
        ]}
      />

      <div className="bar">
        <label className="fl g">
          Search
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or item code" />
        </label>
        <label className="fl">
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All</option>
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
            <option value="arch">Include archived</option>
          </select>
        </label>
        <button className="btn" onClick={() => setModal({ item: null })}>
          + Add item
        </button>
        <button className="btn s" onClick={exportList}>
          Export CSV
        </button>
      </div>

      <Table
        cols={[
          { label: "Code", onSort: () => sortBy("code") },
          { label: "Item", onSort: () => sortBy("name") },
          { label: "Category", onSort: () => sortBy("category") },
          { label: "Unit" },
          { label: "In stock", n: true, onSort: () => sortBy("quantity") },
          { label: "Min", n: true },
          { label: "Cost", n: true, onSort: () => sortBy("cost_price") },
          { label: "Selling", n: true },
          { label: "Value (cost)", n: true },
          { label: "Status" },
          { label: "" },
        ]}
        rows={list.map((i) => ({
          key: i.id,
          cls: i.archived ? "dim" : undefined,
          cells: [
            i.code,
            i.name,
            i.category,
            i.unit,
            <b>{Q(i.quantity)}</b>,
            Q(i.min_stock),
            P(i.cost_price),
            P(i.selling_price),
            P(i.quantity * i.cost_price),
            i.archived ? (
              <Badge>Archived</Badge>
            ) : i.quantity <= 0 ? (
              <Badge k="d">Out of stock</Badge>
            ) : i.quantity <= i.min_stock ? (
              <Badge k="w">Low stock</Badge>
            ) : (
              <Badge k="ok">OK</Badge>
            ),
            <div className="row">
              <button className="btn s sm" onClick={() => setModal({ item: i })}>
                Edit
              </button>
              <button className="btn s sm" onClick={() => toggleArchive(i)}>
                {i.archived ? "Restore" : "Archive"}
              </button>
            </div>,
          ],
        }))}
        empty='No items found. Click "Add item" to create your first one.'
      />

      {modal && (
        <FormDialog
          key={modal.item ? modal.item.id : "new"}
          title={modal.item ? "Edit item" : "Add item"}
          fields={fieldsFor(modal.item)}
          onSubmit={(o) => saveItem(modal.item, o)}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
