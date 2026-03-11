# BudgetPulse → Lunch Money Intelligence Layer: Migration Plan

## Overview

BudgetPulse shifts from a **full-stack budgeting app with bank sync** to a **focused intelligence layer** on top of Lunch Money's V2 API. LM becomes the source of truth for accounts, transactions, categories, and recurring items. BudgetPulse keeps only the features LM can't do: Pulse, Impulse Check, Debt Simulator, and Savings Buckets.

**API Base**: `https://api.lunchmoney.dev/v2`
**Auth**: `Authorization: Bearer <api_key>` (per-user, stored encrypted in DB)

---

## 1. Architecture Shift

### Before (Current)
```
Banks → SimpleFIN → BudgetPulse SQLite (source of truth) → Vue UI
         sync           15 tables, 68 API routes
```

### After
```
Banks → Plaid → Lunch Money (source of truth)
                      ↓ read (cached)
               BudgetPulse SQLite (cache + local-only data)
                      ↓ compute
               Pulse / Debt / Impulse / Savings
                      ↓
                   Vue UI (5 pages)
```

- **LM owns**: accounts, transactions, categories, recurring items, budgets
- **BudgetPulse owns**: Pulse calculation, debt simulation, savings buckets, impulse check, account extras (APR, peak balance)
- **SQLite role**: lightweight cache of LM data + storage for BudgetPulse-only features

---

## 2. What Gets REMOVED

### 2a. Database Tables (12 tables removed)

| Table | Reason |
|---|---|
| `simplefin_connections` | Replaced by `lm_connections` |
| `simplefin_request_log` | LM has no per-request quota tracking |
| `accounts` | LM is source of truth → replaced by `lm_accounts_cache` |
| `transactions` | LM is source of truth → replaced by `lm_transactions_cache` |
| `categories` | LM is source of truth → replaced by `lm_categories_cache` |
| `recurring_expenses` | LM is source of truth → replaced by `lm_recurring_cache` |
| `categorization_rules` | LM handles its own categorization |
| `subscriptions` | Removing subscription feature |
| `dismissed_patterns` | Part of subscription feature |
| `household_invitations` | Removing household invite/split |
| `household_split_defaults` | Removing household split |
| `allocation_rules` | Removing allocation rules (tied to subscriptions/complex budgets) |

### 2b. Server Files (remove entirely)

**Utils (6 files):**
- `server/utils/simplefin.ts` — SimpleFIN client
- `server/utils/simplefin-quota.ts` — quota tracking
- `server/utils/sync-engine.ts` — SimpleFIN sync engine
- `server/utils/categorizer.ts` — local auto-categorization
- `server/utils/seed-categories.ts` — default category seeding
- `server/utils/subscriptions.ts` — subscription detection
- `server/utils/categories.ts` — category helpers
- `server/utils/budgets.ts` — budget helpers
- `server/utils/household.ts` — household helpers

**Plugins (1 file):**
- `server/plugins/sync-cron.ts` — SimpleFIN cron job

**API Routes (44+ files):**

Sync (7):
- `server/api/sync/claim-token.post.ts`
- `server/api/sync/status.get.ts`
- `server/api/sync/connection.delete.ts`
- `server/api/sync/accounts.get.ts`
- `server/api/sync/map.post.ts`
- `server/api/sync/unmap.post.ts`
- `server/api/sync/now.post.ts`

Transactions (5):
- `server/api/transactions/index.get.ts`
- `server/api/transactions/index.post.ts`
- `server/api/transactions/[id].put.ts`
- `server/api/transactions/[id].delete.ts`
- `server/api/transactions/[id]/split.put.ts`

Categories (8):
- `server/api/categories/index.get.ts`
- `server/api/categories/index.post.ts`
- `server/api/categories/[id].put.ts`
- `server/api/categories/[id].delete.ts`
- `server/api/categories/rules.get.ts`
- `server/api/categories/rules.post.ts`
- `server/api/categories/rules/[id].delete.ts`
- `server/api/categories/rules/suggest.post.ts`

Accounts (5):
- `server/api/accounts/index.get.ts`
- `server/api/accounts/index.post.ts`
- `server/api/accounts/[id].put.ts`
- `server/api/accounts/[id].delete.ts`
- `server/api/accounts/[id]/visibility.put.ts`

