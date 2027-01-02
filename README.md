# Money: personal finance tracker

A private money manager that works offline and syncs to your own cloud database.
Built as an installable web app (PWA) for your phone and laptop.

**Status: version 1.1.** All six phases are built, plus the redesign and the changes in the business-analysis document (salary-first Home, categories with subcategories, in-place flip cards, two calendar views, a full IPO workflow and a Subscription category). See [What it does](#what-it-does).

---

## What it does

**Profiles and safety**
- **Two profiles that never mix.** The app opens on made-up sample data: a ₹7,000 salary, ₹1,200 of savings, three ₹10 expenses and one ₹10 IPO, every one labelled *Demo Data*, with no investments and no money owed. Resetting sample data never touches real records. Real records live in a separate database on your device and a separate store in the cloud.
- **Discreet switch to Real mode.** Tap the logo, type your secret. Every wrong entry gets the same answer. **Five quick taps** anywhere switch back to sample data.
- **Real mode ends at midnight** (your device's local midnight). The cloud database refuses that device after midnight too.
- **Works offline.** Everything is saved on the device first and sent to the cloud when you are online. The header shows what is waiting.

**Everyday money**
- **Salary-first Home.** Monthly salary, spent from salary and remaining salary at the top. Expenses are paid from *Salary* by default. Money blocked for IPO applications is shown separately and is never counted as spending.
- **Expenses and income** with a short form: shop or place, category, subcategory, what you bought, amount and date. *Split into several items* gives every line its own category, subcategory, item and amount, and the lines must add up to the total. An *Additional details* section holds notes, one picture (JPG, PNG or WebP up to 5 MB) or a link, payment method (UPI, Card, Credit card, Cash, Bank, Other) and the pool the money came from.
- **Categories:** Food & Drinks, Packed Food, Grocery, Transport, Sports, Health, Subscription, Shopping and Other (plus a few more you can switch off). Each has subcategories you can edit in Settings, and new ones can be typed while adding an expense.
- **Flip cards.** Every entry is a fixed-size card. Tap anywhere to turn it over in place; the back shows the particulars, payment details and history, with Edit, Duplicate, Refund and Delete. Those buttons exist only on the back, and pressing one never turns the card.
- **Search and filters** (text, type, category, payment, pool, funding source, date range, amount range, has picture). They live in the address, so a filtered view can be bookmarked.
- **Calendar** with two views of the same entries. *Classic* is the month grid. *Date list* has a collapsible bar per date (weekday, date, total) with a **+** to add an entry on that date, and an option to show dates with no transactions.
- **Back-dated entries work everywhere.** Salary, Previous Savings and budgets recalculate.

**Pools and budgets**
- **Pools:** Bank, Cash, Savings, Investments. Transfers between them are never income or spending. Opening balances are editable. **Adjustments** need a reason and are kept in the history.
- **Salary by calendar month,** with a "this salary is for" month. Leftover salary is shown as Previous Savings (a calculated tag, not a pool).
- **Budgets** per category with an alert at 100%.
- **Refunds** are linked to the original expense. Partial refunds are fine.
- **Net worth** over time, with unrealised investment gains shown separately from income.

**Investments**
- Stocks, mutual funds and SIPs with **weighted-average cost**, sell charges, realised and unrealised gains, and manual price updates.
- **IPOs** (their own page): apply with company, date, shares, issue price, amount blocked, lot size, broker and reference. The allotment is due **4 days after applying** and the app counts down and then asks *Did you receive the allotment?* If **allotted**, choose hold or sell on a date; the allotted cost leaves your bank and the shares become a holding. If **not allotted**, the money stays blocked until you confirm the refund arrived. Sell all or some of the shares, with every charge itemised (DP, brokerage, STT, exchange, GST, stamp duty, other), and see gross and net profit or loss. Status runs Applied, Allotment pending, Allotted or Not allotted, Refund pending, Refunded, Holding, Sell scheduled, Partially sold, Sold.
- **Subscription is a category**, with subcategories (Streaming, Music, Apps, Cloud storage, News). Add a subscription payment like any expense. For a monthly or yearly one, make it a repeating entry under **Repeating** so it is added for you each time.
- **Debts:** the Debts page lists what you owe (a credit card, a loan, money borrowed from people). *Borrow* adds money to a pool and to the debt, *Repay* lowers both, and neither counts as income or spending. A purchase paid by credit card is an ordinary expense that adds to the card's debt. Net worth is what you hold minus what you owe.

**Planning**
- **Planner** with List, Board and Calendar views, goals with progress, and "Mark as bought" which records the expense.
- **Repeating entries:** bills and salary-like items are created as *pending* on their due date for you to confirm or skip. Missed periods are caught up.
- **No-spend days** are detected automatically.
- **Reflection:** a month after any purchase of ₹1,000 or more (changeable), the app asks whether it was worth it.
- **Notification bell** inside the app, including IPO allotment and refund questions, and sell reminders. There are no push notifications.

**Reports and data**
- **Home dashboard** with period choice, category chart, money in versus spending, running spend against the previous period, and short plain-language observations.
- **Compare what you bought** (in Reports): group the period's spending by subcategory, shop, item or category, with filters. For example, burgers by shop shows Burger King against McDonald's; a Zepto order split into chocolates and groceries counts each part where it belongs.
- **Reports** with filters and **CSV, Excel and PDF** downloads (including subcategory and item columns). PDFs use "Rs." because the built-in PDF font has no rupee sign.
- **Backup** (everything, including pictures, as one file) and **Restore.** Restore only adds and updates; it never deletes. Anything it replaces is kept in that record's history. A Real backup can only be restored in Real mode, and a Sample one in Sample mode.
- **Trash** keeps deleted entries for 30 days. **Settings** also has a categories manager, notification choices, a time-zone override and an on-device error log you can copy if something misbehaves.

## What changed in version 1.3 (phone-first look)

- Every pop-up is now a bottom sheet on a phone: pull the handle down to close it. The Save bar stays at the bottom while you scroll the form.
- Adding an expense is faster: "Again?" chips repeat a recent place and amount, Today/Yesterday chips set the date, and your most-used categories are one tap away.
- Home shows a pace line ("About ₹X a day for the next N days"), big tile buttons for Add expense / Add income / IPOs, and recent entries as a swipeable row.
- Cards show a category emoji. Buttons and fields are bigger on touch screens. The app asks the browser to keep your local data safe from clean-ups.
- Version 1.6.0: **Trips.** Create a trip or event (name, emoji, dates, optional budget) from Trips in the menu, or pick "Trip or event" while adding an expense. In Expenses and All activity the trip shows once, as a group card on its last day, with the total, items, cost per day and a peek at where it went; tap it to see every item, a category breakdown and the budget left, add loose entries or take some out. Grouping is only a label: balances, budgets and reports still count each entry on its own date. Turn it off with the "Group trips" chip. **Run `supabase/schema.sql` again** so trips sync. Updates also arrive faster: the app checks for a new version on open, when you come back to it and every 10 minutes, and applies it by itself when no form is open.
- Version 1.5.0: the card back has a compact 2×2 button grid (Edit, Duplicate, Refund, Delete) with the details above it. The phone bottom bar is a floating pill with a lime active marker and a lifted + button. Headers have a dot-grid texture and a larger display title, and the phone header shows the date. On a laptop, Home is a two-column dashboard with the quick actions beside the main number, and a greeting sits at the top.
- Version 1.4.1: green now leads everywhere. The page area, cards, menu and headers are tinted green instead of white. There are several greens: deep emerald for the frame, mint, lime for highlights and the active menu item, and teal and leaf green for page headers. Orange is still the action colour and blue the extra.
- Version 1.4.0: a new colour scheme. Mint green leads (frame, headers, menu, links), white keeps the content clean, orange stays for the main action, and blue is now the extra for investments and IPOs. The logo is a mint tile with a rupee sign and an orange spark, and the app icons were redrawn to match.
- Versions 1.3.1 and 1.3.2: the phone bar is Home, Spend, +, Calendar, More with the + exactly in the middle. On the IPOs page, tapping a profit opens "Where the profit went": what was sold, the charges, where the money landed, and a button to move the profit from Bank to Savings or Cash. On a laptop the expense list flows in one grid, the Home tiles are slimmer and each page fills the screen.
- Headings use the Bricolage Grotesque font (bundled, no internet needed). The sign-in way and all data are unchanged.

## Updating an existing install (from version 1.0)

1. **Cloud database, once:** open Supabase, **SQL Editor**, paste all of `supabase/schema.sql`, press **Run**. It is safe to run again. This adds the `ipos` and `trips` collections; without it IPO applications and trips will not sync.
2. Copy the new files over your project folder (keep your `.git` folder and your `.env.local` file), then commit and push as usual. GitHub rebuilds the site.
3. Open the site and accept the "A new version is ready" prompt.
4. **Your version 1.0 data is kept.** Entries, categories, budgets, investments, planner items, repeating entries and debts all stay on the device (and in the cloud) and show as before. Credit-card purchases still add to the card's debt until you pay the bill.

## Adding earlier months from a file

**Settings → Backup and restore → Restore from a file** adds the entries in a backup file to the profile you are in (Real or sample). It only adds what is missing, never deletes, and can be run twice without making duplicates. In Real mode the added entries are queued and uploaded to your cloud database like any other entry. The file stays on your computer, so keep personal files like this out of the GitHub folder.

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
| 3 | Pools, transfers, adjustments, budgets, refunds, net worth | Done |
| 4 | Investments: stocks, funds, SIPs, sale accounting | Done |
| 5 | Planner, goals, repeating entries, no-spend days, reflection, in-app notices | Done |
| 6 | Dashboard, reports, CSV/Excel/PDF, backup and restore, hardening | Done |
| 7 | Redesign, categories and splits, flip cards, calendar views, IPO workflow, Subscription category, Debts kept | Done |

Decisions already made and built in: money in whole paise; weighted-average cost for investments; debts are tracked on the Debts page (borrowing and repaying never count as income or spending, and a credit-card purchase is an expense that adds to the card's debt until the bill is paid); IPO application money is shown as blocked and only leaves the bank when shares are allotted; refunds link to the expense they reverse; sample data is never synced.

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

`src/data/actions.ts` holds the multi-record operations (refunds, repeating entries, planner purchases), `src/data/ipoActions.ts` the IPO workflow and `src/data/backup.ts` the backup format.

Commands: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`, `npm run access:setup`.
