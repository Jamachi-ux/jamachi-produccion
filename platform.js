/* =====================================================================
   platform.js · Producción JAMACHI
   Reemplaza el almacenamiento del artifact (window.claude.use) por una
   base propia en Supabase, sin cambiar los nombres de las colecciones.
   - db: collection(c).onSnapshot / doc(id).set|update|delete, doc(path).onSnapshot
   - downloads: save({filename,data})
   - assets: upload / delete (Supabase Storage, bucket "archivos"; se sirven en /_blob/<id>)
   - sample (Consultor): no disponible fuera de Claude → null (el botón se oculta)
   Además: ingreso con email y contraseña, «Olvidé mi contraseña», invitaciones,
   Face ID / huella, roles (dueño · gerente · equipo), tiempo real + refresco
   cada 30 s, al volver a abrir y al reconectar, y aviso de versión nueva.
   ===================================================================== */
(function(){
"use strict";
const CFG = window.JAMACHI_CFG || {};
const APP = CFG.appName || "Producción JAMACHI";
const PRIVADAS = ["rrhh_col","rrhh_liq","rrhh_vales","pagos","presupuestos"]; // solo dueño y gerente
const BORRAN = ["dueño","gerente"];
const POLL_MS = 30000, LOCK_MS = 5*60*1000;

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rid = (n=20) => { const a="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"; const b=crypto.getRandomValues(new Uint8Array(n)); let s=""; for(const x of b) s+=a[x%62]; return s; };
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2,"0")).join("");
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64u = s => { s=s.replace(/-/g,"+").replace(/_/g,"/"); while(s.length%4) s+="="; return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); };
const ls = { get(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } }, set(k,v){ try{ localStorage.setItem(k,v); }catch(_){} }, del(k){ try{ localStorage.removeItem(k); }catch(_){} } };

