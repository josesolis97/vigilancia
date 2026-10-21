# Skill Registry - vigilancia

## User Skills (C:\Users\jose\.claude\skills\)
| Skill | Trigger | Path |
|---|---|---|
| branch-pr | creating/opening PRs | C:\Users\jose\.claude\skills\branch-pr\SKILL.md |
| chained-pr | PRs >400 lines, stacked PRs | C:\Users\jose\.claude\skills\chained-pr\SKILL.md |
| work-unit-commits | commit splitting, implementation | C:\Users\jose\.claude\skills\work-unit-commits\SKILL.md |
| issue-creation | GitHub issues | C:\Users\jose\.claude\skills\issue-creation\SKILL.md |
| judgment-day | dual adversarial review | C:\Users\jose\.claude\skills\judgment-day\SKILL.md |
| context7-mcp | library docs (Next.js, Supabase...) | C:\Users\jose\.claude\skills\context7-mcp\SKILL.md |
| cognitive-doc-design | docs/READMEs/RFCs | C:\Users\jose\.claude\skills\cognitive-doc-design\SKILL.md |
| comment-writer | PR/issue comments | C:\Users\jose\.claude\skills\comment-writer\SKILL.md |
| skill-creator | new skills | C:\Users\jose\.claude\skills\skill-creator\SKILL.md |
| go-testing | Go tests (not applicable) | C:\Users\jose\.claude\skills\go-testing\SKILL.md |

## Compact Rules
### Project conventions (from init context, no skill files read)
- Conventional commits only; NO Co-Authored-By / AI attribution.
- Use bat/rg/fd/sd/eza instead of cat/grep/find/sed/ls.
- Strict TDD: tests first; runner (Vitest) not yet installed - first impl task installs it.
- Domain identifiers in Spanish (objetivo, punto_control, plan_ronda, ronda_ejecucion, escaneo, tipo_novedad, novedad, fichaje); framework code English idioms.
- Use Context7 for Next.js / Supabase / Vitest / Playwright docs.
- Keep PRs <=400 lines; use work-unit-commits / chained-pr when larger.

## Project Skills
None.

## Project Convention Files
None (no AGENTS.md / project CLAUDE.md).
