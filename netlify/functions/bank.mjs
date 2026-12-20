// Logique de la banque (copie exacte de celle de index.html)
function sha256js(str){var K=[],H=[],i,j,w=[],b=new TextEncoder().encode(str),l=b.length;var isP={};for(var c=2,n=0;n<64;c++){if(!isP[c]){for(i=c*c;i<312;i+=c)isP[i]=1;if(n<8)H[n]=(Math.pow(c,.5)*4294967296)|0;K[n++]=(Math.pow(c,1/3)*4294967296)|0}}
var m=new Uint8Array(((l+9+63)>>6)<<6);m.set(b);m[l]=128;var bl=l*8;m[m.length-4]=bl>>>24;m[m.length-3]=bl>>>16;m[m.length-2]=bl>>>8;m[m.length-1]=bl;
for(var o=0;o<m.length;o+=64){for(i=0;i<16;i++)w[i]=(m[o+i*4]<<24)|(m[o+i*4+1]<<16)|(m[o+i*4+2]<<8)|m[o+i*4+3];
for(i=16;i<64;i++){var a=w[i-15],d=w[i-2];w[i]=(w[i-16]+(((a>>>7)|(a<<25))^((a>>>18)|(a<<14))^(a>>>3))+w[i-7]+(((d>>>17)|(d<<15))^((d>>>19)|(d<<13))^(d>>>10)))|0}
var h=H.slice(0);for(i=0;i<64;i++){var e=h[4],t1=(h[7]+(((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7)))+((e&h[5])^(~e&h[6]))+K[i]+w[i])|0;var q=h[0],t2=((((q>>>2)|(q<<30))^((q>>>13)|(q<<19))^((q>>>22)|(q<<10)))+((q&h[1])^(q&h[2])^(h[1]&h[2])))|0;h=[(t1+t2)|0,h[0],h[1],h[2],(h[3]+t1)|0,h[4],h[5],h[6]]}
for(i=0;i<8;i++)H[i]=(H[i]+h[i])|0}
return H.map(function(x){return("00000000"+(x>>>0).toString(16)).slice(-8)}).join("")}
function createBank(env){
  const store = env.store, cr = env.crypto, now = env.now || (() => Date.now());
  const enc = new TextEncoder();
  const DAY = 86400000;
  const DEFAULTS = {start:100, savRate:0.01, loanRate:0.05, maxLoan:10000};
  const MONTHS = [3, 6, 9, 12];

  const hex = buf => Array.from(new Uint8Array(buf)).map(x => ("0" + x.toString(16)).slice(-2)).join("");
  const rand = n => { const a = new Uint8Array(n); if(cr && cr.getRandomValues) cr.getRandomValues(a); else for(let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); return hex(a) };
  async function hashPw(salt, pw){
    if(!cr || !cr.subtle){ var x = pw; for(var i = 0; i < 2000; i++) x = sha256js(salt + x); return x }
    const key = await cr.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
    const bits = await cr.subtle.deriveBits({name:"PBKDF2", salt:enc.encode(salt), iterations:100000, hash:"SHA-256"}, key, 256);
    return hex(bits);
  }
  const err = (status, message) => ({status, json:{error:message}});
  const ok = json => ({status:200, json});
  const keyOf = pseudo => String(pseudo || "").trim().replace(/\s+/g, " ").toLowerCase();
  const uKey = k => "u:" + encodeURIComponent(k);
  const num = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : NaN };
  const cfgGet = async () => Object.assign({}, DEFAULTS, await store.getJ("cfg"));

  function loanCalc(a, m, rate){
    const pay = Math.ceil(a * (1 + rate * m / 12) / m);
    const total = pay * m;
    return {pay, total, interest: total - a};
  }
  function addOp(u, label, amount){
    u.ops.push({t:now(), l:label, a:amount});
    if(u.ops.length > 100) u.ops = u.ops.slice(-100);
  }
  /* Intérêts de l'épargne : un pourcentage par jour réel écoulé */
  function accrue(u, cfg){
    if(!u.sav) return;
    const t = now();
    if(!u.savT){ u.savT = t; return }
    const elapsed = Math.floor((t - u.savT) / DAY);
    if(elapsed < 1) return;
    const days = Math.min(elapsed, 365);
    let gain = 0;
    for(let i = 0; i < days; i++){ const g = Math.round(u.sav * cfg.savRate); u.sav += g; gain += g }
    u.savT = elapsed > 365 ? t : u.savT + days * DAY;
    if(gain > 0) addOp(u, "Intérêts de l'épargne (" + days + (days > 1 ? " jours)" : " jour)"), gain);
  }
  const meOf = u => ({pseudo:u.pseudo, role:u.role, acct:u.acct, bal:u.bal, sav:u.sav || 0,
    loan:u.loan || null, card:u.card || null, rb:u.rb || null, dc:u.dc || null, ops:u.ops.slice().reverse()});

  async function newSession(k, u){
    const token = rand(32);
    await store.setJ("s:" + token, {k, sv:u.sv || 0, exp:now() + 30 * DAY});
    return token;
  }
  async function userFor(token){
    if(!token) return null;
    const s = await store.getJ("s:" + token);
    if(!s || s.exp < now()) return null;
    const u = await store.getJ(uKey(s.k));
    if(!u || (u.sv || 0) !== s.sv) return null;
    return {k:s.k, u};
  }

  async function register(b){
    const pseudo = String(b.pseudo || "").trim().replace(/\s+/g, " ");
    const k = keyOf(pseudo), pw = String(b.password || "");
    if(!/^[\p{L}\p{N} ._-]{3,24}$/u.test(pseudo)) return err(400, "Le pseudo doit faire 3 à 24 caractères (lettres, chiffres, espace, point ou tiret).");
    if(pw.length < 4 || pw.length > 100) return err(400, "Le mot de passe doit faire 4 caractères minimum.");
    if(await store.getJ(uKey(k))) return err(409, "Ce pseudo est déjà pris.");
    const cfg = await cfgGet();
    const first = (await store.keys("u:")).length === 0;
    let acct;
    do{ acct = "FA-" + (100000 + Math.floor(Math.random() * 900000)) }while(await store.getJ("a:" + acct));
    const salt = rand(16);
    const u = {pseudo, role:first ? "admin" : "client", acct, salt, hash:await hashPw(salt, pw), sv:0,
      bal:cfg.start, sav:0, loan:null, card:null, ops:[], created:now()};
    if(cfg.start > 0) addOp(u, "Cadeau de bienvenue", cfg.start);
    await store.setJ(uKey(k), u);
    await store.setJ("a:" + acct, k);
    return ok({token:await newSession(k, u), me:meOf(u)});
  }

  async function login(b){
    const k = keyOf(b.pseudo), pw = String(b.password || "");
    const bad = err(401, "Pseudo ou mot de passe incorrect.");
    const u = k ? await store.getJ(uKey(k)) : null;
    if(!u) return bad;
    if(u.lockUntil && u.lockUntil > now()) return err(429, "Trop d'essais. Réessaie dans une minute.");
    if(await hashPw(u.salt, pw) !== u.hash){
      u.fails = (u.fails || 0) + 1;
      if(u.fails >= 5){ u.lockUntil = now() + 60000; u.fails = 0 }
      await store.setJ(uKey(k), u);
      return bad;
    }
    u.fails = 0; u.lockUntil = 0;
    accrue(u, await cfgGet());
    await store.setJ(uKey(k), u);
    return ok({token:await newSession(k, u), me:meOf(u)});
  }

  async function admin(s, route, body){
    if(s.u.role !== "admin") return err(403, "Réservé aux administrateurs.");
    if(route === "GET admin/users"){
      const list = [];
      for(const key of await store.keys("u:")){
        const u = await store.getJ(key);
        if(u) list.push({pseudo:u.pseudo, role:u.role, acct:u.acct, bal:u.bal, sav:u.sav || 0, loan:!!u.loan, rb:u.rb || null, dc:u.dc || null});
      }
      list.sort((a, b) => a.pseudo.localeCompare(b.pseudo));
      return ok({users:list});
    }
    if(route === "POST admin/config"){
      const start = num(body.start), maxLoan = num(body.maxLoan);
      const savPct = Number(body.savRate), loanPct = Number(body.loanRate);
      if(!(start >= 0 && start <= 1000000)) return err(400, "Le solde de départ doit être entre 0 et 1 000 000.");
      if(!(maxLoan >= 100 && maxLoan <= 10000000)) return err(400, "Le prêt maximum doit être entre 100 et 10 000 000.");
      if(!(savPct >= 0 && savPct <= 50)) return err(400, "Le taux de l'épargne doit être entre 0 et 50 % par jour.");
      if(!(loanPct >= 0 && loanPct <= 100)) return err(400, "Le taux des prêts doit être entre 0 et 100 % par an.");
      const next = {start, maxLoan, savRate:savPct / 100, loanRate:loanPct / 100};
      await store.setJ("cfg", next);
      return ok(next);
    }
    if(route === "POST admin/create"){
      const pseudo = String(body.pseudo || "").trim().replace(/\s+/g, " ");
      const ck = keyOf(pseudo), pw = String(body.password || "");
      if(!/^[\p{L}\p{N} ._-]{3,24}$/u.test(pseudo)) return err(400, "Le pseudo doit faire 3 à 24 caractères (lettres, chiffres, espace, point ou tiret).");
      if(pw.length < 4 || pw.length > 100) return err(400, "Le mot de passe doit faire 4 caractères minimum.");
      if(await store.getJ(uKey(ck))) return err(409, "Ce pseudo est déjà pris.");
      const cfg = await cfgGet();
      let acct;
      do{ acct = "FA-" + (100000 + Math.floor(Math.random() * 900000)) }while(await store.getJ("a:" + acct));
      const salt = rand(16);
      const nu = {pseudo, role:"client", acct, salt, hash:await hashPw(salt, pw), sv:0,
        bal:cfg.start, sav:0, loan:null, card:null, ops:[], created:now()};
      if(cfg.start > 0) addOp(nu, "Cadeau de bienvenue", cfg.start);
      await store.setJ(uKey(ck), nu);
      await store.setJ("a:" + acct, ck);
      return ok({ok:true});
    }
    const k = keyOf(body.pseudo);
    const t = k === s.k ? s : {k, u:await store.getJ(uKey(k))};
    if(!t.u) return err(404, "Compte introuvable.");
    if(route === "POST admin/adjust"){
      const a = num(body.amount);
      if(!a || Math.abs(a) > 10000000) return err(400, "Indique un montant (positif pour donner, négatif pour retirer).");
      if(t.u.bal + a < 0) return err(400, "Le solde ne peut pas devenir négatif.");
      t.u.bal += a;
      addOp(t.u, String(body.label || "").trim().slice(0, 60) || (a > 0 ? "Versement de la banque" : "Prélèvement de la banque"), a);
    } else if(route === "POST admin/role"){
      const role = body.role === "admin" ? "admin" : "client";
      if(role === "client" && t.u.role === "admin"){
        let admins = 0;
        for(const key of await store.keys("u:")){ const u = await store.getJ(key); if(u && u.role === "admin") admins++ }
        if(admins <= 1) return err(400, "Il doit rester au moins un administrateur.");
      }
      t.u.role = role;
    } else if(route === "POST admin/reset"){
      const pw = String(body.password || "");
      if(pw.length < 4 || pw.length > 100) return err(400, "Le mot de passe doit faire 4 caractères minimum.");
      t.u.salt = rand(16);
      t.u.hash = await hashPw(t.u.salt, pw);
      t.u.fails = 0; t.u.lockUntil = 0;
      if(t !== s) t.u.sv = (t.u.sv || 0) + 1;
    } else if(route === "POST admin/delete"){
      if(t === s) return err(400, "Tu ne peux pas supprimer ton propre compte.");
      await store.del(uKey(t.k));
      await store.del("a:" + t.u.acct);
      return ok({ok:true});
    } else {
      return err(404, "Introuvable.");
    }
    await store.setJ(uKey(t.k), t.u);
    return ok({ok:true});
  }

  async function handle(method, path, body, token){
    body = body || {};
    try{
      const route = method + " " + path;
      if(route === "GET ping") return ok({ok:true});
      if(route === "GET config") return ok(await cfgGet());
      if(route === "POST register") return await register(body);
      if(route === "POST login") return await login(body);
      const s = await userFor(token);
      if(!s) return err(401, "Session expirée. Reconnecte-toi.");
      if(route === "POST logout"){ await store.del("s:" + token); return ok({ok:true}) }
      if(path.indexOf("admin/") === 0) return await admin(s, route, body);
      const cfg = await cfgGet();
      accrue(s.u, cfg);
      const u = s.u;
      let res;
      if(route === "GET me"){
        res = ok(meOf(u));
      } else if(route === "POST link"){
        const kind = body.kind, d = body.data, str = (v, n) => String(v == null ? "" : v).slice(0, n);
        if(kind !== "rb" && kind !== "dc") return err(400, "Liaison inconnue.");
        if(d === null) u[kind] = null;
        else {
          const av = str(d && d.avatar, 300);
          if(!d || !str(d.id, 40) || !/^https:\/\//.test(av)) return err(400, "Données invalides.");
          u[kind] = {id:str(d.id, 40), name:str(d.name, 60), display:str(d.display, 60), avatar:av, t:now()};
        }
        res = ok(meOf(u));
      } else if(route === "POST card"){
        if(!u.card){
          let d = "";
          for(let i = 0; i < 14; i++) d += Math.floor(Math.random() * 10);
          const n = new Date(now());
          u.card = {num:"FA" + d, exp:("0" + (n.getMonth() + 1)).slice(-2) + "/" + String(n.getFullYear() + 4).slice(-2)};
        }
        res = ok(meOf(u));
      } else if(route === "POST loan/request"){
        const a = num(body.amount), m = num(body.months);
        if(u.loan) res = err(400, "Tu as déjà un prêt en cours.");
        else if(!(a >= 100 && a <= cfg.maxLoan) || MONTHS.indexOf(m) < 0) res = err(400, "Montant ou durée invalide.");
        else{
          const c = loanCalc(a, m, cfg.loanRate);
          u.loan = {amount:a, months:m, pay:c.pay, total:c.total, done:0, paid:0};
          u.bal += a;
          addOp(u, "Prêt accordé", a);
          res = ok(meOf(u));
        }
      } else if(route === "POST loan/pay"){
        if(!u.loan) res = err(400, "Tu n'as pas de prêt en cours.");
        else{
          const L = u.loan, due = Math.min(L.pay, L.total - L.paid);
          if(u.bal < due) res = err(400, "Solde insuffisant pour cette mensualité (" + due + " $).");
          else{
            u.bal -= due; L.paid += due; L.done += 1;
            addOp(u, "Remboursement de prêt", -due);
            if(L.paid >= L.total || L.done >= L.months) u.loan = null;
            res = ok(meOf(u));
          }
        }
      } else if(route === "POST savings"){
        const a = num(body.amount);
        if(!(a > 0)) res = err(400, "Indique un montant supérieur à 0.");
        else if(body.dir === "in"){
          if(a > u.bal) res = err(400, "Solde insuffisant sur le compte courant.");
          else{
            if(!u.sav) u.savT = now();
            u.bal -= a; u.sav = (u.sav || 0) + a;
            addOp(u, "Virement vers l'épargne", -a);
            res = ok(meOf(u));
          }
        } else if(body.dir === "out"){
          if(a > (u.sav || 0)) res = err(400, "Pas assez d'argent sur l'épargne.");
          else{
            u.sav -= a; u.bal += a;
            addOp(u, "Virement depuis l'épargne", a);
            res = ok(meOf(u));
          }
        } else res = err(400, "Opération inconnue.");
      } else if(route === "POST transfer"){
        const a = num(body.amount);
        const to = String(body.to || "").trim();
        let tk = null;
        if(/^FA-\d{6}$/i.test(to)) tk = await store.getJ("a:" + to.toUpperCase());
        else if(to) tk = keyOf(to);
        const t = tk ? (tk === s.k ? {k:tk, u} : {k:tk, u:await store.getJ(uKey(tk))}) : null;
        if(!to) res = err(400, "Indique le bénéficiaire (pseudo ou numéro de compte).");
        else if(!t || !t.u) res = err(404, "Bénéficiaire introuvable. Vérifie le pseudo ou le numéro de compte.");
        else if(t.u === u) res = err(400, "Tu ne peux pas t'envoyer un virement à toi-même.");
        else if(!(a > 0) || a > 10000000) res = err(400, "Indique un montant supérieur à 0.");
        else if(a > u.bal) res = err(400, "Solde insuffisant sur le compte courant.");
        else{
          const motif = String(body.label || "").trim().replace(/\s+/g, " ").slice(0, 40);
          const suffix = motif ? " · " + motif : "";
          t.u.bal += a;
          addOp(t.u, "Virement de " + u.pseudo + suffix, a);
          await store.setJ(uKey(t.k), t.u);
          u.bal -= a;
          addOp(u, "Virement à " + t.u.pseudo + suffix, -a);
          res = ok(Object.assign(meOf(u), {sentTo:t.u.pseudo}));
        }
      } else {
        return err(404, "Introuvable.");
      }
      await store.setJ(uKey(s.k), u);
      return res;
    }catch(e){
      return err(500, "Erreur du serveur. Réessaie dans un instant.");
    }
  }

  return {handle, loanCalc};
}



export { createBank };
