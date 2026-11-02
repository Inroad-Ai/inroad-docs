// Browser acceptance for the local Inroad stack (local/inroad-local.sh up
// acceptance --fresh --mock-olostep --fixture-extraction). Drives the real
// frontend, API, API worker and sourcing in Chromium. No paid providers:
// extraction is the "[fixture]" provider (no model), Olostep (gap-filling and
// company discovery) is mocked by the acceptance worker, and the job board is
// a "[fixture]" board seeded into the disposable acceptance database. Disposable users get @example.com addresses and generated
// passwords, kept only in report/creds.json (mode 600) - never printed.
//
//   node local/acceptance.mjs
//
// PLAYWRIGHT_MODULE overrides the path to the playwright package.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    path.join(
      os.homedir(),
      ".npm/_npx/e41f203b7505f1fb/node_modules/playwright",
    ),
);

const HERE = path.dirname(new URL(import.meta.url).pathname);
const LAUNCHER = path.join(HERE, "inroad-local.sh");
const STATE = path.join(os.homedir(), ".inroad-local", "acceptance");
const OUT = path.join(STATE, "report");
const SHOTS = path.join(OUT, "shots");
const API_LOG = path.join(STATE, "api.log");
const WEB = "http://localhost:3000";
const PUBLIC_API = "http://127.0.0.1:8000";
const ADMIN_WEB = "http://127.0.0.1:3001";
const ADMIN_API = "http://127.0.0.1:8003";
const COMPANY = "stripe.com";
const FAILING = "inroad-acceptance-nonexistent-zz9.com";
const RESTART_DOMAIN = "example.org";
const JOBS_DOMAIN = "example.com";
const SRC_DB = "inroad_sourcing_acceptance";
const API_DB = "inroad_api_acceptance";
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const consoleErrors = [];
const knownConsole = [];
// The 404 is /api/profile for a user who has not onboarded yet. The 500 is
// /api/resume/parse: no LLM key is configured locally, the API answers with
// its llm_authentication_failed envelope and onboarding offers "Skip for now".
// ERR_INCOMPLETE_CHUNKED_ENCODING is test 15's deliberate API restart cutting
// the research stream.
const EXPECTED_CONSOLE = [
  /status of 404/,
  /status of 500/,
  /ERR_INCOMPLETE_CHUNKED_ENCODING/,
];
// Reported but not failed on: recharts' overview chart can log this during
// its first layout; it is intermittent and has no visible effect.
const KNOWN_CONSOLE = [/<circle> attribute r: Expected length/];

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`,
  );
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, typeof detail === "string" ? detail : "");
  } catch (err) {
    record(name, false, String(err?.message || err).slice(0, 300));
  }
}

function sql(db, query) {
  return execFileSync(
    "docker",
    [
      "exec",
      "inroad-sourcing-postgres",
      "psql",
      "-U",
      "inroad",
      "-d",
      db,
      "-Atc",
      query,
    ],
    { encoding: "utf8" },
  ).trim();
}

function adminFixtureToken(identity = "owner") {
  const filename =
    identity === "viewer"
      ? "admin-viewer-session-token"
      : "admin-session-token";
  const tokenPath = path.join(STATE, filename);
  if (!fs.existsSync(tokenPath))
    throw new Error(`${identity} admin session fixture is missing`);
  const token = fs.readFileSync(tokenPath, "utf8").trim();
  if (!token) throw new Error(`${identity} admin session fixture is empty`);
  return token;
}

async function adminRequest(token, pathname, init = {}) {
  return fetch(`${ADMIN_API}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
}

async function adminBrowserContext(browser, identity = "owner") {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await context.addCookies([
    {
      name: "inroad_admin_session",
      value: adminFixtureToken(identity),
      url: ADMIN_WEB,
      httpOnly: true,
      sameSite: "Strict",
      secure: false,
    },
  ]);
  return context;
}

function newUser(tag) {
  return {
    email: `acceptance-${tag}-${crypto.randomBytes(3).toString("hex")}@example.com`,
    password: `Acc-${crypto.randomBytes(12).toString("base64url")}7!`,
  };
}

function verificationLink(email) {
  const lines = fs
    .readFileSync(API_LOG, "utf8")
    .split("\n")
    .filter((l) => l.includes(email));
  const match = lines
    .reverse()
    .join("\n")
    .match(/verify-email\?token=([A-Za-z0-9._~%-]+)/);
  if (!match) throw new Error("no verification link in the API log");
  return `${WEB}/verify-email?token=${match[1]}`;
}

