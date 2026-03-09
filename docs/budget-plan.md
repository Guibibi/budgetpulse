# BudgetPulse - Phase 5 Implementation Plan

Last updated: 2026-03-09

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status
- **Phase 4**: Complete — credit card debt command center, payoff simulator, strategy comparison, interest ticker, milestone tracking, dashboard debt snapshot

---

## Phase 5 Goal

**Savings buckets with allocation flow, progress tracking, milestone celebrations, and dashboard integration.**

A dedicated `/savings` page where users create named savings goals (buckets), fund them with deposits/withdrawals, track progress with visual progress bars and ETAs, and see milestone celebrations. Bucket contributions are already deducted from the Pulse number — this phase builds the management UI and APIs around that.

---

## What Already Exists (No Work Needed)

- **Schema**: `savingsBuckets`, `savingsTransactions`, `allocationRules` tables fully defined in `server/database/schema.ts` (lines 124–163)
- **Pulse integration**: `server/api/pulse.get.ts` already sums `monthlyContribution` from active buckets and subtracts from pulse (line 71)
- **PulseNumber UI**: `app/components/PulseNumber.vue` already shows "Savings goals: -$X" in the breakdown (line ~118)
- **Migration 0003**: Only adds `peakBalance` to accounts — savings tables are **not yet created in DB**

### What's Missing

- Migration to create `savings_buckets`, `savings_transactions`, `allocation_rules` tables
- All CRUD API endpoints for buckets and transactions
- `/savings` page
- Bucket card, progress, and milestone components
- Dashboard savings snapshot
- Navigation link

---

## 5.1 Database Migration

**Action:** Generate a new migration for the savings tables.

The schema already defines `savingsBuckets`, `savingsTransactions`, and `allocationRules` — but no migration has been generated for them. The 0003 migration only covers `peakBalance`.

**Steps:**
1. Run `npx drizzle-kit generate` to produce migration 0004
2. Verify it creates all three tables with correct columns
3. Migration auto-applies on startup via `db.ts`

**Checklist:**
- [ ] Generate migration via `drizzle-kit generate`
- [ ] Verify migration SQL creates `savings_buckets`, `savings_transactions`, `allocation_rules`
- [ ] Confirm auto-migration works on app startup

---

## 5.2 Savings Buckets CRUD API

### `GET /api/savings` — List all buckets

**File:** `server/api/savings/index.get.ts`

Returns all savings buckets for the authenticated user, ordered by priority.

**Response shape:**
```typescript
Array<{
  id: string
  name: string
  icon: string | null
  color: string | null
  targetAmount: number        // dollars
  currentAmount: number       // dollars
  monthlyContribution: number // dollars
  targetDate: string | null   // ISO date
  priority: number
  status: 'active' | 'paused' | 'completed'
  createdAt: string
  completedAt: string | null
  progress: number            // percentage (0-100)
  eta: string | null          // estimated completion ISO date, null if no contribution
}>
```

**Implementation notes:**
- Query `savingsBuckets` where `userId = session user`, ordered by `priority ASC`
- Convert cents to dollars for `targetAmount`, `currentAmount`, `monthlyContribution`
- Calculate `progress`: `(currentAmount / targetAmount) × 100`, capped at 100
- Calculate `eta`: if `monthlyContribution > 0` and `currentAmount < targetAmount`, compute months remaining = `(targetAmount - currentAmount) / monthlyContribution`, add to current date

