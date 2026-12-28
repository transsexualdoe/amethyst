# Easier for Everyone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Amethyst readable and self-explanatory for listeners from young adults to boomers.

**Architecture:** One new setting (`appearance.textSize`) that the main process turns into page zoom. The rest is changes to existing React screens, plus two small main-process questions: where is the Music folder, and is Discord running.

**Tech Stack:** As the app: Electron, React, Zustand, Zod, Vitest, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-28-friendliness-design.md`

## Global Constraints

- Start only when the other sessions have stopped editing this folder. Read `git status` and each file again first.
- Their work is uncommitted. Keep it. No commit, push or publish without the user's word.
- Phone access is for $5 supporters only (the user's decision, relayed by the site session on 2026-12-28). Its code stays out of every commit, push and public installer, also where it is woven into shared files such as `index.ts`, `ipc.ts`, settings and README.
- The "Smart playlists for Amethyst" session is adding **Your Mixes** in this same checkout (plan `docs/superpowers/plans/2026-12-28-your-mixes.md`). Wait for it too. It touches `bridge.ts`, `preload`, `ipc.ts`, `schemas.ts`, `index.ts`, the stores, `main-view.tsx`, `sidebar.tsx`, `hero.tsx` and README.
- Text sizes: `normal` 1.00, `large` 1.15 (default), `larger` 1.30. Zoomed pages keep at least 980 × 520 CSS pixels.
- Exact labels: **Apple Music**, **Music on this computer**, **Use my Music folder**, **Choose another folder…**, **Display**, **Text size**, **Normal**, **Large**, **Larger**, **Advanced**, **More about <title>**.
- The haptics stop button stays on every screen and in every dialog.
- Plain words in everything the user reads. What is sent to other services stays stated.
- Never touch `D:\MUSIC` or the installed copy. Tests use temporary profiles and a stand-in Discord.

## Review Focus

- A small laptop screen (1366 × 768 at 125 %) with **Larger**: nothing is cut off and nothing scrolls sideways.
- A settings file from 1.0.2: opens with **Large**, loses nothing.
- The Music folder is empty or missing: the screen says so and the other choice still works.
- ⋯ pressed on a row outside a multi-selection: the menu is for that row only.
- Apple's web player at a zoomed size: still usable.

---

### Task 1: Text size

**Files:** Create `src/main/zoom.ts`, `src/renderer/src/components/settings/display-section.tsx`, `tests/unit/main/zoom.test.ts`. Modify `shared/settings.ts`, `main/storage/settings-store.ts`, `main/schemas.ts`, `main/index.ts`, `main/ipc.ts`, `renderer/src/app/shortcuts.ts`, `settings-dialog.tsx`, `tests/unit/main/settings-store.test.ts`, `tests/e2e/layout.spec.ts`.

**Interfaces — produces:** `type TextSize = 'normal' | 'large' | 'larger'`; `settings.appearance: { textSize: TextSize }`; `zoomFactor(size: TextSize, width: number, height: number): number`; `applyZoom(window: BrowserWindow, size: TextSize): void`.

- [ ] Tests: `zoomFactor('larger', 1600, 900)` is 1.3; `('larger', 980, 600)` is about 1.154 (600 / 520); `('normal', 980, 600)` is 1; never below 1. Settings default to `large`, also for a file without `appearance`, and remember `larger` after reopening.
- [ ] Fail, implement, pass. `applyZoom` runs on `did-finish-load`, on `resize`, and after `updateSettings`.
- [ ] Ctrl + `=`/`+` and Ctrl + `-` step through the sizes; Ctrl + `0` returns to `large`.

### Task 2: First start

**Files:** Modify `views/welcome.tsx`, `components/library/library-gate.tsx`, `components/shell/dialogs.tsx`, `app/actions.ts`, `shared/bridge.ts`, `preload/index.ts`, `main/ipc.ts`, `tests/e2e/support/app.ts`, `first-run.spec.ts`, `files.spec.ts`, `discord.spec.ts`. Create `src/main/discord/is-running.ts`, `tests/unit/main/is-running.test.ts`.

**Interfaces — produces:** `bridge.useMusicFolder(): Promise<boolean>`; `Bootstrap.isDiscordRunning: boolean`; `isDiscordRunning(socketPath?: string): Promise<boolean>` (tries `\\?\pipe\discord-ipc-0` to `9`, or `socketPath`, and hangs up).

- [ ] Tests: true with a listening pipe at `socketPath`, false with none. App tests: **Use my Music folder** adds `app.getPath('music')` (stubbed to a temp folder); no token link on the first screen; no Discord question when no Discord answers.
- [ ] Fail, implement, pass. `setUp` in the test support enters the token under *Settings → Advanced* (Task 4), then opens **Listen Now**.

### Task 3: Visible controls

**Files:** Modify `components/library/track-table.tsx`, `components/player/playback-bar.tsx`, `components/shell/sidebar.tsx`, `views/web-player` texts, `tests/e2e/library.spec.ts`, `layout.spec.ts`, `web-player.spec.ts`, `support/app.ts`.

- [ ] App tests: the button `More about First Light` opens a menu with **Add to Playlist**; the sidebar has **Apple Music** and **Settings** by those names; **Lyrics** and **Up Next** show their words.
- [ ] Fail, implement, pass. ⋯ is a last column `w-8`, always shown, `tabIndex={-1}`; its click reuses `showMenu`, placed at the button.
- [ ] Without a token the sidebar has no **Apple Music** heading and no account row.

### Task 4: Settings

**Files:** Modify `settings-dialog.tsx`, `files-section.tsx`, `phone-section.tsx`, `haptics/settings-section.tsx`, `plugins-section.tsx` (only if wording needs it). Tests: `dialogs`, `discord`, `haptics`, `plugins`, `session`, `web-player`, `phone` specs.

- [ ] App test: on opening, **Text size** is shown and **Application ID**, haptics and plugins are not; after **Advanced** they are. The stop button shows with Advanced closed.
- [ ] Fail, implement, pass. Order: Display, Your Music Files, Apple Music, Phone access, Discord, Lyrics, Advanced (a button with `aria-expanded`, closed at first).

### Task 5: Check

- [ ] `npm test`, `npm run lint`, `npm run build`, `npm run test:e2e`.
- [ ] Screenshots at 1280 × 800 and 980 × 600 in all three sizes; look at each.
- [ ] README: text size, the ⋯ button, where Advanced is.