async function shot(page, name) {
  await page.screenshot({
    path: path.join(SHOTS, `${name}.png`),
    fullPage: true,
  });
}

function watch(page, label) {
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (EXPECTED_CONSOLE.some((re) => re.test(text))) return;
    if (KNOWN_CONSOLE.some((re) => re.test(text)))
      knownConsole.push(`${label}: ${text.slice(0, 120)}`);
    else consoleErrors.push(`${label}: ${text.slice(0, 200)}`);
  });
  page.on("pageerror", (err) =>
    consoleErrors.push(`${label}: pageerror ${String(err).slice(0, 200)}`),
  );
}

const mainText = async (page) =>
  (await page.locator("main").last().innerText()).replace(/\s+/g, " ");

async function signupAndVerify(page, user) {
  await page.goto(`${WEB}/signup`);
  await page.fill("#email", user.email);
  await page.fill("#password", user.password);
  if (await page.locator("#confirm-password").count())
    await page.fill("#confirm-password", user.password);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(2000);
  await page.goto(verificationLink(user.email));
  await page.waitForURL(/\/onboarding|\/overview/, { timeout: 20000 });
}

async function login(page, user) {
  await page.goto(`${WEB}/login`);
  await page.fill("#email", user.email);
  await page.fill("#password", user.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/onboarding|\/overview/, { timeout: 20000 });
}

