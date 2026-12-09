export const CART_STORAGE_KEY = 'cinematch_cart';

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function idKey(id) {
  return String(id);
}

export function normalizeCartItem(item, fallbackQty = 1) {
  if (!item || item.id === null || item.id === undefined || item.id === '') return null;
  if (typeof item.name !== 'string' || !item.name.trim()) return null;
  const price = Number(item.price);
  const qty = Math.floor(Number(item.qty ?? fallbackQty));
  if (!Number.isFinite(price) || price < 0) return null;
  return {
    id: item.id,
    name: item.name.trim(),
    price: Math.round(price * 100) / 100,
    emoji: typeof item.emoji === 'string' ? item.emoji : '',
    note: typeof item.note === 'string' ? item.note : '',
    image: typeof item.image === 'string' ? item.image : '',
    qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
  };
}

export function loadCart(storage) {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(CART_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const merged = new Map();
    for (const raw of parsed) {
      const item = normalizeCartItem(raw);
      if (!item) continue;
      const key = idKey(item.id);
      const existing = merged.get(key);
      if (existing) {
        existing.qty += item.qty;
      } else {
        merged.set(key, item);
      }
    }
    return [...merged.values()];
  } catch {
    return [];
  }
}

export function saveCart(items, storage) {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(CART_STORAGE_KEY, JSON.stringify(Array.isArray(items) ? items : []));
    return true;
  } catch {
    return false;
  }
}

export function addCartItem(items, item, quantity = 1) {
  const list = Array.isArray(items) ? items : [];
  const addQty = Math.max(1, Math.floor(Number(quantity) || 1));
  const normalized = normalizeCartItem({ ...item, qty: addQty });
  if (!normalized) return { items: list, added: false, changed: false };

  const key = idKey(normalized.id);
  const index = list.findIndex((existing) => idKey(existing.id) === key);
  if (index === -1) {
    return { items: [...list, normalized], added: true, changed: true };
  }
  const updated = list.map((existing, i) =>
    i === index ? { ...existing, qty: existing.qty + normalized.qty } : existing
  );
  return { items: updated, added: true, changed: true };
}

export function updateCartQty(items, id, delta) {
  const list = Array.isArray(items) ? items : [];
  const key = idKey(id);
  const amount = Number(delta);
  if (!Number.isFinite(amount)) return list;
  return list
    .map((item) => {
      if (idKey(item.id) !== key) return item;
      const nextQty = Math.floor(Number(item.qty) + amount);
      return { ...item, qty: Math.max(0, nextQty) };
    })
    .filter((item) => item.qty > 0);
}

export function removeCartItem(items, id) {
  const list = Array.isArray(items) ? items : [];
  const key = idKey(id);
  return list.filter((item) => idKey(item.id) !== key);
}

export function clearCart() {
  return [];
}

export function cartTotal(items) {
  if (!Array.isArray(items)) return 0;
  const total = items.reduce((sum, item) => {
    const price = Number(item?.price);
    const qty = Number(item?.qty);
    if (!Number.isFinite(price) || !Number.isFinite(qty) || price < 0 || qty < 0) return sum;
    return sum + price * qty;
  }, 0);
  return Math.round(total * 100) / 100;
}

export function cartCount(items) {
  if (!Array.isArray(items)) return 0;
  return items.reduce((sum, item) => {
    const qty = Number(item?.qty);
    return Number.isFinite(qty) && qty > 0 ? sum + Math.floor(qty) : sum;
  }, 0);
}
