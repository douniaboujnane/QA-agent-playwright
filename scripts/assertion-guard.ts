/**
 * Assertion guard (deterministic, no LLM).
 * Compares every changed spec with the base branch and fails when a change
 * removes assertions or adds unexplained skips. Runs in CI on every pull request.
 *
 * Usage: npx tsx scripts/assertion-guard.ts [baseRef]   (default: origin/main)
 */
import { execSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"

const baseRef = process.argv[2] ?? "origin/main"

const sh = (cmd: string) => execSync(cmd, { encoding: "utf8" }).trim()

const changedSpecs = sh(
  `git diff --name-only --diff-filter=AM ${baseRef}...HEAD -- "specs/*.spec.ts"`
)
  .split("\n")
  .filter(Boolean)

const countExpects = (src: string) =>
  (src.match(/\bexpect(\.soft)?\(/g) ?? []).length

// A skip is "explained" when the line just above it is a comment.
const countUnexplainedSkips = (src: string) => {
  const lines = src.split("\n")
  return lines.filter(
    (line, i) =>
      /\btest\.(fixme|skip)\(/.test(line) &&
      !/^\s*\/\//.test(lines[i - 1] ?? "")
  ).length
}

const baseContent = (file: string) => {
  try {
    return sh(`git show ${baseRef}:${file}`)
  } catch {
    return "" // new file
  }
}

let failed = false
for (const file of changedSpecs) {
  if (!existsSync(file)) continue
  const before = baseContent(file)
  const after = readFileSync(file, "utf8")
  const [eb, ea] = [countExpects(before), countExpects(after)]
  const [sb, sa] = [countUnexplainedSkips(before), countUnexplainedSkips(after)]

  const problems: string[] = []
  if (ea < eb) problems.push(`assertions dropped from ${eb} to ${ea}`)
  if (sa > sb)
    problems.push(
      `${sa - sb} new test.fixme/skip without an explaining comment`
    )

  if (problems.length) {
    failed = true
    console.error(`FAIL ${file}: ${problems.join("; ")}`)
  } else {
    console.log(`ok   ${file}: ${eb} -> ${ea} assertions`)
  }
}

if (!changedSpecs.length) console.log("No spec changes to check.")
process.exit(failed ? 1 : 0)
