import { Badge, Stats, Table } from "../lib/ui.jsx";
import { BK, CATS, PCompact, PWhole, Q, can, categoryName, minStockLevel, sum, today, unitLabel } from "../lib/core.js";
import { itemDetails, itemFromMovement, primaryItem } from "../lib/inventory-items.js";

export default function Dashboard({ db, user }) {
  const canView = (permission) => can(user, permission);
  const items = db.items || [];
  const movements = db.tx || [];
  const employees = db.emps || [];
  const payrollRuns = db.runs || [];
  const payments = db.pays || [];
  const inquiries = db.inq || [];
  const activities = db.act || [];
  const itemOf = (movement) => itemFromMovement(movement, items);

  const activeItems = items.filter((item) => !item.archived);
  const outOfStock = activeItems.filter((item) => item.quantity <= 0);
  const lowStock = activeItems
    .filter((item) => item.quantity > 0 && item.quantity <= minStockLevel(item))
    .sort((a, b) => a.quantity - b.quantity);
  const stockAlerts = [...outOfStock, ...lowStock];
  const inventoryValue = sum(activeItems, (item) => item.quantity * item.cost_price);
  const movementsToday = movements.filter((movement) => movement.at?.slice(0, 10) === today()).length;
  const newInquiries = inquiries.filter((inquiry) => inquiry.status === "New").length;
  const pendingPayroll = payrollRuns.filter(
    (run) => sum(payments.filter((payment) => payment.run_id === run.id), (payment) => payment.amount) < run.net_pay,
  ).length;

  const cards = [];
  const notices = [];
  if (canView("inventory")) {
    cards.push(["Inventory items", activeItems.length]);
    cards.push(["Out of stock", outOfStock.length, outOfStock.length ? "d" : ""]);
    cards.push(["Low stock", lowStock.length, lowStock.length ? "w" : ""]);
    if (canView("reports")) cards.push(["Inventory value", PWhole(inventoryValue)]);
  }
  if (canView("transactions")) cards.push(["Movements today", movementsToday, movementsToday ? "i" : ""]);
  if (canView("inquiries")) {
    cards.push(["New inquiries", newInquiries, newInquiries ? "i" : ""]);
    if (newInquiries) {
      notices.push([
        "i",
        `${newInquiries} new customer inquir${newInquiries === 1 ? "y" : "ies"} waiting for a reply.`,
      ]);
    }
  }
  if (canView("owner")) {
    cards.push(["Active employees", employees.filter((employee) => employee.status === "Active").length]);
    cards.push(["Pending payroll", pendingPayroll, pendingPayroll ? "w" : ""]);
    if (pendingPayroll) {
      notices.push([
        "w",
        `${pendingPayroll} payroll record${pendingPayroll === 1 ? "" : "s"} still pending payment.`,
      ]);
    }
  }

  const statColumns =
    cards.length <= 4 ? Math.max(1, cards.length) : Math.min(4, Math.ceil(cards.length / 2));

  const quickActions = [
    ["transactions", "+ Record stock in / out", "#/transactions"],
    ["inventory", "Manage inventory", "#/inventory"],
    ["inquiries", "View inquiries", "#/inquiries"],
    ["reports", "Reports", "#/reports"],
    ["owner", "Payroll", "#/payroll"],
  ].filter(([permission]) => canView(permission));

  const categoryRows = CATS.map((category) => {
    const categoryItems = activeItems.filter((item) => categoryName(item.category) === category);
    return {
      key: category,
      cells: [
        category,
        categoryItems.length,
        categoryItems.filter((item) => item.quantity <= 0).length,
        categoryItems.filter((item) => item.quantity > 0 && item.quantity <= minStockLevel(item)).length,
        PCompact(sum(categoryItems, (item) => item.quantity * item.cost_price)),
      ],
    };
  });

  const recentMovements = [...movements]
    .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")))
    .slice(0, 8);

  return (
    <div className="dashboard-page">
      <div className="quick dashboard-quick-actions">
        {quickActions.map(([, label, href], index) => (
          <a key={href} className={`btn ${index ? "s" : ""} dashboard-action`} href={href}>
            {label}
          </a>
        ))}
      </div>

      <div className="dashboard-stats" style={{ "--dashboard-stat-columns": statColumns }}>
        <Stats items={cards} />
      </div>

      {(canView("inventory") || notices.length > 0) && (
        <div className="cols dashboard-summary dashboard-grid">
          {canView("inventory") && (
            <section className="card dashboard-panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">Inventory</p>
                  <h2>Stock by category</h2>
                </div>
              </div>
              <Table
                cols={[
                  { label: "Category" },
                  { label: "Items", n: true },
                  { label: "Out of stock", n: true },
                  { label: "Low stock", n: true },
                  { label: "Value at cost", n: true },
                ]}
                rows={categoryRows}
                empty="No inventory items."
              />
            </section>
          )}
          {notices.length > 0 && (
            <section className="card dashboard-panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">Needs attention</p>
                  <h2>Notifications</h2>
                </div>
                <span className="panel-count">{notices.length}</span>
              </div>
              {notices.map(([kind, text], index) => (
                <div key={index} className={`note ${kind}`}>
                  {text}
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {canView("inventory") && (
        <section className="card dashboard-panel mb-4">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">Inventory health</p>
              <h2>Stock alerts</h2>
            </div>
            <span className="panel-count">{stockAlerts.length}</span>
          </div>
          <Table
            cols={[
              { label: "Code", nowrap: true },
              { label: "Item" },
              { label: "Category" },
              { label: "Details" },
              { label: "In stock", n: true },
              { label: "Status" },
            ]}
            rows={stockAlerts.slice(0, 8).map((item) => {
              const isOut = item.quantity <= 0;
              return {
                key: item.id,
                cells: [
                  item.code,
                  primaryItem(item),
                  categoryName(item.category),
                  itemDetails(item),
                  <b>{Q(item.quantity)} {unitLabel(item.unit)}</b>,
                  <Badge k={isOut ? "d" : "w"}>{isOut ? "Out of stock" : "Low stock"}</Badge>,
                ],
              };
            })}
            empty="No low-stock or out-of-stock items."
          />
        </section>
      )}

      {canView("transactions") && (
        <section className="card dashboard-panel mb-4">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">Latest activity</p>
              <h2>Recent stock movements</h2>
            </div>
            <a className="btn s sm" href="#/transactions">View history</a>
          </div>
          <Table
            className="movement-history-table"
            cols={[
              { label: "Date & Time" },
              { label: "Type" },
              { label: "Code" },
              { label: "Item" },
              { label: "Category" },
              { label: "Details" },
              { label: "Quantity", n: true },
              { label: "Unit" },
              { label: "Supplier" },
              { label: "Recorded By" },
            ]}
            rows={recentMovements.map((movement) => {
              const item = itemOf(movement);
              return {
                key: movement.id,
                cells: [
                  movement.at,
                  <Badge k={BK[movement.type]}>{movement.type === "in" ? "Stock In" : "Stock Out"}</Badge>,
                  item.code,
                  primaryItem(item),
                  categoryName(item.category) || "—",
                  itemDetails(item),
                  <b>{Q(movement.quantity)}</b>,
                  unitLabel(movement.unit),
                  movement.supplier,
                  movement.user,
                ],
              };
            })}
            empty="No stock movements yet."
          />
        </section>
      )}

      {canView("owner") && (
        <section className="card dashboard-panel">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">Audit trail</p>
              <h2>Recent activities</h2>
            </div>
            <a className="btn s sm" href="#/activity-log">View activity log</a>
          </div>
          {activities.length ? (
            <ul className="li">
              {activities.slice(0, 8).map((activity, index) => (
                <li key={`${activity.at}-${index}`}>
                  <span>
                    <b>{activity.action}</b>
                    <br />
                    <span className="mu">{activity.at} · {activity.user}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">No activity yet.</div>
          )}
        </section>
      )}
    </div>
  );
}