Budgets (4):
- `server/api/budgets/summary.get.ts`
- `server/api/budgets/[categoryId].get.ts`
- `server/api/budgets/history.get.ts`
- `server/api/budgets/suggestions.get.ts`

Subscriptions (9):
- `server/api/subscriptions/index.get.ts`
- `server/api/subscriptions/index.post.ts`
- `server/api/subscriptions/[id].delete.ts`
- `server/api/subscriptions/[id].put.ts`
- `server/api/subscriptions/confirm.post.ts`
- `server/api/subscriptions/detect.post.ts`
- `server/api/subscriptions/dismiss-pattern.post.ts`
- `server/api/subscriptions/summary.get.ts`
- `server/api/subscriptions/unconfirmed.get.ts`

Household (12):
- `server/api/household/index.get.ts`
- `server/api/household/index.put.ts`
- `server/api/household/invite.post.ts`
- `server/api/household/join.post.ts`
- `server/api/household/leave.post.ts`
- `server/api/household/invitations.get.ts`
- `server/api/household/invitations/[id].delete.ts`
- `server/api/household/invitations/validate.get.ts`
- `server/api/household/members/[userId].delete.ts`
- `server/api/household/splits/index.get.ts`
- `server/api/household/splits/index.put.ts`
- `server/api/household/summary.get.ts`

### 2c. Pages (6 removed)

- `app/pages/transactions.vue` — LM handles transactions
- `app/pages/budget.vue` — LM handles budgets
- `app/pages/subscriptions.vue` — removing feature
- `app/pages/household.vue` — removing feature
- `app/pages/join.vue` — removing feature (household invite)
- `app/pages/register.vue` — (if exists, consolidate to login)

### 2d. Components (9+ removed)

- `app/components/TransactionForm.vue`
- `app/components/BudgetSetup.vue`
- `app/components/BudgetCategoryDetail.vue`
- `app/components/InlineNoteEditor.vue`
- `app/components/SubscriptionCard.vue`
- `app/components/HouseholdSplit.vue`
- `app/components/charts/BudgetTrendChart.client.vue`
- `app/components/settings/SettingsAccountsSection.vue`
- `app/components/settings/SettingsRulesSection.vue`

### 2e. Composables (1 removed)

- `app/composables/useHousehold.ts` — household feature removed

---

## 3. What STAYS (kept or lightly modified)

### 3a. Database Tables (kept)

| Table | Status | Notes |
|---|---|---|
| `users` | **Modify** | Remove `householdId` and `role` columns |
| `households` | **Remove** | No longer needed |
| `savings_buckets` | **Modify** | Remove `householdId` column |
| `savings_transactions` | **Keep as-is** | |

### 3b. Server Utils (kept)

| File | Status | Notes |
|---|---|---|
| `server/utils/db.ts` | Keep | Still using SQLite |
| `server/utils/crypto.ts` | Keep | Encrypts LM API key instead of SimpleFIN URL |
| `server/utils/debt-simulator.ts` | Keep as-is | Pure computation, no DB dependencies |

### 3c. Server API Routes (kept)

| Route | Status | Notes |
|---|---|---|
| `server/api/auth/*` (4 files) | Keep | Login, logout, register, me |
| `server/api/pulse.get.ts` | **Modify** | Call updated `calculatePulse()` |
| `server/api/impulse/check.post.ts` | **Modify** | Rewire data sources to LM cache |
| `server/api/debt/overview.get.ts` | **Modify** | Read from `lm_accounts_cache` + `lm_account_extras` |
| `server/api/debt/simulate.post.ts` | **Modify** | Read cards from LM cache |
| `server/api/debt/compare.get.ts` | **Modify** | Read cards from LM cache |
| `server/api/debt/required-payment.get.ts` | **Modify** | Read cards from LM cache |
| `server/api/savings/*` (7 files) | **Modify** | Remove `householdId` references |

### 3d. Pages (kept)

