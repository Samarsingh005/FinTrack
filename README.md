# Money: personal finance tracker

A private money manager that works offline and syncs to your own cloud database.
Built as an installable web app (PWA) for your phone and laptop.

**Status: all 6 phases built.** See [What it does](#what-it-does).

---

## What it does

**Profiles and safety**
- **Two profiles that never mix.** The app opens on made-up sample data. Real records live in a separate database on your device and a separate store in the cloud.
- **Discreet switch to Real mode.** Tap the logo, type your secret. Every wrong entry gets the same answer. **Five quick taps** anywhere switch back to sample data.
- **Real mode ends at midnight** (your device's local midnight). The cloud database refuses that device after midnight too.
- **Works offline.** Everything is saved on the device first and sent to the cloud when you are online. The header shows what is waiting.

**Everyday money**
- **Expenses and income** with a short form and an *Additional details* section: notes, split across categories, one picture (JPG, PNG or WebP up to 5 MB) or a link, payment method (UPI, Card, Credit card, Cash, Bank, Other), and the pool the money came from.
- **Flip-card details.** Open any entry to see a summary; flip it for every filled field and the full change history. Edit, duplicate, refund or delete (with undo).
- **Search and filters** (text, type, category, payment, pool, funding source, date range, amount range, has picture). They live in the address, so a filtered view can be bookmarked.
- **Calendar** with Bars and Classic views, a month picker, today outlined in gold and no-spend streak dots. Tap a day to see it or add an entry on it.
- **Back-dated entries work everywhere.** Salary, Previous Savings and budgets recalculate.

**Pools, budgets and debts**
- **Pools:** Bank, Cash, Savings, Investments. Transfers between them are never income or spending. Opening balances are editable. **Adjustments** need a reason and are kept in the history.
- **Salary by calendar month,** with a "this salary is for" month. Leftover salary is shown as Previous Savings (a calculated tag, not a pool).
- **Budgets** per category with an alert at 100%.
- **Debts and credit cards:** borrowing, repayments, card spending and bill payments, each with a balance. A card purchase is the expense; paying the bill is not a second one.
- **Refunds** are linked to the original expense. Partial refunds are fine.
- **Net worth** over time, with unrealised investment gains shown separately from income.

**Investments**
- Stocks, mutual funds and SIPs with **weighted-average cost**, sell charges, realised and unrealised gains, and manual price updates.
- **IPOs:** the money is *Reserved* while you wait. If allotted, it becomes an investment at the allotted cost; if not, it is released.

**Planning**
- **Planner** with List, Board and Calendar views, goals with progress, and "Mark as bought" which records the expense.
- **Repeating entries:** bills and salary-like items are created as *pending* on their due date for you to confirm or skip. Missed periods are caught up.
- **No-spend days** are detected automatically.
- **Reflection:** a month after any purchase of ₹1,000 or more (changeable), the app asks whether it was worth it.
- **Notification bell** inside the app. There are no push notifications.

**Reports and data**
- **Home dashboard** with period choice, category chart, money in versus spending, running spend against the previous period, and short plain-language observations.
- **Reports** with filters and **CSV, Excel and PDF** downloads. PDFs use "Rs." because the built-in PDF font has no rupee sign.
- **Backup** (everything, including pictures, as one file) and **Restore.** Restore only adds and updates; it never deletes. Anything it replaces is kept in that record's history. A Real backup can only be restored in Real mode, and a Sample one in Sample mode.
- **Trash** keeps deleted entries for 30 days. **Settings** also has a categories manager, notification choices, a time-zone override and an on-device error log you can copy if something misbehaves.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run access:setup     # prompts for your secret, prints three lines
```

Paste the three `VITE_ACCESS_*` lines it prints into a new file called `.env.local`, then:

```bash
npm run dev              # open the address it prints
npm test                 # runs the money, sync and session tests
```

Without any cloud settings the app runs fully on your device. That is enough to try everything.

---

## Put it online: what to do, and where

Do these in order. It takes about 30 minutes.

### 1. Choose your secret
It is the phrase you type to open Real mode. Make it **long**: a sentence of four or five unrelated words is ideal, and 8 characters is the absolute minimum. Why this matters is under [Security](#security-in-plain-words).

### 2. Create the cloud database (Supabase, free)
1. Go to **supabase.com**, create an account and a **New project**. Pick the region nearest you and save the database password somewhere safe.
2. In the project, open **SQL Editor → New query**. Paste the whole of `supabase/schema.sql` and press **Run**. It is safe to run again.
3. Open **Authentication → Users → Add user → Create new user.**
   - Email: anything that looks like an email, e.g. `me@example.com`. It never receives mail.
   - Password: **your secret from step 1**, exactly.
   - Tick **Auto Confirm User**.
4. In **Authentication** settings, turn **off** "Allow new users to sign up". Nobody else can ever create an account.
5. Open **Project Settings → API** and copy two things: the **Project URL**, and the **anon (public) key**. On newer dashboards this may be called the *publishable* key. Never copy the `service_role` / *secret* key anywhere.

### 3. Put the code on GitHub
1. On **github.com** create a new repository, e.g. `money`.
2. In this folder:
   ```bash
   git init
   git add .
   git commit -m "Money app"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/money.git
   git push -u origin main
   ```
   `.env.local` is already ignored by git, so your local settings are not uploaded.

> **Free GitHub Pages needs a public repository.** That is fine here: the repository holds code only, and your data is in Supabase. If you want the repository private, host the built site on Cloudflare Pages, Netlify or Vercel instead (all free): set the same variables below, and leave `VITE_BASE` unset.

### 4. Give GitHub the settings
In the repository: **Settings → Secrets and variables → Actions → New repository secret.** Add each of these:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | the Project URL from step 2.5 |
| `VITE_SUPABASE_ANON_KEY` | the anon / publishable key |
| `VITE_SUPABASE_USER_EMAIL` | the email you created in step 2.3 |
| `VITE_ACCESS_SALT` | from `npm run access:setup` |
| `VITE_ACCESS_HASH` | from `npm run access:setup` |
| `VITE_ACCESS_ITER` | from `npm run access:setup` (310000) |

### 5. Turn on the website
**Settings → Pages → Source: GitHub Actions.** Then push any change (or open the **Actions** tab and run "Deploy to GitHub Pages"). When the run turns green your app is at
`https://YOUR-NAME.github.io/money/`.

Every later `git push` to `main` redeploys. The tests run first, and a failing test stops the release.

### 6. First use
1. Open the site on your phone and your laptop. Use **Add to Home Screen** (phone) or the install icon in the address bar (laptop).
2. Tap the logo, type your secret. You are in Real mode.
3. Every pool starts at ₹10. Open **Settings → Opening balances** and enter what Bank, Cash, Savings and Investments really held on your start date (1 September by default), plus how much of Bank was previous savings.
4. Add September to November by hand. Back-dated entries work everywhere, and salary, previous savings and budgets recalculate from them.
5. Add December's salary under **Income**. If it arrived on 28 November, set it to the date it arrived and choose **This salary is for: December**.

### 7. Check it works (five minutes, once)
- Turn on airplane mode, add an expense, and see "1 waiting" in the header. Turn airplane mode off and watch it become "Synced".
- Tap five times quickly in one spot: you should land on sample data. Tap the logo and your secret to return.
- On the second device, open the app, enter your secret, and confirm the expense is there.
- Settings → **Download backup** once, and keep the file.

---

## Security in plain words

- The cloud database refuses everyone except your signed-in user, and refuses even you from a device whose session has ended (midnight, or the moment you lock). This is enforced by the database itself, not by hiding screens in the app. `supabase/schema.sql` was run against a real Postgres and attacked with 28 checks (wrong user, wrong device, expired session, stale writes, spoofed owner, and more).
- Your secret is never stored. The app keeps only a salted, deliberately slow hash of it, so it can open Real mode offline. That hash ships inside the public site, which means **a short or guessable secret could be worked out by someone who downloads the site and tries guesses.** A long phrase makes that impractical. Supabase also rate-limits sign-in attempts online.
- If you would rather not ship the hash at all, leave the three `VITE_ACCESS_*` secrets out. Then Real mode needs an internet connection to open (the cloud checks the secret), but a copy of the site contains nothing to guess against. Offline use after opening still works for the rest of the day.
- **Data on the device itself is not encrypted.** Anyone who can open your browser's developer tools on an unlocked device you have used in Real mode could read the local copy. Midnight and five-tap hide it from the app and end the cloud session; they don't wipe the device. Use a device lock screen.
- The built site carries a strict Content-Security-Policy: scripts only from the site itself, and network calls only to the site and `*.supabase.co`.
- Never put the Supabase `service_role` key, or your secret, in GitHub or in any `.env` file that is committed.

---

## Backups and what can go wrong

- **Supabase's free plan pauses a project after about a week with no activity.** Daily use keeps it awake. If it ever pauses, press *Restore* in the dashboard; nothing is lost.
- An entry saved offline exists only on that device until it syncs. Don't clear the browser's site data while the header says something is waiting.
- Deleted records are kept for 30 days (hidden, recoverable) and then removed.
- Each edit keeps the previous version in the record's history. If two devices edit the same record offline, the later edit wins and the other is kept in the history, never silently lost.
- Use **Settings → Download backup** now and then (monthly is plenty). **Settings → Restore** reads it back.

---

## Troubleshooting

| What you see | What to do |
|---|---|
| "That didn't match" with the right secret | The secret must be identical in three places: what you type, the Supabase user's password, and the one you ran `access:setup` with. Re-run `access:setup` or reset the Supabase password. |
| "Sign in again to sync" in the header | The cloud session ended. Tap the logo's profile switch and enter your secret again. |
| "This device isn't set up for that yet" | The site was built without the cloud or access settings. Check the six secrets in step 4, then re-run the deploy. |
| Site shows a blank page on GitHub Pages | Confirm Settings → Pages → Source is **GitHub Actions** and that the workflow finished green. |
| An old version keeps showing | The app asks before updating. Accept the "A new version is ready" prompt, or close all tabs and reopen. |

---

## Phases

| # | What | State |
|---|---|---|
| 1 | Foundation: money engine, Sample/Real, five-tap, midnight expiry, offline, sync, PWA, cloud schema | Done |
| 2 | Forms, flip-card details, search and filters, calendar, pictures | Done |
| 3 | Pools, transfers, adjustments, budgets, debts and cards, refunds, net worth | Done |
| 4 | Investments: IPO life cycle, stocks, funds, SIPs, sale accounting | Done |
| 5 | Planner, goals, repeating entries, no-spend days, reflection, in-app notices | Done |
| 6 | Dashboard, reports, CSV/Excel/PDF, backup and restore, hardening | Done |

Decisions already made and built in: money in whole paise; weighted-average cost for investments; a credit-card purchase is the expense and the later bill payment is not; credit cards are their own payment method; refunds link to the expense they reverse; sample data is never synced.

---

## For developers

```
src/domain/     money, dates, the ledger (journal), salary rules, validation   (pure, fully tested)
src/data/       local database (Dexie), repository, seeding, sync engine, cloud adapter
src/session/    secret check, session expiry, five-tap detector, watchers
src/state/      the app store that ties modes, sessions and sync together
src/ui/ pages/  the interface (pages are loaded on demand; charts load only when drawn)
src/export/     CSV, Excel and PDF writers (no libraries beyond a small zip tool)
supabase/       schema.sql (tables, row-level security, device sessions, private bucket)
```

`src/data/actions.ts` holds the multi-record operations (refunds, IPO allotment, repeating entries, planner purchases) and `src/data/backup.ts` the backup format.

Commands: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`, `npm run access:setup`.
