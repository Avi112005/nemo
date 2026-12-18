# Nemo — your AI personal finance companion

A React Native (Expo SDK 58) app with a Node.js + Postgres backend. Nemo helps people understand where their money goes, what they can safely spend, and how to save — with a living, animated companion that answers from their real numbers.

```
nemo/
  app/      Expo app (expo-router, Reanimated, react-native-svg)
  server/   Node.js API (Hono, Postgres / embedded PGlite, Groq)
```

## What's in it

| Area | Highlights |
|---|---|
| **Nemo, the character** | Fully vector and parametric (brows, eyes, mouth, blush, arms are numbers), so 12 moods blend with springs. Idle breathing, random blinks and double-blinks, glances, tap-to-tickle squash and stretch, waving, talking mouth, listening mode that pulses with your real mic level, thinking dots, celebration jumps. Mood follows your money: concerned when over budget, proud near a goal. Respects Reduce Motion. |
| **Splash and intro** | Nemo drops in, lands, waves, then guides three swipeable intro slides with live mini-examples. |
| **Auth** | Sign up, log in, validation, password strength. Nemo closes its eyes while you type a password. Secure token storage. "Explore with sample data" creates a demo account with three months of realistic data. |
| **Onboarding** | One question per screen, with Nemo asking. Covers personal details, income (with frequency and side income), monthly expenses with a live "left each month" bar and "estimate for me", savings and debt, commitments, goals and challenges. Save and exit, then resume any section from the hub. **Voice mode**: Nemo speaks the question, you answer out loud, the answer is transcribed and structured, and you confirm or edit it. |
| **Bank statements** | PDF upload with page-1 preview, staged progress, transaction extraction (rule parser, plus AI parser when configured), categorisation, balance reconciliation, salary detection, review and correct every row, and clear errors for non-PDF, password-protected, scanned and empty files. Statement totals can become the monthly spending plan. |
| **Dashboard** | "Left this month" hero with a Copilot-style pace chart: solid line = actual, dotted = budget pace, dashed = projection. Insights, category breakdown with budgets, goals, recent activity, month switcher. **Actual vs estimate is always marked** (`est.` badges, dashed lines). |
| **Money management** | Add, edit and delete expenses and income; income streams with frequency; search and filter by category and month; statements list. |
| **Plan** | Monthly budget ring, category budgets with suggestions, savings goals with add and withdraw, a celebration when a goal is reached, and a 50/30/20 paycheck split. |
| **AI chat** | Tool-calling agent grounded in the user's data (it never invents figures). Rich cards inside answers, "Based on …" source chips, follow-up suggestions, clarifying questions, voice input, read-aloud replies, history (view, continue, delete, clear all), and memory across conversations. Falls back to deterministic grounded answers if the AI is unavailable. |
| **Notifications** | Local scheduled reminders that fire when the app is closed and deep-link on tap: monthly budget, weekly goal check-in, month-end summary, optional daily log. Instant 80% and 100% category limit alerts. Preferences live in Settings. |
| **Settings** | Profile, financial info (re-opens onboarding), statements, conversation history, notifications, privacy, change password, delete account, log out. |

## Run it locally

```bash
# 1) API
cd server
cp .env.example .env        # add GROQ_API_KEY for full AI; works without it
npm install
npm run dev                 # http://localhost:8787  (embedded Postgres, zero setup)

# 2) App
cd ../app
npm install
npx expo start              # press w for web, or scan with a dev build
```

On a phone, the app talks to the computer running Metro on port 8787. For a release build, set `EXPO_PUBLIC_API_URL`.

## Build the APK

1. Deploy `server/` (for example Render: *New → Blueprint* using `render.yaml` at the repo root). Add `GROQ_API_KEY` and a Postgres `DATABASE_URL` (Neon free tier works).
2. Put the API URL in `app/eas.json` (`EXPO_PUBLIC_API_URL`).
3. `cd app && npx eas-cli@latest build -p android --profile preview` produces an installable `.apk`.

## Useful scripts (server)

- `npx tsx scripts/make-sample-statement.ts 2026-11 out.pdf` generates a realistic sample statement (fictional "Harbor Bank", marked as a sample).
- `npx tsx scripts/make-icons.ts ../app/assets/images` regenerates the app icon and splash from Nemo's vector art.
- `GET /sample-statement.pdf` lets you download the sample to a phone to test the real upload path.

## Design notes

- **Palette** comes from the character itself: warm paper `#FBF6EE`, Nemo mint, sunshine sparkle `#FFC53D`, and coral kept for "over".
- **Type**: Fraunces (soft serif) for money and headlines, Plus Jakarta Sans for UI, tabular numbers.
- **Trust**: every AI answer is built from tool results over the user's data and lists the data it used. Estimates are labelled everywhere.