/* ---------- estilos de la plataforma (ingreso, bloqueo, aviso de versión) ---------- */
const css = `
#pgate{position:fixed;inset:0;z-index:200;background:#FFFFFF;display:grid;place-items:center;padding:24px;padding-top:calc(24px + env(safe-area-inset-top,0px));font-family:"Geist","IBM Plex Sans",-apple-system,BlinkMacSystemFont,sans-serif;color:#14181F;overflow:auto}
#pgate[hidden]{display:none}
#pgate .pbox{width:min(380px,100%);display:grid;gap:16px}
#pgate .plogo{display:flex;flex-direction:column;align-items:center;gap:10px;margin-bottom:6px}
#pgate .plogo span{font-family:"Bodoni Moda",Georgia,serif;font-size:40px;line-height:1;color:#000}
#pgate .plogo small{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#8A919C;font-weight:600}
#pgate h2{margin:0;font-size:20px;font-weight:600;letter-spacing:-.02em;text-align:center}
#pgate p{margin:0;font-size:14.5px;line-height:1.5;color:#5E6673;text-align:center}
#pgate label{display:grid;gap:6px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#5E6673}
#pgate input{font:inherit;font-size:16px;letter-spacing:0;text-transform:none;color:#14181F;padding:12px 14px;border:1px solid #D0D5DD;border-radius:12px;background:#fff;width:100%;box-sizing:border-box}
#pgate input:focus{outline:2px solid #141414;outline-offset:1px}
#pgate .pbtn{font:inherit;font-size:15.5px;font-weight:600;border:0;border-radius:14px;padding:14px 16px;background:linear-gradient(180deg,#262629 0%,#0A0A0A 100%);color:#fff;cursor:pointer;min-height:48px;display:flex;align-items:center;justify-content:center;gap:10px}
#pgate .pbtn.sec{background:#fff;color:#14181F;border:1px solid #D0D5DD}
#pgate .pbtn[disabled]{opacity:.55;cursor:default}
#pgate .plink{font:inherit;font-size:14px;background:none;border:0;color:#14181F;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:8px;justify-self:center}
#pgate .perr{background:#FDE8EC;color:#C81E3A;border-radius:12px;padding:10px 12px;font-size:14px;text-align:center}
#pgate .pok{background:#E3F5EC;color:#0F7A4D;border-radius:12px;padding:10px 12px;font-size:14px;text-align:center}
#pgate .pfoot{font-size:12px;color:#8A919C;text-align:center}
#pgate svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
#pupd{position:fixed;left:50%;transform:translateX(-50%);top:calc(70px + env(safe-area-inset-top,0px));z-index:190;background:#0A0A0A;color:#fff;border:0;border-radius:999px;padding:12px 18px;font:600 14px "Geist",-apple-system,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.25);cursor:pointer;max-width:calc(100% - 24px)}
#pupd[hidden]{display:none}
#who select{display:none!important}
#pme{display:flex;align-items:center;gap:8px;border:1px solid var(--line2,#D0D5DD);background:#fff;border-radius:12px;padding:6px 10px 6px 6px;font:inherit;font-size:13.5px;font-weight:600;color:var(--fg,#14181F);cursor:pointer;max-width:240px;min-height:40px}
#pme i{flex:none;width:28px;height:28px;border-radius:50%;background:#0A0A0A;color:#fff;display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:700}
#pme span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;flex-direction:column;align-items:flex-start;line-height:1.15}
#pme small{font-size:11px;font-weight:500;color:var(--muted,#5E6673)}
.navwho #pme{width:100%;max-width:none}
#pmenu{position:fixed;z-index:120;background:#fff;border:1px solid #E3E6EB;border-radius:16px;box-shadow:0 18px 48px rgba(0,0,0,.18);padding:8px;display:grid;gap:2px;min-width:240px;font-family:inherit}
#pmenu[hidden]{display:none}
#pmenu button{font:inherit;font-size:14px;text-align:left;border:0;background:none;padding:11px 12px;border-radius:10px;cursor:pointer;color:#14181F}
#pmenu button:hover{background:#F1F1F0}
#pmenu .pm-h{padding:8px 12px 10px;border-bottom:1px solid #EEF0F4;margin-bottom:4px;font-size:13px;color:#5E6673;line-height:1.4}
#pmenu .pm-h b{display:block;color:#14181F;font-size:14px}
#pmenu .pm-v{padding:8px 12px 4px;font-size:11.5px;color:#8A919C}
#poff{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(120px + env(safe-area-inset-bottom,0px));z-index:95;background:#9A5B00;color:#fff;border-radius:999px;padding:8px 14px;font:600 13px "Geist",-apple-system,sans-serif}
#poff[hidden]{display:none}
@media (min-width:900px){#poff{bottom:24px}}
/* celular: la barra de abajo queda por encima del cartel «Powered by Netlify» */
@media (max-width:899px){
  :root{--nlf:46px}
  .bbar{bottom:var(--nlf)!important;padding-bottom:6px!important;border-bottom:1px solid var(--line,#E3E6EB)}
  body::after{content:"";position:fixed;left:0;right:0;bottom:0;height:calc(var(--nlf) + env(safe-area-inset-bottom,0px));background:#fff;z-index:33;pointer-events:none}
  .bbar{margin-bottom:env(safe-area-inset-bottom,0px)}
  main{padding-bottom:calc(var(--nlf) + 110px + env(safe-area-inset-bottom,0px))!important}
  .toast{bottom:calc(var(--nlf) + 84px + env(safe-area-inset-bottom,0px))!important}
  .avtoast{bottom:calc(var(--nlf) + 84px + env(safe-area-inset-bottom,0px))!important}
}
`;
const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

/* ---------- estado ---------- */
let sb = null, SES = null, ME = null; // ME = {user_id,nombre,rol,email}
let resolveDb; const dbReady = new Promise(r => resolveDb = r);
let locked = false, hiddenAt = 0, started = false;
const P = { col:{}, ts:{}, colL:{}, docL:{}, loaded:false, pend:new Set(), timer:null };

/* ---------- puerta de ingreso ---------- */
function gate(){ let g = $("#pgate"); if(!g){ g = document.createElement("div"); g.id = "pgate"; document.body.appendChild(g); } return g; }
function logoHtml(){ return '<div class="plogo"><span>Jamachi</span><small>Producción</small></div>'; }
function showGate(html){ const g = gate(); g.innerHTML = '<div class="pbox">' + logoHtml() + html + '<div class="pfoot">' + esc(APP) + '</div></div>'; g.hidden = false; const f = g.querySelector("input"); if(f) setTimeout(()=>f.focus(), 50); return g; }
function hideGate(){ const g = $("#pgate"); if(g) g.hidden = true; }

