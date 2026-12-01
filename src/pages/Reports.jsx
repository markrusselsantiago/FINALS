import { useState } from "react";
import { Badge, Stats, Table } from "../lib/ui.jsx";
import { BK, CATS, CO, P, PWhole, Q, categoryName, exportCsv, minStockLevel, sum, unitLabel } from "../lib/core.js";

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
  const reportRange =
    f.rf && f.rto ? `${f.rf} — ${f.rto}` :
      f.rf ? `From ${f.rf}` :
        f.rto ? `Through ${f.rto}` : "All available activity";

  return (
    <div className="reports-page">
      <header className="page-intro reports-intro">
        <div>
          <p className="page-eyebrow">Analytics</p>
          <h2>Inventory &amp; movement reports</h2>
          <p>Track inventory value, stock activity, and items that need replenishment.</p>
        </div>
        <div className="report-period-note">
          <span>Showing</span>
          <strong>{reportRange}</strong>
        </div>
      </header>

      <section className="reports-toolbar card np">
        <div className="reports-filter-group">
          <div className="filter-heading">
            <div>
              <p className="panel-kicker">Report filters</p>
              <h2>Refine your view</h2>
            </div>
          </div>
          <div className="report-filters">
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
            <button className="btn report-apply" onClick={() => setApplied(draft)}>
              Apply filters
            </button>
          </div>
        </div>
        <div className="report-actions">
          <span className="panel-kicker">Export &amp; share</span>
          <div className="report-action-buttons">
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
              Export transactions
            </button>
            <button
              className="btn s"
              onClick={() => exportCsv("inventory-valuation.csv", [["Category", "Items", "Quantity", "Cost value", "Selling value"], ...V])}
            >
              Export inventory
            </button>
            <button className="btn s" onClick={() => window.print()}>
              Print report
            </button>
          </div>
        </div>
      </section>

      <div className="po">
        <h2>{`${CO.name} — Inventory report (${new Date().toLocaleDateString()})`}</h2>
      </div>

      <div className="report-stats">
        <Stats
          items={[
            ["Inventory value", PWhole(sum(V, (v) => v[3]))],
            ["Inventory value", PWhole(sum(V, (v) => v[4]))],
            ["Purchases / stock in", PWhole(sum(tin, (t) => t.quantity * t.unit_cost))],
            ["Stock out", PWhole(sum(tout, (t) => t.quantity * t.unit_price))],
            ["Low-stock items", low.length, "w"],
          ]}
        />
      </div>

      <div className="cols reports-grid">
        <section className="card report-panel">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">Filtered stock activity</p>
              <h2>Stock movement by day</h2>
            </div>
            <span className="chart-legend">
              <span><i className="legend-dot stock-in" /> Stock in</span>
              <span><i className="legend-dot stock-out" /> Stock out</span>
            </span>
          </div>
          {days.length ? (
            <div className="bars">
              {days.map((d) => (
                <div className="bc" key={d}>
                  <div className="bp">
                    <i
                      className="stock-in"
                      style={{ height: `${(val(d, "in") / max) * 100}%` }}
                      title={`In: ${Q(val(d, "in"))}`}
                    />
                    <i
                      className="stock-out"
                      style={{ height: `${(val(d, "out") / max) * 100}%` }}
                      title={`Out: ${Q(val(d, "out"))}`}
                    />
                  </div>
                  {d.slice(5)}
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">No movements in this range.</div>
          )}
        </section>
        <section className="card report-panel">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">Current inventory</p>
              <h2>Valuation by category</h2>
            </div>
          </div>
          <Table
            cols={[{ label: "Category" }, { label: "Items", n: true }, { label: "Cost value", n: true }, { label: "Selling value", n: true }]}
            rows={V.map((v) => ({ cells: [v[0], v[1], P(v[3]), P(v[4])] }))}
            empty="No inventory yet."
          />
        </section>
      </div>

      <section className="card report-panel mb-4">
        <div className="panel-heading">
          <div>
            <p className="panel-kicker">Replenishment</p>
            <h2>Low-stock report</h2>
          </div>
          <span className="panel-count">{low.length}</span>
        </div>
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
      </section>

      <section className="card report-panel">
        <div className="panel-heading">
          <div>
            <p className="panel-kicker">Filtered activity</p>
            <h2>Transactions in range</h2>
          </div>
          <span className="panel-count">{T.length.toLocaleString()} records</span>
        </div>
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
      </section>
    </div>
  );
}
