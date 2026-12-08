import { useState } from "react";
import { Badge, LoadingSpinner, Table } from "../lib/ui.jsx";
import { BK, CATS, Q, R4, bad, categoryName, nid, now, num, str, unitLabel, withLog } from "../lib/core.js";
import { itemDetails, itemFromMovement, primaryItem } from "../lib/inventory-items.js";
import { toast } from "../lib/toast.jsx";

export default function Transactions({ db, user, commit, ask }) {
  const [form, setForm] = useState({
    type: "in",
    itemCategory: "ALU",
    itemId: "",
    quantity: "",
    supplier: "",
  });
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState({ type: "", category: "", from: "", to: "", find: "" });

  const out = form.type === "out";
  const options = db.items
    .filter((i) => !i.archived)
    .sort((a, b) => a.name.localeCompare(b.name));
  const categoryOptions = options.filter((i) => {
    const category = categoryName(i.category);
    const matchesCategory = form.itemCategory === "ALU"
      ? category === "Aluminum"
      : form.itemCategory === "GLS"
        ? category === "Glass"
        : form.itemCategory === "ACC" && (category === "Accessories" || category === "Others");
    return matchesCategory && (!out || Number(i.quantity) > 0);
  });
  const selectedItemId = categoryOptions.some((i) => String(i.id) === String(form.itemId))
    ? String(form.itemId)
    : String(categoryOptions[0]?.id ?? "");
  const item = db.items.find((i) => String(i.id) === selectedItemId);
  const quantityUnit = form.itemCategory === "GLS" ? "pcs" : item ? unitLabel(item.unit) : "";
  const hint = item
    ? `Currently in stock: ${Q(item.quantity)} ${quantityUnit}.`
    : "";

  async function submit(e) {
    e.preventDefault();
    setMessage("");
    try {
      const it = db.items.find((i) => String(i.id) === selectedItemId);
      if (!it) bad("Please choose an item.");
      const qty = num(form.quantity, "Quantity", 0.0001);
      const supplier = out ? "" : str(form.supplier, "Supplier", 120, 0);
      if (it.archived) bad("This item is archived.");
      if (out && qty > it.quantity) bad(`Not enough stock. Only ${Q(it.quantity)} ${unitLabel(it.unit)} available.`);
      if (!(await ask(`Record ${out ? "stock OUT" : "stock IN"} of ${Q(qty)} ${unitLabel(it.unit)} for ${it.name}?`, "Save")))
        return;

      setSaving(true);
      const nextQty = R4(it.quantity + (out ? -qty : qty));
      const entry = {
        id: nid(db.tx), item_id: it.id, type: form.type, quantity: qty, unit: it.unit,
        unit_cost: it.cost_price, unit_price: it.selling_price,
        reason: out ? "Stock out" : "Stock in", supplier,
        project_ref: "", user: user.name, at: now(),
      };
      await commit(
        withLog(
          {
            ...db,
            items: db.items.map((i) => (i.id === it.id ? { ...i, quantity: nextQty } : i)),
            tx: [entry, ...db.tx],
          },
          user,
          out ? "STOCK_OUT" : "STOCK_IN",
          `${qty} ${unitLabel(it.unit)} ${it.code}`,
        ),
      );
      toast("Movement recorded.", "ok");
      setForm((f) => ({ ...f, quantity: "", supplier: "" }));
    } catch (er) {
      setMessage(er.message);
    } finally {
      setSaving(false);
    }
  }

  const q = filters.find.trim().toLowerCase();
  const rows = db.tx.filter((t) => {
    const it = itemFromMovement(t, db.items);
    return (
      (!filters.type || t.type === filters.type) &&
      (!filters.category || categoryName(it.category) === filters.category) &&
      (!filters.from || t.at.slice(0, 10) >= filters.from) &&
      (!filters.to || t.at.slice(0, 10) <= filters.to) &&
      (!q ||
        [it.name, it.code, categoryName(it.category), primaryItem(it), itemDetails(it), t.user, t.supplier]
          .join(" ")
          .toLowerCase()
          .includes(q))
    );
  });
  const hasFilters = Boolean(filters.type || filters.category || filters.from || filters.to || filters.find);

  return (
    <>
      <div className="card mb-4">
        <h2>Record a Stock Movement</h2>
        {message && (
          <div
            key={message}
            className="msg stock-movement-message"
            role="status"
            aria-live="polite"
            onAnimationEnd={() => setMessage("")}
          >
            {message}
          </div>
        )}
        <form className="stock-movement-form" onSubmit={submit}>
          <div className="fg">
            <label className="fl">
              Movement
              <select
                value={form.type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    type: e.target.value,
                    supplier: e.target.value === "out" ? "" : form.supplier,
                  })
                }
              >
                <option value="in">Stock In</option>
                <option value="out">Stock Out</option>
              </select>
            </label>
            <label className="fl">
              Category *
              <select
                value={form.itemCategory}
                onChange={(e) => setForm({ ...form, itemCategory: e.target.value, itemId: "" })}
              >
                <option value="ALU">Aluminum</option>
                <option value="GLS">Glass</option>
                <option value="ACC">Accessories</option>
              </select>
            </label>
            <label className="fl">
              Item Code *
              <select
                disabled={!form.itemCategory || (out && categoryOptions.length === 0)}
                value={selectedItemId}
                onChange={(e) => setForm({ ...form, itemId: e.target.value })}
              >
                {out && form.itemCategory && categoryOptions.length === 0 ? (
                  <option value="">No available stock</option>
                ) : (
                  categoryOptions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.code} — {i.name}
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className="fl stock-quantity-field">
              {`Quantity${quantityUnit ? " (" + quantityUnit + ")" : ""} *`}
              <input
                type="number"
                min="0"
                step="any"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              />
              {hint && <span className="mu stock-quantity-stock">{hint}</span>}
            </label>
            {!out && (
              <label className="fl">
                Supplier / Source
                <input
                  maxLength={120}
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                />
              </label>
            )}
          </div>
          <button className="btn stock-movement-submit" disabled={saving} aria-busy={saving}>
            Save Movement
            {saving && <LoadingSpinner />}
          </button>
        </form>
      </div>

      <h2>Stock Movement History</h2>
      <div className="bar movement-filter-bar">
        <label className="fl">
          Movement Type
          <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
            <option value="">All Movements</option>
            <option value="in">Stock In</option>
            <option value="out">Stock Out</option>
          </select>
        </label>
        <label className="fl">
          Category
          <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
            <option value="">All Categories</option>
            {CATS.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
        <label className="fl">
          From Date
          <input
            aria-label="Filter movements from date"
            type="date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </label>
        <label className="fl">
          To Date
          <input
            aria-label="Filter movements to date"
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </label>
        <div className="movement-search-group">
          <label className="fl g search-field">
            Search Movements
            <input
              placeholder="Item, Category, Supplier, Or Staff"
              value={filters.find}
              onChange={(e) => setFilters({ ...filters, find: e.target.value })}
            />
          </label>
          <button
            className="btn s"
            disabled={!hasFilters}
            onClick={() => setFilters({ type: "", category: "", from: "", to: "", find: "" })}
            type="button"
          >
            Clear Filters
          </button>
        </div>
      </div>
      <p className="mu">
        Showing {Math.min(rows.length, 1000)} Of {rows.length} Matching Movements
      </p>

      <Table
        className="movement-history-table"
        cols={[
          { label: "Date & Time" },
          { label: "Type", nowrap: true },
          { label: "Code", nowrap: true },
          { label: "Item" },
          { label: "Category" },
          { label: "Details" },
          { label: "Quantity", n: true },
          { label: "Unit" },
          { label: "Supplier" },
          { label: "Recorded By" },
        ]}
        rows={rows.slice(0, 1000).map((t) => {
          const it = itemFromMovement(t, db.items);
          return {
            key: t.id,
            cells: [
              t.at,
              <Badge k={BK[t.type]}>{t.type === "in" ? "Stock In" : "Stock Out"}</Badge>,
              it.code,
              primaryItem(it),
              categoryName(it.category) || "—",
              itemDetails(it),
              <b>{Q(t.quantity)}</b>,
              unitLabel(t.unit),
              t.supplier,
              t.user,
            ],
          };
        })}
        empty="No Stock Movements Match."
      />
    </>
  );
}