function vistaIngreso(msg, ok){
  const g = showGate('<h2>Ingresá a la app</h2>' + (msg ? '<div class="' + (ok?"pok":"perr") + '">' + esc(msg) + '</div>' : '') +
    '<form id="pf" novalidate style="display:grid;gap:14px"><label>Email<input name="email" type="email" autocomplete="username" inputmode="email" required value="' + esc(ls.get("jm_last_email")||"") + '"></label>' +
    '<label>Contraseña<input name="pass" type="password" autocomplete="current-password" required></label>' +
    '<button class="pbtn" type="submit">Entrar</button></form>' +
    '<button class="plink" type="button" id="pforgot">Olvidé mi contraseña</button>');
  if(ls.get("jm_last_email")){ const p = g.querySelector('input[name=pass]'); if(p) setTimeout(()=>p.focus(), 60); }
  g.querySelector("#pf").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target, b = f.querySelector("button"); const email = f.email.value.trim(), pass = f.pass.value;
    if(!email || !pass){ return vistaIngreso("Completá el email y la contraseña"); }
    b.disabled = true; b.textContent = "Entrando…";
    ls.set("jm_last_email", email); ls.set("jm_bio_ok_" + email, "1"); // contraseña verificada recién: no pedir Face ID ahora
    const { error } = await sb.auth.signInWithPassword({ email, password: pass });
    if(error){ ls.del("jm_bio_ok_" + email); return vistaIngreso(/invalid/i.test(error.message) ? "El email o la contraseña no coinciden" : "No se pudo entrar: " + error.message); }
  });
  g.querySelector("#pforgot").addEventListener("click", vistaOlvide);
}
function vistaOlvide(){
  const g = showGate('<h2>Recuperar la contraseña</h2><p>Te mandamos un mail con un link para elegir una contraseña nueva.</p>' +
    '<form id="pf" novalidate style="display:grid;gap:14px"><label>Email<input name="email" type="email" autocomplete="username" inputmode="email" value="' + esc(ls.get("jm_last_email")||"") + '"></label>' +
    '<button class="pbtn" type="submit">Mandar el link</button></form><button class="plink" type="button" id="pback">Volver</button>');
  g.querySelector("#pback").addEventListener("click", () => vistaIngreso());
  g.querySelector("#pf").addEventListener("submit", async e => {
    e.preventDefault(); const email = e.target.email.value.trim(); if(!email) return;
    const b = e.target.querySelector("button"); b.disabled = true; b.textContent = "Mandando…";
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if(error) return vistaIngreso("No se pudo mandar el mail: " + error.message);
    vistaIngreso("Listo: revisá tu mail (también Spam) y tocá el link para elegir la contraseña nueva.", true);
  });
}
function vistaNuevaClave(titulo){
  const g = showGate('<h2>' + esc(titulo || "Elegí tu contraseña") + '</h2><p>Mínimo 8 caracteres. La vas a usar para entrar desde el celular y la compu.</p>' +
    '<form id="pf" novalidate style="display:grid;gap:14px"><label>Contraseña nueva<input name="p1" type="password" autocomplete="new-password" minlength="8"></label>' +
    '<label>Repetila<input name="p2" type="password" autocomplete="new-password" minlength="8"></label><div id="perr"></div>' +
    '<button class="pbtn" type="submit">Guardar y entrar</button></form>');
  g.querySelector("#pf").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target, err = f.querySelector("#perr");
    if(f.p1.value.length < 8){ err.className = "perr"; err.textContent = "Tiene que tener al menos 8 caracteres"; return; }
    if(f.p1.value !== f.p2.value){ err.className = "perr"; err.textContent = "Las dos contraseñas no coinciden"; return; }
    const b = f.querySelector("button"); b.disabled = true; b.textContent = "Guardando…";
    const { error } = await sb.auth.updateUser({ password: f.p1.value });
    if(error){ err.className = "perr"; err.textContent = "No se pudo guardar: " + error.message; b.disabled = false; b.textContent = "Guardar y entrar"; return; }
    history.replaceState(null, "", location.pathname);
    const { data } = await sb.auth.getSession(); if(data.session){ ls.set("jm_last_email", data.session.user.email||""); ls.set("jm_bio_ok_" + (data.session.user.email||""), "1"); await alEntrar(data.session); }
  });
}
function vistaSinAutorizar(email){
  const g = showGate('<h2>Tu cuenta todavía no está autorizada</h2><p>Entraste como <b>' + esc(email) + '</b>. Pedile a José que te autorice en la app; cuando lo haga, tocá <b>Volver a intentar</b>.</p>' +
    '<button class="pbtn" type="button" id="pretry">Volver a intentar</button><button class="pbtn sec" type="button" id="pout">Salir</button>');
  g.querySelector("#pretry").addEventListener("click", async () => { const { data } = await sb.auth.getSession(); if(data.session) alEntrar(data.session); else vistaIngreso(); });
  g.querySelector("#pout").addEventListener("click", salir);
}
function vistaError(msg){
  const g = showGate('<h2>No se pudo conectar</h2><div class="perr">' + esc(msg) + '</div><button class="pbtn" type="button" id="pretry">Reintentar</button>');
  g.querySelector("#pretry").addEventListener("click", () => location.reload());
}

