import { Badge, Stats } from "../lib/ui.jsx";
import { BK, P, Q, can, minStockLevel, sum, today, unitLabel } from "../lib/core.js";

export default function Dashboard({ db, user }) {
  const L = (perm) => can(user, perm);
  const itemOf = (id) => db.items.find((i) => i.id == id) || {};

  const active = db.items.filter((i) => !i.archived);
  const low = active
    .filter((i) => i.quantity <= minStockLevel(i))
    .sort((a, b) => a.quantity - minStockLevel(a) - (b.quantity - minStockLevel(b)));
  const unpaid = db.runs.filter(
    (r) => sum(db.pays.filter((p) => p.run_id === r.id), (p) => p.amount) < r.net_pay,
  ).length;
  const newInquiries = db.inq.filter((i) => i.status === "New").length;

  const cards = [];
  const notes = [];
  if (L("inventory")) {
    cards.push(["Inventory items", active.length], ["Low-stock items", low.length, low.length ? "w" : ""]);
    if (L("reports")) cards.push(["Inventory value (cost)", P(sum(active, (i) => i.quantity * i.cost_price))]);
    low
      .slice(0, 10)
      .forEach((i) =>
        notes.push([
          "w",
          `${i.name} (${i.code}) is ${i.quantity <= 0 ? "out of stock" : "low: " + Q(i.quantity) + " " + unitLabel(i.unit)}.`,
        ]),
      );
  }
  if (L("transactions"))
    cards.push(["Movements today", db.tx.filter((t) => t.at.slice(0, 10) === today()).length]);
  if (L("inquiries")) {
    cards.push(["New inquiries", newInquiries, newInquiries ? "i" : ""]);
    if (newInquiries)
      notes.push(["", `${newInquiries} new customer inquir${newInquiries > 1 ? "ies" : "y"} waiting for a reply.`]);
  }
  if (L("owner")) {
    cards.push(["Active employees", db.emps.filter((e) => e.status === "Active").length]);
    if (unpaid) notes.push(["", `${unpaid} payroll record${unpaid > 1 ? "s" : ""} still pending payment.`]);
  }

  const quick = [
    ["transactions", "+ Record stock in / out", "#/transactions"],
    ["inventory", "Manage inventory", "#/inventory"],
    ["inquiries", "View inquiries", "#/inquiries"],
    ["reports", "Reports", "#/reports"],
    ["owner", "Payroll", "#/payroll"],
  ].filter(([perm]) => L(perm));

  const lst = (items, emptyText) =>
    items.length ? <ul className="li">{items}</ul> : <div className="empty">{emptyText}</div>;

  return (
    <>
      <div className="quick">
        {quick.map(([, label, href], i) => (
          <a key={href} className={`btn ${i ? "s" : ""}`} href={href}>
            {label}
          </a>
        ))}
      </div>
      <Stats items={cards} />

      <div className="cols">
        <div className="card">
          <h2>Notifications</h2>
          {notes.length ? (
            notes.map(([k, text], i) => (
              <div key={i} className={`note ${k}`}>
                {text}
              </div>
            ))
          ) : (
            <div className="empty">You are all caught up.</div>
          )}
        </div>
        {L("inventory") && (
          <div className="card">
            <h2>Low-stock alerts</h2>
            {lst(
              low.slice(0, 10).map((i) => (
                <li key={i.id}>
                  <span>
                    {i.name} <span className="mu">{i.code}</span>
                  </span>
                  <Badge k={i.quantity <= 0 ? "d" : "w"}>
                    {`${Q(i.quantity)} / min ${Q(minStockLevel(i))} ${unitLabel(i.unit)}`}
                  </Badge>
                </li>
              )),
              "No low-stock items.",
            )}
          </div>
        )}
      </div>

      <div className="cols">
        {L("transactions") && (
          <div className="card">
            <h2>Recent stock movements</h2>
            {lst(
              db.tx.slice(0, 8).map((t) => (
                <li key={t.id}>
                  <span>
                    <Badge k={BK[t.type]}>{t.type === "in" ? "IN" : "OUT"}</Badge> {itemOf(t.item_id).name}
                    <br />
                    <span className="mu">
                      {t.at} · {t.user}
                    </span>
                  </span>
                  <b>
                    {Q(t.quantity)} {unitLabel(t.unit)}
                  </b>
                </li>
              )),
              "No stock movements yet.",
            )}
          </div>
        )}
        {L("owner") && (
          <div className="card">
            <h2>Recent activities</h2>
            {lst(
              db.act.slice(0, 10).map((a, i) => (
                <li key={i}>
                  <span>
                    <b>{a.action}</b> {a.detail}
                    <br />
                    <span className="mu">
                      {a.at} · {a.user}
                    </span>
                  </span>
                </li>
              )),
              "No activity yet.",
            )}
          </div>
        )}
      </div>
    </>
  );
}
