# BudgetPulse - Technical Spec & MVP Plan

> A self-hostable, opinionated budgeting app that treats credit card debt and real spending power as first-class citizens - not afterthoughts.

---

## Philosophy

Most budgeting apps fall into two camps: overly complex envelope systems that require a finance degree, or passive trackers that just show you where money went. BudgetPulse sits in between - it gives you a **single honest number** of what you can spend right now, makes credit card debt dead simple, and uses gentle friction to help you make better decisions without requiring daily engagement.

---

## Tech Stack

| Layer          | Choice                          | Why                                                                    |
| -------------- | ------------------------------- | ---------------------------------------------------------------------- |
| **Framework**  | Nuxt 4                          | Full-stack in one project - Vue 3 frontend + Nitro API routes          |
| **Database**   | SQLite via Drizzle ORM          | Local-first, zero config, easy to backup/migrate, self-host friendly   |
| **Auth**       | nuxt-auth-utils (session-based) | Simple, no external provider needed for self-hosted                    |
| **UI**         | Nuxt UI v3 + Tailwind           | Clean component library, dark mode out of the box                      |
| **Charts**     | Chart.js via vue-chartjs        | Lightweight, good enough for financial visualizations                  |
| **Deployment** | Docker (single container)       | Unraid/self-host friendly, one `docker-compose.yml`                    |
| **Bank Sync**  | SimpleFIN Bridge                | $1.50/mo, simple REST API, supports Canadian banks, self-host friendly |

### Project Structure

```
budgetpulse/
��� server/
�   ��� api/              # Nitro API routes
�   �   ��� accounts/
�   �   ��� transactions/
�   �   ��� budgets/
�   �   ��� goals/
�   �   ��� savings/
�   �   ��� sync/          # SimpleFIN bridge integration
�   �   ��� subscriptions/
�   �   ��� household/     # Partner/shared budget
�   �   ��� insights/
�   ��� database/
�   �   ��� schema.ts     # Drizzle schema
�   �   ��� migrations/
�   ��� utils/
��� pages/
�   ��� index.vue         # Dashboard - the "pulse" view
�   ��� transactions.vue
�   ��� budget.vue
�   ��� debt.vue          # Credit card debt command center
�   ��� savings.vue       # Savings buckets & goals
�   ��� subscriptions.vue # Subscription tracker
�   ��� household.vue     # Partner/shared budget view
�   ��� settings.vue      # Includes SimpleFIN setup
��� components/
�   ��� PulseNumber.vue   # The core "spendable" number
�   ��� ImpulseCheck.vue  # "Can I afford this?" widget
�   ��� DebtTimeline.vue
�   ��� SavingsBucket.vue # Individual goal card with progress
�   ��� AllocationFlow.vue # Income splitting UI
�   ��� SubscriptionCard.vue
�   ��� HouseholdSplit.vue # Who owes what
�   ��� ...
��� composables/
��� drizzle.config.ts
��� nuxt.config.ts
��� Dockerfile
��� docker-compose.yml
```

---

## Database Schema (Core Tables)

