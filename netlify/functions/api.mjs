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

const J = (status, json) => ({ status, json });
async function rbJson(url, opt) {
  const res = await fetch(url, opt);
  if (!res.ok) throw new Error("rb " + res.status);
  return res.json();
}
async function roblox(path, body, token) {
  const me = await bank.handle("GET", "me", {}, token);
  if (me.status !== 200) return J(401, { error: "Session expirée. Reconnecte-toi." });
  try {
    if (path === "roblox/lookup") {
      const name = String(body.name || "").trim().slice(0, 40);
      if (!name) return J(400, { error: "Entre ton pseudo Roblox." });
      const r = await rbJson("https://users.roblox.com/v1/usernames/users", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ usernames: [name], excludeBannedUsers: true }),
      });
      const u = (r.data || [])[0];
      if (!u) return J(404, { error: "Aucun joueur Roblox trouvé avec ce pseudo." });
      return J(200, { id: String(u.id), name: u.name, displayName: u.displayName || u.name });
    }
    if (path === "roblox/check") {
      const id = String(body.id || ""), code = String(body.code || "");
      if (!/^\d{1,20}$/.test(id) || !code) return J(400, { error: "Données invalides." });
      const u = await rbJson("https://users.roblox.com/v1/users/" + id);
      if (String(u.description || "").indexOf(code) < 0)
        return J(400, { error: "Code introuvable dans ta description. Enregistre-la sur Roblox puis réessaie." });
      const t = await rbJson("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=" + id + "&size=150x150&format=Png&isCircular=false");
      const img = t.data && t.data[0] && t.data[0].imageUrl;
      if (!img) return J(502, { error: "Skin introuvable. Réessaie dans un instant." });
      return J(200, { id, name: u.name, display: u.displayName || u.name, avatar: img });
    }
  } catch (e) {
    return J(502, { error: "Impossible de joindre Roblox. Réessaie." });
  }
  return J(404, { error: "Introuvable." });
}

export default async (req) => {
  const path = new URL(req.url).pathname.replace(/^\/api\/?/, "");
  let body = {};
  if (req.method !== "GET") { try { body = await req.json(); } catch (e) {} }
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  let r;
  if (path.startsWith("roblox/")) r = await roblox(path, body, token);
  else r = await bank.handle(req.method, path, body, token);
  return new Response(JSON.stringify(r.json), {
    status: r.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};

export const config = { path: "/api/*" };