/* ---------- Face ID / huella (WebAuthn del dispositivo) ---------- */
const bioKey = () => "jm_bio_" + (SES && SES.user ? SES.user.id : "");
async function bioDisponible(){ try{ return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }catch(_){ return false; } }
const bioActivo = () => !!ls.get(bioKey());
async function bioActivar(){
  try{
    const u = SES.user; const cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: APP },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: u.email || "usuario", displayName: (ME && ME.nombre) || u.email || "usuario" },
      pubKeyCredParams: [{ type:"public-key", alg:-7 }, { type:"public-key", alg:-257 }],
      authenticatorSelection: { authenticatorAttachment:"platform", userVerification:"required", residentKey:"discouraged" }, timeout: 60000, attestation:"none" } });
    if(!cred) return false; ls.set(bioKey(), b64u(cred.rawId)); return true;
  }catch(e){ return false; }
}
async function bioVerificar(){
  const id = ls.get(bioKey()); if(!id) return false;
  try{ const r = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type:"public-key", id: unb64u(id) }], userVerification:"required", timeout: 60000 } }); return !!r; }catch(e){ return false; }
}
function vistaBloqueo(msg){
  locked = true;
  const g = showGate('<h2>Hola' + (ME && ME.nombre ? ", " + esc(ME.nombre.split(" ")[0]) : "") + '</h2><p>Usá Face ID o tu huella para entrar.</p>' + (msg ? '<div class="perr">' + esc(msg) + '</div>' : '') +
    '<button class="pbtn" type="button" id="pbio"><svg viewBox="0 0 24 24"><path d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2"/><path d="M9 9v1M15 9v1M12 9v4h-1M9 16c1.7 1.3 4.3 1.3 6 0"/></svg>Entrar con Face ID / huella</button>' +
    '<button class="pbtn sec" type="button" id="ppass">Usar mi contraseña</button>');
  g.querySelector("#pbio").addEventListener("click", async () => { if(await bioVerificar()){ locked = false; hideGate(); if(!started) arrancar(); } else vistaBloqueo("No se pudo verificar. Probá de nuevo o usá tu contraseña."); });
  g.querySelector("#ppass").addEventListener("click", async () => { const email = SES && SES.user && SES.user.email; locked = false; await sb.auth.signOut(); ls.set("jm_last_email", email||""); vistaIngreso(); });
}
async function ofrecerBio(){
  if(bioActivo() || ls.get(bioKey() + "_no") || !(await bioDisponible())) return;
  const d = document.createElement("div"); d.className = "modal";
  d.innerHTML = '<form novalidate><h3>¿Entrar con Face ID o huella?</h3><div class="note">La próxima vez entrás sin escribir la contraseña. Si la app queda más de 5 minutos en segundo plano, te lo vuelve a pedir. Siempre podés usar la contraseña.</div><div class="row"><button class="btn pri" type="submit">Activar</button><button class="btn" type="button" data-pno>Ahora no</button></div></form>';
  document.body.appendChild(d);
  d.querySelector("[data-pno]").addEventListener("click", () => { ls.set(bioKey() + "_no", "1"); d.remove(); });
  d.querySelector("form").addEventListener("submit", async e => { e.preventDefault(); const ok = await bioActivar(); d.remove(); aviso(ok ? "Face ID / huella activado" : "No se pudo activar. Podés probar desde tu nombre, arriba."); });
}
function aviso(m){ try{ if(typeof window.toast === "function") return window.toast(m); }catch(_){} const t = document.getElementById("toast"); if(t){ t.textContent = m; t.className = "toast"; t.hidden = false; setTimeout(()=>t.hidden=true, 3400); } }

