import { useCallback, useEffect, useRef, useState } from "react";

export function Logo({ size = 30, alt = "", className = "" }) {
  return (
    <img
      className={`brand-logo ${className}`.trim()}
      src={`${import.meta.env.BASE_URL}nicks-logo.png`}
      width={size}
      height={size}
      alt={alt}
    />
  );
}

export function Badge({ k = "", children }) {
  return <span className={`bg ${k}`}>{children}</span>;
}

export function Stats({ items }) {
  return (
    <div className="cards">
      {items.map(([label, value, k], i) => (
        <div key={i} className={`sc ${k || ""}`}>
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </div>
  );
}

export function Table({ cols, rows, empty = "Nothing to show.", className }) {
  return (
    <div className="tw">
      <table className={className}>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th
                key={i}
                className={[c.n ? "n" : "", c.onSort ? "so" : "", c.nowrap ? "nw" : ""]
                  .filter(Boolean)
                  .join(" ") || undefined}
                onClick={c.onSort}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr
                key={r.key ?? i}
                className={r.cls || undefined}
                onClick={r.onClick}
                onKeyDown={r.onKeyDown}
                tabIndex={r.onClick ? 0 : undefined}
                aria-label={r.ariaLabel}
              >
                {r.cells.map((cell, j) => (
                  <td
                    key={j}
                    className={[cols[j]?.n ? "n" : "", cols[j]?.nowrap ? "nw" : ""]
                      .filter(Boolean)
                      .join(" ") || undefined}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={cols.length} className="empty">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Field({ f }) {
  const { l, n, t = "text", v, o = [], fieldKey, ...rest } = f;
  if (t === "select")
    return (
      <label className="fl">
        {l}
        <select key={fieldKey} name={n} defaultValue={v} {...rest}>
          {o.map((c) => {
            const [k, lb] = Array.isArray(c) ? c : [c, c];
            return (
              <option key={k} value={k}>
                {lb}
              </option>
            );
          })}
        </select>
      </label>
    );
  if (t === "textarea")
    return (
      <label className="fl col-span-full">
        {l}
        <textarea name={n} defaultValue={v} {...rest} />
      </label>
    );
  if (t === "checks")
    return (
      <fieldset>
        <legend className="mu">{l}</legend>
        {o.map(([k, lb]) => (
          <label key={k} className="ck">
            <input type="checkbox" name={n} value={k} defaultChecked={(v || []).includes(k)} /> {lb}
          </label>
        ))}
      </fieldset>
    );
  if (t === "check")
    return (
      <label className="ck">
        <input type="checkbox" name={n} defaultChecked={!!v} /> {l}
      </label>
    );
  return (
    <label className="fl">
      {l}
      <input name={n} type={t} defaultValue={v} {...rest} />
    </label>
  );
}

export function FormDialog({ title, info = null, fields, okLabel = "Save", onSubmit, onClose }) {
  const ref = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    for (const f of fields) {
      if (f.t === "checks")
        data[f.n] = [...form.querySelectorAll(`input[name="${f.n}"]:checked`)].map((c) => c.value);
      else if (f.t === "check") data[f.n] = form.elements[f.n].checked;
    }
    try {
      await onSubmit(data);
      onClose();
    } catch (er) {
      setError(er.message);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose}>
      <h2>{title}</h2>
      {info}
      {error && <div className="msg">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="fg">
          {fields.map((f) => (
            <Field key={f.fieldKey ?? f.n} f={f} />
          ))}
        </div>
        <div className="act">
          <button type="button" className="btn s" onClick={onClose}>
            Close
          </button>
          <button className="btn">{okLabel}</button>
        </div>
      </form>
    </dialog>
  );
}

function ConfirmDialog({ message, ok, danger, onDone }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={() => onDone(ref.current?.returnValue === "y")}>
      <form method="dialog">
        <p>{message}</p>
        <div className="act">
          <button className="btn s" value="n">
            Cancel
          </button>
          <button className={`btn ${danger ? "d" : ""}`} value="y">
            {ok}
          </button>
        </div>
      </form>
    </dialog>
  );
}

// Returns [dialogElement, ask]; ask(message, okLabel, danger) resolves to true/false.
export function useConfirm() {
  const [req, setReq] = useState(null);
  const ask = useCallback(
    (message, ok = "Confirm", danger = false) =>
      new Promise((resolve) => setReq({ message, ok, danger, resolve })),
    [],
  );
  const dialog = req ? (
    <ConfirmDialog
      message={req.message}
      ok={req.ok}
      danger={req.danger}
      onDone={(yes) => {
        req.resolve(yes);
        setReq(null);
      }}
    />
  ) : null;
  return [dialog, ask];
}
