#!/bin/sh
# Vercel skips on 0. Build on the first deploy, a redeploy, or missing history.
previous=$VERCEL_GIT_PREVIOUS_SHA
current=$(git rev-parse HEAD) || exit 1
[ -n "$previous" ] && [ "$previous" != "$current" ] || exit 1

# Compare the whole push with the last successful deploy on this branch.
git diff --quiet "$previous" "$current" -- . \
  ':!docs' ':!*.md' ':!tests' ':!playwright.config.ts' ':!.github' || exit 1