| Page | Status | Notes |
|---|---|---|
| `app/pages/index.vue` | **Modify** | Remove transaction list, subscription/household snapshots. Keep Pulse + Impulse + debt/savings snapshots. Add "Open Lunch Money" link. |
| `app/pages/debt.vue` | **Modify** | Data sources change (LM cache), UI stays same |
| `app/pages/savings.vue` | **Modify** | Remove household references |
| `app/pages/settings.vue` | **Rewrite** | Strip to: LM API key connection + account extras (APR) config |
| `app/pages/login.vue` | Keep | |

### 3e. Components (kept)

| Component | Status |
|---|---|
| `PulseNumber.vue` | Keep as-is |
| `ImpulseCheck.vue` | Keep as-is (remove category selector if LM categories not cached) |
| `DebtInterestTicker.vue` | Keep as-is |
| `DebtMilestones.vue` | Keep as-is |
| `SavingsBucketCard.vue` | Modify (remove household refs) |
| `BpPanelSection.vue` | Keep as-is |
| `BpMetricChip.vue` | Keep as-is |
| `charts/DebtTimelineChart.client.vue` | Keep as-is |

### 3f. Composables (kept)

| Composable | Status |
|---|---|
| `useAuth.ts` | Keep |
| `useImpulse.ts` | Keep |

---

## 4. NEW Files to Create

### 4a. `server/utils/lunchmoney.ts` — LM API Client

Typed wrapper around Lunch Money V2 API.

```typescript
// Key structure:
class LunchMoneyClient {
  constructor(apiKey: string)

  // Account data
  async getPlaidAccounts(): Promise<LMPlaidAccount[]>
  async getManualAccounts(): Promise<LMManualAccount[]>
  async getAllAccounts(): Promise<LMAccount[]>        // merged view

  // Transactions (for Pulse: pending transactions)
  async getTransactions(params: {
    startDate: string    // YYYY-MM-DD
    endDate: string      // YYYY-MM-DD
    status?: 'cleared' | 'uncleared' | 'pending'
    includePending?: boolean
  }): Promise<LMTransaction[]>

  // Recurring items (for Pulse: upcoming bills)
  async getRecurringItems(): Promise<LMRecurringItem[]>

  // Categories (for Impulse Check: budget context)
  async getCategories(): Promise<LMCategory[]>

  // Budget summary (for Pulse: budget status)
  async getBudgetSummary(startDate: string, endDate: string): Promise<LMBudgetSummary>

  // Connection validation
  async getUser(): Promise<LMUser>

  // Trigger Plaid refresh
  async triggerPlaidSync(): Promise<void>
}
```

**LM API Endpoints Used:**
| Method | Endpoint | Purpose |
|---|---|---|
| `GET /v2/me` | Validate API key |
| `GET /v2/plaid_accounts` | Plaid account balances & types |
| `GET /v2/manual_accounts` | Manual account balances |
| `GET /v2/transactions` | Pending transactions for Pulse, monthly spending for Impulse |
| `GET /v2/recurring` | Upcoming bills for Pulse |
| `GET /v2/categories` | Category list for Impulse Check context |
| `GET /v2/summary` | Budget status for dashboard |
| `POST /v2/plaid_accounts/fetch` | Trigger bank refresh |

**Type Definitions:**
```typescript
interface LMAccount {
  id: number
  name: string
  type: 'cash' | 'credit' | 'investment' | 'loan' | 'other' // LM types
  balance: string           // decimal string, e.g. "1234.56"
  currency: string
  institution_name?: string
  limit?: number            // credit limit (credit cards)
  isPlaid: boolean          // true = plaid_account, false = manual_account
}

interface LMTransaction {
  id: number
  payee: string
  amount: string            // decimal string
  date: string              // YYYY-MM-DD
  category_id?: number
  status: 'cleared' | 'uncleared' | 'pending' | 'reviewed' | 'unreviewed'
  is_pending: boolean
  manual_account_id?: number
  plaid_account_id?: number
}

interface LMRecurringItem {
  id: number
  payee: string
  amount: string
  currency: string
  cadence: string           // "monthly", "twice a month", "weekly", etc.
  transaction_criteria: {
    anchor_date: string     // next billing date
  }
  category_id?: number
}

interface LMCategory {
  id: number
  name: string
  is_income: boolean
  is_group: boolean
  group_id?: number
}
```

