import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const severity = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };
export function assessAudit(report) {
  assert.equal(report?.auditReportVersion, 2, "Unsupported npm audit report");
  assert.ok(!report.error && report.vulnerabilities && typeof report.vulnerabilities === "object"
    && !Array.isArray(report.vulnerabilities), "npm audit did not return a valid vulnerability report");
  const entries = Object.entries(report.vulnerabilities);
  const counts = Object.fromEntries(Object.keys(severity).map((level) => [level, 0]));
  for (const [name, item] of entries) {
    assert.ok(item && item.name === name && Object.hasOwn(severity, item.severity)
      && Array.isArray(item.via) && item.via.length > 0
      && Array.isArray(item.nodes) && item.nodes.length > 0, `Invalid audit entry: ${name}`);
    counts[item.severity]++;
  }
  for (const [level, count] of Object.entries(counts)) {
    assert.equal(report.metadata?.vulnerabilities?.[level], count, "Incomplete npm audit report");
  }
  assert.equal(report.metadata.vulnerabilities.total, entries.length, "Incomplete npm audit report");

  const blocked = entries.filter(([, item]) => severity[item.severity] >= severity.high)
    .map(([name]) => name);
  return { blocked, counts };
}

function audit() {
  assert.ok(process.env.npm_execpath, "Run npm run audit:security");
  const result = spawnSync(process.execPath,
    [process.env.npm_execpath, "audit", "--json", "--audit-level=high"],
    { cwd: root, encoding: "utf8", timeout: 120000, maxBuffer: 10 * 1024 * 1024 });
  assert.ok(!result.error && [0, 1].includes(result.status), `npm audit failed: ${result.error || result.stderr}`);
  mkdirSync(join(root, ".runtime/security"), { recursive: true });
  writeFileSync(join(root, ".runtime/security/npm-audit.json"), result.stdout);
  const report = JSON.parse(result.stdout);
  const assessment = assessAudit(report);
  assert.equal(result.status, assessment.counts.high + assessment.counts.critical > 0 ? 1 : 0,
    "npm audit exit status does not match its report");
  console.log("npm audit findings:", report.metadata.vulnerabilities);
  assert.equal(assessment.blocked.length, 0,
    `Unmitigated high/critical vulnerabilities: ${assessment.blocked.join(", ")}`);
  console.log("Security audit passed: no unmitigated high/critical findings.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === "audit") audit();
    else throw new Error("Use audit");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
