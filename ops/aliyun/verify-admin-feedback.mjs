import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Run on the server with its existing environment loaded. Never pass secrets as
// arguments. Without --write-acceptance, no feedback/visit test data is created.
// Login checks still consume one attempt from the normal login rate limiter.
const args = process.argv.slice(2);
const flags = new Set(args.filter((value) => value.startsWith("--")));
const positional = args.filter((value) => !value.startsWith("--"));
const databaseOnly = flags.has("--database-only");
const writeAcceptance = flags.has("--write-acceptance");
const timeout = AbortSignal.timeout(180_000);
let check = "configuration";
let responseStatus;

const tables = {
  feedback_messages: "id",
  site_visit_days: "day",
  site_visit_paths: "day",
  site_daily_visitors: "day",
  site_visit_dedup: "day",
  site_visit_events: "event_id",
  site_analytics_meta: "id",
  admin_login_limits: "key_hash",
};
const deniedRpcInputs = {
  get_admin_dashboard: { p_days: 7 },
  submit_feedback: { p_request_id: null, p_message: null, p_email: null, p_page_path: null, p_ip_day_hash: null },
  record_site_visit: { p_event_id: null, p_path: null, p_visitor_hash: null },
  consume_admin_login: { p_key_hash: null },
};

function report(name, details = {}) {
  console.log(JSON.stringify({ check: name, status: "ok", ...details }));
}

function noStore(response) {
  assert.equal(response.headers.get("cache-control"), "no-store");
}

function validDashboard(data, days) {
  const count = (value) => Number.isSafeInteger(value) && value >= 0;
  assert(data && typeof data === "object");
  assert(count(data.today?.pageviews) && count(data.today?.visitors));
  assert(count(data.totals?.pageviews) && count(data.totals?.feedback) && count(data.totals?.pending));
  assert(Array.isArray(data.series) && data.series.length === days);
  assert(data.series.every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.date) && count(day.pageviews) && count(day.visitors)));
  assert(Array.isArray(data.pages) && data.pages.every((page) => typeof page.path === "string" && count(page.pageviews)));
  assert(data.startedAt === null || (typeof data.startedAt === "string" && Number.isFinite(Date.parse(data.startedAt))));
}

async function request(url, options = {}) {
  responseStatus = undefined;
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.any([timeout, AbortSignal.timeout(15_000)]),
  });
  responseStatus = response.status;
  return response;
}

function databaseHeaders(key) {
  return {
    apikey: key,
    ...(key.split(".").length === 3 ? { authorization: `Bearer ${key}` } : {}),
    "content-type": "application/json",
  };
}

