# Para Pets Development Guide

This guide applies to every change in this repository. Read and follow it before making changes.

## Git and Pull Requests

- Always start from the latest `main` branch.
- Create a new feature branch for every task.
- Keep every pull request focused on one objective.

## Visual Identity
- Para Pets uses **forest greens and golds** as its default palette for gameplay and administration interfaces. Individual themed worlds may have their own intentional palettes.
- Prefer cohesive dark forest-green surfaces, readable gold typography and gold accents over unrelated teal, orange or slate-blue controls. Preserve accessible contrast and clearly recognizable destructive actions.

## Change Safety

- Do not modify gameplay, UI, assets, player progression, economy, or player-facing behavior unless explicitly requested.
- Do not modify database schemas, production data, authentication, or security behavior without explicit approval.
- Prefer the smallest safe change instead of large refactors.
- If unrelated issues are discovered, report them instead of fixing them automatically.

## Completion Requirements

- Run type checking, tests, and a production build before completing a task.
- Summarize every file changed and explain why it was changed.

## Pre-push regression checks

- Before opening a PR or pushing a fix, read the applicable GitHub Actions workflow(s) and search all existing unit and browser fixtures that exercise the changed behavior, including indirect consumers. Match fixture data and assertions to intentional product changes; do not weaken checks to make them pass.
- Run the affected existing browser smoke group(s) locally with the Playwright version pinned by the workflow, in addition to the required type checks, unit tests, and build. For `browser-smoke-pilot.yml`, start the local Vite server as the workflow does and run its relevant group commands. This catches runtime, touch-layout, save eligibility and fixture errors static tests cannot detect.
- Use isolated browser tooling outside the repository when needed; try a compatible local Chromium executable if the normal Playwright download is unavailable. For the current Playwright 1.56.1 / Chromium 141 runner, the npm package `@sparticuz/chromium@141.0.0` has worked as an isolated fallback: unpack it with `chromium.executablePath()` and point the local Playwright headless-shell executable at it (use a temporary `PLAYWRIGHT_BROWSERS_PATH`). Do not change package manifests, production dependencies, or CI requirements just to enable local browser checks.
- Fix failures and re-run affected checks before publishing the next commit. If an environment genuinely prevents a required check, disclose the exact blocker and which checks remain unverified; do not mark those checks as passed. Keep GitHub verification enabled and never use repeated pushes as a substitute for local preflight.