### 4b. `server/utils/lm-cache.ts` — Cache Refresh Engine

Replaces `sync-engine.ts`. Fetches from LM API and upserts into cache tables.

```typescript
interface CacheRefreshResult {
  accountsRefreshed: number
  recurringRefreshed: number
  categoriesRefreshed: number
  errors: string[]
}

// Main function called by API routes and cron
async function refreshLMCache(
  db: DB,
  userId: string
): Promise<CacheRefreshResult>

// Granular refresh functions
async function refreshAccountsCache(db: DB, client: LunchMoneyClient, userId: string): Promise<number>
async function refreshRecurringCache(db: DB, client: LunchMoneyClient, userId: string): Promise<number>
async function refreshCategoriesCache(db: DB, client: LunchMoneyClient, userId: string): Promise<number>

// Cache freshness check
function isCacheFresh(lastUpdated: string | null, ttlMinutes: number): boolean
```

**Cache Strategy:**
| Data | TTL | When Refreshed |
|---|---|---|
| Accounts (balances) | 15 min | Dashboard load, manual refresh, Pulse calc |
| Recurring items | 60 min | Pulse calc |
| Categories | 60 min | Impulse Check |
| Pending transactions | 15 min | Pulse calc (fetched on-demand, not cached) |

**Refresh Logic:**
1. Check `lm_connections.lastSyncedAt` + TTL
2. If stale → fetch from LM API
3. Upsert into cache tables (delete-then-insert for simplicity)
4. Update `lm_connections.lastSyncedAt`
5. Update `lm_account_extras.peakBalance` if current balance exceeds stored peak

### 4c. `server/plugins/lm-sync-cron.ts` — Background Cache Refresh

Replaces `sync-cron.ts`.

```typescript
// Nitro plugin
// - Warmup: wait 2 minutes after server start
// - Run: every 6 hours
// - For each user with an lm_connection: call refreshLMCache()
// - Log results, catch errors per-user
```

### 4d. New API Routes (4 files)

**`server/api/lm/connect.post.ts`**
```
Input:  { apiKey: string }
Action: Call LM GET /v2/me to validate → encrypt key → store in lm_connections
        → trigger initial cache refresh
Output: { success: true, user: { name, email } }
Errors: 401 if key invalid
```

**`server/api/lm/disconnect.post.ts`**
```
Action: Delete lm_connections row → delete all cache rows for user
        → delete lm_account_extras for user
Output: { success: true }
```

**`server/api/lm/status.get.ts`**
```
Output: {
  connected: boolean,
  lmUser?: { name, email },
  lastSyncedAt?: string,
  syncStatus: 'idle' | 'syncing' | 'error',
  errorMessage?: string,
  accountCount?: number
}
```

**`server/api/lm/refresh.post.ts`**
```
Action: Trigger refreshLMCache() for current user
        Optionally trigger LM Plaid sync first (POST /v2/plaid_accounts/fetch)
Output: CacheRefreshResult
```

### 4e. New API Route: Account Extras

**`server/api/lm/account-extras.get.ts`**
```
Output: Array of { lmAccountId, interestRate, peakBalance } for user's credit cards
```

**`server/api/lm/account-extras.put.ts`**
```
Input:  { lmAccountId: number, interestRate?: number }
Action: Upsert lm_account_extras row (user sets APR for their credit cards)
Output: { success: true }
```

---

## 5. New Database Schema

### 5a. New Tables

