// CI backstop for the "no attribution lines" rule (owner decision, PLAN.md section 8 item 8).
//
// Scans the commit messages of the PR range and the PR body, never repository files (the plan
// documents quote the rule in prose and must not be flagged). Fails on:
//   - a `Co-Authored-By:` trailer (any case) naming Claude or Anthropic on the same line;
//   - a "Generated with ... Claude Code" line (any case, with or without a Markdown link or emoji).
// A trailer for a human co-author is fine.
//
// Usage (CI): node tools/check-attribution.mjs
//   env GITHUB_EVENT_NAME=pull_request  required, otherwise the check is skipped
//   env PR_BODY                         the pull request description
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const RULES = [
  {
    name: "co-authored-by trailer naming Claude or Anthropic",
    pattern: /co-authored-by:[^\n]*\b(?:claude|anthropic)/i,
  },
  {
    name: "Generated with Claude Code line",
    pattern: /generated with\b[^\n]*\bclaude code/i,
  },
];

/**
 * Find attribution lines in a block of text (commit messages or a PR body).
 * @param {string} text
 * @returns {{rule: string, line: number, text: string}[]} one entry per offending line; empty when clean
 */
export function findAttribution(text) {
  const found = [];
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((line, i) => {
    for (const rule of RULES) {
      if (rule.pattern.test(line)) {
        found.push({ rule: rule.name, line: i + 1, text: line.trim() });
      }
    }
  });
  return found;
}

function report(source, findings) {
  for (const f of findings) {
    console.error(`${source}, line ${f.line}: ${f.rule}: ${f.text}`);
  }
}

/**
 * Run the check against the commit range and the PR body.
 * @param {{env?: NodeJS.ProcessEnv, readCommits?: () => string}} [options]
 * @returns {number} process exit code
 */
export function run({ env = process.env, readCommits = defaultReadCommits } = {}) {
  if (env.GITHUB_EVENT_NAME !== "pull_request") {
    console.log("check-attribution: not a pull_request event, skipped.");
    return 0;
  }
  const commitFindings = findAttribution(readCommits());
  const bodyFindings = findAttribution(env.PR_BODY ?? "");
  report("commit messages", commitFindings);
  report("PR body", bodyFindings);
  if (commitFindings.length || bodyFindings.length) {
    console.error("check-attribution: FAILED. Remove the attribution lines from the commits and the PR body.");
    return 1;
  }
  console.log("check-attribution: ok.");
  return 0;
}

function defaultReadCommits() {
  return execFileSync("git", ["log", "origin/main..HEAD", "--format=%B"], { encoding: "utf8" });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(run());
}
