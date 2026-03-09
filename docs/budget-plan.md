# BudgetPulse - Phase 6 Implementation Plan

Last updated: 2026-03-09

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status
- **Phase 4**: Complete — credit card debt command center, payoff simulator, strategy comparison, interest ticker, milestone tracking, dashboard debt snapshot
- **Phase 5**: Complete — savings buckets, allocation flow, progress tracking, milestone celebrations, dashboard integration

---

## Phase 6 Goal

**Subscription tracker with auto-detection, dashboard, annual cost view, and zombie charge detection.**

A dedicated `/subscriptions` page where users can see all recurring subscriptions, their annualized costs, detect stale or zombie charges, flag subscriptions for review, and run "what if I cancelled..." scenarios. Subscriptions are auto-detected from transaction patterns when bank sync is active.

---

## What Already Exists (No Work Needed)

- **Schema**: `subscriptions` table fully defined in `server/database/schema.ts` (lines 106–122) with all needed columns: `name`, `amount`, `frequency`, `annualCost`, `status`, `autoDetected`, `nextBilling`, `lastSeen`, `notes`, `accountId`, `categoryId`, `householdId`
- **Migration**: The `subscriptions` table was created in migration 0000 (initial schema) — **no new migration needed**
- **Type exports**: `Subscription` type exported from schema
- **Navigation**: Will need a new nav link added to `default.vue`

### What's Missing

- All CRUD API endpoints for subscriptions
- Auto-detection logic (scan transactions for recurring patterns)
- `/subscriptions` page with dashboard, cards, and "what if" calculator
- Subscription card component
- Dashboard subscription snapshot on `index.vue`
- Navigation link in `default.vue`
- Server utility file `server/utils/subscriptions.ts` for shared helpers

---

## 6.1 Server Utilities

**File:** `server/utils/subscriptions.ts`

Shared helpers for subscription endpoints, following the pattern from `server/utils/savings.ts`.

**Exports:**
```typescript
// Serializes DB row → API response (cents → dollars)
function serializeSubscription(sub: Subscription): SubscriptionResponse

// Calculates annualized cost from amount + frequency
function calculateAnnualCost(amountCents: number, frequency: 'monthly' | 'yearly' | 'weekly'): number

// Determines if a subscription is "stale" (no charge in 2+ billing cycles)
function isStale(lastSeen: string | null, frequency: string): boolean
```

**Response type:**
```typescript
interface SubscriptionResponse {
  id: string
  name: string
  amount: number              // dollars per billing cycle
  frequency: 'monthly' | 'yearly' | 'weekly'
  annualCost: number          // dollars, normalized to yearly
  categoryId: string | null
  categoryName: string | null // joined from categories table
  accountId: string | null
  accountName: string | null  // joined from accounts table
  nextBilling: string | null  // ISO date
  lastSeen: string | null     // ISO date
  status: 'active' | 'cancelled' | 'flagged' | 'stale'
  autoDetected: boolean
  notes: string | null
  createdAt: string
}
```

**Checklist:**
- [ ] Create `server/utils/subscriptions.ts`
- [ ] `serializeSubscription()` — cents → dollars, include joined names
- [ ] `calculateAnnualCost()` — monthly×12, weekly×52, yearly×1
- [ ] `isStale()` — check if `lastSeen` is older than 2× the billing cycle from today

---

## 6.2 Subscriptions CRUD API

### `GET /api/subscriptions` — List all subscriptions

**File:** `server/api/subscriptions/index.get.ts`

Returns all subscriptions for the authenticated user, with joined account and category names.

**Query params:**
- `status` (optional): filter by status (`active`, `cancelled`, `flagged`, `stale`)

**Implementation notes:**
- Join `accounts` and `categories` to include names in response
- Auto-update status to `stale` for any subscription where `isStale()` returns true
- Order by: status priority (active first, then flagged, stale, cancelled), then by `annualCost` DESC

