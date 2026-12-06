import { useEffect, useState } from "react";

let items = [];
let nextId = 1;
const subscribers = new Set();
const emit = () => subscribers.forEach((fn) => fn(items));

export function toast(message, type = "info") {
  const id = nextId++;
  items = [...items, { id, message, type }];
  emit();
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, 4000);
}

export function Toaster() {
  const [list, setList] = useState(items);
  useEffect(() => {
    subscribers.add(setList);
    return () => subscribers.delete(setList);
  }, []);
  if (!list.length) return null;
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
