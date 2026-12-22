# Agent skills

Skills are installed per project with the `skills` CLI (`pnpm dlx skills ...`) and committed: `.claude/skills/`, `.agents/skills/` and `skills-lock.json`. Only personal settings (`.claude/settings.local.json`) are git-ignored, and oxlint and oxfmt ignore the skill files and the lock.

- `.claude/skills/` is the only directory Claude Code loads project skills from. It is a real directory; don't replace it with a symlink to another repo.
- Miden SDK skills ship inside the `@miden-sdk/*` npm packages and are symlinked, not copied: `.claude/skills/<name>` → `.agents/skills/<name>` → `apps/web/node_modules/@miden-sdk/*/skills/<name>`. They follow the installed SDK version, so they break until `pnpm install` has run. After an SDK bump that adds or removes skills, re-sync:

  ```bash
  pnpm dlx skills experimental_sync -r --agent claude-code --include '@miden-sdk/*' -y
  ```

- Third-party skills are copied in and recorded in `skills-lock.json`. Example: `shadcn` from `pnpm dlx skills add shadcn/ui --skill shadcn --agent claude-code -y`.
- `improve` is not in the repo: it lives at user level, in `~/.claude/skills/improve` (`pnpm dlx skills add shadcn/improve -g --agent claude-code -y`). Don't vendor it here again. It audits the codebase and writes handoff plans to `plans/`, which is committed. `plans/README.md` is the index: each run reads it, skips what's planned or rejected, and numbers new plans after the last one. Update a plan's status row when its PR merges.
- `tutorials-qa` is a hand-written local skill in `.claude/skills/tutorials-qa/`, with no upstream source; don't delete it.
- The Matt Pocock skills (`mattpocock/skills`) are not in the repo. They come from a Claude Code plugin each person installs for themselves (`claude plugin install mattpocock-skills@claude-plugins-official`), which updates itself and namespaces its skills (`/mattpocock-skills:grill-me`). Don't also add them with the `skills` CLI: every skill would show twice. Their per-repo configuration is committed: the `# Agent skills` section of `CLAUDE.md` and `docs/agents/` (issue tracker, triage labels, domain docs), written by `/mattpocock-skills:setup-matt-pocock-skills`. Edit those files directly; rerun the setup only to switch issue trackers.
- Install skills at project level with `--agent claude-code`, not globally (`-g`), unless asked.