**Checklist:**
- [ ] Create `server/api/subscriptions/index.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Left join accounts + categories for names
- [ ] Auto-mark stale subscriptions
- [ ] Optional status filter
- [ ] Sort by status priority, then annual cost

---

### `POST /api/subscriptions` — Create a subscription

**File:** `server/api/subscriptions/index.post.ts`

**Request body:**
```typescript
{
  name: string                   // required
  amount: number                 // dollars per billing cycle, required, > 0
  frequency: 'monthly' | 'yearly' | 'weekly'  // required
  categoryId?: string
  accountId?: string
  nextBilling?: string           // ISO date
  notes?: string
}
```

**Implementation notes:**
- Validate `name` non-empty, `amount > 0`, `frequency` is valid enum
- Convert dollars to cents for `amount`
- Calculate `annualCost` using `calculateAnnualCost()`
- Set `status = 'active'`, `autoDetected = false`, `lastSeen = null`
- Generate ID with `nanoid()`

**Checklist:**
- [ ] Create `server/api/subscriptions/index.post.ts`
- [ ] Validate required fields
- [ ] Convert dollars → cents
- [ ] Calculate annualCost
- [ ] Insert and return serialized subscription

---

### `PUT /api/subscriptions/[id]` — Update a subscription

**File:** `server/api/subscriptions/[id].put.ts`

**Request body:** Partial update — any subset of:
```typescript
{
  name?: string
  amount?: number                // dollars
  frequency?: 'monthly' | 'yearly' | 'weekly'
  categoryId?: string | null
  accountId?: string | null
  nextBilling?: string | null
  status?: 'active' | 'cancelled' | 'flagged' | 'stale'
  notes?: string | null
}
```

**Implementation notes:**
- Verify subscription exists and belongs to session user
- If `amount` or `frequency` changes, recalculate `annualCost`
- Convert dollar fields to cents
- If `status` changes to `cancelled`, keep the record for zombie detection

**Checklist:**
- [ ] Create `server/api/subscriptions/[id].put.ts`
- [ ] Verify ownership
- [ ] Partial update with dollar → cent conversion
- [ ] Recalculate annualCost when amount/frequency changes
- [ ] Return updated subscription

---

### `DELETE /api/subscriptions/[id]` — Delete a subscription

**File:** `server/api/subscriptions/[id].delete.ts`

**Implementation notes:**
- Verify subscription exists and belongs to session user
- Hard delete (unlike cancellation which preserves for zombie detection)
- Return `{ success: true }`

**Checklist:**
- [ ] Create `server/api/subscriptions/[id].delete.ts`
- [ ] Verify ownership
- [ ] Delete record
- [ ] Return success

---

## 6.3 Subscription Summary API

**File:** `server/api/subscriptions/summary.get.ts`

Returns aggregate subscription stats for the dashboard snapshot.

**Response shape:**
```typescript
{
  totalMonthly: number           // dollars, sum of all active subs normalized to monthly
  totalAnnual: number            // dollars, sum of annualCost for active subs
  activeCount: number
  flaggedCount: number
  staleCount: number
  cancelledCount: number
  topSubscriptions: Array<{      // top 5 active by annual cost
    id: string
    name: string
    amount: number               // dollars per cycle
    frequency: string
    annualCost: number           // dollars
  }>
}
```

**Implementation notes:**
- `totalMonthly` = sum of `annualCost / 12` for all active subscriptions
- Auto-mark stale before aggregating

**Checklist:**
- [ ] Create `server/api/subscriptions/summary.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Aggregate stats across user's subscriptions
- [ ] Return top 5 active subscriptions by annual cost

---

## 6.4 Auto-Detection API

**File:** `server/api/subscriptions/detect.post.ts`

Scans transaction history for recurring patterns and suggests potential subscriptions.

**Implementation approach:**

