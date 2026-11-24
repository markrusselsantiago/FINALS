import { useState } from "react";
import { Badge, Table } from "../lib/ui.jsx";
import { BK, Q, R4, bad, nid, now, num, str, withLog } from "../lib/core.js";
import { toast } from "../lib/toast.jsx";

export default function Transactions({ db, user, commit, ask }) {
  const [form, setForm] = useState({ type: "in", itemId: "", quantity: "", reason: "", supplier: "", project: "" });
  const [message, setMessage] = useState("");
  const [filters, setFilters] = useState({ type: "", from: "", to: "", find: "" });

  const out = form.type === "out";
  const item = db.items.find((i) => i.id == form.itemId);
  const hint = item
    ? `Currently in stock: ${Q(item.quantity)} ${item.unit}${out ? ". You cannot take out more than this." : "."}`
    : "";
  const options = db.items
    .filter((i) => !i.archived)
    .sort((a, b) => a.name.localeCompare(b.name));

  async function submit(e) {
    e.preventDefault();
    setMessage("");
    try {
      const it = db.items.find((i) => i.id == form.itemId);
      if (!it) bad("Please choose an item.");
      const qty = num(form.quantity, "Quantity", 0.0001);
      const reason = str(form.reason, "Reason / purpose");
      const supplier = out ? "" : str(form.supplier, "Supplier", 120, 0);
      const project = str(form.project, "Project reference", 120, 0);
      if (it.archived) bad("This item is archived.");
      if (out && qty > it.quantity) bad(`Not enough stock. Only ${Q(it.quantity)} ${it.unit} available.`);
      if (!(await ask(`Record ${out ? "stock OUT" : "stock IN"} of ${Q(qty)} ${it.unit} for ${it.name}?`, "Save")))
        return;

      const nextQty = R4(it.quantity + (out ? -qty : qty));
      const entry = {
        id: nid(db.tx), item_id: it.id, type: form.type, quantity: qty, unit: it.unit,
        unit_cost: it.cost_price, unit_price: it.selling_price, reason, supplier,
        project_ref: project, user: user.name, at: now(),
      };
      commit(
        withLog(
          {
            ...db,
            items: db.items.map((i) => (i.id === it.id ? { ...i, quantity: nextQty } : i)),
            tx: [entry, ...db.tx],
          },
          user,
          out ? "STOCK_OUT" : "STOCK_IN",
          `${qty} ${it.unit} ${it.code} - ${reason}`,
        ),
      );
      toast("Movement recorded.", "ok");
      setForm((f) => ({ ...f, quantity: "", reason: "", supplier: "", project: "" }));
    } catch (er) {
      setMessage(er.message);
    }
  }

  const q = filters.find.trim().toLowerCase();
  const rows = db.tx.filter((t) => {
    const it = db.items.find((i) => i.id == t.item_id) || {};
    return (
      (!filters.type || t.type === filters.type) &&
      (!filters.from || t.at.slice(0, 10) >= filters.from) &&
      (!filters.to || t.at.slice(0, 10) <= filters.to) &&
      (!q ||
        [it.name, it.code, t.reason, t.project_ref, t.user, t.supplier].join(" ").toLowerCase().includes(q))
    );
  });

  return (
    <>
      <div className="card mb-4">
        <h2>Record a stock movement</h2>
        {message && <div className="msg">{message}</div>}
        <form onSubmit={submit}>
          <div className="fg">
            <label className="fl">
              Movement
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="in">Stock In (received)</option>
                <option value="out">Stock Out (used / released)</option>
              </select>
            </label>
            <label className="fl">
              Item *
              <select value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })}>
                <option value="">Choose an item…</option>
                {options.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.code} — {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="fl">
              {`Quantity${item ? " (" + item.unit + ")" : ""} *`}
              <input
                type="number"
                min="0"
                step="any"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              />
            </label>
            <label className="fl">
              Reason / purpose *
              <input
                maxLength={200}
                placeholder="e.g. Delivery from supplier, Used for project"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </label>
            {!out && (
              <label className="fl">
                Supplier / source
                <input
                  maxLength={120}
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                />
              </label>
            )}
            <label className="fl">
              Project reference
              <input
                maxLength={120}
                placeholder="Optional"
                value={form.project}
                onChange={(e) => setForm({ ...form, project: e.target.value })}
              />
            </label>
          </div>
          <p className="mu">{hint}</p>
          <button className="btn">Save movement</button>
        </form>
      </div>

      <div className="bar">
        <label className="fl">
          Type
          <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
            <option value="">All</option>
            <option value="in">Stock in</option>
            <option value="out">Stock out</option>
          </select>
        </label>
        <label className="fl">
          From
          <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        </label>
        <label className="fl">
          To
          <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </label>
        <label className="fl g">
          Find in list
          <input
            placeholder="Item, reason, project, staff"
            value={filters.find}
            onChange={(e) => setFilters({ ...filters, find: e.target.value })}
          />
        </label>
      </div>

      <Table
        cols={[
          { label: "Date & time" },
          { label: "Type" },
          { label: "Item" },
          { label: "Quantity", n: true },
          { label: "Unit" },
          { label: "Reason" },
          { label: "Supplier" },
          { label: "Project" },
          { label: "Staff" },
        ]}
        rows={rows.slice(0, 1000).map((t) => {
          const it = db.items.find((i) => i.id == t.item_id) || {};
          return {
            key: t.id,
            cells: [
              t.at,
              <Badge k={BK[t.type]}>{t.type === "in" ? "Stock in" : "Stock out"}</Badge>,
              `${it.code} — ${it.name}`,
              <b>{Q(t.quantity)}</b>,
              t.unit,
              t.reason,
              t.supplier,
              t.project_ref,
              t.user,
            ],
          };
        })}
        empty="No stock movements match. Record one above."
      />
    </>
  );
}