**Checklist:**
- [ ] Create `server/api/savings/index.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Query + sort by priority
- [ ] Convert cents → dollars
- [ ] Calculate progress percentage and ETA
- [ ] Return array

---

### `POST /api/savings` — Create a bucket

**File:** `server/api/savings/index.post.ts`

**Request body:**
```typescript
{
  name: string                  // required
  icon?: string                 // emoji or icon name
  color?: string                // hex color for progress bar
  targetAmount: number          // dollars, required, > 0
  monthlyContribution?: number  // dollars, default 0
  targetDate?: string           // ISO date string
  priority?: number             // default: max existing priority + 1
}
```

**Response:** The created bucket (same shape as GET list item).

**Implementation notes:**
- Validate `name` is non-empty string
- Validate `targetAmount > 0`
- Convert dollars to cents for storage
- Auto-assign priority: query max priority for user's buckets, +1
- Set `status = 'active'`, `currentAmount = 0`, `createdAt = now()`
- Generate ID with `nanoid()`

**Checklist:**
- [ ] Create `server/api/savings/index.post.ts`
- [ ] Validate required fields (name, targetAmount)
- [ ] Convert dollars → cents
- [ ] Auto-assign priority if not provided
- [ ] Insert and return created bucket

---

### `PUT /api/savings/[id]` — Update a bucket

**File:** `server/api/savings/[id].put.ts`

**Request body:** Partial update — any subset of:
```typescript
{
  name?: string
  icon?: string
  color?: string
  targetAmount?: number          // dollars
  monthlyContribution?: number   // dollars
  targetDate?: string | null
  priority?: number
  status?: 'active' | 'paused' | 'completed'
}
```

**Implementation notes:**
- Verify bucket exists and belongs to session user
- Convert dollar fields to cents
- If `status` changes to `'completed'`, set `completedAt = now()`
- If `currentAmount >= targetAmount` after a target change, auto-set `status = 'completed'`

**Checklist:**
- [ ] Create `server/api/savings/[id].put.ts`
- [ ] Verify ownership
- [ ] Partial update with dollar → cent conversion
- [ ] Handle status transitions (set completedAt)
- [ ] Return updated bucket

---

### `DELETE /api/savings/[id]` — Delete a bucket

**File:** `server/api/savings/[id].delete.ts`

**Implementation notes:**
- Verify bucket exists and belongs to session user
- Delete associated `savingsTransactions` first (foreign key)
- Delete associated `allocationRules` (foreign key)
- Delete the bucket
- Return `{ success: true }`

**Checklist:**
- [ ] Create `server/api/savings/[id].delete.ts`
- [ ] Verify ownership
- [ ] Cascade delete transactions and rules
- [ ] Delete bucket
- [ ] Return success

---

## 5.3 Savings Transactions API

### `GET /api/savings/[id]/transactions` — List transactions for a bucket

**File:** `server/api/savings/[id]/transactions.get.ts`

**Response shape:**
```typescript
Array<{
  id: string
  amount: number       // dollars, positive = deposit, negative = withdrawal
  note: string | null
  date: string         // ISO date
  createdAt: string
}>
```

**Implementation notes:**
- Verify bucket belongs to session user
- Query `savingsTransactions` where `bucketId = id`, ordered by `date DESC`
- Convert cents to dollars

**Checklist:**
- [ ] Create `server/api/savings/[id]/transactions.get.ts`
- [ ] Verify bucket ownership
- [ ] Query + sort by date desc
- [ ] Convert cents → dollars

---

### `POST /api/savings/[id]/transactions` — Add deposit or withdrawal

**File:** `server/api/savings/[id]/transactions.post.ts`

**Request body:**
```typescript
{
  amount: number        // dollars, positive = deposit, negative = withdrawal
  note?: string
  date?: string         // ISO date, defaults to today
}
```

**Implementation notes:**
- Verify bucket belongs to session user
- Validate `amount !== 0`
- For withdrawals: validate `|amount| <= currentAmount` (can't withdraw more than funded)
- Convert amount to cents
- Insert into `savingsTransactions`
- Update `savingsBuckets.currentAmount` by adding the amount (cents)
- If `currentAmount >= targetAmount` after deposit, auto-set `status = 'completed'` and `completedAt = now()`
- If withdrawing from a completed bucket, set `status = 'active'` and clear `completedAt`
- Return the created transaction + updated bucket summary

**Response shape:**
```typescript
{
  transaction: { id, amount, note, date, createdAt }
  bucket: { id, currentAmount, targetAmount, progress, status }
}
```

**Checklist:**
- [ ] Create `server/api/savings/[id]/transactions.post.ts`
- [ ] Verify bucket ownership
- [ ] Validate amount (non-zero, withdrawal within bounds)
- [ ] Insert transaction
- [ ] Update bucket currentAmount atomically
- [ ] Handle status transitions (complete on reach, reactivate on withdraw)
- [ ] Return transaction + updated bucket state

---

## 5.4 Savings Summary API

**File:** `server/api/savings/summary.get.ts`

Returns aggregate savings stats for the dashboard snapshot.

**Response shape:**
```typescript
{
  totalSaved: number              // dollars, sum of currentAmount across all buckets
  totalTarget: number             // dollars, sum of targetAmount across active buckets
  activeBuckets: number           // count of active buckets
  completedBuckets: number        // count of completed buckets
  monthlyContributions: number    // dollars, sum of monthlyContribution across active buckets
  topBuckets: Array<{             // top 3 active buckets by priority
    id: string
    name: string
    icon: string | null
    progress: number              // percentage (0-100)
    currentAmount: number         // dollars
    targetAmount: number          // dollars
  }>
}
```

**Checklist:**
- [ ] Create `server/api/savings/summary.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Aggregate stats across user's buckets
- [ ] Return top 3 active buckets by priority for dashboard preview