/* ---------- sesión ---------- */
async function alEntrar(session){
  SES = session;
  const { data, error } = await sb.from("miembros").select("user_id,nombre,rol,email").eq("user_id", session.user.id).maybeSingle();
  if(error){ return vistaError(error.message); }
  if(!data){ return vistaSinAutorizar(session.user.email || ""); }
  ME = data;
  ls.set("jm_persona", ME.nombre);
  try{ if(typeof S !== "undefined" && S) S.persona = ME.nombre; }catch(_){}
  const recien = ls.get("jm_bio_ok_" + (session.user.email||""));
  if(bioActivo() && !recien){ return vistaBloqueo(); }
  ls.del("jm_bio_ok_" + (session.user.email||""));
  hideGate(); if(!started) arrancar();
}
async function salir(){ try{ await sb.auth.signOut(); }catch(_){} ls.del("jm_persona"); location.reload(); }

/* ---------- datos ---------- */
function snapCol(c){ const m = P.col[c] || {}; const docs = Object.keys(m).map(id => ({ id, exists:true, data: () => clone(m[id]) })); return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) }; }
function snapDoc(path){ const [c,id] = path.split("/"); const m = P.col[c] || {}; const e = Object.prototype.hasOwnProperty.call(m, id); return { id, exists: e, data: () => e ? clone(m[id]) : undefined }; }
function emit(c){ P.pend.add(c); if(P.timer) return; P.timer = setTimeout(() => { P.timer = null; const cs = [...P.pend]; P.pend.clear(); if(!P.loaded) return;
  for(const k of cs){ for(const f of (P.colL[k]||[]).slice()){ try{ f(snapCol(k)); }catch(e){ console.error(e); } }
    for(const path in P.docL){ if(path.split("/")[0] === k) for(const f of P.docL[path].slice()){ try{ f(snapDoc(path)); }catch(e){ console.error(e); } } } } }, 0); }