```typescript
// ─── LM Connection ──────────────────────────────────────────────────────────
export const lmConnections = sqliteTable('lm_connections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  apiKeyEncrypted: text('api_key_encrypted').notNull(),
  lmUserName: text('lm_user_name'),          // from GET /v2/me
  lmUserEmail: text('lm_user_email'),         // from GET /v2/me
  lastSyncedAt: text('last_synced_at'),
  syncStatus: text('sync_status', { enum: ['idle', 'syncing', 'error'] }).notNull().default('idle'),
  errorMessage: text('error_message'),
  createdAt: text('created_at').notNull(),
})

// ─── LM Accounts Cache ─────────────────────────────────────────────────────
export const lmAccountsCache = sqliteTable('lm_accounts_cache', {
  lmAccountId: integer('lm_account_id').primaryKey(), // LM's account ID
  userId: text('user_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  type: text('type').notNull(),               // 'cash', 'credit', 'investment', 'loan', 'other'
  balance: integer('balance').notNull(),       // cents
  currency: text('currency').notNull().default('usd'),
  institutionName: text('institution_name'),
  creditLimit: integer('credit_limit'),        // cents, credit accounts only
  isPlaid: integer('is_plaid', { mode: 'boolean' }).notNull().default(true),
  lastUpdated: text('last_updated').notNull(),
})

// ─── LM Account Extras (BudgetPulse-only metadata) ─────────────────────────
// Data that LM doesn't track but BudgetPulse needs (APR, peak balance)
export const lmAccountExtras = sqliteTable('lm_account_extras', {
  lmAccountId: integer('lm_account_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  interestRate: real('interest_rate'),         // APR as decimal, e.g. 0.2499
  peakBalance: integer('peak_balance'),        // cents, highest recorded debt
  lastUpdated: text('last_updated').notNull(),
})

// ─── LM Recurring Cache ────────────────────────────────────────────────────
export const lmRecurringCache = sqliteTable('lm_recurring_cache', {
  lmRecurringId: integer('lm_recurring_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  payee: text('payee').notNull(),
  amount: integer('amount').notNull(),         // cents
  currency: text('currency').notNull().default('usd'),
  cadence: text('cadence').notNull(),          // 'monthly', 'weekly', etc.
  nextDate: text('next_date'),                 // ISO date of next occurrence
  categoryId: integer('category_id'),          // LM category ID
  lastUpdated: text('last_updated').notNull(),
})

// ─── LM Categories Cache ───────────────────────────────────────────────────
// Needed for Impulse Check to show category names and budget context
export const lmCategoriesCache = sqliteTable('lm_categories_cache', {
  lmCategoryId: integer('lm_category_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  isIncome: integer('is_income', { mode: 'boolean' }).notNull().default(false),
  isGroup: integer('is_group', { mode: 'boolean' }).notNull().default(false),
  groupId: integer('group_id'),
  lastUpdated: text('last_updated').notNull(),
})
```

### 5b. Modified Tables

**`users`** — remove household columns:
```diff
 export const users = sqliteTable('users', {
   id: text('id').primaryKey(),
   name: text('name').notNull(),
   email: text('email').notNull().unique(),
   passwordHash: text('password_hash').notNull(),
-  householdId: text('household_id').references(() => households.id),
-  role: text('role', { enum: ['owner', 'partner'] }).notNull().default('owner'),
   createdAt: text('created_at').notNull(),
 })
```

**`savings_buckets`** — remove household column:
```diff
 export const savingsBuckets = sqliteTable('savings_buckets', {
   id: text('id').primaryKey(),
   userId: text('user_id').notNull().references(() => users.id),
-  householdId: text('household_id').references(() => households.id),
   name: text('name').notNull(),
   ...
 })
```

### 5c. Final Table Count: 8

| # | Table | Owner |
|---|---|---|
| 1 | `users` | BudgetPulse |
| 2 | `lm_connections` | BudgetPulse (LM API key) |
| 3 | `lm_accounts_cache` | Cache (mirror of LM) |
| 4 | `lm_account_extras` | BudgetPulse (APR, peak balance) |
| 5 | `lm_recurring_cache` | Cache (mirror of LM) |
| 6 | `lm_categories_cache` | Cache (mirror of LM) |
| 7 | `savings_buckets` | BudgetPulse |
| 8 | `savings_transactions` | BudgetPulse |

Down from 17 tables.

---

## 6. Key Modifications in Detail

### 6a. Pulse Calculation (`server/utils/pulse.ts`)

**Current data sources → New data sources:**