```
users
  id              TEXT PRIMARY KEY
  name            TEXT            - "Guillaume", "Partner"
  email           TEXT UNIQUE
  password_hash   TEXT
  household_id    TEXT FK?        - links to household
  role            TEXT            - owner | partner
  created_at      DATETIME

households
  id              TEXT PRIMARY KEY
  name            TEXT            - "Our Budget"
  created_at      DATETIME

accounts
  id              TEXT PRIMARY KEY
  user_id         TEXT FK         - who owns this account
  household_id    TEXT FK?        - shared with household (nullable = private)
  name            TEXT            - "Tangerine Chequing", "CIBC Visa"
  type            TEXT            - checking | savings | credit_card
  balance         INTEGER         - stored in cents
  credit_limit    INTEGER?        - for credit cards only
  interest_rate   REAL?           - APR for credit cards (e.g. 0.1999)
  simplefin_id    TEXT?           - linked SimpleFIN account ID
  created_at      DATETIME

simplefin_connections
  id              TEXT PRIMARY KEY
  user_id         TEXT FK
  access_url      TEXT            - encrypted SimpleFIN Access URL (contains credentials)
  last_synced_at  DATETIME?
  sync_status     TEXT            - idle | syncing | error
  error_message   TEXT?
  created_at      DATETIME

transactions
  id              TEXT PRIMARY KEY
  account_id      TEXT FK
  category_id     TEXT FK?
  amount          INTEGER         - cents, negative = expense
  description     TEXT
  date            DATE
  is_recurring    BOOLEAN
  recurring_id    TEXT?           - links recurring instances
  simplefin_id    TEXT?           - external transaction ID from SimpleFIN (for dedup)
  is_pending      BOOLEAN         - SimpleFIN pending flag
  assigned_to     TEXT FK?        - which user "owns" this expense (for household splits)
  split_type      TEXT?           - null | equal | custom | mine | theirs
  created_at      DATETIME

categories
  id              TEXT PRIMARY KEY
  household_id    TEXT FK?        - shared categories at household level
  name            TEXT            - "Groceries", "Dining", "Gas"
  icon            TEXT?
  color           TEXT?
  budget_amount   INTEGER         - monthly budget in cents
  is_essential    BOOLEAN         - bills vs discretionary

recurring_expenses
  id              TEXT PRIMARY KEY
  account_id      TEXT FK
  category_id     TEXT FK?
  amount          INTEGER
  description     TEXT            - "Netflix", "Hydro-Qu�bec"
  frequency       TEXT            - monthly | biweekly | weekly | yearly
  next_due        DATE
  auto_detected   BOOLEAN

subscriptions
  id              TEXT PRIMARY KEY
  user_id         TEXT FK
  household_id    TEXT FK?        - shared subscription or personal
  name            TEXT            - "Netflix", "Spotify", "Adobe CC"
  amount          INTEGER         - cents per billing cycle
  frequency       TEXT            - monthly | yearly | weekly
  annual_cost     INTEGER         - computed: normalized to yearly cost in cents
  category_id     TEXT FK?
  account_id      TEXT FK?        - which card/account it charges
  next_billing    DATE
  last_seen       DATE            - last time this charge appeared in transactions
  status          TEXT            - active | cancelled | flagged | stale
  auto_detected   BOOLEAN         - true if detected from transaction patterns
  notes           TEXT?           - "Can downgrade to basic", "Using partner's login"
  created_at      DATETIME

debt_accounts (view/extension of accounts where type = credit_card)
  - Uses accounts table but with dedicated UI and logic
  - Tracks: current balance, min payment, target payoff date
  - Calculates: interest accrued, optimal payment amount

savings_buckets
  id              TEXT PRIMARY KEY
  name            TEXT            - "PS6", "Trip to Japan", "Emergency Fund"
  icon            TEXT?           - emoji or icon name
  color           TEXT?           - for progress bar theming
  target_amount   INTEGER         - in cents (e.g. 70000 = $700)
  current_amount  INTEGER         - funded so far, in cents
  monthly_contribution INTEGER    - auto-allocation per paycheque, in cents
  target_date     DATE?           - optional deadline
  priority        INTEGER         - 1 = highest, used for funding order
  status          TEXT            - active | paused | completed
  created_at      DATETIME
  completed_at    DATETIME?

savings_transactions
  id              TEXT PRIMARY KEY
  bucket_id       TEXT FK
  amount          INTEGER         - positive = deposit, negative = withdrawal
  note            TEXT?           - "Payday allocation", "Withdrew for emergency"
  date            DATE
  created_at      DATETIME

allocation_rules
  id              TEXT PRIMARY KEY
  bucket_id       TEXT FK
  trigger         TEXT            - income | manual | scheduled
  amount          INTEGER         - cents to allocate
  percentage      REAL?           - alternative: allocate X% of income
  is_active       BOOLEAN
```