1. Query all transactions for the user from the last 6 months
2. Group transactions by normalized merchant name (case-insensitive, trim whitespace)
3. For each merchant group, check for recurring patterns:
   - **Monthly**: same merchant appears 2+ times with ~30-day intervals (±5 days), similar amounts (±10%)
   - **Weekly**: same merchant appears 4+ times with ~7-day intervals (±2 days)
   - **Yearly**: same merchant with similar amount appearing in the same month across years
4. Filter out merchants that already exist as subscriptions (by name match)
5. Return suggestions, not auto-create

**Response shape:**
```typescript
{
  suggestions: Array<{
    merchantName: string         // normalized merchant description
    amount: number               // dollars, average amount
    frequency: 'monthly' | 'yearly' | 'weekly'
    confidence: number           // 0-1, based on pattern consistency
    lastSeen: string             // ISO date of most recent matching transaction
    occurrences: number          // how many matching transactions found
    accountId: string            // which account the charges appear on
    accountName: string
  }>
}
```

**Implementation notes:**
- This is a read-only analysis endpoint — it doesn't create subscriptions
- The frontend will let users confirm/dismiss each suggestion
- Normalize merchant names: uppercase, strip trailing numbers/codes, collapse whitespace
- Confidence scoring:
  - 3+ occurrences at regular intervals = high (0.8+)
  - 2 occurrences = medium (0.5-0.7)
  - Amount consistency (within ±10%) boosts confidence
- Only suggest for expense transactions (negative amounts)

**Checklist:**
- [ ] Create `server/api/subscriptions/detect.post.ts`
- [ ] Query 6 months of transactions
- [ ] Group by normalized merchant name
- [ ] Detect monthly patterns (2+ occurrences, ~30-day intervals, ±10% amount)
- [ ] Detect weekly patterns (4+ occurrences, ~7-day intervals)
- [ ] Filter out already-tracked subscriptions
- [ ] Calculate confidence scores
- [ ] Return sorted suggestions (highest confidence first)

---

## 6.5 Subscription Confirmation from Detection

**File:** `server/api/subscriptions/confirm.post.ts`

Accepts a detection suggestion and creates a subscription from it.

**Request body:**
```typescript
{
  merchantName: string           // from detection suggestion
  amount: number                 // dollars, from suggestion (user can adjust)
  frequency: 'monthly' | 'yearly' | 'weekly'
  accountId: string
  categoryId?: string
  name?: string                  // override display name (defaults to merchantName)
}
```

**Implementation notes:**
- Creates a subscription with `autoDetected = true`
- Sets `lastSeen` to the most recent matching transaction date
- Calculates `nextBilling` based on `lastSeen + frequency interval`
- Calculates `annualCost`

**Checklist:**
- [ ] Create `server/api/subscriptions/confirm.post.ts`
- [ ] Create subscription with `autoDetected = true`
- [ ] Set `lastSeen` from most recent matching transaction
- [ ] Calculate `nextBilling` estimate
- [ ] Return created subscription

---

## 6.6 Zombie Detection Logic

Zombie detection runs as part of the existing SimpleFIN sync flow. When bank sync pulls new transactions:

**File:** `server/utils/subscriptions.ts` (add function)

```typescript
// Called after each sync to check for zombie charges
async function checkForZombieCharges(db, userId: string, newTransactions: Transaction[]): Promise<ZombieAlert[]>
```

**Logic:**
1. Query all subscriptions with `status = 'cancelled'` for the user
2. For each cancelled subscription, check if any new transaction matches by merchant name
3. If a match is found → return a zombie alert

**Integration point:** Add a call to this function in the sync engine (`server/api/sync/` or wherever post-sync processing happens). Store alerts or return them in the sync response.

**Note:** This is a **low-priority enhancement** within Phase 6. The sync integration can be deferred if the core subscription tracker is working. Mark detected zombies by updating the subscription status back to `active` with a flag, or create a notification mechanism.

**Checklist:**
- [ ] Add `checkForZombieCharges()` to `server/utils/subscriptions.ts`
- [ ] Match cancelled subscription names against new transaction descriptions
- [ ] Integrate with sync flow (or defer to Phase 6 polish)

