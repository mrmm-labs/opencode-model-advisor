// Anthropic list prices in $/Mtok. Output is 5x input and cache write 1.25x for
// every model here; input and cache read vary by version.
type Price = { input: number; cacheRead: number }
/** `from` is major * 100 + minor: the first version charged that price. */
type Row = Price & { from: number; above100k?: Price }

const row = (from: number, input: number, cacheRead: number): Row => ({
  from,
  input,
  cacheRead,
})

const FABLE = [row(500, 10, 1), row(501, 10, 0.25), row(502, 8, 0.2)]

const TABLE: Record<string, Row[]> = {
  opus: [row(0, 15, 1.5), row(405, 5, 0.5), row(505, 4, 0.2)],
  sonnet: [row(0, 3, 0.3), row(500, 2, 0.2), row(505, 2, 0.1)],
  haiku: [
    row(0, 0.8, 0.08),
    row(405, 1, 0.1),
    { ...row(505, 0.1, 0.01), above100k: { input: 0.5, cacheRead: 0.05 } },
  ],
  fable: FABLE,
  mythos: FABLE,
}

// A one or two digit group is a version; an eight digit one is a release date.
const NEW_STYLE =
  /(opus|sonnet|haiku|fable|mythos)(?:-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?)?/i
const OLD_STYLE = /claude-(\d)(?:-(\d))?-(opus|sonnet|haiku)/i

/** A version newer than the table, or a bare family name, takes the newest price. */
function priceOf(model: string, context = 0): Price | undefined {
  const old = OLD_STYLE.exec(model)
  const found = old ? [old[3], old[1], old[2]] : NEW_STYLE.exec(model)?.slice(1)
  if (!found) return undefined
  const [family, major, minor] = found
  const rows = TABLE[family!.toLowerCase()]!
  const version = major ? Number(major) * 100 + Number(minor ?? 0) : Infinity
  const hit = rows.filter((r) => r.from <= version).pop() ?? rows[0]!
  return context > 100_000 ? (hit.above100k ?? hit) : hit
}

export const inputPrice = (model: string): number | undefined =>
  priceOf(model)?.input

export type Usage = {
  input: number
  output: number
  cache: { read: number; write: number }
}

/** List-price USD for one step's token usage, or undefined for an unknown model family. */
export function listCostUsd(model: string, usage: Usage): number | undefined {
  const { input, cache } = usage
  const p = priceOf(model, input + cache.read + cache.write)
  if (!p) return undefined
  return (
    (input * p.input +
      usage.output * 5 * p.input +
      cache.read * p.cacheRead +
      cache.write * 1.25 * p.input) /
    1e6
  )
}

/**
 * What the step would have cost less (positive) or more (negative) on another
 * model: cost x (1 - price(would) / price(actual)), comparing the list price of
 * the same tokens when they are known and the input prices when not.
 */
export function savingUsd(
  cost: number,
  actual: string,
  would: string,
  usage?: Usage,
): number | undefined {
  const price = (m: string) => (usage ? listCostUsd(m, usage) : inputPrice(m))
  const a = price(actual)
  const w = price(would)
  if (!a || w === undefined) return undefined
  return cost * (1 - w / a)
}
