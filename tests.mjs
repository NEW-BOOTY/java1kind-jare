// Copyright © 2026 Devin B. Royal. All Rights Reserved.
import { analyze, parseInput, hashPassword } from "./worker.js";
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok -", name); } catch (e) { fail++; console.log("FAIL -", name, e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: ${a} !== ${b}`); };
const base = "component=api\nfailure_signature=db_connection_lost\n";
t("verified recovery on attempt 2", () => { const r = analyze({ text: base + "level=2\naction_outcomes=fail,pass\nverification=pass" }); eq(r.verdict, "RECOVERED_VERIFIED", "verdict"); eq(r.attempts_used, 2, "attempts"); eq(r.verification_passed, true, "verified"); });
t("backoff schedule exponential with jitter range", () => { const r = analyze({ text: base + "level=1\naction_outcomes=fail,fail,pass\nverification=pass" }); eq(r.backoff_schedule[0].backoff_range_seconds[0], 2, "first"); eq(r.backoff_schedule[1].backoff_range_seconds[0], 4, "second"); });
t("level 4 without authorization blocked", () => { const r = analyze({ text: base + "level=4\naction_outcomes=pass\nverification=pass" }); eq(r.verdict, "BLOCKED_AUTHORIZATION", "verdict"); eq(r.escalated, true, "escalated"); });
t("level 4 with authorization proceeds", () => { const r = analyze({ text: base + "level=4\nauthorized=yes\naction_outcomes=pass\nverification=pass" }); eq(r.verdict, "RECOVERED_VERIFIED", "verdict"); });
t("circuit open blocks level 3 restart", () => { const r = analyze({ text: base + "level=3\nrestarts_in_window=5\naction_outcomes=pass\nverification=pass" }); eq(r.verdict, "BLOCKED_CIRCUIT_OPEN", "verdict"); });
t("level 2 not subject to restart guard", () => { const r = analyze({ text: base + "level=2\nrestarts_in_window=9\naction_outcomes=pass\nverification=pass" }); eq(r.verdict, "RECOVERED_VERIFIED", "verdict"); });
t("verification fail never declares success", () => { const r = analyze({ text: base + "level=1\naction_outcomes=pass,pass,pass\nverification=fail" }); eq(r.verdict, "EXHAUSTED_ESCALATED", "verdict"); eq(r.verification_passed, false, "not verified"); });
t("no verification cannot confirm success", () => { const r = analyze({ text: base + "level=1\naction_outcomes=pass\nverification=none\nmax_attempts=1" }); eq(r.verdict, "EXHAUSTED_ESCALATED", "verdict"); });
t("emergency stop halts controller", () => { const r = analyze({ text: base + "level=1\nemergency_stop=yes\naction_outcomes=pass\nverification=pass" }); eq(r.verdict, "EMERGENCY_STOP", "verdict"); });
t("level 5 escalates to human", () => { const r = analyze({ text: base + "level=5\nauthorized=yes" }); eq(r.verdict, "HUMAN_ESCALATION", "verdict"); });
t("valid lifecycle transition", () => { const r = analyze({ text: base + "level=1\naction_outcomes=pass\nverification=pass\nfrom_state=degraded\nto_state=recovering" }); eq(r.lifecycle.valid_transition, true, "valid"); });
t("invalid lifecycle transition rejected", () => { const r = analyze({ text: base + "level=1\naction_outcomes=pass\nverification=pass\nfrom_state=running\nto_state=ready" }); eq(r.lifecycle.valid_transition, false, "invalid"); });
t("missing signature rejected", () => { let e; try { analyze({ text: "component=api" }); } catch (x) { e = x; } if (!e) throw new Error("expected throw"); });
t("invalid level rejected", () => { let e; try { analyze({ text: base + "level=9" }); } catch (x) { e = x; } if (!e) throw new Error("expected throw"); });
t("parseInput key=value", () => { const f = parseInput("component = api\nlevel=2"); eq(f.component, "api", "component"); });
const h = await hashPassword("correct horse battery");
const h2 = await hashPassword("correct horse battery", h.salt);
t("PBKDF2 deterministic with salt", () => eq(h.hash, h2.hash, "hash"));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
// Copyright © 2026 Devin B. Royal. All Rights Reserved.