---

## 6.7 Subscription Card Component

**File:** `app/components/SubscriptionCard.vue`

A card showing a single subscription — the visual unit of the subscriptions page.

**Props:**
```typescript
{
  subscription: SubscriptionResponse
}
```

**Display:**
```
┌────────────────────────────────────┐
│  Netflix                    $15.99 │
│  Monthly • $191.88/yr             │
│  Charges to CIBC Visa             │
│  Last seen: Mar 3, 2026           │
│  ● Active                        │
└────────────────────────────────────┘
```

**Visual details:**
- Name as header (bold)
- Amount per cycle + frequency label
- Annual cost always shown (the "sticker shock" insight)
- Account name (which card it charges)
- Last seen date
- Status badge:
  - **Active** (green) — normal
  - **Flagged** (amber) — user wants to review
  - **Stale** (red) — hasn't charged in 2+ cycles
  - **Cancelled** (gray) — watching for zombies
- Hover effect with warm shadow lift (per design system)
- Click emits event for detail/edit view

**Emits:**
- `click` — opens detail/edit view
- `flag` — quick-toggle flagged status
- `cancel` — mark as cancelled

**Checklist:**
- [ ] Create `app/components/SubscriptionCard.vue`
- [ ] Accept subscription prop
- [ ] Display amount + frequency + annual cost
- [ ] Show account name and last seen date
- [ ] Status badge with appropriate colors
- [ ] Click emits for detail view
- [ ] Context menu or buttons for flag/cancel quick actions
- [ ] Warm hover effect per design system

---

## 6.8 Subscriptions Page

**File:** `app/pages/subscriptions.vue`

The subscription tracker dashboard. Primary deliverable of Phase 6.

**Layout (top to bottom):**

### 1. Summary Header
- **Total cost callout**: "You spend **$287/mo** ($3,444/yr) on subscriptions"
- Two stat cards side by side:
  - Active subscriptions count
  - Flagged/stale count (attention needed)

### 2. Active Subscriptions Grid
- Card grid of all active subscriptions, sorted by annual cost DESC
- Each card is a `SubscriptionCard` component
- "Add Subscription" button (top right or as last card with dashed border)

### 3. "What If" Calculator
- Checkbox next to each subscription card
- When any boxes are checked, a sticky/floating bar appears:
  - "Cancel 3 subscriptions → Save **$45.97/mo** ($551.64/yr)"
  - "Confirm cancellations" button (marks selected as cancelled)
  - "Clear selection" to dismiss
- This is the key insight feature — makes the savings tangible

### 4. Attention Needed Section
- Collapsible section showing flagged + stale subscriptions
- Header: "Needs your attention" with count badge
- Stale subs: "Adobe CC hasn't charged since January — still using it?"
- Flagged subs: subscriptions the user wants to review

### 5. Cancelled Subscriptions Section
- Collapsible section showing cancelled subscriptions
- Header: "Cancelled" with count
- Purpose: zombie detection — if a cancelled sub charges again, alert
- Each card shows "Cancelled" badge, watching for charges

### 6. Auto-Detection Section
- Button: "Scan for subscriptions" — calls `/api/subscriptions/detect`
- Shows detected suggestions as provisional cards with "Add" / "Dismiss" buttons
- Each suggestion shows: merchant name, amount, frequency, confidence, occurrences
- "Add" calls `/api/subscriptions/confirm` and adds to active list
- Only shown if user has bank sync connected (has SimpleFIN connection)

### 7. Empty State
- If no subscriptions exist:
  - "Track your recurring charges"
  - "Add subscriptions manually or scan your transactions to auto-detect them"
  - Two CTAs: "Add Subscription" + "Scan Transactions" (if bank sync active)

**Interactions:**
- Click subscription card → opens edit slideover/modal
- Edit form includes: name, amount, frequency, account, category, notes, status
- Delete with confirmation dialog
- Flag/unflag via card context menu or detail view
- Cancel via card context menu or detail view