function emitAll(){ const cs = new Set([...Object.keys(P.colL), ...Object.keys(P.docL).map(p => p.split("/")[0])]); cs.forEach(emit); }
function ponerFila(r){ (P.col[r.col] = P.col[r.col] || {})[r.id] = r.data || {}; (P.ts[r.col] = P.ts[r.col] || {})[r.id] = r.updated_at; }
function quitarFila(c, id){ if(P.col[c]) delete P.col[c][id]; if(P.ts[c]) delete P.ts[c][id]; }
async function traerTodo(campos){ const out = []; const paso = 1000; for(let desde = 0; ; desde += paso){ const { data, error } = await sb.from("docs").select(campos).order("col").order("id").range(desde, desde + paso - 1); if(error) throw error; out.push(...data); if(data.length < paso) break; } return out; }
async function cargaInicial(){ const filas = await traerTodo("col,id,data,updated_at"); P.col = {}; P.ts = {}; filas.forEach(ponerFila); P.loaded = true; emitAll(); }
let refrescando = false;
async function refrescar(){
  if(!P.loaded || refrescando || !SES || locked) return; refrescando = true;
  try{
    const filas = await traerTodo("col,id,updated_at"); const vistos = new Set(); const cambiar = {}; const tocadas = new Set();
    for(const r of filas){ vistos.add(r.col + "/" + r.id); if(!P.ts[r.col] || P.ts[r.col][r.id] !== r.updated_at) (cambiar[r.col] = cambiar[r.col] || []).push(r.id); }
    for(const c in P.ts) for(const id in P.ts[c]) if(!vistos.has(c + "/" + id)){ quitarFila(c, id); tocadas.add(c); }
    for(const c in cambiar){ const ids = cambiar[c]; for(let i = 0; i < ids.length; i += 100){ const { data, error } = await sb.from("docs").select("col,id,data,updated_at").eq("col", c).in("id", ids.slice(i, i + 100)); if(error) throw error; data.forEach(ponerFila); } tocadas.add(c); }
    tocadas.forEach(emit); marcarConexion(true);
  }catch(e){ marcarConexion(false); }
  finally{ refrescando = false; }
}
function marcarConexion(ok){ let b = $("#poff"); if(!b){ b = document.createElement("div"); b.id = "poff"; b.hidden = true; document.body.appendChild(b); } b.textContent = "Sin conexión · los cambios se guardan cuando vuelva"; b.hidden = ok !== false; }
function mapErr(e){
  const m = String((e && (e.message || e.code)) || e || "error");
  if(e && (e.code === "42501" || /row-level security|permission/i.test(m))) return { code: "permission_denied", message: m };
  if(/fetch|network|Failed to fetch|Load failed/i.test(m)) return { code: "sin conexión", message: m };
  return { code: e && e.code ? String(e.code) : "error", message: m };
}
const puedeLeer = c => ME && (ME.rol === "dueño" || ME.rol === "gerente" || PRIVADAS.indexOf(c) < 0);
function docRef(c, id){
  const path = c + "/" + id;
  return { id, path,
    async set(d){ if(!puedeLeer(c)) throw { code:"permission_denied" }; const data = clone(d) || {}; const prev = P.col[c] && P.col[c][id]; ponerFila({ col:c, id, data, updated_at: "local" }); emit(c);
      const { data: r, error } = await sb.from("docs").upsert({ col:c, id, data }, { onConflict:"col,id" }).select("updated_at").maybeSingle();
      if(error){ if(prev !== undefined) ponerFila({ col:c, id, data:prev, updated_at:"x" }); else quitarFila(c, id); emit(c); refrescar(); throw mapErr(error); }
      if(r && P.ts[c]) P.ts[c][id] = r.updated_at; },
    async update(patch){ if(!puedeLeer(c)) throw { code:"permission_denied" }; const pt = clone(patch) || {}; const prev = P.col[c] && P.col[c][id]; ponerFila({ col:c, id, data: Object.assign({}, clone(prev) || {}, pt), updated_at:"local" }); emit(c);
      const { data: r, error } = await sb.rpc("docs_merge", { p_col:c, p_id:id, p_patch:pt });
      if(error){ if(prev !== undefined) ponerFila({ col:c, id, data:prev, updated_at:"x" }); else quitarFila(c, id); emit(c); refrescar(); throw mapErr(error); }
      if(r && P.ts[c]) P.ts[c][id] = r; },
    async delete(){ if(!ME || BORRAN.indexOf(ME.rol) < 0){ emit(c); refrescar(); throw { code:"solo el dueño o la gerente pueden borrar" }; }
      const prev = P.col[c] && P.col[c][id]; quitarFila(c, id); emit(c);
      const { error } = await sb.from("docs").delete().eq("col", c).eq("id", id);
      if(error){ if(prev !== undefined) ponerFila({ col:c, id, data:prev, updated_at:"x" }); emit(c); throw mapErr(error); } },
    onSnapshot(cb, err){ (P.docL[path] = P.docL[path] || []).push(cb); if(P.loaded) setTimeout(() => { try{ cb(snapDoc(path)); }catch(e){ console.error(e); } }, 0); return () => { const a = P.docL[path]; if(a){ const i = a.indexOf(cb); if(i >= 0) a.splice(i, 1); } }; } };
}
function colRef(c){
  return { path:c, doc: id => docRef(c, id || rid()),
    onSnapshot(cb, err){ (P.colL[c] = P.colL[c] || []).push(cb); if(P.loaded) setTimeout(() => { try{ cb(snapCol(c)); }catch(e){ console.error(e); } }, 0); return () => { const a = P.colL[c]; if(a){ const i = a.indexOf(cb); if(i >= 0) a.splice(i, 1); } }; },
    async add(d){ const r = docRef(c, rid()); await r.set(d); return r; } };
}
const DB = Object.freeze({ collection: colRef, doc: path => { const [c, id] = String(path).split("/"); return docRef(c, id); } });

