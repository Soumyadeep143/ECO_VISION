# CI workflow, ready to install

`ci/ci.yml` is the GitHub Actions workflow for this repository. It runs two jobs
on every push to `main`:

- **API tests** - `python -m pytest -q` in `backend/` (31 tests).
- **Build and browser checks** - builds the frontend against a local API, starts
  the API and the built site, then runs the layout/workflow harness, the axe
  WCAG A/AA scan, the accessibility-tree walkthrough and the keyboard checks.
  Screenshots and JSON reports are uploaded as the `qa-evidence` artifact.

## Why it is not in `.github/workflows/` yet

The credential this repository is pushed with is a personal access token without
the `workflow` scope, and GitHub refuses any push that creates or edits a file
under `.github/workflows/`. The push is rejected in full, not just that file:

```
! [remote rejected] main -> main (refusing to allow a Personal Access Token to
  create or update workflow `.github/workflows/ci.yml` without `workflow` scope)
```

## Two ways to install it

1. Give the token the `workflow` scope (GitHub -> Settings -> Developer settings
   -> Tokens), then `git mv ci/ci.yml .github/workflows/ci.yml` and push.
2. Or add the file through the GitHub web UI: **Add file -> Create new file**,
   path `.github/workflows/ci.yml`, and paste the contents of `ci/ci.yml`.

Either way the workflow starts running on the next push. Every command in it has
been run locally against the same commit; the job is a wrapper around commands
that already pass, not a new set of checks.