**Checklist:**
- [ ] Create `app/pages/subscriptions.vue`
- [ ] Fetch from `/api/subscriptions` on mount
- [ ] Summary header with total monthly/annual cost
- [ ] Active subscriptions grid with `SubscriptionCard` components
- [ ] "What If" calculator with checkbox selection and savings preview
- [ ] "Add Subscription" button/form (USlideOver or UModal)
- [ ] Edit subscription form in detail view
- [ ] Attention needed section (flagged + stale)
- [ ] Cancelled subscriptions section
- [ ] Auto-detection section with scan button and suggestion cards
- [ ] Empty state
- [ ] Delete subscription with confirmation

---

## 6.9 Navigation and Dashboard Integration

### Navigation

**File:** `app/layouts/default.vue`

Add "Subscriptions" link to nav, positioned after Debt:

```typescript
{ label: 'Subscriptions', to: '/subscriptions', icon: 'i-heroicons-arrow-path' }
```

### Dashboard Subscription Snapshot

**File:** `app/pages/index.vue`

Add a "Subscriptions" section similar to the existing savings/debt snapshots. Conditionally rendered when user has active subscriptions.

**Display:**
- "Subscriptions" header with link to `/subscriptions`
- Total monthly cost: "You spend **$287/mo** on subscriptions"
- Top 3 subscriptions by annual cost, each showing name + amount/mo
- Attention badge if any flagged or stale subs exist
- "View all subscriptions →" link

**Data source:** `/api/subscriptions/summary`

### Pulse Number Update (Optional)

**File:** `app/components/PulseNumber.vue`

Consider adding a "Subscriptions: -$X/mo" line to the pulse breakdown. This would require updating `pulse.get.ts` to sum active subscription costs and subtract from pulse. **This is a design decision** — subscriptions may overlap with "upcoming bills" from recurring expenses. If they overlap, skip this to avoid double-counting. If subscriptions are tracked separately from recurring expenses, add the line.

**Recommendation:** Defer pulse integration to avoid double-counting. Subscriptions are informational/tracking — the actual charges appear as transactions and are already reflected in account balances.

**Checklist:**
- [ ] Add "Subscriptions" nav link to `default.vue` layout
- [ ] Add subscriptions snapshot section to dashboard `index.vue`
- [ ] Fetch from `/api/subscriptions/summary` on dashboard
- [ ] Show total monthly cost and top 3 subscriptions
- [ ] Attention badge for flagged/stale count
- [ ] Conditionally render only when active subscriptions exist

---

## 6.10 Sync Integration for Auto-Update

**Enhancement to existing sync flow.**

When SimpleFIN sync pulls new transactions, update subscription `lastSeen` dates:

1. After transactions are inserted/updated during sync
2. For each new transaction, check if description matches any active subscription name
3. If match found, update `lastSeen` to the transaction date
4. If match found for a `cancelled` subscription → flag as zombie (change status back to `active` with a note)

**File:** Add a `updateSubscriptionLastSeen()` function to `server/utils/subscriptions.ts`, called from the sync engine.

**Matching strategy:**
- Normalize both subscription name and transaction description (uppercase, strip trailing codes)
- Use substring/fuzzy match rather than exact match (e.g., "NETFLIX" matches "NETFLIX.COM CA")

**Checklist:**
- [ ] Add `updateSubscriptionLastSeen()` to subscriptions utils
- [ ] Call from sync engine after new transactions are processed
- [ ] Match transaction descriptions to subscription names
- [ ] Update `lastSeen` date on matches
- [ ] Detect zombie charges on cancelled subscriptions

---

## Build Order

Steps ordered to deliver value incrementally and allow testing at each stage.

### Step 1: Server Utilities (6.1)
Create `server/utils/subscriptions.ts` with serialization, annual cost calculation, and stale detection helpers.