/* ---------- descargas y archivos ---------- */
const MIME = { pdf:"application/pdf", csv:"text/csv;charset=utf-8", json:"application/json", xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", txt:"text/plain;charset=utf-8", png:"image/png", jpg:"image/jpeg" };
const DL = Object.freeze({ async save(o){ const name = (o && o.filename) || "archivo"; const ext = name.split(".").pop().toLowerCase(); let d = o && o.data;
  const blob = d instanceof Blob ? d : new Blob([ext === "csv" && typeof d === "string" ? "﻿" + d : d], { type: MIME[ext] || "application/octet-stream" });
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = name; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return true; } });
const AST = Object.freeze({
  async upload(blob, opt){ const id = hex(16); const type = (opt && opt.type) || blob.type || "application/octet-stream";
    const { error } = await sb.storage.from("archivos").upload(id, blob, { contentType: type, upsert: false }); if(error) throw mapErr(error);
    return { id, opaque_id: id, url: "/_blob/" + id, content_type: type, size_bytes: blob.size }; },
  async delete(id){ const { error } = await sb.storage.from("archivos").remove([id]); if(error) throw mapErr(error); return true; },
  async list(){ return []; } });

/* ---------- window.claude.use: lo que la app ya llamaba ---------- */
window.claude = Object.freeze({ use: async name => {
  if(name === "db") return dbReady;
  if(name === "downloads"){ await dbReady; return DL; }
  if(name === "assets"){ await dbReady; return AST; }
  return null; // sample (Consultor) y cualquier otra: no disponibles fuera de Claude
} });

/* ---------- arranque de la app ---------- */
function arrancar(){
  started = true;
  cargaInicial().then(() => { resolveDb(DB); chipUsuario(); setTimeout(ofrecerBio, 1500); verificarPersona(); }).catch(e => vistaError(mapErr(e).message));
  sb.channel("docs-cambios").on("postgres_changes", { event:"*", schema:"public", table:"docs" }, p => {
    if(p.eventType === "DELETE"){ const o = p.old || {}; if(o.col && o.id){ quitarFila(o.col, o.id); emit(o.col); } else refrescar(); }
    else { const n = p.new || {}; if(n.col && n.id){ ponerFila(n); emit(n.col); } }
  }).subscribe(s => { if(s === "SUBSCRIBED") refrescar(); });
  setInterval(refrescar, POLL_MS);
  window.addEventListener("online", () => { marcarConexion(true); refrescar(); });
  window.addEventListener("offline", () => marcarConexion(false));
  window.addEventListener("focus", refrescar);
}
function verificarPersona(){ setTimeout(() => { try{ const ps = (S.config && S.config.personas) || []; if(ps.length && !ps.some(p => p.nombre === ME.nombre)) aviso("Tu usuario (" + ME.nombre + ") no coincide con ninguna persona de Ajustes → Equipo. Avisale a José."); }catch(_){} }, 1200); }
document.addEventListener("visibilitychange", () => {
  if(document.hidden){ hiddenAt = Date.now(); return; }
  if(SES && bioActivo() && hiddenAt && Date.now() - hiddenAt > LOCK_MS){ vistaBloqueo(); return; }
  refrescar(); buscarVersion();
});

/* ---------- usuario arriba (nombre, rol, Face ID, salir) ---------- */
function chipUsuario(){
  const who = $("#who"); if(!who || $("#pme")) return;
  const ini = (ME.nombre || "?").split(/\s+/).map(x => x[0]).slice(0, 2).join("").toUpperCase();
  const b = document.createElement("button"); b.type = "button"; b.id = "pme"; b.innerHTML = '<i>' + esc(ini) + '</i><span>' + esc(ME.nombre) + '<small>' + esc(ME.rol === "dueño" ? "Dueño" : ME.rol === "gerente" ? "Gerente" : "Equipo") + '</small></span>';
  who.appendChild(b);
  b.addEventListener("click", async e => { e.stopPropagation(); let m = $("#pmenu"); if(m && !m.hidden){ m.hidden = true; return; }
    if(!m){ m = document.createElement("div"); m.id = "pmenu"; document.body.appendChild(m); }
    const disp = await bioDisponible(); const ver = await versionActual();
    m.innerHTML = '<div class="pm-h"><b>' + esc(ME.nombre) + '</b>' + esc((SES.user && SES.user.email) || "") + '</div>' +
      (disp ? '<button type="button" data-pm="bio">' + (bioActivo() ? "Desactivar Face ID / huella" : "Activar Face ID / huella") + '</button>' : '') +
      '<button type="button" data-pm="clave">Cambiar mi contraseña</button><button type="button" data-pm="salir">Cerrar sesión</button>' +
      '<div class="pm-v">Versión ' + esc(ver || "—") + '</div>';
    const r = b.getBoundingClientRect(); m.style.top = Math.min(r.bottom + 8, innerHeight - 260) + "px"; m.style.left = Math.max(8, Math.min(r.right - 240, innerWidth - 248)) + "px"; m.hidden = false; });
  document.addEventListener("click", async e => { const m = $("#pmenu"); if(!m || m.hidden) return; const t = e.target.closest("[data-pm]"); if(!t){ if(!e.target.closest("#pmenu")) m.hidden = true; return; } m.hidden = true;
    const a = t.dataset.pm;
    if(a === "salir") return salir();
    if(a === "clave") return vistaNuevaClave("Cambiar mi contraseña");
    if(a === "bio"){ if(bioActivo()){ ls.del(bioKey()); aviso("Face ID / huella desactivado"); } else { const ok = await bioActivar(); aviso(ok ? "Face ID / huella activado" : "No se pudo activar"); } } });
}

/* ---------- app instalable: service worker y aviso de versión nueva ---------- */
let swReg = null;
function avisoVersion(w){ let b = $("#pupd"); if(!b){ b = document.createElement("button"); b.id = "pupd"; b.type = "button"; document.body.appendChild(b); }
  b.textContent = "Hay una versión nueva · Tocá para actualizar"; b.hidden = false; b.onclick = () => { b.textContent = "Actualizando…"; w.postMessage({ type:"SKIP_WAITING" }); }; }
function versionActual(){ return new Promise(res => { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if(!c) return res(""); const ch = new MessageChannel(); ch.port1.onmessage = e => res(e.data && e.data.version || ""); c.postMessage({ type:"VERSION" }, [ch.port2]); setTimeout(() => res(""), 1500); }); }
function buscarVersion(){ if(swReg) swReg.update().catch(() => {}); }
if("serviceWorker" in navigator && location.protocol === "https:"){
  let recargando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if(recargando) return; recargando = true; location.reload(); });
  navigator.serviceWorker.register("sw.js").then(reg => { swReg = reg;
    if(reg.waiting && navigator.serviceWorker.controller) avisoVersion(reg.waiting);
    reg.addEventListener("updatefound", () => { const w = reg.installing; if(!w) return; w.addEventListener("statechange", () => { if(w.state === "installed" && navigator.serviceWorker.controller) avisoVersion(w); }); });
    setInterval(buscarVersion, 10 * 60 * 1000);
  }).catch(() => {});
}

