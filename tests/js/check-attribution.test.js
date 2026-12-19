import test from "node:test";
import assert from "node:assert/strict";
import { findAttribution, run } from "../../tools/check-attribution.mjs";

const CLAUDE_TRAILER = "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>";

test("a clean message passes", () => {
  const msg = "feat(app): add thing\n\nWhat and why.\n\nRefs the plan section about Claude Code usage in prose.\n";
  assert.deepEqual(findAttribution(msg), []);
});

test("empty and missing input pass", () => {
  assert.deepEqual(findAttribution(""), []);
  assert.deepEqual(findAttribution(undefined), []);
});

test("a Co-Authored-By trailer naming Claude fails", () => {
  const found = findAttribution(`feat: x\n\n${CLAUDE_TRAILER}\n`);
  assert.equal(found.length, 1);
  assert.equal(found[0].line, 3);
});

test("the trailer is matched case-insensitively", () => {
  assert.equal(findAttribution("co-authored-by: claude <x@y>").length, 1);
  assert.equal(findAttribution("CO-AUTHORED-BY: CLAUDE <x@y>").length, 1);
});

test("a trailer naming Anthropic or a bare Claude fails", () => {
  assert.equal(findAttribution("Co-Authored-By: Anthropic Bot <bot@example.com>").length, 1);
  assert.equal(findAttribution("Co-Authored-By: Claude").length, 1);
});

test("a trailer for a human co-author passes", () => {
  assert.deepEqual(findAttribution("Co-Authored-By: Jane Doe <jane@example.com>"), []);
  assert.deepEqual(findAttribution("co-authored-by: Jane <jane@x>\nCo-authored-by: Sam <sam@x>"), []);
});

test("Generated with Claude Code fails, plain and as a Markdown link", () => {
  assert.equal(findAttribution("Generated with Claude Code").length, 1);
  assert.equal(findAttribution("generated with claude code").length, 1);
  assert.equal(findAttribution("Generated with [Claude Code](https://claude.com/claude-code)").length, 1);
  assert.equal(findAttribution("\u{1F916} Generated with [Claude Code](https://claude.com/claude-code)").length, 1);
});

test("CRLF text is scanned line by line", () => {
  const found = findAttribution(`subject\r\n\r\n${CLAUDE_TRAILER}\r\n`);
  assert.equal(found.length, 1);
  assert.equal(found[0].line, 3);
});

test("the PR body is checked separately from the commits", () => {
  const code = (commits, body) =>
    run({
      env: { GITHUB_EVENT_NAME: "pull_request", PR_BODY: body },
      readCommits: () => commits,
    });
  const quiet = (fn) => {
    const original = console.error;
    console.error = () => {};
    try {
      return fn();
    } finally {
      console.error = original;
    }
  };
  assert.equal(code("feat: clean\n", "Summary.\n"), 0);
  assert.equal(quiet(() => code("feat: clean\n", "Generated with Claude Code")), 1);
  assert.equal(quiet(() => code(`feat: x\n\n${CLAUDE_TRAILER}\n`, "Summary.")), 1);
  assert.equal(code("feat: clean\n", undefined), 0);
});

test("the check is skipped outside pull_request events", () => {
  let read = false;
  const log = console.log;
  console.log = () => {};
  try {
    const exit = run({
      env: { GITHUB_EVENT_NAME: "push", PR_BODY: "Generated with Claude Code" },
      readCommits: () => {
        read = true;
        return CLAUDE_TRAILER;
      },
    });
    assert.equal(exit, 0);
  } finally {
    console.log = log;
  }
  assert.equal(read, false);
});