**Files created:**
- `server/utils/subscriptions.ts`

### Step 2: CRUD APIs (6.2)
Create all subscription CRUD endpoints. Test with curl.

**Files created:**
- `server/api/subscriptions/index.get.ts`
- `server/api/subscriptions/index.post.ts`
- `server/api/subscriptions/[id].put.ts`
- `server/api/subscriptions/[id].delete.ts`

### Step 3: Summary API (6.3)
Create aggregate summary endpoint for dashboard.

**Files created:**
- `server/api/subscriptions/summary.get.ts`

### Step 4: Auto-Detection + Confirmation APIs (6.4, 6.5)
Create detection scan and confirmation endpoints.

**Files created:**
- `server/api/subscriptions/detect.post.ts`
- `server/api/subscriptions/confirm.post.ts`

### Step 5: Subscription Card Component (6.7)
Build the card component first — it's used on the page and dashboard.

**Files created:**
- `app/components/SubscriptionCard.vue`

### Step 6: Subscriptions Page (6.8)
Build the full subscriptions page with grid, "what if" calculator, detection UI, and edit forms.

**Files created:**
- `app/pages/subscriptions.vue`

### Step 7: Navigation + Dashboard (6.9)
Wire subscriptions into nav, add dashboard snapshot.

**Files modified:**
- `app/layouts/default.vue`
- `app/pages/index.vue`

### Step 8: Sync Integration (6.6, 6.10)
Add lastSeen update and zombie detection to SimpleFIN sync flow.

**Files modified:**
- `server/utils/subscriptions.ts` (add sync helpers)
- Sync engine file (add post-sync call)

### Step 9: Testing + Polish
- [ ] Create a subscription manually, verify it appears in list and dashboard
- [ ] Edit subscription (change amount, frequency), verify annualCost recalculates
- [ ] Delete a subscription, verify removal
- [ ] Mark subscription as flagged, verify it moves to attention section
- [ ] Mark subscription as cancelled, verify it moves to cancelled section
- [ ] Run auto-detection scan, verify suggestions appear for recurring merchants
- [ ] Confirm a detection suggestion, verify subscription is created with `autoDetected = true`
- [ ] Verify "what if" calculator shows correct savings when subscriptions are checked
- [ ] Verify stale detection (subscription with old `lastSeen` auto-marked stale)
- [ ] Verify dashboard snapshot shows total monthly cost and top subscriptions
- [ ] Verify navigation link appears and routes correctly
- [ ] Verify empty state when no subscriptions exist
- [ ] Responsive layout check (mobile + desktop)
- [ ] If sync integration done: verify `lastSeen` updates after sync
- [ ] If sync integration done: verify zombie detection on cancelled subscriptions

---

## Definition of Done (Phase 6)

- [ ] User can create, edit, and delete subscriptions manually
- [ ] Each subscription shows amount per cycle, frequency, and annualized cost
- [ ] User can flag subscriptions for review
- [ ] User can mark subscriptions as cancelled (preserved for zombie detection)
- [ ] Stale subscriptions are auto-detected (no charge in 2+ billing cycles)
- [ ] Auto-detection scan identifies recurring charges from transaction history
- [ ] User can confirm or dismiss auto-detected subscription suggestions
- [ ] "What if" calculator shows savings from cancelling selected subscriptions
- [ ] Dashboard shows subscription snapshot with total monthly cost
- [ ] Subscriptions page has attention section for flagged/stale items
- [ ] Cancelled subscriptions section shows items being watched for zombies
- [ ] All API endpoints are auth-protected
- [ ] Empty state handles users with no subscriptions gracefully
- [ ] Navigation link to `/subscriptions` added to sidebar

---

## Remaining MVP Roadmap

### Phase 7
- Household/partner features (shared accounts, split rules, combined pulse)

### Phase 8
- Impulse check widget and recurring detection polish

### Phase 9
- Monthly debrief, polish pass, and Docker finalization