---

## 5.5 Priority Reorder API

**File:** `server/api/savings/reorder.put.ts`

Bulk-update priorities when user drags to reorder.

**Request body:**
```typescript
{
  order: Array<{ id: string; priority: number }>
}
```

**Implementation notes:**
- Verify all bucket IDs belong to session user
- Update each bucket's priority in a transaction
- Return `{ success: true }`

**Checklist:**
- [ ] Create `server/api/savings/reorder.put.ts`
- [ ] Validate all IDs belong to user
- [ ] Batch update priorities
- [ ] Return success

---

## 5.6 Savings Page

**File:** `app/pages/savings.vue`

The savings buckets dashboard. Primary deliverable of Phase 5.

**Layout (top to bottom):**

1. **Savings Summary Header** — aggregate stats
   - "You've saved $1,240 across 4 goals"
   - "Monthly contributions: $200/mo"
   - Overall progress bar (total saved / total target)

2. **Active Buckets Grid** — card grid of all active buckets, sorted by priority
   - Each card is a `SavingsBucketCard` component
   - Drag-to-reorder for priority management (use Nuxt UI's sortable or native drag)
   - "New Bucket" card as the last item (dashed border, + icon)

3. **Completed Buckets Section** — collapsible section showing completed goals
   - "Goals you've crushed" header
   - Same card style but with completed/celebration styling
   - Shows `completedAt` date

4. **Empty State** — if no buckets exist
   - Friendly illustration or icon
   - "Start saving for something you love"
   - "Create your first savings goal to start tracking progress"
   - "Create Bucket" CTA button

**Interactions:**
- Click bucket card → opens detail slideover/modal with transaction history, edit, deposit/withdraw
- Click "New Bucket" → opens create form (slideover or modal)
- Drag to reorder → calls reorder API
- Status toggle (pause/resume) via card menu

**Checklist:**
- [ ] Create `app/pages/savings.vue`
- [ ] Fetch from `/api/savings` on mount
- [ ] Savings summary header with aggregate stats
- [ ] Active buckets grid with `SavingsBucketCard` components
- [ ] Drag-to-reorder priority management
- [ ] "New Bucket" card/button
- [ ] Create bucket form (USlideOver or UModal)
- [ ] Bucket detail view (slideover) with edit + transactions
- [ ] Deposit/withdraw form within detail view
- [ ] Completed buckets collapsible section
- [ ] Empty state for no buckets
- [ ] Delete bucket with confirmation

---

## 5.7 Savings Bucket Card Component

**File:** `app/components/SavingsBucketCard.vue`

A card showing a single bucket's progress — the visual heart of the savings experience.

**Props:**
```typescript
{
  bucket: {
    id: string
    name: string
    icon: string | null
    color: string | null
    targetAmount: number
    currentAmount: number
    monthlyContribution: number
    targetDate: string | null
    priority: number
    status: 'active' | 'paused' | 'completed'
    progress: number
    eta: string | null
  }
}
```

**Display:**
```
┌────────────────────────────┐
│  🎮  PS6                   │
│  ████████░░░░░░░  60%      │
│  $420 / $700               │
│  $50/mo • ETA July 2026    │
│  ● On track                │
└────────────────────────────┘
```

**Visual details:**
- Icon + name as header
- Progress bar with bucket's custom color (or warm default)
- Current / target amounts
- Monthly contribution + ETA (if applicable)
- Pace indicator:
  - **On track** (green dot): ETA is before `targetDate` or within range
  - **Behind** (yellow dot): ETA is after `targetDate`
  - **Stalled** (red dot): `monthlyContribution = 0` or `status = 'paused'`
- Completed state: full progress bar, checkmark, celebration styling
- Hover effect with warm shadow lift (per design system)

**Checklist:**
- [ ] Create `app/components/SavingsBucketCard.vue`
- [ ] Accept bucket prop
- [ ] Progress bar with custom color
- [ ] Amount display (current / target)
- [ ] Monthly contribution + ETA
- [ ] Pace indicator (on track / behind / stalled)
- [ ] Completed state styling
- [ ] Click emits event for detail view
- [ ] Warm hover effect per design system

---

## 5.8 Savings Milestone Celebrations

Milestones are calculated client-side based on bucket progress.

**Milestone thresholds:** 25%, 50%, 75%, 100%

**Implementation:** Within the bucket detail view (slideover), show a milestone tracker similar to `DebtMilestones.vue`:
- Progress steps with checkmarks for achieved milestones
- Next milestone highlighted: "Halfway there! Just $140 to go."
- 100% milestone triggers a celebration: confetti-style animation or special card styling
- Completion message: "You saved $700 for your PS6! What's next?"

**Note:** No separate component needed — build inline in the bucket detail section of the savings page. If it grows complex, extract later.

**Checklist:**
- [ ] Milestone display in bucket detail view
- [ ] 25/50/75/100% thresholds with achieved/pending states
- [ ] Celebration styling for completed buckets
- [ ] "What's next?" prompt on 100% completion

---

## 5.9 Navigation and Dashboard Integration

### Navigation

**File:** `app/layouts/default.vue`

Add "Savings" link to nav, positioned between Budget and Debt:

```typescript
{ label: 'Savings', to: '/savings', icon: 'i-heroicons-banknotes' }
```

### Dashboard Savings Snapshot

**File:** `app/pages/index.vue`

Add a "Savings Snapshot" section similar to the existing "Debt Snapshot" pattern. Conditionally rendered when user has active savings buckets.

**Display:**
- "Savings Goals" header with link to `/savings`
- Top 3 active buckets by priority, each showing name + mini progress bar + percentage
- Total saved / total target
- "View all goals →" link

**Data source:** `/api/savings/summary`

### PulseNumber Update

**File:** `app/components/PulseNumber.vue`

The savings contributions line already exists in the breakdown. Update it to:
- Link to `/savings` page (like debt payments link to `/debt`)
- Show bucket count: "across N goals"

**Checklist:**
- [ ] Add "Savings" nav link to `default.vue` layout
- [ ] Add savings snapshot section to dashboard `index.vue`
- [ ] Fetch from `/api/savings/summary` on dashboard
- [ ] Show top 3 buckets with mini progress bars
- [ ] Conditionally render only when active buckets exist
- [ ] Update PulseNumber savings line to link to `/savings` with bucket count

---

## Build Order

Steps ordered to deliver value incrementally and allow testing at each stage.

### Step 1: Migration (5.1)
Generate and verify migration for savings tables. This unblocks everything.

**Files modified:**
- `server/database/migrations/` (new migration file)
- `server/database/migrations/meta/` (updated journal + snapshot)

### Step 2: CRUD APIs (5.2, 5.3)
Create all savings bucket and transaction API endpoints. Test with curl.

**Files created:**
- `server/api/savings/index.get.ts`
- `server/api/savings/index.post.ts`
- `server/api/savings/[id].put.ts`
- `server/api/savings/[id].delete.ts`
- `server/api/savings/[id]/transactions.get.ts`
- `server/api/savings/[id]/transactions.post.ts`

### Step 3: Summary + Reorder APIs (5.4, 5.5)
Create aggregate summary endpoint and priority reorder endpoint.

**Files created:**
- `server/api/savings/summary.get.ts`
- `server/api/savings/reorder.put.ts`

### Step 4: Bucket Card Component (5.7)
Build the card component first — it's used everywhere.

**Files created:**
- `app/components/SavingsBucketCard.vue`

### Step 5: Savings Page (5.6, 5.8)
Build the full savings page with grid, detail view, forms, and milestones.

**Files created:**
- `app/pages/savings.vue`

### Step 6: Navigation + Dashboard (5.9)
Wire savings into nav, add dashboard snapshot, update pulse breakdown link.

**Files modified:**
- `app/layouts/default.vue`
- `app/pages/index.vue`
- `app/components/PulseNumber.vue`

### Step 7: Testing + Polish
- [ ] Create a bucket, verify it appears in list and dashboard
- [ ] Deposit into bucket, verify currentAmount and progress update
- [ ] Withdraw from bucket, verify bounds checking
- [ ] Complete a bucket (currentAmount reaches targetAmount), verify auto-complete
- [ ] Withdraw from completed bucket, verify it reactivates
- [ ] Delete a bucket, verify cascade (transactions deleted)
- [ ] Reorder priorities, verify order persists
- [ ] Verify pulse deducts monthly contributions from active buckets
- [ ] Verify savings snapshot on dashboard shows top 3 buckets
- [ ] Verify empty state when no buckets exist
- [ ] Verify completed section shows finished goals
- [ ] Verify ETA calculation (months remaining + current date)
- [ ] Verify pace indicator logic (on track vs behind vs stalled)
- [ ] Responsive layout check (mobile + desktop)
- [ ] Verify milestone display at 25/50/75/100% thresholds

---

## Definition of Done (Phase 5)

- [ ] User can create savings buckets with name, target amount, icon, color, and monthly contribution
- [ ] User can deposit into and withdraw from buckets
- [ ] User can see progress bars, percentages, and ETAs on each bucket
- [ ] User can reorder bucket priorities via drag
- [ ] User can pause and resume buckets
- [ ] Buckets auto-complete when target is reached, with celebration styling
- [ ] Milestone thresholds (25/50/75/100%) are tracked and displayed
- [ ] Completed buckets appear in a separate "Goals you've crushed" section
- [ ] Dashboard shows savings snapshot with top 3 active buckets
- [ ] Pulse breakdown links savings line to `/savings` with bucket count
- [ ] All API endpoints are auth-protected
- [ ] Empty state handles users with no savings goals gracefully
- [ ] Transaction history visible per bucket in detail view

---

## Remaining MVP Roadmap

### Phase 6
- Subscription tracker with auto-detection and annualized cost views

### Phase 7
- Household/partner features (shared accounts, split rules, combined pulse)

### Phase 8
- Impulse check widget and recurring detection polish

### Phase 9
- Monthly debrief, polish pass, and Docker finalization
