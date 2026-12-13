import { Order } from '../models/Order.js';

export async function generateUniqueOrderCode(session = null) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const code = `#${num}`;
    const existing = await Order.findOne({ orderCode: code })
      .select('_id')
      .session(session)
      .lean();
    if (!existing) return code;
  }
  return `#${Date.now().toString().slice(-5)}`;
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
