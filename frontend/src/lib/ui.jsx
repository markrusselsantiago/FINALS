import { useCallback, useState } from "react";
import { Badge as ShadcnBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table as ShadcnTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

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

export function LoadingSpinner() {
  return <span className="loading-spinner" aria-hidden="true" />;
}

export function BusyButton({ children, onClick, type = "button", ...props }) {
  const [busy, setBusy] = useState(false);

  async function handleClick(event) {
    if (busy || props.disabled) return;
    const result = onClick?.(event);
    if (!result || typeof result.then !== "function") return;

    setBusy(true);
    try {
      await result;
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      {...props}
      type={type}
      disabled={busy || props.disabled}
      aria-busy={busy || undefined}
      onClick={handleClick}
    >
      {children}
      {busy && <LoadingSpinner />}
    </button>
  );
}

export function Badge({ k = "", children }) {
  return <ShadcnBadge className={`bg ${k}`}>{children}</ShadcnBadge>;
}

export function Stats({ items }) {
  return (
    <div className="cards">
      {items.map(([label, value, k], i) => (
        <Card key={i} className={`sc ${k || ""}`}>
          <CardContent className="p-4">
            <span>{label}</span>
            <b>{value}</b>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function Table({ cols, rows, empty = "Nothing to show.", className }) {
  return (
    <div className="tw">
      <ShadcnTable className={className}>
        <TableHeader>
          <TableRow>
            {cols.map((c, i) => (
              <TableHead
                key={i}
                className={[c.n ? "n" : "", c.onSort ? "so" : "", c.nowrap ? "nw" : ""]
                  .filter(Boolean)
                  .join(" ") || undefined}
                onClick={c.onSort}
              >
                {c.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length ? (
            rows.map((r, i) => (
              <TableRow
                key={r.key ?? i}
                className={r.cls || undefined}
                onClick={r.onClick}
                onKeyDown={r.onKeyDown}
                tabIndex={r.onClick ? 0 : undefined}
                aria-label={r.ariaLabel}
              >
                {r.cells.map((cell, j) => (
                  <TableCell
                    key={j}
                    className={[cols[j]?.n ? "n" : "", cols[j]?.nowrap ? "nw" : ""]
                      .filter(Boolean)
                      .join(" ") || undefined}
                  >
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={cols.length} className="empty">
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </ShadcnTable>
    </div>
  );
}

function Field({ f }) {
  const { l, n, t = "text", v, o = [], fieldKey, ...rest } = f;
  const [checked, setChecked] = useState(
    t === "checks" ? (Array.isArray(v) ? v : []) : Boolean(v),
  );

  if (t === "select")
    return (
      <label className="fl grid gap-1.5 text-sm font-medium">
        {l}
        <select
          key={fieldKey}
          name={n}
          defaultValue={v}
          {...rest}
          className="min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
        >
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
      <label className="fl col-span-full grid gap-1.5 text-sm font-medium">
        {l}
        <Textarea name={n} defaultValue={v} {...rest} />
      </label>
    );
  if (t === "checks")
    return (
      <fieldset className="col-span-full rounded-md border border-border p-3">
        <legend className="px-1 text-sm font-medium text-muted-foreground">{l}</legend>
        {o.map(([k, lb]) => (
          <div key={k} className="ck mb-2 flex items-center">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                aria-label={lb}
                checked={checked.includes(k)}
                onCheckedChange={(next) => {
                  const values = new Set(checked);
                  if (next) values.add(k);
                  else values.delete(k);
                  setChecked([...values]);
                }}
              />
              {lb}
            </label>
            <input
              type="checkbox"
              name={n}
              value={k}
              checked={Array.isArray(checked) && checked.includes(k)}
              readOnly
              hidden
            />
          </div>
        ))}
      </fieldset>
    );
  if (t === "check")
    return (
      <label className="ck flex items-center gap-2 text-sm font-medium">
        <Checkbox aria-label={l} checked={checked} onCheckedChange={setChecked} />
        {l}
        <input type="checkbox" name={n} checked={checked} readOnly hidden />
      </label>
    );
  return (
    <label className="fl grid gap-1.5 text-sm font-medium">
      {l}
      <Input name={n} type={t} defaultValue={v} {...rest} />
    </label>
  );
}

export function FormDialog({ title, info = null, fields, okLabel = "Save", onSubmit, onClose }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    for (const f of fields) {
      if (f.t === "checks")
        data[f.n] = [...form.querySelectorAll(`input[name="${f.n}"]:checked`)].map((c) => c.value);
      else if (f.t === "check") data[f.n] = form.elements[f.n].checked;
    }
    setBusy(true);
    try {
      await onSubmit(data);
      onClose();
    } catch (er) {
      setError(er.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="form-dialog w-[calc(100%-2rem)] max-h-[90vh] max-w-[560px] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {info}
        {error && <div className="msg rounded-md bg-red-50 p-2 text-sm text-red-700" role="alert">{error}</div>}
        <form onSubmit={handleSubmit} aria-busy={busy}>
          <div className="fg grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <Field key={f.fieldKey ?? f.n} f={f} />
            ))}
          </div>
          <DialogFooter className="act mt-4 flex-row justify-end border-0 bg-transparent p-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Close
            </Button>
            <Button type="submit" disabled={busy} aria-busy={busy}>
              {okLabel}
              {busy && <LoadingSpinner />}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDialog({ message, ok, danger, onDone }) {
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) onDone(false); }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Confirm action</AlertDialogTitle>
          <AlertDialogDescription>{message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row justify-end border-0 bg-transparent p-0">
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={danger ? "destructive" : "default"}
            onClick={() => onDone(true)}
          >
            {ok}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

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
