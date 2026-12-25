/** Writes README.md from the registry: `pnpm --filter @shorts/prompts docs`. */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { FLOW } from './flow'
import { REGISTRY, type PromptEntry } from './registry'

const fence = (t: string) => '```text\n' + t.replace(/```/g, "'''") + '\n```'

export function renderReadme(entries: PromptEntry[] = REGISTRY): string {
  const groups = [...new Set(entries.map((e) => e.group))]
  const out = [
    '# Prompts',
    '',
    'Every prompt the app sends to a model, in one place for review. **This file is generated** from `src/registry.ts`: edit the prompt in its source file, then run `pnpm --filter @shorts/prompts docs`. A test fails when this file is out of date.',
    '',
    'Where the text lives: `src/discovery.ts` (finding topics), `src/script.ts` and `src/formats.ts` (writing the script), `src/review.ts` (clarity, safety, channel profile), `src/media.ts` (pictures, clips, voices). Format names and which niche allows which format are code, in `packages/core/src/formats.ts`.',
    '',
    'The same prompts in the order the flow uses them, each with its input and output, are in `docs/prompt-flow.md` (also generated).',
    '',
    'When you change a discovery or script prompt, also update `backend/explore/ARCHITECTURE.md`; for pictures, clips and voices, `backend/video/ARCHITECTURE.md`; and the pipeline explorer artifact (see the repo `CLAUDE.md`).',
    '',
    '## Index',
    '',
    '| Id | Used in | When |',
    '|---|---|---|',
    ...entries.map((e) => `| [\`${e.id}\`](#${e.id.replace(/\./g, '')}) | \`${e.usedIn}\` | ${e.when} |`),
    '',
  ]
  for (const g of groups) {
    out.push(`## ${g}`, '')
    for (const e of entries.filter((x) => x.group === g)) out.push(`### ${e.id}`, '', `Used in \`${e.usedIn}\`. ${e.when}`, '', fence(e.text), '')
  }
  return out.join('\n')
}

/** docs/prompt-flow.md: the prompts in the order they are used, each with its input and its output. */
export function renderFlow(entries: PromptEntry[] = REGISTRY): string {
  const byId = new Map(entries.map((e) => [e.id, e]))
  const out = [
    '# Prompt flow',
    '',
    'Every prompt the app sends to a model, in the order the flow uses it, with what goes in and what comes out. **This file is generated** by `pnpm --filter @shorts/prompts docs`. The prompt text comes from `packages/prompts/src`, so it is always current; the input and output examples are written by hand in `packages/prompts/src/flow.ts`. A test fails when this file is out of date. The same prompts in alphabetical groups, with where each is used, are in `packages/prompts/README.md`.',
    '',
    '```text',
    'Discovery:   YouTube Shorts -> search terms -> more Shorts -> names -> Trends -> topics -> story pattern -> ranking',
    'Generation:  script -> lint -> clarity read -> comprehension test -> rewrite -> safety check -> voice -> timings -> pictures or clips -> video -> checks',
    '```',
    '',
  ]
  for (const part of FLOW) {
    out.push(`## ${part.title}`, '', part.intro, '')
    for (const step of part.steps) {
      out.push(`### ${step.title}`, '', step.what, '')
      if (!step.prompts.length) out.push('**Prompt:** none (no model is asked in this step).', '')
      for (const id of step.prompts) {
        const e = byId.get(id)
        if (!e) throw new Error(`flow.ts names a prompt that is not in the registry: ${id}`)
        out.push(`**Prompt \`${id}\`** (${e.usedIn})`, '', fence(e.text), '')
      }
      out.push('**Input**', '', fence(step.input), '', '**Output**', '', fence(step.output), '')
      if (step.note) out.push(`> ${step.note}`, '')
    }
  }
  return out.join('\n')
}

const FLOW_FILE = new URL('../../../docs/prompt-flow.md', import.meta.url)
export const flowFilePath = () => fileURLToPath(FLOW_FILE)

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(fileURLToPath(new URL('../README.md', import.meta.url)), renderReadme())
  writeFileSync(flowFilePath(), renderFlow())
  console.log('README.md and docs/prompt-flow.md written')
}