---

## MVP Features (v0.1)

### 1. The Pulse Number (Dashboard)

The single most important thing on screen - **"You can spend $X right now."**

Calculated as:

```
pulse = checking_balance
      - upcoming_bills_before_next_payday
      - minimum_debt_payments_due
      - savings_goal_contributions
      - pending_transactions
```

This number is always visible, always honest. It's what makes this app different from "you spent $X this month" dashboards.

- Color coded: green (comfortable), yellow (tight), red (danger)
- Tap/click to see the breakdown of what's reserved
- Updates in real-time as you add transactions

### 2. Credit Card Debt Command Center

A dedicated `/debt` page that treats debt seriously:

- **Per-card view**: balance, APR, minimum payment, interest accruing this month
- **Payoff simulator**: drag a slider for monthly payment amount  see payoff date and total interest paid
- **Strategy picker**: snowball vs avalanche with visual comparison
- **Interest ticker**: a subtle real-time counter showing interest accumulating - makes the cost _visceral_
- **Milestone celebrations**: paid off 10%? 25%? 50%? The app notices.

### 3. Impulse Check Widget

Quick-access component (could be a floating button or `/check` route):

1. Enter an amount: `$80`
2. Optionally pick a category
3. Instantly see:
   - "Your Pulse drops from $420  $340"
   - "This is 19% of your remaining free cash"
   - "Your Visa payoff moves from Aug 12  Aug 28"
   - "That's 43% of your PS6 fund"
   - "You spent $45 in this category already this month (budget: $100)"
4. Two buttons: **"Worth it"** (logs it) or **"Nah"** (dismisses)

### 4. Smart Budget Suggestions

Instead of making users pick budget amounts from thin air:

- After 1 month of transaction data, suggest budgets based on actuals
- Show a "realistic" budget and a "stretch" budget
- Monthly nudge: "You averaged $X on dining - want to try $X-50 this month?"
- Never shame - frame everything as "here's what would happen if..."

### 5. Transaction Management & Bank Sync (SimpleFIN)

#### SimpleFIN Integration

SimpleFIN Bridge is the bank sync layer - it's $1.50/mo, has a dead-simple REST API, and supports Canadian banks through MX aggregation. No API keys to manage, no OAuth dance.

**Setup flow:**

1. User creates a SimpleFIN Bridge account at beta-bridge.simplefin.org ($1.50/mo or $15/yr)
2. Links their bank(s) in SimpleFIN's dashboard
3. Creates a Setup Token and pastes it into BudgetPulse settings
4. BudgetPulse claims the token (one-time POST)  receives an Access URL with embedded credentials
5. Access URL is encrypted and stored in `simplefin_connections`
6. User maps SimpleFIN accounts to BudgetPulse accounts (or creates new ones)

**Sync behavior:**

