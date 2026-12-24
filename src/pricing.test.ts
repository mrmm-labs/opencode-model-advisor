import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { inputPrice, listCostUsd, savingUsd } from "./pricing.ts"

describe("pricing", () => {
  it("prices each version at its own input price", () => {
    assert.deepEqual(
      [
        "claude-haiku-4-5-20251001",
        "claude-haiku-5-5",
        "claude-sonnet-4-6",
        "claude-sonnet-5-5",
        "claude-opus-4-1",
        "claude-opus-4-8",
        "anthropic/claude-opus-5-6",
        "claude-opus-9",
        "opus",
        "gpt",
      ].map((m) => inputPrice(m)),
      [1, 0.1, 3, 2, 15, 5, 4, 4, 4, undefined],
    )
  })

  it("prices output, cache read and cache write per model", () => {
    const usage = { input: 1e6, output: 1e6, cache: { read: 1e6, write: 1e6 } }
    // sonnet 5.5: 2 + 10 + 0.1 + 2.5
    assert.ok(
      Math.abs((listCostUsd("claude-sonnet-5-5", usage) ?? 0) - 14.6) < 1e-9,
    )
    assert.equal(listCostUsd("mystery", usage), undefined)
  })

  it("charges Haiku 5.5 more above 100k of context", () => {
    const at = (input: number) =>
      listCostUsd("claude-haiku-5-5", {
        input,
        output: 0,
        cache: { read: 0, write: 0 },
      }) ?? 0
    assert.ok(Math.abs(at(100_000) - 0.01) < 1e-9)
    assert.ok(Math.abs(at(200_000) - 0.1) < 1e-9)
  })

  it("compares the same tokens when they are known", () => {
    const usage = { input: 0, output: 0, cache: { read: 1e6, write: 0 } }
    // cache read: opus 5.6 $0.20, sonnet 5.6 $0.10
    assert.ok(
      Math.abs(
        (savingUsd(0.2, "claude-opus-5-6", "claude-sonnet-5-6", usage) ?? 0) -
          0.1,
      ) < 1e-9,
    )
  })

  it("estimates saving as cost x (1 - price(would) / price(actual))", () => {
    assert.ok(
      Math.abs(
        (savingUsd(10, "claude-opus-5-5", "claude-sonnet-5-5") ?? 0) - 5,
      ) < 1e-9,
    )
    assert.ok(
      Math.abs(
        (savingUsd(3, "claude-sonnet-5-5", "claude-opus-5-5") ?? 0) + 3,
      ) < 1e-9,
    )
    assert.equal(savingUsd(1, "claude-opus-5-5", "claude-opus-5-5"), 0)
    assert.equal(savingUsd(1, "x", "claude-opus-5-5"), undefined)
  })
})
