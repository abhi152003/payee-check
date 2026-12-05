# Design system

The web app (`apps/web`) uses plain CSS with tokens on `:root` in
`app/globals.css`. There is no CSS framework. Components are class names,
plus a small `Button` in `lib/ui.tsx`.

## Principles

- The product is about trust, so the UI is calm and exact: warm neutrals, one
  blue accent, and colour only where it carries meaning (verified, conflict,
  refused).
- Every page answers "what is this and what do I do next" in its first
  screen: an eyebrow, a title, one paragraph, then the action.
- Motion is feedback only. Buttons press, and content that arrives after an
  action (the checked invoice, a refusal, the payment result, new activity)
  enters once with a short rise or fade. Nothing loops, nothing animates on
  navigation or keyboard focus, and nothing waits on an animation.
- Nothing moves once it is on screen. Loading states are skeletons the same
  size as the content, and buttons keep their width when the label changes.
- Chain data is slow. Anything that sends a transaction shows a spinner and
  what it is waiting for.

## Tokens

| Group | Tokens | Notes |
| -- | -- | -- |
| Surface | `--bg`, `--surface`, `--surface-sunken`, `--line`, `--line-strong` | Warm grey scale `--gray-0` to `--gray-900` underneath |
| Text | `--ink`, `--ink-2`, `--muted`, `--faint` | `--muted` for secondary copy, `--faint` for metadata |
| Accent | `--accent`, `--accent-hover`, `--accent-ink`, `--accent-soft` | Primary actions, links, selected chips |
| Status | `--ok`, `--warn`, `--bad`, each with `-bg` and `-line` | Verified or settled, conflict, refused or reverted |
| Type | `--text-xs` 12 to `--text-3xl` 38 | Geist and Geist Mono through `next/font` |
| Space | `--space-1` 4 to `--space-16` 64 | 4 px steps |
| Radius | `--radius-sm` 6, `-md` 10, `-lg` 14, `-full` | Inputs and buttons `md`, cards `lg` |
| Elevation | `--shadow-sm`, `--shadow-md`, `--focus-ring` | Cards use `sm` only |
| Motion | `--ease-out`, `--ease-in-out`, `--dur-press` 120, `--dur-fast` 160, `--dur-base` 220 | No UI motion over 250 ms |

Dark mode redefines the same tokens under `prefers-color-scheme: dark`.

## Components

| Class | Use |
| -- | -- |
| `.page-head` with `.eyebrow`, `.title` or `.title-xl`, `.lede` | First block of every page |
| `.section-head` with `h2.h` | Section title with an optional action on the right |
| `.card`, `.card.ok`, `.card.warn`, `.card.bad`, `.card.sunken` | Containers; tone matches the state shown inside |
| `Button` (`.btn`, `.btn-primary`, `.btn-ghost`, `.btn-sm`, `.btn-lg`) | `busy` shows a spinner and `busyLabel`; presses scale to 0.97 |
| `.badge` with `.ok`, `.warn`, `.bad`, `.plain` | Short status labels; the dot is drawn by CSS |
| `.seg` | Two-way switch, such as demo payer or wallet |
| `.chip` | Quick picks, such as invoice IDs |
| `.field` with `label` and `input` | Form fields, 40 px tall |
| `dl.kv` | Label and value pairs |
| `.compare` | Two values side by side, such as approved vs current address |
| `.timeline` with `li.done` or `li.fail` | Transaction steps and activity |
| `.steps` | Numbered explainer cards |
| `.guide` | Numbered list of things to try |
| `.amount`, `.num`, `.mono` | Money, tabular numbers, addresses and keys |
| `.skeleton` | Placeholder bar while chain data loads; set the width with `--w` |
| `.enter`, `.enter-sm`, `.enter-pop`, `.fade-in` | One-off entrances; stagger with `--i` on the element |

## Motion

| Class | Motion | Used for |
| -- | -- | -- |
| `.btn`, `.chip`, `.seg button`, `.nav a` | `scale(0.97)` on press, 120 ms `--ease-out` | Press feedback |
| `.enter` | Fade and rise 8 px, 220 ms, 50 ms stagger | Checked invoice cards, stale or failed result |
| `.enter-sm` | Fade and rise 4 px, 180 ms, 40 ms stagger | Refusals, errors, transaction steps |
| `.enter-pop` | Fade and scale from 0.97, 260 ms | "Paid" result |
| `.fade-in` | Fade, 160 ms (200 ms in timelines) | Vendor records after the skeleton, new activity rows |

With reduced motion on, entrances become plain fades and presses don't scale.
Only `transform` and `opacity` animate.

## Mobile

- Inputs are 16 px on touch screens so iOS doesn't zoom in.
- No tap highlight; controls aren't selectable on long-press.
- `viewport-fit=cover` with safe-area padding on the shell, and a
  `theme-color` for each colour scheme.
- Hover styles sit behind `(hover: hover) and (pointer: fine)`.

## Pages

- `/` Pay: payer, invoice, then the checked result and the approve button
- `/vendor` Vendor: live records, the rights table, demo case buttons, activity
- `/how` How it works: the problem, what exists today, the three checks, who
  can change what, and the five cases to try
