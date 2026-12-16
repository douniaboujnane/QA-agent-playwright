/**
 * LLM-as-judge for changed specs (CI version of the playwright-test-judge agent).
 * For each spec changed against the base branch, asks Claude to score it against
 * the test plan with the same rubric, and fails when any verdict is "fail".
 *
 * Usage: npx tsx scripts/llm-judge.ts [baseRef]   (default: origin/main)
 * Needs ANTHROPIC_API_KEY. Skips cleanly when it is not set (e.g. on forks).
 */
import Anthropic from "@anthropic-ai/sdk"
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod"
import { execSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { z } from "zod"

const baseRef = process.argv[2] ?? "origin/main"
const sh = (cmd: string) => execSync(cmd, { encoding: "utf8" }).trim()

const Score = z.number().int().min(0).max(2)
const Verdict = z.object({
  scores: z.object({
    plan_coverage: Score,
    assertion_integrity: Score,
    selector_robustness: Score,
    skip_justification: Score,
    conventions: Score,
  }),
  reasons: z.array(z.string()),
})

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.log("ANTHROPIC_API_KEY not set: skipping LLM judge.")
    return 0
  }

  // The rubric lives in one place: the judge agent definition.
  const rubric = readFileSync(
    ".claude/agents/playwright-test-judge.md",
    "utf8"
  ).replace(/^---[\s\S]*?---\n/, "")
  const plan = readFileSync("specs/test.plan.md", "utf8")
  const conventions = readFileSync("CLAUDE.md", "utf8")

  const changedSpecs = sh(
    `git diff --name-only --diff-filter=AM ${baseRef}...HEAD -- "specs/*.spec.ts"`
  )
    .split("\n")
    .filter((f) => f && existsSync(f))

  if (!changedSpecs.length) {
    console.log("No spec changes to judge.")
    return 0
  }

  const client = new Anthropic()
  const report: unknown[] = []
  let failed = false

  for (const spec of changedSpecs) {
    const diff = sh(`git diff ${baseRef}...HEAD -- ${spec}`)
    const response = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "medium", format: zodOutputFormat(Verdict) },
      system: rubric,
      messages: [
        {
          role: "user",
          content: [
            `<conventions>\n${conventions}\n</conventions>`,
            `<test_plan>\n${plan}\n</test_plan>`,
            `<spec path="${spec}">\n${readFileSync(spec, "utf8")}\n</spec>`,
            `<diff>\n${diff}\n</diff>`,
            "Judge this spec with the rubric. Find the scenario in the plan whose **File:** matches the spec path.",
          ].join("\n\n"),
        },
      ],
    })

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      console.error(
        `FAIL ${spec}: judge returned no verdict (${response.stop_reason})`
      )
      failed = true
      continue
    }

    // The pass/fail rule is applied in code, not left to the model.
    const { scores, reasons } = response.parsed_output
    const total = Object.values(scores).reduce((a, b) => a + b, 0)
    const verdict =
      total >= 8 &&
      scores.assertion_integrity === 2 &&
      scores.skip_justification >= 1
        ? "pass"
        : "fail"

    report.push({ spec, scores, total, verdict, reasons })
    console.log(`${verdict === "pass" ? "ok  " : "FAIL"} ${spec}: ${total}/10`)
    for (const r of reasons) console.log(`     - ${r}`)
    if (verdict === "fail") failed = true
  }

  writeFileSync("judge-report.json", JSON.stringify(report, null, 2))
  return failed ? 1 : 0
}

main().then((code) => process.exit(code))
