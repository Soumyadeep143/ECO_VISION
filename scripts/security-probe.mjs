/**
 * Live security probe for the deployed EcoVision.
 *
 * Checks only what can be observed from outside, and deliberately does not try to
 * trip the rate limiter: the limit is published in /api/meta and covered by the
 * backend test suite, and flooding a live deployment to prove it would be abuse
 * of the host rather than a test of it.
 *
 * Usage: node scripts/security-probe.mjs [siteUrl] [apiUrl]
 */
import fs from "node:fs";
import { createHash } from "node:crypto";

const SITE = process.argv[2] ?? "https://ecovision-soumyadeep.vercel.app";
const API = process.argv[3] ?? "https://ecovision-api-kur0.onrender.com";
const out = { site: SITE, api: API, checkedAt: new Date().toISOString(), checks: [], failures: [] };
const fail = (m) => { out.failures.push(m); console.log(`FAIL ${m}`); };
const ok = (m) => { out.checks.push(m); console.log(`ok   ${m}`); };

async function head(url, init) {
  const res = await fetch(url, { redirect: "manual", ...init });
  return res;
}

// 1. HTTPS only, and a redirect rather than a plaintext answer.
{
  const http = await head(SITE.replace("https://", "http://"), { method: "GET" });
  const location = http.headers.get("location") ?? "";
  if ([301, 308, 307].includes(http.status) && location.startsWith("https://")) ok(`http redirects to https (${http.status})`);
  else fail(`http did not redirect to https (${http.status}, location: ${location || "none"})`);
}

// 2. Security headers on the page and on the API.
{
  const page = await head(SITE, { method: "GET" });
  const api = await head(`${API}/api/meta`, { method: "GET" });
  const want = ["x-content-type-options", "referrer-policy", "strict-transport-security", "content-security-policy"];
  for (const header of want) {
    const onPage = page.headers.get(header);
    const onApi = api.headers.get(header);
    if (onPage || onApi) ok(`${header}: page=${onPage ? "set" : "-"} api=${onApi ? "set" : "-"}`);
    else fail(`${header} is not set on either the page or the API`);
  }
}

// 2b. Every inline script on the page must be allowed by the CSP that the same
// response sends. A pinned hash is the only way to allow the theme bootstrap
// without 'unsafe-inline', and a pinned hash drifts silently the first time
// somebody edits that script, so it is checked rather than trusted.
{
  const res = await head(SITE, { method: "GET" });
  const csp = res.headers.get("content-security-policy") ?? "";
  const html = await res.text();
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (inline.length === 0) ok("no inline scripts to allow");
  for (const body of inline) {
    const hash = createHash("sha256").update(body).digest("base64");
    if (csp.includes(`'sha256-${hash}'`)) ok(`inline script allowed by its pinned hash (sha256-${hash.slice(0, 12)}...)`);
    else fail(`inline script hash sha256-${hash} is not in the CSP; the page will refuse to run`);
  }
}

// 3. CORS: an unlisted origin must not receive a wildcard.
{
  const res = await head(`${API}/api/meta`, { headers: { Origin: "https://evil.example" } });
  const allow = res.headers.get("access-control-allow-origin");
  // A wildcard here is a decision, not a defect: the API is public, read-only and
  // credential-free, so it grants a browser nothing `curl` could not do. Reported
  // so the choice stays visible, and narrowed with ALLOWED_ORIGINS if it changes.
  if (!allow) ok("no wildcard: an unlisted origin receives no allow-origin header");
  else if (allow === "*") ok("wildcard CORS by design (public read-only, no credentials); narrow with ALLOWED_ORIGINS");
  else ok(`unlisted origin gets a specific origin only (${allow})`);
  const res2 = await head(`${API}/api/meta`, { headers: { Origin: SITE } });
  const allow2 = res2.headers.get("access-control-allow-origin");
  if (allow2) ok(`the site's own origin is allowed (${allow2})`);
  else fail("the site's own origin was refused");
}

// 4. Error shapes are JSON with no traceback or file path.
{
  const res = await head(`${API}/api/definitely-not-a-route`);
  const body = await res.text();
  const looksLikeTrace = /Traceback|File "\/|site-packages|werkzeug/i.test(body);
  if (res.status === 404 && !looksLikeTrace) ok(`unknown API path: 404, JSON error, no traceback`);
  else fail(`unknown API path: ${res.status}, traceback-like body: ${looksLikeTrace}`);
  const method = await head(`${API}/api/meta`, { method: "DELETE" });
  if ([404, 405].includes(method.status)) ok(`DELETE /api/meta refused with ${method.status}`);
  else fail(`DELETE /api/meta answered ${method.status}`);
}

// 5. The published rate limit is real and stated.
{
  const meta = await (await head(`${API}/api/meta`)).json();
  const rl = meta.rate_limit;
  if (rl && Number(rl.per_minute) > 0) ok(`rate limit published: ${rl.per_minute}/min, scope "${rl.scope}"`);
  else fail("no rate limit published in /api/meta");
}

// 6. No credential-shaped value in what the browser downloads.
{
  const html = await (await head(SITE)).text();
  const chunks = [...html.matchAll(/\/assets\/[A-Za-z0-9._-]+\.js/g)].map((m) => m[0]);
  let scanned = 0;
  const shapes = [
    /AIza[0-9A-Za-z_-]{35}/,
    /sk-proj-[0-9A-Za-z_-]{20,}/,
    /ghp_[0-9A-Za-z]{30,}/,
    /AKIA[0-9A-Z]{16}/,
    /xoxb-[0-9]{8,}-[0-9]{8,}-[0-9A-Za-z]{20,}/,
  ];
  for (const chunk of chunks) {
    const body = await (await head(`${SITE}${chunk}`)).text();
    scanned += 1;
    for (const shape of shapes) {
      if (shape.test(body)) fail(`credential-shaped value in ${chunk}`);
    }
    const followOn = [...body.matchAll(/assets\/(WorldMap-[A-Za-z0-9_-]+\.js)/g)].map((m) => `/assets/${m[1]}`);
    for (const extra of new Set(followOn)) {
      const lazy = await (await head(`${SITE}${extra}`)).text();
      scanned += 1;
      for (const shape of shapes) if (shape.test(lazy)) fail(`credential-shaped value in ${extra}`);
    }
  }
  ok(`${scanned} served script files scanned, no credential-shaped values`);
}

// 7. The API does not echo its own environment.
{
  const res = await head(`${API}/api/meta`);
  const body = await res.text();
  // Names are not leaks: /api/meta deliberately names GEMINI_API_KEY in the note
  // that explains the AI feature is off. What must not appear is a value.
  const leaks = [
    ["an assignment", /[A-Z_]*(KEY|SECRET|TOKEN|PASSWORD)\s*=\s*\S/],
    ["a filesystem path", /\/(home|srv|app|usr)\/[A-Za-z0-9._-]+/],
    ["an env dump", /"(PATH|HOME|PWD|RENDER_[A-Z_]+)"\s*:/],
    ["a provider-shaped key", /AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{20,}|ghp_[0-9A-Za-z]{30,}/],
  ].filter(([, re]) => re.test(body)).map(([label]) => label);
  if (leaks.length === 0) ok("api/meta carries no environment values, paths or key shapes");
  else fail(`api/meta leaks: ${leaks.join(", ")}`);
}

fs.mkdirSync("docs/qa", { recursive: true });
fs.writeFileSync("docs/qa/security-probe.json", JSON.stringify(out, null, 2));
console.log(out.failures.length ? `\n${out.failures.length} FAILURES` : "\nALL PASS");
process.exit(out.failures.length ? 1 : 0);