try {
  assert(positional.length <= 1);
  assert([...flags].every((flag) => ["--database-only", "--write-acceptance"].includes(flag)));
  assert(!(databaseOnly && writeAcceptance));
  const base = new URL(positional[0] || "http://127.0.0.1:32024");
  assert(["http:", "https:"].includes(base.protocol) && !base.username && !base.password);
  // The authenticated check is intended for loopback/SSH tunnels or trusted TLS.
  assert(databaseOnly || base.protocol === "https:" || ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));
  const databaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
  assert.equal(databaseUrl.protocol, "https:");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  assert(serviceKey);
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim();
  const database = (path, key = serviceKey, options = {}) => request(new URL(`/rest/v1/${path}`, databaseUrl), {
    ...options,
    headers: { ...databaseHeaders(key), ...options.headers },
  });

  check = "database_service_tables";
  for (const [table, column] of Object.entries(tables)) {
    const response = await database(`${table}?select=${column}&limit=1`);
    assert.equal(response.status, 200);
    assert(Array.isArray(await response.json()));
  }
  report(check, { tables: Object.keys(tables).length });

  check = "database_service_dashboard";
  const databaseDashboard = await database("rpc/get_admin_dashboard", serviceKey, { method: "POST", body: JSON.stringify({ p_days: 7 }) });
  assert.equal(databaseDashboard.status, 200);
  validDashboard(await databaseDashboard.json(), 7);
  report(check);

  let anonPermissions = "not_configured";
  if (anonKey) {
    check = "database_anon_denied";
    assert.notEqual(anonKey, serviceKey);
    for (const [table, column] of Object.entries(tables)) {
      const response = await database(`${table}?select=${column}&limit=1`, anonKey);
      assert([401, 403].includes(response.status));
      await response.body?.cancel();
    }
    // Null inputs are deliberately invalid: if an execute grant regresses, these
    // probes fail without creating feedback, visit or login-limit records.
    for (const [rpc, body] of Object.entries(deniedRpcInputs)) {
      const response = await database(`rpc/${rpc}`, anonKey, { method: "POST", body: JSON.stringify(body) });
      assert([401, 403].includes(response.status));
      await response.body?.cancel();
    }
    anonPermissions = "ok";
    report(check, { tables: Object.keys(tables).length, functions: Object.keys(deniedRpcInputs).length });
  } else {
    console.log(JSON.stringify({ check: "database_anon_denied", status: "not_configured" }));
  }

  if (!databaseOnly) {
    check = "admin_configuration";
    const code = (process.env.ADMIN_ACCESS_CODE || process.env.ADMIN_REVIEW_ACCESS_CODE || process.env.ADMIN_REVIEW_CODE || "").trim();
    assert(code.length >= 8);
    const adminOrigin = new URL(process.env.ADMIN_SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim() || base.origin).origin;
    const publicOrigin = new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || base.origin).origin;
    const app = (path, options = {}) => request(new URL(path, base), options);

    check = "admin_anonymous_denied";
    for (const path of ["/api/admin/dashboard", "/api/admin/feedback"]) {
      const response = await app(path);
      assert.equal(response.status, 401);
      noStore(response);
      await response.body?.cancel();
    }
    const anonymousAuth = await app("/api/admin/auth");
    assert.equal(anonymousAuth.status, 200);
    noStore(anonymousAuth);
    const anonymousState = await anonymousAuth.json();
    assert.equal(anonymousState.authenticated, false);
    assert.equal(anonymousState.configured, true);
    report(check);

    check = "admin_login";
    const login = await app("/api/admin/auth", {
      method: "POST",
      headers: { "content-type": "application/json", origin: adminOrigin },
      body: JSON.stringify({ code }),
    });
    assert.equal(login.status, 200);
    noStore(login);
    assert.equal((await login.json()).authenticated, true);
    const cookieHeader = login.headers.getSetCookie().find((value) => value.startsWith("scu24h_admin="));
    assert(cookieHeader && /;\s*HttpOnly(?:;|$)/i.test(cookieHeader) && /;\s*SameSite=Strict(?:;|$)/i.test(cookieHeader));
    assert(/;\s*Path=\/(?:;|$)/i.test(cookieHeader) && /;\s*Max-Age=28800(?:;|$)/i.test(cookieHeader));
    if (adminOrigin.startsWith("https:")) assert(/;\s*Secure(?:;|$)/i.test(cookieHeader));
    const cookie = cookieHeader.split(";")[0];
    const privateRequest = (path, options = {}) => app(path, {
      ...options,
      headers: { cookie, origin: adminOrigin, ...options.headers },
    });
    report(check);

    check = "admin_authenticated_data";
    for (const days of [7, 30]) {
      const response = await privateRequest(`/api/admin/dashboard?days=${days}`);
      assert.equal(response.status, 200);
      noStore(response);
      validDashboard(await response.json(), days);
    }
    const feedback = await privateRequest("/api/admin/feedback?status=all&page=1");
    assert.equal(feedback.status, 200);
    noStore(feedback);
    const inbox = await feedback.json();
    assert(Array.isArray(inbox.items) && inbox.items.length <= 20);
    assert(Number.isSafeInteger(inbox.total) && inbox.total >= 0 && inbox.page === 1 && inbox.pageSize === 20);
    report(check);

    if (writeAcceptance) {
      check = "public_feedback_idempotency";
      const requestId = randomUUID();
      const body = JSON.stringify({ requestId, message: "【系统上线验收】反馈提交、重复请求和后台处理流程测试，已归档。", email: "", hp: "", pagePath: "/feedback" });
      const ownRows = async () => {
        const response = await database(`feedback_messages?select=id,status,admin_note&request_id=eq.${requestId}&limit=2`);
        assert.equal(response.status, 200);
        const rows = await response.json();
        assert(Array.isArray(rows));
        return rows;
      };
      assert.equal((await ownRows()).length, 0);
      let acceptedRows;
      let primaryFailure;
      // Archive even if a later assertion fails after a successful submission.
      try {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const response = await app("/api/feedback", { method: "POST", headers: { "content-type": "application/json", origin: publicOrigin }, body });
          assert.equal(response.status, 201);
          noStore(response);
          assert.equal((await response.json()).ok, true);
          acceptedRows = await ownRows();
          assert.equal(acceptedRows.length, 1);
        }
        report(check, { submissions: 2, stored: 1 });
      } catch (error) {
        primaryFailure = { error, check, responseStatus };
      } finally {
        acceptedRows = await ownRows();
        if (acceptedRows.length === 1) {
          check = "admin_feedback_archive";
          const adminNote = "系统上线验收记录，已完成提交、去重及后台处理验证。";
          const updated = await privateRequest("/api/admin/feedback", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id: acceptedRows[0].id, status: "dismissed", adminNote }),
          });
          assert.equal(updated.status, 200);
          noStore(updated);
          assert.equal((await updated.json()).ok, true);
          const archived = await ownRows();
          assert.equal(archived.length, 1);
          assert.equal(archived[0].status, "dismissed");
          assert.equal(archived[0].admin_note, adminNote);
          report(check, { archived: 1 });
        }
      }
      if (primaryFailure) {
        check = primaryFailure.check;
        responseStatus = primaryFailure.responseStatus;
        throw primaryFailure.error;
      }
    }

    check = "admin_logout";
    const logout = await privateRequest("/api/admin/auth", { method: "DELETE" });
    assert.equal(logout.status, 200);
    noStore(logout);
    assert.equal((await logout.json()).authenticated, false);
    const clearedCookie = logout.headers.getSetCookie().find((value) => value.startsWith("scu24h_admin="));
    assert(clearedCookie && /^scu24h_admin=;/.test(clearedCookie) && /;\s*Max-Age=0(?:;|$)/i.test(clearedCookie));
    const afterLogout = await app("/api/admin/dashboard");
    assert.equal(afterLogout.status, 401);
    noStore(afterLogout);
    await afterLogout.body?.cancel();
    // Sessions are stateless: logout clears the browser cookie, rather than
    // revoking a copied token that remains valid until its eight-hour expiry.
    report(check);
  }

  console.log(JSON.stringify({ check: "admin_feedback_acceptance", status: "ok", databaseOnly, writeAcceptance, anonPermissions }));
} catch {
  console.error(JSON.stringify({ check, status: "failed", ...(responseStatus ? { responseStatus } : {}) }));
  process.exitCode = 1;
}