| Pulse Component | Currently Reads From | Will Read From |
|---|---|---|
| Checking balance | `accounts` table (type='checking') | `lm_accounts_cache` (type='cash') |
| Credit card min payments | `accounts` table (type='credit_card') | `lm_accounts_cache` (type='credit') |
| Upcoming bills (14 days) | `recurring_expenses` table | `lm_recurring_cache` (filter by `nextDate`) |
| Savings contributions | `savings_buckets` table | `savings_buckets` table (unchanged) |
| Pending transactions | `transactions` table (isPending=true) | **Live LM API call**: `GET /v2/transactions?status=pending` |
| Budget status | `categories` + `transactions` join | **Live LM API call**: `GET /v2/summary` |

**Signature change:**
```typescript
// Before
async function calculatePulse(db: DB, userId: string, householdId: string | null): Promise<PulseResult>

// After (no more householdId)
async function calculatePulse(db: DB, userId: string): Promise<PulseResult>
```

**LM type mapping for accounts:**
| LM Type | BudgetPulse Interpretation |
|---|---|
| `cash` | Checking account (adds to Pulse) |
| `credit` | Credit card (min payment deducted from Pulse) |
| `investment` | Ignored for Pulse |
| `loan` | Ignored for Pulse (or optionally include min payment) |
| `other` | Ignored for Pulse |

**Pending transactions approach:**
Rather than caching all transactions (expensive), fetch pending transactions on-demand during Pulse calculation:
1. Check if we have a fresh pending total (cached in memory or a lightweight cache row)
2. If stale (>15 min), call `GET /v2/transactions?include_pending=true&status=pending`
3. Sum pending expense amounts
4. This avoids caching the full transaction table

### 6b. Impulse Check (`server/api/impulse/check.post.ts`)

**Changes needed:**
1. Remove `householdId` logic (lines 57-65, 92-119)
2. Replace local `categories`/`transactions` queries with LM API calls:
   - Budget context: use LM `GET /v2/summary` for current month
   - Discretionary spending: use LM `GET /v2/transactions` filtered to current month
3. Remove `recurringExpenses` query (not needed for impulse — Pulse already handles bills)
4. Savings goal query stays the same (reads from local `savings_buckets`)

**Simplified Impulse Check flow:**
1. Calculate Pulse (already uses LM cache)
2. Compute `pulseAfter = pulse - amount`
3. Optionally fetch budget summary from LM for category context
4. Check nearest savings goal impact (local DB)
5. Return verdict

### 6c. Debt Overview (`server/api/debt/overview.get.ts`)

**Changes:**
```typescript
// Before: reads from local accounts table
const creditCards = await db.select().from(accounts)
  .where(and(eq(accounts.userId, ...), eq(accounts.type, 'credit_card')))

// After: reads from LM cache + extras
const cachedAccounts = await db.select().from(lmAccountsCache)
  .where(and(eq(lmAccountsCache.userId, ...), eq(lmAccountsCache.type, 'credit')))

const extras = await db.select().from(lmAccountExtras)
  .where(eq(lmAccountExtras.userId, ...))

// Merge: account balance from cache, APR + peakBalance from extras
```

The `debt-simulator.ts` utility takes `CardDebt[]` as input — it doesn't care where the data comes from. Only the route handlers that build the `CardDebt[]` array need updating.

### 6d. Debt Simulate/Compare/Required-Payment

Same pattern as overview — read credit cards from `lm_accounts_cache` + `lm_account_extras`, build `CardDebt[]`, pass to existing `simulatePayoff()` / `calculateRequiredMonthlyPayment()`.

### 6e. Settings Page (`app/pages/settings.vue`)

**Complete rewrite. New sections:**