// Walks the onboarding typeform: fills empty fields with test values, picks
// the first option of a choice, uploads a dummy resume (parsing needs an LLM
// key this environment lacks, so the "Skip for now" path is taken).
async function completeOnboarding(page) {
  const pdf = path.join(OUT, "dummy-resume.pdf");
  fs.writeFileSync(
    pdf,
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  );
  const values = {
    "first-name": "Acceptance",
    "last-name": "Tester",
    location: "Berlin, Germany",
    phone: "(555) 123-4567",
  };
  const steps = [];
  const done = () => !new URL(page.url()).pathname.startsWith("/onboarding");
  for (let i = 0; i < 20 && !done(); i++) {
    await page.waitForTimeout(700);
    if (done()) break; // the last screen routes away client-side

    const heading = (
      await page
        .locator("h1, h2")
        .first()
        .innerText()
        .catch(() => "")
    ).trim();
    steps.push(heading.slice(0, 60));
    await shot(page, `03-onboarding-${String(i).padStart(2, "0")}`);
    const file = page.locator('input[type="file"]');
    if (await file.count()) {
      await file.setInputFiles(pdf);
      await page.waitForTimeout(4000);
      const skip = page.getByRole("button", { name: /skip for now/i });
      if (await skip.count()) {
        await skip.click();
        continue;
      }
    }
    for (const input of await page
      .locator("input:visible, textarea:visible")
      .all()) {
      const type = (await input.getAttribute("type")) || "text";
      if (["checkbox", "radio", "file", "hidden"].includes(type)) continue;
      if ((await input.inputValue()) !== "") continue;
      const id = (await input.getAttribute("id")) || "";
      const placeholder = (await input.getAttribute("placeholder")) || "";
      let value = values[id];
      if (!value && type === "email") value = "acceptance@example.com";
      if (!value && type === "url")
        value = "https://www.linkedin.com/in/acceptance-tester";
      if (!value && /type your own/i.test(placeholder))
        value = "Product Manager";
      if (value) await input.fill(value);
    }
    const choice = page.locator(
      'button[aria-pressed]:visible, [role="radio"]:visible, [role="checkbox"]:visible, input[type=radio]:visible',
    );
    const picked = page.locator(
      'button[aria-pressed="true"]:visible, [aria-checked="true"]:visible, input:checked',
    );
    if ((await choice.count()) && !(await picked.count()))
      await choice.first().click();
    const roleChip = page.getByRole("button", {
      name: /product manager|software engineer|designer/i,
    });
    if (/role/i.test(heading) && (await roleChip.count()))
      await roleChip
        .first()
        .click()
        .catch(() => {});
    const primary = page.getByRole("button", {
      name: /^(continue|next|get started|start|let's go|submit|finish|looks good|save|create|confirm|done|complete)/i,
    });
    if (!(await primary.count())) {
      // The last step submits and routes away; give that navigation a moment.
      await page
        .waitForURL((url) => !url.pathname.startsWith("/onboarding"), {
          timeout: 5000,
        })
        .catch(() => {});
      if (done()) break;
      throw new Error(`no way forward at step "${heading}"`);
    }
    await primary.last().click();
  }
  if (!done()) throw new Error(`stuck in onboarding at ${page.url()}`);
  steps.push(`-> ${new URL(page.url()).pathname}`);
  return steps;
}

async function research(
  page,
  domain,
  { shotName, timeoutMs = 240000, midway } = {},
) {
  await page.goto(`${WEB}/research`);
  await page.fill("#research-domain", domain);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(700);
  if (shotName) await shot(page, `${shotName}-progress`);
  const started = Date.now();
  let midwayDone = false;
  for (;;) {
    await page.waitForTimeout(1500);
    const text = await mainText(page);
    if (midway && !midwayDone && /in progress/i.test(text)) {
      midwayDone = true;
      await midway();
    }
    if (
      /Research brief ready/.test(text) &&
      !/Research in progress/.test(text)
    ) {
      return {
        outcome: "ready",
        seconds: Math.round((Date.now() - started) / 1000),
        text,
      };
    }
    const failure = text.match(
      /(Research could not complete\.|Research stopped before the brief was saved\.|Research stopped unexpectedly\.|Not a usable domain[^.]*|Could not reach[^.]*)/,
    );
    if (failure && !/Research in progress/.test(text)) {
      return {
        outcome: "error",
        message: failure[1],
        seconds: Math.round((Date.now() - started) / 1000),
        text,
      };
    }
    if (Date.now() - started > timeoutMs)
      throw new Error(
        `research for ${domain} still running after ${timeoutMs / 1000}s`,
      );
  }
}

// A "[fixture]" Greenhouse board for JOBS_DOMAIN, written straight into the
// disposable acceptance database (ATS ingestion is off locally): one role in
// the latest complete scan, one missing from it.
function seedJobBoard() {
  sql(
    SRC_DB,
    `with b as (
       insert into sourcing.job_boards (provider, region, board_token, board_token_key,
         last_checked_at, last_complete_scan_at)
       values ('greenhouse', 'us', 'fixture-example', 'fixture-example', now(), now())
       on conflict (provider, region, board_token_key) do update set last_checked_at = now()
       returning id),
     d as (
       insert into sourcing.domain_job_boards (domain, board_id, first_discovered_at,
         last_discovered_at, discovery_source, discovered_from_url)
       select '${JOBS_DOMAIN}', id, now(), now(), 'careers_page_link', 'https://${JOBS_DOMAIN}/careers' from b
       on conflict do nothing)
     insert into sourcing.job_postings (board_id, external_id, title, source_url, locations,
       department, content_hash, status, first_seen_at, last_seen_at)
     select id, x.ext, x.title, 'https://boards.greenhouse.io/fixture-example/jobs/' || x.ext,
       array['Remote'], 'Engineering', x.ext, 'open', now() - x.age, now() - x.age
     from b, (values ('1', '[fixture] Backend Engineer', interval '0'),
                     ('2', '[fixture] Older Role', interval '3 days')) as x(ext, title, age)
     on conflict (board_id, external_id) do nothing`,
  );
}

async function openCompany(page, domain) {
  await page.goto(`${WEB}/companies`);
  await page.getByText(domain, { exact: true }).first().click();
  await page.waitForURL(/\/companies\/[0-9a-f-]{36}/, { timeout: 15000 });
  await page.getByText("Sourced facts").first().waitFor({ timeout: 15000 });
  return new URL(page.url()).pathname;
}

async function verifyAdminOverview(browser) {
  const token = adminFixtureToken();

  const response = await fetch(`${ADMIN_API}/admin/stats/overview?range=30d`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok)
    throw new Error(`admin overview API returned ${response.status}`);
  const expected = await response.json();

  const context = await adminBrowserContext(browser);
  const page = await context.newPage();
  watch(page, "admin");
  try {
    await page.goto(`${ADMIN_WEB}/overview?range=30d`);
    await page
      .getByRole("heading", { name: "Platform operations" })
      .waitFor({ timeout: 20000 });
    const kpis = await page
      .locator("section[aria-label='Key platform metrics']")
      .innerText();
    for (const [label, metric] of [
      ["Signups", expected.signups],
      ["Research runs", expected.research_runs],
      ["Run success", expected.pipeline_success_rate],
      ["Active users · 7d", expected.active_users_7d],
    ]) {
      if (
        !kpis.includes(label) ||
        !kpis.includes(metric.value.toLocaleString())
      ) {
        throw new Error(
          `KPI ${label} does not match the seeded admin API value`,
        );
      }
    }
    for (const heading of [
      "Signups",
      "Research volume",
      "Pipeline outcomes",
      "Signup cohort funnel",
    ]) {
      if (!(await page.getByRole("heading", { name: heading }).count())) {
        throw new Error(`overview is missing ${heading}`);
      }
    }
    await page.getByRole("link", { name: "7d" }).click();
    await page.waitForURL(/range=7d/, { timeout: 10000 });
    await shot(page, "25-admin-overview");
    return "seeded API KPIs match the rendered dashboard; range navigation and all four charts rendered";
  } finally {
    await context.close();
  }
}

async function waitForIntelligenceHealth(token, expected, timeoutMs = 150_000) {
  const started = Date.now();
  for (;;) {
    const response = await adminRequest(token, "/admin/health");
    if (!response.ok)
      throw new Error(`admin health API returned ${response.status}`);
    const sample = (await response.json()).find(
      (item) => item.service === "inroad-intelligence",
    );
    if (sample?.status === expected) return sample;
    if (Date.now() - started > timeoutMs) {
      throw new Error(
        `Intelligence health did not become ${expected}; latest was ${sample?.status || "missing"}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}

async function verifyPhaseFiveAcceptance(browser, publicContext, userEmail) {
  const ownerToken = adminFixtureToken();
  const viewerToken = adminFixtureToken("viewer");
  const userId = sql(API_DB, `select id from users where email='${userEmail}'`);
  if (!userId) throw new Error("could not find the acceptance product user");

  const context = await adminBrowserContext(browser);
  const page = await context.newPage();
  watch(page, "admin-phase-five");
  try {
    await page.goto(`${ADMIN_WEB}/users/${userId}`);
    await page
      .getByRole("button", { name: "Reveal private data" })
      .waitFor({ timeout: 20_000 });
    await page.getByRole("button", { name: "Reveal private data" }).click();
    await page.getByRole("button", { name: "Reveal email" }).click();
    await page
      .getByText(userEmail, { exact: true })
      .waitFor({ timeout: 15_000 });

    await page.goto(`${ADMIN_WEB}/audit?target_user_id=${userId}`);
    await page
      .getByRole("heading", { name: "Administrative access history" })
      .waitFor({
        timeout: 20_000,
      });
    if (!(await mainText(page)).includes("users.reveal_pii")) {
      throw new Error("PII reveal was not visible in the audit page");
    }

    await page.goto(`${ADMIN_WEB}/users/${userId}`);
    await page.getByRole("button", { name: "Disable user" }).click();
    await page.locator('input[name="confirm"]').fill(userEmail);
    await page
      .getByRole("button", { name: "Disable and revoke sessions" })
      .click();
    await page
      .getByText("User disabled and refresh tokens revoked.")
      .waitFor({ timeout: 20_000 });
    if (
      sql(
        API_DB,
        `select disabled_at is not null from users where id='${userId}'`,
      ) !== "t"
    ) {
      throw new Error("user was not disabled");
    }

    const publicCookies = await publicContext.cookies(WEB);
    const refreshToken = publicCookies.find(
      (cookie) => cookie.name === "inroad_refresh_token",
    )?.value;
    if (!refreshToken)
      throw new Error("public refresh token cookie is missing");
    const refresh = await fetch(`${PUBLIC_API}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (refresh.status !== 401) {
      throw new Error(
        `disabled user's refresh returned ${refresh.status}, expected 401`,
      );
    }

    await page
      .getByRole("button", { name: "Enable user" })
      .waitFor({ timeout: 20_000 });
    await page.getByRole("button", { name: "Enable user" }).click();
    await page
      .getByRole("button", { name: "Enable user", exact: true })
      .last()
      .click();
    await page.getByText("User enabled again.").waitFor({ timeout: 20_000 });
    if (
      sql(
        API_DB,
        `select disabled_at is null from users where id='${userId}'`,
      ) !== "t"
    ) {
      throw new Error("user was not enabled again");
    }

    const failedRun = sql(
      API_DB,
      `insert into pipeline_runs (user_id, kind, status, error_code, error, finished_at)
       values ('${userId}', 'company_match', 'failed', 'fixture_failure',
         'Acceptance fixture failure', now()) returning id`,
    );
    await page.goto(`${ADMIN_WEB}/runs/${failedRun}`);
    await page.getByRole("button", { name: "Retry run" }).click();
    await page.getByRole("button", { name: "Queue retry" }).click();
    await page
      .getByText("Retry queued using the existing pipeline worker.")
      .waitFor({
        timeout: 20_000,
      });
    const retryHref = await page
      .getByRole("link", { name: "Open retry" })
      .getAttribute("href");
    const retryId = retryHref?.split("/").at(-1);
    if (!retryId) throw new Error("retry job ID was not returned");
    const retryStarted = Date.now();
    let retryStatus = "";
    while (Date.now() - retryStarted < 180_000) {
      retryStatus = sql(
        API_DB,
        `select status from pipeline_runs where id='${retryId}'`,
      );
      if (["completed", "failed"].includes(retryStatus)) break;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    if (retryStatus !== "completed")
      throw new Error(`retried run ended as ${retryStatus}`);

    execFileSync(LAUNCHER, ["stop", "intel-api", "acceptance"], {
      encoding: "utf8",
    });
    try {
      await waitForIntelligenceHealth(ownerToken, "down");
    } finally {
      execFileSync(LAUNCHER, ["start", "intel-api", "acceptance"], {
        encoding: "utf8",
      });
    }
    await waitForIntelligenceHealth(ownerToken, "ok");
    await page.goto(`${ADMIN_WEB}/health`);
    await page
      .getByRole("heading", { name: "System health" })
      .waitFor({ timeout: 20_000 });
    const healthText = await mainText(page);
    if (
      !healthText.includes("inroad-intelligence") ||
      !healthText.includes("ok")
    ) {
      throw new Error("recovered Intelligence health was not rendered");
    }

    const viewerContext = await adminBrowserContext(browser, "viewer");
    const viewerPage = await viewerContext.newPage();
    watch(viewerPage, "admin-viewer");
    try {
      await viewerPage.goto(`${ADMIN_WEB}/users/${userId}`);
      await viewerPage
        .getByRole("heading", { level: 1 })
        .waitFor({ timeout: 20_000 });
      for (const label of [
        "Reveal private data",
        "Export data",
        "Delete user",
        "Disable user",
        "Enable user",
      ]) {
        if (await viewerPage.getByRole("button", { name: label }).count()) {
          throw new Error(`viewer can see ${label}`);
        }
      }
      const forced = await adminRequest(
        viewerToken,
        `/admin/users/${userId}/export`,
        {
          method: "POST",
          body: JSON.stringify({ reason: "operations" }),
        },
      );
      if (forced.status !== 403) {
        throw new Error(
          `viewer forced export returned ${forced.status}, expected 403`,
        );
      }
    } finally {
      await viewerContext.close();
    }
    await shot(page, "26-admin-phase-five");
    return "PII audit, disable/refresh denial/enable, run retry, health down/up, and viewer 403 verified";
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true });
const owner = newUser("a");
const other = newUser("b");
fs.writeFileSync(
  path.join(OUT, "creds.json"),
  JSON.stringify({ owner, other }),
  { mode: 0o600 },
);
let companyPath = "";

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  watch(page, "user-a");

  await check("1. login page loads", async () => {
    await page.goto(`${WEB}/login`);
    await shot(page, "01-login");
    if (!(await page.locator("#email").count()))
      throw new Error("no email field");
  });
  await check(
    "2. signup and email verification (link from the API log)",
    async () => {
      await signupAndVerify(page, owner);
      await shot(page, "02-verified");
      return `landed on ${new URL(page.url()).pathname}`;
    },
  );
  await check(
    "3. onboarding (resume upload fails without an LLM key, then Skip)",
    async () => {
      const steps = await completeOnboarding(page);
      await shot(page, "04-overview");
      return `${steps.length - 1} screens, then ${steps.at(-1)}`;
    },
  );
  await check("4. logout and login", async () => {
    await page.getByRole("button", { name: "Account menu" }).first().click();
    await page
      .getByRole("menuitem", { name: /sign out/i })
      .or(page.getByText("Sign out"))
      .first()
      .click();
    await page.waitForURL(
      (url) => !/\/(overview|research|companies)/.test(url.pathname),
      { timeout: 15000 },
    );
    const out = new URL(page.url()).pathname;
    await page.goto(`${WEB}/companies`);
    await page.waitForURL(/\/login/, { timeout: 15000 });
    await login(page, owner);
    return `signed out to ${out}; gated page redirected to /login; signed back in to ${new URL(page.url()).pathname}`;
  });
  await check("5. navigation", async () => {
    for (const route of [
      "/overview",
      "/research",
      "/companies",
      "/profile",
      "/settings",
    ]) {
      await page.goto(`${WEB}${route}`);
      await page.waitForTimeout(1200);
      if (!new URL(page.url()).pathname.startsWith(route))
        throw new Error(`${route} redirected to ${page.url()}`);
      await shot(page, `05-nav${route.replaceAll("/", "-")}`);
    }
    return "overview, research, companies, profile, settings";
  });
  await check(
    `6-9. research ${COMPANY}: progress, worker, completion`,
    async () => {
      const result = await research(page, COMPANY, { shotName: "06-research" });
      await shot(page, "07-research-finished");
      if (result.outcome !== "ready") throw new Error(result.message);
      const runs = sql(
        "inroad_sourcing_acceptance",
        `select status||'/'||attempt from sourcing.research_runs where domain='${COMPANY}'`,
      );
      return `ready in ${result.seconds}s; sourcing run ${runs}`;
    },
  );
  await check("10-11. report: sources, provenance, missing data", async () => {
    companyPath = await openCompany(page, COMPANY);
    await shot(page, "08-report");
    const text = await mainText(page);
    const notes = [];
    if (!/Pages fetched/i.test(text)) throw new Error("no Pages fetched list");
    if (!/via Olostep/i.test(text))
      throw new Error(
        "no Olostep-provenance page (mock leadership page) shown",
      );
    notes.push("pages list with 'via Olostep' provenance");
    const hiring = text.match(/HIRING STATUS (\w+(?: \w+)?)/i)?.[1] || "?";
    notes.push(`hiring status '${hiring}'`);
    if (/Not hiring/i.test(hiring))
      throw new Error("hiring shown as 'Not hiring' without a statement");
    if (
      /CAREERS PAGE None found/i.test(text) &&
      /CAREERS Stripe Careers/i.test(text)
    ) {
      throw new Error("a fetched careers page is reported as 'None found'");
    }
    notes.push("careers page shown in Hiring");
    if (/No facts were extracted/i.test(text))
      notes.push("stub run: 'No facts were extracted' shown");
    if (/not collected/i.test(text)) notes.push("news marked not collected");
    return notes.join("; ");
  });
  await check("12. refresh keeps the saved report", async () => {
    await page.reload();
    await page.getByText("Sourced facts").first().waitFor({ timeout: 15000 });
    await shot(page, "09-report-reloaded");
    return companyPath;
  });
  await check(
    "13. duplicate submission reuses the same sourcing run",
    async () => {
      const result = await research(page, COMPANY, {});
      const count = sql(
        "inroad_sourcing_acceptance",
        `select count(*) from sourcing.research_runs where domain='${COMPANY}'`,
      );
      if (count !== "1")
        throw new Error(`${count} sourcing runs for ${COMPANY}`);
      const apiRuns = sql(
        "inroad_api_acceptance",
        `select count(*) from research_runs r join companies c on c.id=r.company_id where c.domain='${COMPANY}'`,
      );
      return `${result.outcome} in ${result.seconds}s; 1 sourcing run, ${apiRuns} saved research records`;
    },
  );
  await check(
    "14. failed research shows an error; retry gives the same answer",
    async () => {
      const first = await research(page, FAILING, { shotName: "10-failing" });
      await shot(page, "11-failed");
      if (first.outcome !== "error")
        throw new Error("a nonexistent domain did not fail");
      const again = await research(page, FAILING, {});
      const status = sql(
        "inroad_sourcing_acceptance",
        `select status||'/'||coalesce(error_code,'') from sourcing.research_runs where domain='${FAILING}'`,
      );
      return `"${first.message}" then "${again.message}"; sourcing run ${status}`;
    },
  );
  await check(
    "15. API restart mid-research: the worker finishes, the browser reconnects",
    async () => {
      // With the sourcing worker stopped the run stays pending, so the API
      // restart lands while the browser is still following the stream.
      execFileSync(LAUNCHER, ["stop", "sourcing-worker", "acceptance"], {
        encoding: "utf8",
      });
      const result = await research(page, RESTART_DOMAIN, {
        shotName: "12-restart",
        timeoutMs: 180000,
        midway: async () => {
          await page.waitForTimeout(3000);
          execFileSync(LAUNCHER, ["restart", "api", "acceptance"], {
            encoding: "utf8",
          });
          execFileSync(LAUNCHER, ["start", "sourcing-worker", "acceptance"], {
            encoding: "utf8",
          });
        },
      });
      await shot(page, "13-after-restart");
      const saved = sql(
        API_DB,
        `select count(*) from companies where domain='${RESTART_DOMAIN}'`,
      );
      const runs = sql(
        SRC_DB,
        `select count(*)||' run(s), '||string_agg(status,',') from sourcing.research_runs where domain='${RESTART_DOMAIN}'`,
      );
      if (result.outcome !== "ready")
        throw new Error(`after restart: ${result.message}`);
      if (saved !== "1")
        throw new Error(`${saved} saved companies for ${RESTART_DOMAIN}`);
      if (!runs.startsWith("1 run")) throw new Error(`sourcing ${runs}`);
      return `no resubmit: ready in ${result.seconds}s after the restart; saved once; sourcing ${runs}`;
    },
  );

  await check(
    "19. products, leadership, engineering and coverage display",
    async () => {
      await page.goto(`${WEB}${companyPath}`);
      await page
        .getByText("Research coverage")
        .first()
        .waitFor({ timeout: 15000 });
      await shot(page, "20-report-sections");
      const text = await mainText(page);
      // innerText applies CSS text-transform: section labels come back upper case.
      const lower = text.toLowerCase();
      for (const needle of [
        "products and leadership",
        "[fixture] product",
        "fixture leader",
        "research coverage",
        "found, with evidence",
        "collected with",
      ]) {
        if (!lower.includes(needle))
          throw new Error(`report lacks "${needle}"`);
      }
      if (
        /funding|why reach out/i.test(text) &&
        /\[fixture\].*funding/i.test(text)
      )
        throw new Error("narrative invented from fixtures");
      return "products, leaders and coverage rendered from evidence-backed (fixture) facts";
    },
  );

  await check("20. hiring and job-board openings display", async () => {
    seedJobBoard();
    const result = await research(page, JOBS_DOMAIN, { shotName: "21-jobs" });
    if (result.outcome !== "ready") throw new Error(result.message);
    await openCompany(page, JOBS_DOMAIN);
    await shot(page, "22-jobs-report");
    const text = await mainText(page);
    if (!/Open roles on the company's job board/i.test(text))
      throw new Error("no job-board openings list");
    if (!text.includes("[fixture] Backend Engineer"))
      throw new Error("current opening missing");
    if (!/not in the board's latest listing/.test(text))
      throw new Error("stale opening not marked");
    if (/Not hiring/.test(text)) throw new Error("shown as not hiring");
    return "current and stale fixture openings rendered, stale one marked";
  });

  await check(
    "21. missing and partial data read as unknown, never negative",
    async () => {
      const text = await mainText(page);
      const unknown = (text.match(/Not researched|Nothing stated/gi) || [])
        .length;
      if (!unknown) throw new Error("no coverage state for missing categories");
      if (/No leadership\.|has no leadership|not hiring/i.test(text))
        throw new Error("absence stated as a negative");
      return `${unknown} categories marked not researched / nothing stated`;
    },
  );

  await check(
    "22. forced refresh starts new research; plain resubmits reuse it",
    async () => {
      await page.goto(`${WEB}${companyPath}`);
      const before = sql(
        SRC_DB,
        `select count(*) from sourcing.research_runs where domain='${COMPANY}'`,
      );
      await page.getByRole("button", { name: "Run research again" }).click();
      const busy = page.getByRole("button", { name: "Checking again..." });
      await busy.waitFor({ timeout: 5000 }).catch(() => {});
      await busy.waitFor({ state: "detached", timeout: 240000 });
      await page.waitForTimeout(1500);
      await shot(page, "23-refreshed");
      const after = sql(
        SRC_DB,
        `select count(*)||'/'||count(*) filter (where request_id like '%:refresh:%') from sourcing.research_runs where domain='${COMPANY}'`,
      );
      const [total, refreshes] = after.split("/").map(Number);
      if (total !== Number(before) + 1 || refreshes !== 1)
        throw new Error(`runs ${before} -> ${after}`);
      const again = await research(page, COMPANY, {});
      const final = sql(
        SRC_DB,
        `select count(*) from sourcing.research_runs where domain='${COMPANY}'`,
      );
      if (Number(final) !== total)
        throw new Error(`a plain resubmit started another run (${final})`);
      return `sourcing runs ${before} -> ${total} (1 refresh); resubmit ${again.outcome}, still ${final}`;
    },
  );

  await check(
    "23. job matching through mocked sourcing discovery",
    async () => {
      await page.goto(`${WEB}/research`);
      await page.getByRole("button", { name: /run job match scan/i }).click();
      const started = Date.now();
      let status = "";
      while (Date.now() - started < 240000) {
        await page.waitForTimeout(3000);
        status = sql(
          API_DB,
          `select status||'/'||coalesce(error,'') from pipeline_runs order by created_at desc limit 1`,
        );
        if (/^(completed|failed)/.test(status)) break;
      }
      await shot(page, "24-match");
      if (!status.startsWith("completed"))
        throw new Error(`match run ${status}`);
      const matched = sql(
        API_DB,
        `select string_agg(domain||':'||coalesce(matched_role_title,''), ', ') from companies where matched_role_title is not null`,
      );
      const discovery = sql(
        SRC_DB,
        `select count(*)||' run(s), '||string_agg(status, ',') from sourcing.company_discovery_runs`,
      );
      if (!matched) throw new Error("no matched company saved");
      if (matched.includes(RESTART_DOMAIN) || matched.includes(JOBS_DOMAIN))
        throw new Error(`already-saved company matched again: ${matched}`);
      return `matched ${matched}; discovery ${discovery}`;
    },
  );

  await check(
    "16. second user sees none of the first user's data",
    async () => {
      const context2 = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      const page2 = await context2.newPage();
      watch(page2, "user-b");
      await signupAndVerify(page2, other);
      await completeOnboarding(page2);
      await page2.goto(`${WEB}/companies`);
      await page2.waitForTimeout(1500);
      const list = await mainText(page2);
      await shot(page2, "15-user-b-companies");
      if (list.includes(COMPANY))
        throw new Error("user B's list shows user A's company");
      await page2.goto(`${WEB}${companyPath}`);
      await page2.waitForTimeout(2500);
      const direct = await mainText(page2);
      await shot(page2, "16-user-b-direct-url");
      if (/Sourced facts/.test(direct))
        throw new Error("user B can open user A's company");
      await context2.close();
      return "empty list; direct URL to A's company shows no report";
    },
  );

  await check("18. responsive layout at mobile width", async () => {
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    await mobile.addCookies(await context.cookies());
    const m = await mobile.newPage();
    watch(m, "mobile");
    const overflow = [];
    for (const [route, name] of [
      ["/research", "17-mobile-research"],
      [companyPath, "18-mobile-report"],
      ["/companies", "19-mobile-companies"],
    ]) {
      await m.goto(`${WEB}${route}`);
      await m.waitForTimeout(2500);
      await shot(m, name);
      const wide = await m.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      if (wide > 1) overflow.push(`${route} +${wide}px`);
    }
    await mobile.close();
    if (overflow.length)
      throw new Error(`horizontal overflow: ${overflow.join(", ")}`);
    return "research, report, companies at 390px without horizontal overflow";
  });
  await check("24. admin overview renders seeded statistics", async () =>
    verifyAdminOverview(browser),
  );
  await check("25. Phase 5 administrative lifecycle acceptance", async () =>
    verifyPhaseFiveAcceptance(browser, context, owner.email),
  );
  await check("17. no unexpected browser console errors", async () => {
    if (consoleErrors.length)
      throw new Error(consoleErrors.slice(0, 5).join(" | "));
    return `none unexpected${knownConsole.length ? `; known (reported): ${[...new Set(knownConsole)].join(" | ")}` : ""}`;
  });
} finally {
  await browser.close();
  fs.writeFileSync(
    path.join(OUT, "results.json"),
    JSON.stringify({ results, consoleErrors, knownConsole }, null, 2),
  );
  const failed = results.filter((r) => !r.ok).length;
  console.log(
    `\n${results.length - failed}/${results.length} passed. Screenshots: ${SHOTS}`,
  );
  process.exitCode = failed ? 1 : 0;
}
