import test from "node:test";
import assert from "node:assert/strict";
import { execute, verifyReport } from "../scripts/reference.mjs";

test("independent source/alpha/threshold oracle rejects altered or incomplete reports", () => {
  const { output } = execute();
  const mutations = [
    (r) => {
      r.input_sha256 = "0".repeat(64);
    },
    (r) => {
      r.pairs[0].effective_foreground[0] = 0.5;
    },
    (r) => {
      r.pairs[0].ratio += 0.01;
    },
    (r) => {
      r.pairs.pop();
    },
    (r) => {
      r.pairs[0].outcome = "below_ratio";
    },
    (r) => {
      r.pairs[0].minimum = 3;
    },
    (r) => {
      r.tokens["text.light"].chain = ["text.light"];
    },
    (r) => {
      r.matrix.ratios[0].pop();
    },
    (r) => {
      r.matrix.ratios[1][0] = NaN;
    },
    (r) => {
      r.published_tokens_unchanged.pop();
    },
    (r) => {
      r.manual.keyboard.status = "observed_pass";
    },
  ];
  for (const mutate of mutations) {
    const report = structuredClone(output.report);
    mutate(report);
    assert.throws(() => verifyReport(report));
  }
});