1. **Lunch Money Connection**
   - If not connected: API key input field + "Connect" button
   - Link to LM settings page where user gets their API key
   - If connected: show LM user name/email, last sync time, status
   - "Refresh Now" button (triggers cache refresh)
   - "Trigger Plaid Sync" button (calls LM's Plaid fetch)
   - "Disconnect" button

2. **Credit Card APR Settings**
   - List credit cards from `lm_accounts_cache` where type='credit'
   - For each: show name, balance, editable APR field
   - Save button → upserts to `lm_account_extras`
   - This is the ONLY account-level config users do in BudgetPulse

3. **Account** (existing auth section)
   - Display user name/email
   - Logout button

### 6f. Dashboard (`app/pages/index.vue`)

**Remove:**
- Recent transactions list
- Subscription snapshot panel
- Household snapshot panel
- Budget snapshot (or simplify to single number from LM)

**Keep:**
- Pulse number (animated, with breakdown)
- Impulse Check button/modal
- Debt snapshot panel (total debt, monthly interest)
- Savings snapshot panel (total saved, active buckets)

**Add:**
- "Open Lunch Money" button/link → opens LM in new tab
- Last synced indicator (from `lm_connections.lastSyncedAt`)
- Stale data warning if cache is old

---

## 7. LM API Mapping for Pulse Components

### Checking Balance
```
GET /v2/plaid_accounts → filter where type includes "depository" or similar
GET /v2/manual_accounts → filter where type = "cash"
Sum all balances → checkingBalance
```

**Note:** LM's `plaid_accounts` may use different type names than its `manual_accounts`. The client should normalize both into our `LMAccount` interface.

### Credit Card Balances
```
GET /v2/plaid_accounts → filter where type = "credit"
GET /v2/manual_accounts → filter where type = "credit"
Each card's balance → used for min payment calc (2% or $10 floor)
```

### Upcoming Bills
```
GET /v2/recurring → all recurring items
Filter: next occurrence within 14 days of today
Sum amounts → upcomingBills
```

**Challenge:** LM's recurring items have `transaction_criteria.anchor_date` but the cadence determines actual next dates. We may need to compute the next occurrence ourselves based on `anchor_date` + `cadence`.

### Pending Transactions
```
GET /v2/transactions?include_pending=true&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
Filter: is_pending = true AND amount < 0
Sum absolute amounts → pendingTransactions
```

### Budget Status (for Impulse Check)
```
GET /v2/summary?start_date=YYYY-MM-01&end_date=YYYY-MM-31
Returns spending by category with budget amounts
```

---

## 8. Implementation Order

### Phase A: Foundation (new files, no breaking changes)

**Step 1: LM API Client**
- Create `server/utils/lunchmoney.ts`
- Implement all methods with proper error handling
- Write types for all LM API responses
- Handle rate limiting (429 responses) with retry-after

**Step 2: New Database Schema**
- Add 5 new cache tables to `server/database/schema.ts`
- Keep ALL existing tables (don't break anything yet)
- Run `npx drizzle-kit generate` for migration

**Step 3: Cache Engine**
- Create `server/utils/lm-cache.ts`
- Implement refresh logic with TTL checks
- Peak balance tracking in `lm_account_extras`

### Phase B: Connection Management

**Step 4: LM API Routes**
- Create `server/api/lm/connect.post.ts`
- Create `server/api/lm/disconnect.post.ts`
- Create `server/api/lm/status.get.ts`
- Create `server/api/lm/refresh.post.ts`
- Create `server/api/lm/account-extras.get.ts`
- Create `server/api/lm/account-extras.put.ts`

**Step 5: Settings Page — LM Section**
- Add LM connection UI to `settings.vue`
- API key input, connect/disconnect, status display
- Credit card APR configuration
- Can coexist with old SimpleFIN section during transition

### Phase C: Rewire Core Features

**Step 6: Pulse Calculation**
- Modify `server/utils/pulse.ts` to read from LM cache tables
- Remove `householdId` parameter
- Update `server/api/pulse.get.ts`
- Test: Pulse calculates correctly from LM data

**Step 7: Impulse Check**
- Modify `server/api/impulse/check.post.ts`
- Remove household logic, rewire to LM cache
- Test: Impulse Check works with LM data

**Step 8: Debt Routes**
- Modify all 4 debt API routes to read from `lm_accounts_cache` + `lm_account_extras`
- `debt-simulator.ts` stays untouched
- Test: Debt overview and simulator work

**Step 9: Savings Routes**
- Remove `householdId` references from savings API routes and `savings_buckets` schema
- Test: Savings buckets still work

**Step 10: Dashboard**
- Modify `app/pages/index.vue`
- Remove transaction list, subscription/household panels
- Add "Open Lunch Money" link and sync status indicator

### Phase D: Cron Job

**Step 11: Background Sync**
- Create `server/plugins/lm-sync-cron.ts`
- Runs every 6 hours for all connected users
- Refreshes cache tables

### Phase E: Cleanup (the big delete)

**Step 12: Remove Old Schema**
- Drop 12 tables from `schema.ts`
- Remove `householdId`/`role` from `users`
- Remove `householdId` from `savings_buckets`
- Generate migration

**Step 13: Remove Old Files**
- Delete all files listed in Section 2
- Remove unused imports and type exports

**Step 14: Remove Old Pages & Components**
- Delete 6 pages, 9+ components, 1 composable

**Step 15: Final Cleanup**
- Remove unused dependencies from `package.json`
- Update navigation (sidebar/header) to reflect 4 remaining pages
- Typecheck: `npx nuxi typecheck`
- Test full flow end-to-end

---

## 9. Final App Structure

### Pages (5)
```
app/pages/
├── index.vue          # Pulse + Impulse + snapshots + "Open LM" link
├── debt.vue           # Debt overview + simulator
├── savings.vue        # Savings buckets
├── settings.vue       # LM connection + APR config + account
└── login.vue          # Auth
```

### API Routes (~20, down from 68)
```
server/api/
├── auth/
│   ├── login.post.ts
│   ├── logout.post.ts
│   ├── register.post.ts
│   └── me.get.ts
├── lm/
│   ├── connect.post.ts
│   ├── disconnect.post.ts
│   ├── status.get.ts
│   ├── refresh.post.ts
│   ├── account-extras.get.ts
│   └── account-extras.put.ts
├── debt/
│   ├── overview.get.ts
│   ├── simulate.post.ts
│   ├── compare.get.ts
│   └── required-payment.get.ts
├── savings/
│   ├── index.get.ts
│   ├── index.post.ts
│   ├── [id].put.ts
│   ├── [id].delete.ts
│   ├── reorder.put.ts
│   ├── [id]/transactions.get.ts
│   └── [id]/transactions.post.ts
├── pulse.get.ts
└── impulse/
    └── check.post.ts
```

### Server Utils (5, down from 14)
```
server/utils/
├── db.ts              # SQLite/Drizzle singleton
├── crypto.ts          # AES-256-GCM encrypt/decrypt
├── lunchmoney.ts      # LM V2 API client (NEW)
├── lm-cache.ts        # Cache refresh engine (NEW)
├── debt-simulator.ts  # Pure computation (unchanged)
└── savings.ts         # Savings helpers (if still needed)
```

### Components (~8, down from 17)
```
app/components/
├── PulseNumber.vue
├── ImpulseCheck.vue
├── SavingsBucketCard.vue
├── DebtInterestTicker.vue
├── DebtMilestones.vue
├── BpPanelSection.vue
├── BpMetricChip.vue
└── charts/
    └── DebtTimelineChart.client.vue
```

---

## 10. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| LM API rate limits | Pulse calc blocked | Aggressive TTL caching; serve stale cache with warning |
| LM API downtime | App shows stale data | Cache survives across restarts; show "last updated X ago" |
| LM missing APR data | Debt simulator incomplete | `lm_account_extras` table for user-entered APR |
| LM account types differ from expected | Wrong accounts in Pulse | Normalize types in `lunchmoney.ts` client with explicit mapping |
| LM recurring items don't expose next date clearly | Upcoming bills inaccurate | Compute next occurrence from `anchor_date` + `cadence` locally |
| LM changes API (alpha) | Breaking changes | Pin to V2, monitor migration guide, client abstraction layer |
| User's LM subscription lapses | API key stops working | Detect 401 → show clear error in settings, cache stays readable |
| Pending transaction fetch is slow | Pulse calc slow | Cache pending total with 15min TTL, not full transaction list |

---

## 11. Metrics: Before vs After

| Metric | Before | After |
|---|---|---|
| Database tables | 17 | 8 |
| API routes | 68 | ~20 |
| Server utils | 14 | 5 |
| Pages | 10 | 5 |
| Components | 17 | 8 |
| Composables | 3 | 2 |
| External dependency | SimpleFIN ($18/yr) | Lunch Money ($40/yr) |
| Bank sync code | ~800 lines (owned) | 0 (LM handles it) |
| Data ownership | Full (SQLite) | Partial (LM = source of truth, SQLite = cache) |