- Cron job runs via Nitro scheduled task (or `node-cron`) - syncs once per day (SimpleFIN's rate limit is 24 requests/day)
- Fetches `GET /accounts` with `start-date` parameter for incremental sync
- Deduplicates against `simplefin_id` on existing transactions
- New transactions arrive uncategorized  auto-categorize based on description matching rules
- Pending transactions marked with `is_pending = true`, updated when they post
- Balance on each account updated from SimpleFIN's reported balance
- Sync status visible in settings: last synced time, any errors, manual "sync now" button

**API response shape from SimpleFIN:**

```json
{
  "accounts": [
    {
      "org": { "domain": "tangerine.ca" },
      "id": "acct_123",
      "name": "Chequing",
      "currency": "CAD",
      "balance": "2450.67",
      "available-balance": "2350.67",
      "balance-date": 1709913600,
      "transactions": [
        {
          "id": "txn_456",
          "posted": 1709827200,
          "amount": "-45.99",
          "description": "UBER EATS",
          "pending": false
        }
      ]
    }
  ]
}
```

#### Manual Entry & Import

- Manual entry always available as primary input (not everyone wants bank sync)
- CSV/OFX import for bulk historical data
- Auto-categorization based on description matching (learned over time)
- Recurring transaction detection: "We noticed $15.99 to Spotify on the 3rd of each month - mark as recurring?"
- Split transactions

### 6. Monthly Debrief

End-of-month automated summary:

- Where you went over/under budget
- **Why** you went over - "Dining was $120 over, driven by 4 weekend transactions"
- Pattern detection: "This is the 3rd month dining exceeded budget"
- Wins: "You paid $200 extra on your Visa - payoff moved up by 3 weeks!"
- Simple suggested adjustment for next month

### 7. Savings Buckets

A dedicated `/savings` page - visual, tangible goal tracking that ties directly into your Pulse number.

#### Core Concept

Each bucket is a named savings goal with a target amount, progress bar, and estimated completion date. Buckets are **subtracted from your Pulse number** - money earmarked for savings is not "spendable" cash. This is the key difference from apps that track savings separately from spending power.

#### Bucket Card UI

Each bucket displays:

- **Name + icon**: "PS6 ??", "Japan Trip ??", "Emergency Fund ???"
- **Progress bar**: filled proportionally, color-coded to the bucket
- **Amounts**: $420 / $700 (60%)
- **Monthly contribution**: "$50/paycheque"
- **ETA**: "Complete by July 2026" - recalculates live based on contribution rate
- **Pace indicator**: on track ? | behind ?? | stalled ??

#### Payday Allocation Flow

When income arrives (detected or manually entered):

1. App presents an **allocation screen** showing all active buckets
2. Pre-filled based on your allocation rules (e.g. "$50  Japan, $100  Emergency, $200  Visa payment")
3. You can adjust amounts with sliders or inputs before confirming
4. Remaining unallocated income flows into your Pulse as spendable cash
5. One tap to confirm - "Allocated $350 across 3 goals. Pulse: $820"

This is the moment where the app earns its keep - it takes the "where does my paycheque go?" question and makes the answer visual and intentional.

#### Priority System

- Drag to reorder bucket priority (1 = highest)
- When money is tight, the app respects priority: essential goals (emergency fund, debt) get funded first
- Lower priority goals auto-pause with a clear message: "Japan fund paused this month - Visa payment took priority. Resume next month?"
- User can override anytime

#### Flexible Withdrawals

- Withdraw from any bucket at any time - no guilt, no friction
- App recalculates the timeline: "Withdrew $150 from Japan fund. New ETA: September 2026 (was August)"
- Withdrawal logged in `savings_transactions` with an optional note
- If a bucket hits $0, it moves to "paused" not "deleted"

#### Milestone Celebrations

Progress milestones trigger positive feedback:

- **25%** - "Quarter of the way to your PS6!"
- **50%** - "Halfway there! At this pace, you'll hit your goal by July."
- **75%** - "Almost! Just $175 to go."
- **100%** - "?? You saved $700 for your PS6! What's next?"

Completed buckets move to a "Done" section - a visible history of goals you've crushed.

#### Smart Suggestions

- If you're consistently under budget in a category: "You saved $80 on dining this month. Want to move some to your Japan fund?"
- If a bucket is stalling: "Your PS6 fund hasn't grown in 3 weeks. Want to bump the contribution by $25/month? That moves the ETA from October to August."
- After completing a bucket: "Nice! Want to redirect that $50/month to your next priority?"

#### Integration with Other Features

| Feature                 | How Savings Buckets Connect                                                             |
| ----------------------- | --------------------------------------------------------------------------------------- |
| **Pulse Number**        | Active bucket contributions are subtracted - your Pulse only shows truly spendable cash |
| **Impulse Check**       | Shows tradeoff against savings: "This $80 purchase = 11% of your Japan fund"            |
| **Debt Command Center** | Debt payoff goals are a special bucket type with interest calculations baked in         |
| **Monthly Debrief**     | Reports on savings progress: "You funded 3 buckets this month totaling $350"            |
| **Budget Suggestions**  | Surplus budget  suggested savings allocation                                            |

### 8. Subscription Tracker

A dedicated `/subscriptions` page that makes recurring charges visible and actionable.

#### Auto-Detection

When bank sync pulls in transactions, the app scans for recurring patterns:

- Same merchant + similar amount appearing monthly (�10% tolerance for variable charges)
- Same merchant appearing yearly (annual subscriptions)
- Flags new detections: "We found what looks like a $15.99/mo subscription to Spotify. Add it?"

#### Subscription Dashboard

Each subscription card shows:

- **Name + icon**: auto-matched or manually set
- **Amount + frequency**: "$15.99/mo" or "$119.99/yr"
- **Annual cost**: always shown - "$191.88/yr" makes a $15.99/mo sub feel different
- **Which account**: "Charges to CIBC Visa"
- **Status**: active | flagged (you marked it for review) | stale (hasn't charged in 2+ cycles) | cancelled
- **Last seen**: date of most recent matching transaction
- **Owner**: you | partner | shared (for household)

#### Key Views

- **Total monthly/annual cost**: "You spend $287/mo ($3,444/yr) on subscriptions"
- **By person** (household): "Guillaume: $187/mo, Partner: $100/mo"
- **Stale subscriptions**: "Adobe CC hasn't charged since January - still using it?"
- **Category breakdown**: streaming, software, fitness, news, etc.
- **"What if" calculator**: check a box on subs you'd cancel  see annual savings instantly

#### Subscription Actions

- **Flag for review**: "I should think about whether I still need this"
- **Mark as cancelled**: moves to cancelled section, app watches for zombie charges
- **Add note**: "Can downgrade to basic plan in September" or "Using partner's family plan"
- **Zombie detection**: if a "cancelled" subscription charges again, alert immediately

### 9. Household / Partner Budget

A shared budgeting experience at `/household` - because budgeting with a partner is fundamentally different from solo budgeting.

#### Core Concept

Each person has their own user account with their own bank connections and personal accounts. A **household** links two users together with shared visibility into joint finances while keeping personal spending private by default.

#### Account Visibility Model

Each account has a visibility setting:

- **Shared**: both partners see all transactions (e.g. joint chequing, shared credit card)
- **Private**: only the owner sees it (e.g. personal spending account)
- **Balance-only**: partner can see the balance but not individual transactions

This means you can be transparent about shared finances without giving up all privacy. If your partner doesn't need to see every coffee you buy on your personal card, they don't have to.

#### Household Dashboard

The `/household` page shows:

- **Combined Pulse**: "Together you can spend $1,240" - aggregates shared accounts only
- **Individual Pulses**: side-by-side view of each person's personal Pulse
- **Shared budget categories**: Rent, Groceries, Utilities, etc. with combined spending
- **Split summary**: who's contributed what toward shared expenses this month
- **Shared savings buckets**: goals you're working toward together

#### Expense Splitting

When a transaction lands on a shared account (or is tagged as shared):

- Default split rule per category (e.g. groceries = 50/50, rent = 60/40)
- Override per transaction if needed
- Split types: `equal` | `custom` (percentage) | `mine` | `theirs`
- Monthly summary: "Guillaume covered $1,450 in shared expenses, Partner covered $1,200. Difference: $125"

The app does **not** create IOUs or track who owes whom - it's a visibility tool, not a debt tracker between partners. The philosophy is transparency, not scorekeeping.

#### Shared vs Personal Budgets

- Some categories are household-level (rent, groceries, utilities) with a shared budget
- Some categories are personal (hobbies, personal care) with individual budgets
- Each person's Pulse accounts for their share of household budgets + their personal budgets
- The monthly debrief includes a household section: "Together you spent $3,200 on shared expenses, $120 under budget"

#### Onboarding a Partner

1. Owner creates a household in settings
2. Generates an invite link (or invite code)
3. Partner creates their own account and joins with the link
4. Partner connects their own bank via SimpleFIN
5. Together they decide which accounts are shared/private/balance-only
6. Set up shared categories and split rules

No account merging, no sharing passwords, no giving up control - just connected visibility.

---

## Features for Later (v0.2+)

- **Multi-currency support** (CAD/USD with automatic conversion)
- **Mobile PWA** optimizations - add to homescreen, push notifications for bill reminders
- **API** - expose endpoints for custom integrations, Home Assistant, etc.
- **Notifications** - weekly pulse summary via email or ntfy.sh (self-host friendly)
- **Bill negotiation tips** - surface known discounts or retention offers for flagged subscriptions
- **Receipt scanning** - snap a photo, OCR extracts amount and merchant
- **CSV/OFX export** - for tax time or migrating to another tool

---

## Docker Setup

```yaml
# docker-compose.yml
services:
  budgetpulse:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data # SQLite DB persisted here
    environment:
      - NUXT_SESSION_SECRET=change-me
      - NUXT_ENCRYPTION_KEY=change-me-too # encrypts SimpleFIN Access URLs at rest
      - DATABASE_PATH=/app/data/budget.db
    restart: unless-stopped
```

```dockerfile
# Dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/.output ./.output
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
```

---

## MVP Milestones

| Phase       | Scope                                                                                                                | Effort        |
| ----------- | -------------------------------------------------------------------------------------------------------------------- | ------------- |
| **Phase 1** | DB schema (with users + households), auth, API routes for accounts + transactions, basic dashboard with Pulse number | ~2 weekends   |
| **Phase 2** | SimpleFIN integration - setup flow, sync cron, account linking, transaction dedup                                    | ~2 weekends   |
| **Phase 3** | Budget categories, monthly budget view, auto-categorization from synced transactions                                 | ~1-2 weekends |
| **Phase 4** | Credit card debt page with payoff simulator                                                                          | ~1 weekend    |
| **Phase 5** | Savings buckets, allocation flow, progress tracking                                                                  | ~1-2 weekends |
| **Phase 6** | Subscription tracker - auto-detection, dashboard, annual cost view                                                   | ~1 weekend    |
| **Phase 7** | Household/partner - invite flow, shared accounts, split rules, combined Pulse                                        | ~2 weekends   |
| **Phase 8** | Impulse check widget, recurring detection                                                                            | ~1 weekend    |
| **Phase 9** | Monthly debrief, polish, Docker setup                                                                                | ~1 weekend    |

**Total estimated MVP: ~12-15 weekends** of focused side-project time.

---

## What Makes This Different (TL;DR)

| Problem                  | Everyone Else                  | BudgetPulse                                                     |
| ------------------------ | ------------------------------ | --------------------------------------------------------------- |
| Credit cards             | Confusing envelope math        | Dedicated debt command center with payoff timeline              |
| "How much can I spend?"  | Category-by-category breakdown | Single Pulse number that accounts for everything                |
| Impulse purchases        | No help in the moment          | Instant tradeoff visualization                                  |
| Budget creation          | You guess numbers              | App suggests based on your actual spending                      |
| Going over budget        | Red numbers, guilt             | Explains _why_ and suggests realistic adjustments               |
| Saving for goals         | Abstract number in a corner    | Visual buckets with ETA, milestones, and payday allocation flow |
| Bank sync                | Plaid ($$$) or nothing         | SimpleFIN Bridge - $1.50/mo, simple, self-host friendly         |
| Subscriptions            | Separate app (Rocket Money)    | Built-in tracker with annual cost view and zombie detection     |
| Budgeting with a partner | Merge everything or nothing    | Shared visibility with privacy controls - no scorekeeping       |
| Motivation               | Abstract charts                | Interest ticker, milestone celebrations, payoff countdowns      |
