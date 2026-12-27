// Copyright © 2026 Devin B. Royal. All Rights Reserved.
// JAVA1KIND JARE — JAVA1KIND Autonomous Resilience Engine: functional client platform.
// Core workflow mirrors the audited source RecoveryExecutor + lifecycle rules (java1kind_seop_jare).
const CONFIG = {
  slug: "jare", name: "JAVA1KIND JARE", tagline: "JAVA1KIND Autonomous Resilience Engine — policy-driven recovery for failing systems: five recovery levels from local repair to human escalation, restart-loop prevention, and verification before any recovery is declared successful.",
  status: "Functional client platform implementing JARE's evidenced core: the RecoveryExecutor policy rules (level authorization gate, restart-loop guard, attempt/backoff schedule, verify-before-success) plus lifecycle transition validation, mirroring java1kind_seop_jare v0.1.0. Source audited 2026-12-12; its test suite runs locally: 60 passed.",
  limitations: "Hosted evaluation of the JARE recovery policy — it does not restart, repair, or roll back any real system, and an authorization you present is recorded, not verified. JARE is a TECHNICAL_BETA component of the SEOP integration, not production-qualified or certified; no independent security review.",
  workflowTitle: "Recovery policy evaluation", inputLabel: "Failure + policy (one key=value per line)",
  inputHelp: "component=payments-api\nfailure_signature=db_connection_lost\nlevel=2\nmax_attempts=3\ninitial_backoff=2\nmax_backoff=120\nrestarts_in_window=1\nmax_restarts_window=5\ncircuit_open=no\nauthorized=no\naction_outcomes=fail,pass\nverification=pass\nfrom_state=degraded\nto_state=recovering",
  accent: "#d4a72c", variant: 9,
};
const LEVELS = { 1: "LOCAL_REPAIR", 2: "COMPONENT", 3: "APPLICATION", 4: "SUPERVISED", 5: "HUMAN_ESCALATION" };
const TRANSITIONS = {
  created: ["initializing","stopped"], initializing: ["starting","failed","stopping"],
  starting: ["ready","failed","stopping"], ready: ["running","stopping","failed"],
  running: ["degraded","stopping","failed"], degraded: ["recovering","running","failed","stopping"],
  recovering: ["running","failed","stopping"], failed: ["recovering","stopped"],
  stopping: ["stopped","failed"], stopped: ["created"],
};
export function parseInput(text) {
  const out = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(/^\s*([a-z_]+)\s*=\s*(.*?)\s*$/i);
    if (m) out[m[1].toLowerCase()] = m[2];
  }
  return out;
}
export function analyze(input) {
  const f = (input && typeof input === "object" && input.fields) ? input.fields : parseInput(input?.text);
  const component = String(f.component || "").trim();
  const signature = String(f.failure_signature || "").trim();
  if (!component) throw new Error("Missing required field: component");
  if (!signature) throw new Error("Missing required field: failure_signature");
  const num = (k, d) => { const v = f[k] === undefined || f[k] === "" ? d : Number(f[k]); if (!Number.isFinite(v)) throw new Error("Invalid number: " + k); return v; };
  const yes = (k) => ["yes","true","1"].includes(String(f[k] || "").trim().toLowerCase());
  const level = num("level", 1);
  if (!LEVELS[level]) throw new Error("Invalid level: use 1 (local repair) to 5 (human escalation)");
  const maxAttempts = num("max_attempts", 3), initialBackoff = num("initial_backoff", 2), maxBackoff = num("max_backoff", 120);
  const restartsInWindow = num("restarts_in_window", 0), maxRestartsWindow = num("max_restarts_window", 5);
  if (maxAttempts < 1 || initialBackoff < 0 || maxBackoff < 0 || restartsInWindow < 0 || maxRestartsWindow < 1) throw new Error("Invalid policy numbers");
  const outcomes = String(f.action_outcomes || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  if (outcomes.some(o => !["pass","fail"].includes(o))) throw new Error("Invalid action_outcomes: comma-separated pass/fail per attempt");
  const verification = String(f.verification || "none").trim().toLowerCase();
  if (!["pass","fail","none"].includes(verification)) throw new Error("Invalid verification: use pass, fail, or none");
  const findings = [];
  let lifecycle = null;
  if (f.from_state !== undefined || f.to_state !== undefined) {
    const from = String(f.from_state || "").trim().toLowerCase(), to = String(f.to_state || "").trim().toLowerCase();
    if (!TRANSITIONS[from] || !TRANSITIONS[to]) throw new Error("Invalid lifecycle state: use " + Object.keys(TRANSITIONS).join(", "));
    const valid = TRANSITIONS[from].includes(to);
    lifecycle = { from_state: from, to_state: to, valid_transition: valid };
    findings.push({ level: valid ? "allow" : "deny", title: valid ? "Lifecycle transition valid" : "Lifecycle transition REJECTED",
      detail: valid ? `${from} → ${to} is an explicit, validated JARE lifecycle transition.` : `${from} → ${to} is not in the JARE transition map; invalid transitions fail safe and are rejected, never improvised.` });
  }
  // Mirror RecoveryExecutor.execute rule order.
  let verdict, reason, attemptsUsed = 0, escalated = false, verificationPassed = false;
  const backoffSchedule = [];
  if (yes("emergency_stop")) { verdict = "EMERGENCY_STOP"; reason = "operator_emergency_stop"; escalated = true;
    findings.push({ level: "deny", title: "Emergency stop active", detail: "The operational controller halts: no recovery action is selected or executed until an operator resets the emergency stop." });
  } else if (level >= 4 && !yes("authorized")) { verdict = "BLOCKED_AUTHORIZATION"; reason = "authorization required for Level 4+ recovery"; escalated = true;
    findings.push({ level: "gate", title: "Level 4+ authorization gate", detail: `${LEVELS[level]} recovery (restore from backup / rollback) requires explicit authorization. Without it JARE blocks and escalates to a human — AI-generated recovery never gets unrestricted access.` });
  } else if (level >= 3 && (yes("circuit_open") || restartsInWindow >= maxRestartsWindow)) { verdict = "BLOCKED_CIRCUIT_OPEN"; reason = "restart loop guard: circuit open or budget exhausted"; escalated = true;
    findings.push({ level: "deny", title: "Restart-loop guard: circuit open", detail: `${restartsInWindow} restart(s) in the window against a budget of ${maxRestartsWindow}. A system that continuously crashes and restarts is not healthy; further restarts block until cooldown or manual reset.` });
  } else if (level === 5) { verdict = "HUMAN_ESCALATION"; reason = "level 5: stop, preserve evidence, notify operator"; escalated = true;
    findings.push({ level: "gate", title: "Human escalation", detail: "Level 5 stops automated recovery, preserves evidence, and notifies the operator." });
  } else {
    let success = false;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      attemptsUsed = attempt + 1;
      const outcome = outcomes[attempt] || "fail";
      if (outcome === "pass" && verification === "pass") { success = true; verificationPassed = true; break; }
      if (outcome === "pass" && verification === "none") {
        findings.push({ level: "note", title: "No verification registered", detail: "Action reported pass but no verification exists — JARE cannot declare success. Verification before declaring recovery successful is an invariant." });
      }
      if (attempt < maxAttempts - 1) {
        const raw = Math.min(initialBackoff * (2 ** attempt), maxBackoff);
        backoffSchedule.push({ after_attempt: attempt + 1, backoff_range_seconds: [+raw.toFixed(3), +(raw * 1.1).toFixed(3)] });
      }
    }
    if (success) { verdict = "RECOVERED_VERIFIED"; reason = "recovered";
      findings.push({ level: "allow", title: "Recovered and verified", detail: `Attempt ${attemptsUsed} passed and post-recovery verification passed. JARE never assumes a restart fixed the underlying problem.` });
    } else { verdict = "EXHAUSTED_ESCALATED"; reason = "exhausted — escalated"; escalated = true;
      findings.push({ level: "deny", title: "Attempts exhausted — escalated", detail: `${attemptsUsed} attempt(s) without a verified recovery${verification === "fail" ? "; verification failed, so success was not declared" : ""}. Escalating instead of restart-looping. Security controls are never disabled and customer data is never deleted as automatic repair.` });
    }
  }
  const summary = `JARE ${verdict} for ${component} (${signature}, level ${level} ${LEVELS[level]})`;
  return { summary, verdict, reason, component, failure_signature: signature, level, level_name: LEVELS[level],
    attempts_used: attemptsUsed, max_attempts: maxAttempts, verification, verification_passed: verificationPassed,
    escalated, backoff_schedule: backoffSchedule, lifecycle, findings,
    output: "Evaluation only — JARE policy decision recorded; nothing was restarted, repaired, or rolled back." };
}
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function sha256(s) { return b64(await crypto.subtle.digest("SHA-256", enc.encode(s))); }
export async function hashPassword(pw, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return { salt: b64(salt.buffer), hash: b64(bits) };
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra } });
function cookie(req, name) { const m = (req.headers.get("Cookie") || "").match(new RegExp(name + "=([^;]+)")); return m ? decodeURIComponent(m[1]) : null; }
async function audit(db, userId, action, detail) { try { await db.prepare("INSERT INTO jare_audit_log(user_id,action,detail,created_at) VALUES(?,?,?,?)").bind(userId || null, action, String(detail || "").slice(0, 500), new Date().toISOString()).run(); } catch {} }
async function currentUser(req, db) {
  const tok = cookie(req, "session"); if (!tok) return null;
  const th = await sha256(tok);
  const row = await db.prepare("SELECT u.id,u.email,u.name,s.csrf FROM jare_sessions s JOIN jare_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?").bind(th, new Date().toISOString()).first();
  return row || null;
}
function heroSvg() {
  const steps=[["OBSERVE",70],["CLASSIFY",185],["EVALUATE",300],["EXECUTE",415],["VERIFY",530],["RECORD",645]];
  return `<svg viewBox="0 0 800 420" role="img" aria-label="JAVA1KIND JARE recovery loop artwork"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a0a0c"/><stop offset=".55" stop-color="#1a1408"/><stop offset="1" stop-color="#2c2c34"/></linearGradient></defs><rect width="800" height="420" fill="url(#g)"/><text x="48" y="58" fill="#f5e7bd" font-family="Georgia,serif" font-size="40">JAVA1KIND JARE</text><text x="50" y="88" fill="#c9c9d1" font-family="system-ui" font-size="17">Autonomous Resilience Engine — operational control loop</text>${steps.map((s,i)=>`<g><circle cx="${s[1]}" cy="215" r="46" fill="#121216" stroke="${i===4?"#c0272d":"#d4a72c"}" stroke-width="3"/><text x="${s[1]}" y="221" fill="#ececf1" font-family="system-ui" font-weight="700" font-size="13" text-anchor="middle">${s[0]}</text>${i<5?`<path d="M${s[1]+48} 215 h19" stroke="#e8e8ec" stroke-width="3"/>`:""}</g>`).join("")}<path d="M645 265 C645 345 70 345 70 265" fill="none" stroke="#8a8a96" stroke-width="3" stroke-dasharray="7 7"/><text x="300" y="392" fill="#ffb3b8" font-family="system-ui" font-size="14">verify before declaring recovery</text></svg>`;
}
function page() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(CONFIG.name)} — JAVA1KIND™</title><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#08080a;color:#ececf1}
a{color:#e9c766}header{display:flex;justify-content:space-between;align-items:center;padding:18px 28px;border-bottom:1px solid #2b2718}
.brand{font-weight:800;letter-spacing:.04em}.brand span{color:${CONFIG.accent}}main{max-width:1120px;margin:auto;padding:28px}
.hero{display:grid;grid-template-columns:1.05fr .95fr;gap:28px;align-items:center}.hero svg{width:100%;height:auto;border:1px solid #3a331d;border-radius:18px}
h1{font-family:Georgia,serif;font-size:clamp(34px,5vw,58px);line-height:1.05;margin:.2em 0}.tag{font-size:20px;color:#cfcfd8;line-height:1.5}
.card{background:#121216;border:1px solid #2e2a1c;border-radius:16px;padding:22px;margin:18px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
input,textarea,select{width:100%;padding:12px;margin:7px 0 13px;background:#0b0b0e;color:#fff;border:1px solid #444;border-radius:9px}
button{background:${CONFIG.accent};color:#111;border:0;padding:12px 18px;border-radius:9px;font-weight:750;cursor:pointer}button.secondary{background:#26262e;color:#fff;border:1px solid #555}
.badge{display:inline-block;border:1px solid #c0272d;color:#ffb3b8;border-radius:999px;padding:4px 10px;font-size:13px}
pre{white-space:pre-wrap;background:#0b0b0e;padding:14px;border-radius:10px;overflow:auto}.muted{color:#aaaab5}.err{color:#ff9aa2}.ok{color:#9fe8b1}
footer{padding:28px;text-align:center;color:#999;border-top:1px solid #2b2718}@media(max-width:820px){.hero,.grid{grid-template-columns:1fr}}
</style></head><body>
<header><div class="brand">JAVA1KIND<span>™</span></div><nav><a href="#workspace">Workspace</a> · <a href="mailto:Java1kind@programmer.net">Contact</a></nav></header>
<main>
<section class="hero"><div><span class="badge">Functional client platform</span><h1>${esc(CONFIG.name)}</h1><p class="tag">${esc(CONFIG.tagline)}</p>
<p>${esc(CONFIG.status)}</p><p class="muted"><strong>Limitations:</strong> ${esc(CONFIG.limitations)}</p>
<p><a href="#workspace"><button>Open your workspace</button></a></p></div><div>${heroSvg()}</div></section>
<section id="workspace" class="grid">
<div class="card"><h2>Account</h2><div id="who" class="muted">Not signed in.</div>
<label>Name<input id="name" autocomplete="name"></label><label>Email<input id="email" type="email" autocomplete="email"></label>
<label>Password<input id="password" type="password" autocomplete="current-password"></label>
<button id="register">Create account</button> <button id="login" class="secondary">Sign in</button> <button id="logout" class="secondary">Sign out</button>
<p id="authmsg"></p></div>
<div class="card"><h2>${esc(CONFIG.workflowTitle)}</h2><label>${esc(CONFIG.inputLabel)}<textarea id="input" rows="9" placeholder="${esc(CONFIG.inputHelp)}"></textarea></label>
<button id="run">Run and save result</button><p id="runmsg"></p><pre id="result">Your result will appear here.</pre></div>
</section>
<section class="card"><h2>Saved workspace history</h2><button id="refresh" class="secondary">Refresh history</button><div id="history" class="muted">Sign in to see your saved work.</div></section>
<section class="card"><h2>Audit trail</h2><div id="audit" class="muted">Sign in to see your audit trail.</div></section>
</main><footer>Copyright © 2026 Devin B. Royal. All Rights Reserved.<br>Support: <a href="mailto:Java1kind@programmer.net">Java1kind@programmer.net</a></footer>
<script>
let csrf=null;const $=id=>document.getElementById(id);
async function api(path,opts={}){opts.headers={...(opts.headers||{}),"Content-Type":"application/json"};if(csrf&&opts.method&&opts.method!=="GET")opts.headers["X-CSRF"]=csrf;const r=await fetch(path,opts);const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||("HTTP "+r.status));return d}
function msg(id,t,ok){$(id).textContent=t;$(id).className=ok?"ok":"err"}
async function me(){try{const d=await api("/api/me");csrf=d.csrf;$("who").textContent="Signed in as "+d.user.email;await refresh()}catch{csrf=null;$("who").textContent="Not signed in."}}
async function auth(kind){try{const d=await api("/api/"+kind,{method:"POST",body:JSON.stringify({name:$("name").value,email:$("email").value,password:$("password").value})});csrf=d.csrf;msg("authmsg","Signed in as "+d.user.email,true);await me()}catch(e){msg("authmsg",e.message)}}
$("register").onclick=()=>auth("register");$("login").onclick=()=>auth("login");
$("logout").onclick=async()=>{try{await api("/api/logout",{method:"POST",body:"{}"});csrf=null;msg("authmsg","Signed out.",true);await me()}catch(e){msg("authmsg",e.message)}};
$("run").onclick=async()=>{try{const d=await api("/api/run",{method:"POST",body:JSON.stringify({text:$("input").value})});$("result").textContent=JSON.stringify(d.result,null,2);msg("runmsg","Saved to your workspace.",true);await refresh()}catch(e){msg("runmsg",e.message)}};
async function refresh(){try{const d=await api("/api/records");$("history").innerHTML=d.records.length?d.records.map(r=>"<p><strong>"+new Date(r.created_at).toLocaleString()+"</strong> — "+String(r.title).replace(/</g,"&lt;")+"</p><pre>"+String(r.result).replace(/</g,"&lt;").slice(0,1200)+"</pre>").join(""):"No saved work yet.";
const a=await api("/api/audit");$("audit").innerHTML=a.events.map(e=>"<p>"+new Date(e.created_at).toLocaleString()+" — "+String(e.action).replace(/</g,"&lt;")+"</p>").join("")||"No events yet."}catch(e){$("history").textContent=e.message}}
$("refresh").onclick=refresh;me();
</script></body></html>`;
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url), db = env.DB;
    const sec = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY" };
    try {
      if (url.pathname === "/health") { await db.prepare("SELECT 1").first(); return json({ status: "ok", service: CONFIG.slug, platform: CONFIG.name, time: new Date().toISOString() }, 200, sec); }
      if (url.pathname === "/" && req.method === "GET") return new Response(page(), { headers: { "Content-Type": "text/html; charset=utf-8", ...sec } });
      if (!url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404, sec);
      let body = {}; if (req.method === "POST") { const t = await req.text(); if (t.length > 200000) return json({ error: "Request too large" }, 413, sec); body = t ? JSON.parse(t) : {}; }
      if (url.pathname === "/api/register" || url.pathname === "/api/login") {
        const email = String(body.email || "").trim().toLowerCase(), pw = String(body.password || "");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || pw.length < 10) return json({ error: "Use a valid email and a password of at least 10 characters." }, 400, sec);
        let user;
        if (url.pathname.endsWith("register")) {
          const ex = await db.prepare("SELECT id FROM jare_users WHERE email=?").bind(email).first();
          if (ex) return json({ error: "Account already exists. Sign in instead." }, 409, sec);
          const { salt, hash } = await hashPassword(pw);
          const r = await db.prepare("INSERT INTO jare_users(email,name,salt,pass_hash,created_at) VALUES(?,?,?,?,?)").bind(email, String(body.name || "").slice(0, 120), salt, hash, new Date().toISOString()).run();
          user = { id: r.meta.last_row_id, email };
          await audit(db, user.id, "register", email);
        } else {
          const row = await db.prepare("SELECT * FROM jare_users WHERE email=?").bind(email).first();
          const recent = row ? await db.prepare("SELECT COUNT(*) c FROM jare_audit_log WHERE user_id=? AND action='login_failed' AND created_at>?").bind(row.id, new Date(Date.now() - 900000).toISOString()).first() : null;
          if (recent && recent.c >= 8) return json({ error: "Too many failed sign-ins. Try again in 15 minutes." }, 429, sec);
          const ok = row && (await hashPassword(pw, row.salt)).hash === row.pass_hash;
          if (!ok) { if (row) await audit(db, row.id, "login_failed", email); return json({ error: "Invalid email or password." }, 401, sec); }
          user = { id: row.id, email: row.email };
          await audit(db, user.id, "login", email);
        }
        const token = b64(crypto.getRandomValues(new Uint8Array(32)).buffer).replaceAll("+", "-").replaceAll("/", "_");
        const csrf = b64(crypto.getRandomValues(new Uint8Array(24)).buffer).replaceAll("+", "-").replaceAll("/", "_");
        await db.prepare("INSERT INTO jare_sessions(user_id,token_hash,csrf,expires_at,created_at) VALUES(?,?,?,?,?)").bind(user.id, await sha256(token), csrf, new Date(Date.now() + 7 * 864e5).toISOString(), new Date().toISOString()).run();
        return json({ user, csrf }, 200, { ...sec, "Set-Cookie": `session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800` });
      }
      const user = await currentUser(req, db);
      if (!user) return json({ error: "Sign in required." }, 401, sec);
      if (req.method === "POST" && req.headers.get("X-CSRF") !== user.csrf) return json({ error: "CSRF check failed. Refresh and sign in again." }, 403, sec);
      if (url.pathname === "/api/me") return json({ user: { id: user.id, email: user.email, name: user.name }, csrf: user.csrf }, 200, sec);
      if (url.pathname === "/api/logout") { await db.prepare("DELETE FROM jare_sessions WHERE token_hash=?").bind(await sha256(cookie(req, "session"))).run(); await audit(db, user.id, "logout", ""); return json({ ok: true }, 200, { ...sec, "Set-Cookie": "session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" }); }
      if (url.pathname === "/api/records" && req.method === "GET") {
        const r = await db.prepare("SELECT id,title,input,result,created_at FROM jare_records WHERE user_id=? ORDER BY id DESC LIMIT 50").bind(user.id).all();
        return json({ records: r.results }, 200, sec);
      }
      if (url.pathname === "/api/run" && req.method === "POST") {
        const result = analyze(body);
        const title = result.summary.slice(0, 160);
        const r = await db.prepare("INSERT INTO jare_records(user_id,title,input,result,created_at) VALUES(?,?,?,?,?)").bind(user.id, title, JSON.stringify(body).slice(0, 50000), JSON.stringify(result).slice(0, 100000), new Date().toISOString()).run();
        await audit(db, user.id, "workflow_run", title);
        return json({ id: r.meta.last_row_id, result }, 200, sec);
      }
      if (url.pathname === "/api/audit") {
        const r = await db.prepare("SELECT action,detail,created_at FROM jare_audit_log WHERE user_id=? ORDER BY id DESC LIMIT 50").bind(user.id).all();
        return json({ events: r.results }, 200, sec);
      }
      return json({ error: "Not found" }, 404, sec);
    } catch (e) {
      const status = /too short|invalid|required|missing/i.test(e.message) ? 400 : 500;
      return json({ error: status === 400 ? e.message : "Server error. Your saved work was not changed." }, status, sec);
    }
  }
};
// Copyright © 2026 Devin B. Royal. All Rights Reserved.
