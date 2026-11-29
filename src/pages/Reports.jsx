import { useState } from "react";
import { Badge, Stats, Table } from "../lib/ui.jsx";
import { BK, CATS, CO, P, Q, categoryName, exportCsv, minStockLevel, sum, unitLabel } from "../lib/core.js";

export default function Reports({ db }) {
  const [draft, setDraft] = useState({ rc: "", rt: "", rf: "", rto: "" });
  const [applied, setApplied] = useState({ rc: "", rt: "", rf: "", rto: "" });
  const setD = (k) => (e) => setDraft({ ...draft, [k]: e.target.value });

  const itemOf = (id) => db.items.find((i) => i.id == id) || {};
  const day = (t) => t.at.slice(0, 10);
  const f = applied;

  const T = db.tx.filter((t) => {
    const i = itemOf(t.item_id);
    return (!f.rc || categoryName(i.category) === f.rc) && (!f.rt || t.type === f.rt) && (!f.rf || day(t) >= f.rf) && (!f.rto || day(t) <= f.rto);
  });
  const items = db.items.filter((i) => !i.archived && (!f.rc || categoryName(i.category) === f.rc));
  const low = items.filter((i) => i.quantity <= minStockLevel(i)).sort((x, y) => x.quantity - y.quantity);
  const V = CATS.filter((k) => items.some((i) => categoryName(i.category) === k)).map((k) => {
    const l = items.filter((i) => categoryName(i.category) === k);
    return [k, l.length, sum(l, (i) => i.quantity), sum(l, (i) => i.quantity * i.cost_price), sum(l, (i) => i.quantity * i.selling_price)];
  });
  const tin = T.filter((t) => t.type === "in");
  const tout = T.filter((t) => t.type === "out");

  const days = [...new Set(T.map(day))].sort().slice(-30);
  const val = (d, y) => sum(T.filter((t) => day(t) === d && t.type === y), (t) => t.quantity);
  const max = Math.max(1, ...days.flatMap((d) => [val(d, "in"), val(d, "out")]));

  return (
    <>
      <div className="bar np">
        <label className="fl">
          Category
          <select value={draft.rc} onChange={setD("rc")}>
            <option value="">All</option>
            {CATS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="fl">
          Type
          <select value={draft.rt} onChange={setD("rt")}>
            <option value="">In &amp; out</option>
            <option value="in">Stock in</option>
            <option value="out">Stock out</option>
          </select>
        </label>
        <label className="fl">
          From
          <input type="date" value={draft.rf} onChange={setD("rf")} />
        </label>
        <label className="fl">
          To
          <input type="date" value={draft.rto} onChange={setD("rto")} />
        </label>
        <button className="btn" onClick={() => setApplied(draft)}>
          Apply
        </button>
        <button
          className="btn s"
          onClick={() =>
            exportCsv("transactions.csv", [
              ["Date", "Type", "Code", "Item", "Category", "Quantity", "Unit", "Unit cost", "Unit selling price", "Reason", "Supplier", "Project", "Staff"],
              ...T.map((t) => {
                const i = itemOf(t.item_id);
                return [t.at, t.type, i.code, i.name, categoryName(i.category), t.quantity, t.unit, t.unit_cost, t.unit_price, t.reason, t.supplier, t.project_ref, t.user];
              }),
            ])
          }
        >
          Export transactions CSV
        </button>
        <button
          className="btn s"
          onClick={() => exportCsv("inventory-valuation.csv", [["Category", "Items", "Quantity", "Cost value", "Selling value"], ...V])}
        >
          Export inventory CSV
        </button>
        <button className="btn s" onClick={() => window.print()}>
          Print
        </button>
      </div>

      <div className="po">
        <h2>{`${CO.name} — Inventory report (${new Date().toLocaleDateString()})`}</h2>
      </div>

      <Stats
        items={[
          ["Inventory value (cost)", P(sum(V, (v) => v[3]))],
          ["Inventory value (selling)", P(sum(V, (v) => v[4]))],
          ["Purchases / stock in (at cost)", P(sum(tin, (t) => t.quantity * t.unit_cost))],
          ["Stock out (at selling price)", P(sum(tout, (t) => t.quantity * t.unit_price))],
          ["Low-stock items", low.length, "w"],
        ]}
      />

      <div className="cols">
        <div className="card">
          <h2>Stock movement by day</h2>
          {days.length ? (
            <>
              <div className="bars">
                {days.map((d) => (
                  <div className="bc" key={d}>
                    <div className="bp">
                      <i
                        className="bg-[var(--ok)]"
                        style={{ height: `${(val(d, "in") / max) * 100}%` }}
                        title={`In: ${Q(val(d, "in"))}`}
                      />
                      <i
                        className="bg-[var(--wn)]"
                        style={{ height: `${(val(d, "out") / max) * 100}%` }}
                        title={`Out: ${Q(val(d, "out"))}`}
                      />
                    </div>
                    {d.slice(5)}
                  </div>
                ))}
              </div>
              <p className="mu">
                <span className="text-[var(--ok)]">■</span> Stock in &nbsp;
                <span className="text-[var(--wn)]">■</span> Stock out
              </p>
            </>
          ) : (
            <div className="empty">No movements in this range.</div>
          )}
        </div>
        <div className="card">
          <h2>Inventory valuation by category</h2>
          <Table
            cols={[{ label: "Category" }, { label: "Items", n: true }, { label: "Cost value", n: true }, { label: "Selling value", n: true }]}
            rows={V.map((v) => ({ cells: [v[0], v[1], P(v[3]), P(v[4])] }))}
            empty="No inventory yet."
          />
        </div>
      </div>

      <div className="card mb-4">
        <h2>Low-stock report</h2>
        <Table
          cols={[{ label: "Code" }, { label: "Item" }, { label: "Category" }, { label: "In stock", n: true }, { label: "Minimum", n: true }]}
          rows={low.map((i) => ({
            key: i.id,
            cells: [
              i.code,
              i.name,
              categoryName(i.category),
              <Badge k={i.quantity <= 0 ? "d" : "w"}>{`${Q(i.quantity)} ${unitLabel(i.unit)}`}</Badge>,
              Q(minStockLevel(i)),
            ],
          }))}
          empty="Nothing is low on stock."
        />
      </div>

      <h2>Transactions in range</h2>
      <Table
        cols={[
          { label: "Date" }, { label: "Type" }, { label: "Code" }, { label: "Item" },
          { label: "Qty", n: true }, { label: "Unit" }, { label: "Value", n: true },
          { label: "Reason" }, { label: "Project" }, { label: "Staff" },
        ]}
        rows={T.slice(0, 2000).map((t) => {
          const i = itemOf(t.item_id);
          return {
            key: t.id,
            cells: [
              t.at,
              <Badge k={BK[t.type]}>{t.type === "in" ? "In" : "Out"}</Badge>,
              i.code,
              i.name,
              Q(t.quantity),
              unitLabel(t.unit),
              P(t.quantity * (t.type === "in" ? t.unit_cost : t.unit_price)),
              t.reason,
              t.project_ref,
              t.user,
            ],
          };
        })}
        empty="No transactions in this range."
      />
    </>
  );
}
