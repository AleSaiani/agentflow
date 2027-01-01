# Backlog source recipes

Use one provider and one scope per snapshot. Only the host contacts a tracker. Choose available
read tools first and honor the project's rate limits across workers. Serialize requests, prefer
a single filtered read and avoid polling where notifications exist. Respect provider retry delays
and stop on uncertain writes. Re-read the target before retrying. Never bypass local throttles.

## Local

Use `--source local` (default) with JSON or Markdown. JSON is an array of objects with unique
string `id` and `title`. Use `status: "done"` for resolved prerequisites, `pending` for new work,
and `in_progress` with an `assignee` for work already claimed. Use a numeric `priority` (higher
first), `depends` (array of prerequisite IDs), `labels`, `author`, `createdAt` and `acceptance` as needed.

Markdown checkboxes support a trailing annotation, for example
`- [ ] Check parser {id: test, depends: fix|docs, priority: 3}`. Checked items are done. Give tasks
explicit stable IDs if the checklist will change. Separate dependencies and files with pipes.
The helper ignores per-item agent settings and leaves the original checklist unchanged.

## GitHub Issues

Use the available GitHub connector, or inspect the installed `gh issue list --help` and read metadata:

```bash
gh issue list --repo OWNER/REPO --state open --limit 100 --json number,title,state,author,assignees,labels,createdAt
```

Use `--source github --scope OWNER/REPO` with the returned array. Use logins for `--author` and
`--me`, and plain issue numbers for pins. Exclude PRs from combined endpoints. If the limit is
reached, collect the remaining pages or label the snapshot partial. Never infer exhaustion from
a search index alone. Verify dependency links with the connector or repository conventions.
Add `depends` as string numbers and include referenced closed issues with their `stateReason`.
Flag unresolved or ambiguous cross-repository links as blocked. Recheck contributor claims,
assignees and PRs before acting. Use the repository's trusted author policy, especially in public
repositories. Record each issue's outcome even when one PR fixes several.

## Jira

Use the host's Jira connector, MCP tool or the project's existing CLI. Use the requested sprint or
JQL filter. Collect all pages and request `key` plus `fields.summary`, `status.statusCategory.key`,
`assignee`, `reporter`, `labels`, `issuelinks`, `created` and `components` under fields. Use an array
or a complete search response with `issues`. Use `--source jira --scope SITE/PROJECT` and account
IDs for `--me` and `--author`. Map priority names to numeric ranks only according to the project's order.

For links, the description on the current issue's side must match `is blocked by`. Set
`--blocked-by` to the actual configured description for a custom or localized link. Supply every
blocker as a row, even outside the sprint. Set `contextOnly: true` on out-of-scope issues in the temporary
snapshot so they cannot expand the scope. Unknown dependencies stay held. Recompute from all links
when a prerequisite changes. Verify resolution for cancelled stories. For authorized transitions,
read reachable transitions, choose the intended one and verify the resulting status. Never guess IDs.

## Common enrichment and write rules

Use a private working copy for annotations. Optional fields include `cause` (verified common root
cause), `component`, `files` (exact repository paths), `target` (integration branch or release),
`separate`, `priority`, `depends` and per-issue `acceptance`. Keep credentials and full descriptions
out of the snapshot. Record an explicit `blocked` or `decision` label for unresolved questions.

Only perform writes within the user's authorization. Use one writer per tracker account, check
current ownership immediately before assignment and verify it after. Batch compatible updates to
one ticket where supported. Prefer one PR with a checklist over bursts of issue or comment creation.
Follow the stricter of project and service limits. If no delay is specified, avoid polling more than
once per minute and space creations by at least a minute. Use host waits rather than busy loops.