/* ---------- celular: la barra de abajo siempre por encima de la barra de Netlify ---------- */
function ajustarNetlify(){
  let h = 46; // margen mínimo para el cartel «Powered by Netlify»
  const f = document.getElementById("nl-hud-frame") || document.querySelector('iframe[id^="nl-"],[id^="netlify-"]');
  if(f){ const r = f.getBoundingClientRect(); if(r.height > 0 && r.top < innerHeight) h = Math.max(h, Math.round(innerHeight - r.top) + 8); }
  const v = h + "px"; if(document.documentElement.style.getPropertyValue("--nlf") !== v) document.documentElement.style.setProperty("--nlf", v);
}
setInterval(ajustarNetlify, 1000); window.addEventListener("resize", ajustarNetlify); setTimeout(ajustarNetlify, 300);

/* ---------- inicio ---------- */
async function iniciar(){
  if(!window.supabase || !CFG.url || !CFG.anonKey){ return vistaError("Falta configurar la conexión con la base (config.js)."); }
  const hash = new URLSearchParams(location.hash.replace(/^#/, "")); const tipo = hash.get("type"); const errDesc = hash.get("error_description");
  sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, storageKey:"jm-auth" } });
  window.__sb = sb;
  if(errDesc){ history.replaceState(null, "", location.pathname); vistaIngreso(/expired|invalid/i.test(errDesc) ? "El link venció o ya se usó. Pedí uno nuevo con «Olvidé mi contraseña»." : errDesc); }
  let esperandoClave = tipo === "recovery" || tipo === "invite" || tipo === "signup";
  sb.auth.onAuthStateChange((ev, session) => {
    if(ev === "PASSWORD_RECOVERY"){ esperandoClave = true; SES = session; vistaNuevaClave(); return; }
    if(ev === "SIGNED_IN" && session && !esperandoClave && !started && !locked){ alEntrar(session); }
    if(ev === "SIGNED_OUT" && started){ location.reload(); }
  });
  const { data } = await sb.auth.getSession();
  if(esperandoClave && data.session){ SES = data.session; return vistaNuevaClave(tipo === "invite" || tipo === "signup" ? "Bienvenido: elegí tu contraseña" : "Elegí una contraseña nueva"); }
  if(data.session) return alEntrar(data.session);
  if(!errDesc) vistaIngreso();
}
gate().hidden = false; gate().innerHTML = '<div class="pbox">' + logoHtml() + '<p>Cargando…</p></div>';
if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
