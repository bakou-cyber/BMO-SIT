import { getStore } from "@netlify/blobs";
import { webcrypto } from "node:crypto";
import { createBank } from "./bank.mjs";

const blobs = getStore({ name: "ravolute", consistency: "strong" });
const store = {
  getJ: async (k) => (await blobs.get(k, { type: "json" })) ?? null,
  setJ: async (k, v) => { await blobs.setJSON(k, v); },
  del: async (k) => { await blobs.delete(k); },
  keys: async (p) => {
    const out = [];
    const { blobs: list } = await blobs.list({ prefix: p });
    for (const b of list) out.push(b.key);
    return out;
  },
};
const bank = createBank({ store, crypto: webcrypto });

export default async (req) => {
  const path = new URL(req.url).pathname.replace(/^\/api\/?/, "");
  let body = {};
  if (req.method !== "GET") { try { body = await req.json(); } catch (e) {} }
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  const r = await bank.handle(req.method, path, body, token);
  return new Response(JSON.stringify(r.json), {
    status: r.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};

export const config = { path: "/api/*" };
