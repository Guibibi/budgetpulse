# BudgetPulse - Phase 7 Implementation Plan

Last updated: 2026-03-09

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status
- **Phase 4**: Complete — credit card debt command center, payoff simulator, strategy comparison, interest ticker, milestone tracking, dashboard debt snapshot
- **Phase 5**: Complete — savings buckets, allocation flow, progress tracking, milestone celebrations, dashboard integration
- **Phase 6**: Complete — subscription tracker, auto-detection, dashboard, annual cost view, zombie detection

---

## Phase 7 Goal

**Household/partner budgeting — invite flow, shared accounts, expense split rules, combined Pulse, and a dedicated household dashboard.**

Two users link into a household. Each keeps their own bank connections, personal accounts, and private spending. Shared accounts, categories, and savings buckets are visible to both. Transactions on shared accounts can be split (equal, custom %, mine, theirs). The Pulse number aggregates household data when applicable. No merging, no IOUs — just connected visibility.

---

## What Already Exists (No Schema Work Needed)

The database schema is **fully prepared** for households:

| Table | Household columns |
|---|---|
| `households` | Full table: `id`, `name`, `createdAt` |
| `users` | `householdId` FK, `role` enum (`owner` \| `partner`) |
| `accounts` | `householdId` FK, `visibility` enum (`shared` \| `private` \| `balance_only`) |
| `transactions` | `assignedTo` FK → users, `splitType` enum (`equal` \| `custom` \| `mine` \| `theirs`) |
| `categories` | `householdId` FK |
| `subscriptions` | `householdId` FK |
| `savingsBuckets` | `householdId` FK |

**No migrations needed.** All columns already exist from the initial schema.

### What's Missing

- `household_invitations` table (new migration needed for invite tokens)
- All household management API endpoints
- Household split rule defaults (new table or convention)
- Auth session does not include `householdId` or `role`
- `/api/auth/me` does not return household context
- Pulse calculation only queries the user's own accounts (not shared household accounts)
- No `/household` page
- No household section in settings
- No `useHousehold()` composable
- No `HouseholdSplit.vue` component
- No expense split UI on transactions
- Navigation has no household link

---

## 7.1 Database Migration — Invitation Tokens

**New table:** `household_invitations`

```typescript
// server/database/schema.ts — add after households table
export const householdInvitations = sqliteTable('household_invitations', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull().references(() => households.id),
  invitedBy: text('invited_by').notNull().references(() => users.id),
  email: text('email').notNull(),           // email of the person being invited
  token: text('token').notNull().unique(),   // random token for the invite link
  status: text('status', { enum: ['pending', 'accepted', 'expired', 'revoked'] }).notNull().default('pending'),
  expiresAt: text('expires_at').notNull(),   // ISO datetime, 7 days from creation
  createdAt: text('created_at').notNull(),
})

export type HouseholdInvitation = typeof householdInvitations.$inferSelect
```

**New table:** `household_split_defaults`

```typescript
// Default split rules per category for the household
export const householdSplitDefaults = sqliteTable('household_split_defaults', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull().references(() => households.id),
  categoryId: text('category_id').references(() => categories.id), // null = global default
  splitType: text('split_type', { enum: ['equal', 'custom', 'mine', 'theirs'] }).notNull().default('equal'),
  customPercentage: real('custom_percentage'), // owner's percentage when splitType = 'custom' (e.g. 0.6 = 60/40)
})

export type HouseholdSplitDefault = typeof householdSplitDefaults.$inferSelect
```

**Checklist:**
- [ ] Add `householdInvitations` table to schema
- [ ] Add `householdSplitDefaults` table to schema
- [ ] Export new types
- [ ] Run `npx drizzle-kit generate` to create migration
- [ ] Verify migration auto-runs on startup

---

## 7.2 Auth Session Extension

The auth session currently returns `{ id, name, email }`. Phase 7 needs household context.

### Update `AuthUser` interface

**File:** `app/composables/useAuth.ts`

```typescript
interface AuthUser {
  id: string
  name: string
  email: string
  householdId: string | null       // NEW
  householdName: string | null     // NEW
  role: 'owner' | 'partner'       // NEW
}
```

### Update auth endpoints to include household context

**Files to update:**
- `server/api/auth/register.post.ts` — on register, create a household for the user automatically
- `server/api/auth/login.post.ts` — include household fields in session and response
- `server/api/auth/me.get.ts` — include household fields in response

**Register flow change:**
1. Create user
2. Create household: `{ id: nanoid(), name: "${name}'s Budget", createdAt: now }`
3. Update user: set `householdId` and `role = 'owner'`
4. Set session with household context

**Login/me flow change:**
1. Query user with joined household name
2. Return `householdId`, `householdName`, `role` in response and session

**Checklist:**
- [ ] Extend `AuthUser` interface in `useAuth.ts`
- [ ] Update `register.post.ts` — create household on signup, set role to `owner`
- [ ] Update `login.post.ts` — join household name, include in session/response
- [ ] Update `me.get.ts` — join household name, include in response
- [ ] Existing users without a household: handle gracefully (null values)

---

## 7.3 Server Utilities

**File:** `server/utils/household.ts`

Shared helpers for household access control and data resolution, following the pattern from `server/utils/subscriptions.ts`.

**Exports:**

```typescript
// Fetch user's household with member list
async function getHouseholdWithMembers(db, householdId: string): Promise<{
  household: Household
  members: Array<{ id: string; name: string; email: string; role: string; createdAt: string }>
}>

// Get all account IDs accessible to a user (own + shared household accounts)
async function getAccessibleAccountIds(db, userId: string, householdId: string | null): Promise<string[]>

// Get accessible checking accounts for Pulse calculation
async function getAccessibleCheckingAccounts(db, userId: string, householdId: string | null): Promise<Account[]>

// Check if user can access a specific account (owns it, or household shared/balance_only)
async function canAccessAccount(db, userId: string, accountId: string): Promise<{ canView: boolean; canViewTransactions: boolean; isOwner: boolean }>

// Validate that a user is the household owner (for admin operations)
async function requireHouseholdOwner(db, userId: string, householdId: string): Promise<void>

// Serialize household for API response
function serializeHousehold(household: Household, members: Member[]): HouseholdResponse
```

**Response types:**

```typescript
interface HouseholdResponse {
  id: string
  name: string
  members: Array<{
    id: string
    name: string
    email: string
    role: 'owner' | 'partner'
    createdAt: string
  }>
  createdAt: string
}

interface HouseholdMemberResponse {
  id: string
  name: string
  email: string
  role: 'owner' | 'partner'
  createdAt: string
}
```

**Checklist:**
- [ ] Create `server/utils/household.ts`
- [ ] `getHouseholdWithMembers()` — query household + users where householdId matches
- [ ] `getAccessibleAccountIds()` — user's accounts + household shared/balance_only accounts
- [ ] `getAccessibleCheckingAccounts()` — for Pulse, only checking accounts the user can see
- [ ] `canAccessAccount()` — ownership or household visibility check
- [ ] `requireHouseholdOwner()` — throws 403 if user is not owner
- [ ] `serializeHousehold()` — format for API response

---

## 7.4 Household Management API

### `GET /api/household` — Get current household

**File:** `server/api/household/index.get.ts`

Returns the user's household with member list. Returns `null` if user has no household.

**Response:**
```typescript
{
  household: HouseholdResponse | null
  splitDefaults: Array<{
    categoryId: string | null
    categoryName: string | null
    splitType: 'equal' | 'custom' | 'mine' | 'theirs'
    customPercentage: number | null
  }>
}
```

**Checklist:**
- [ ] Create `server/api/household/index.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Fetch user's household and members
- [ ] Fetch split defaults
- [ ] Return null if no household

---

### `PUT /api/household` — Update household name

**File:** `server/api/household/index.put.ts`

Owner-only. Updates the household name.

**Request body:** `{ name: string }`

**Checklist:**
- [ ] Create `server/api/household/index.put.ts`
- [ ] Verify user is household owner
- [ ] Validate name non-empty
- [ ] Update household name
- [ ] Return updated household

---

### `POST /api/household/invite` — Invite a partner

**File:** `server/api/household/invite.post.ts`

Owner-only. Creates an invitation for an email address.

**Request body:** `{ email: string }`

**Implementation notes:**
- Validate email format
- Check that the invited email is not already in the household
- Check that the household doesn't already have 2 members (max 2 for now)
- Generate a secure random token (`nanoid(32)`)
- Set expiration to 7 days from now
- Insert into `householdInvitations`
- Return the invite token/link (the frontend will display it — no email sending for self-hosted)

**Response:**
```typescript
{
  invitation: {
    id: string
    email: string
    token: string
    expiresAt: string
    inviteUrl: string  // e.g., "/join?token=abc123"
  }
}
```

**Checklist:**
- [ ] Create `server/api/household/invite.post.ts`
- [ ] Verify user is household owner
- [ ] Validate email, check household member count
- [ ] Check no pending invite for same email
- [ ] Generate token, set expiry
- [ ] Insert invitation record
- [ ] Return invite details with URL

---

### `GET /api/household/invitations` — List pending invitations

**File:** `server/api/household/invitations.get.ts`

Owner-only. Returns all pending invitations for the household.

**Checklist:**
- [ ] Create `server/api/household/invitations.get.ts`
- [ ] Verify user is household owner
- [ ] Return pending invitations with status

---

### `DELETE /api/household/invitations/[id]` — Revoke an invitation

**File:** `server/api/household/invitations/[id].delete.ts`

Owner-only. Revokes a pending invitation.

**Checklist:**
- [ ] Create `server/api/household/invitations/[id].delete.ts`
- [ ] Verify ownership
- [ ] Set status to `revoked`

---

### `POST /api/household/join` — Accept an invitation

**File:** `server/api/household/join.post.ts`

Any authenticated user. Joins a household via invite token.

**Request body:** `{ token: string }`

**Implementation notes:**
- Look up invitation by token
- Verify `status = 'pending'` and not expired
- Verify the authenticated user's email matches the invitation email
- If user already has a different household, reject (must leave first)
- Update user: set `householdId`, `role = 'partner'`
- Update invitation: set `status = 'accepted'`
- Update session with new household context

**Checklist:**
- [ ] Create `server/api/household/join.post.ts`
- [ ] Validate token, check expiry
- [ ] Verify email match
- [ ] Check user not already in another household
- [ ] Update user with householdId + role
- [ ] Mark invitation as accepted
- [ ] Update session
- [ ] Return household details

---

### `POST /api/household/leave` — Leave household

**File:** `server/api/household/leave.post.ts`

Partner-only. Leaves the current household.

**Implementation notes:**
- Only partners can leave (owner must transfer ownership or dissolve)
- Set user's `householdId = null`, `role = 'owner'`
- Create a new personal household for the leaving user
- Move personal accounts (visibility = private) to new household or keep them unlinked
- Shared categories/subscriptions/savings remain with the household

**Checklist:**
- [ ] Create `server/api/household/leave.post.ts`
- [ ] Verify user is a partner (not owner)
- [ ] Remove user from household
- [ ] Create new personal household for the user
- [ ] Update user's householdId and role
- [ ] Update session
- [ ] Return success

---

### `DELETE /api/household/members/[userId]` — Remove a member

**File:** `server/api/household/members/[userId].delete.ts`

Owner-only. Removes a partner from the household.

**Implementation notes:**
- Same logic as leave but initiated by owner
- Cannot remove self (owner)

**Checklist:**
- [ ] Create `server/api/household/members/[userId].delete.ts`
- [ ] Verify requester is owner
- [ ] Verify target is partner (not owner)
- [ ] Remove partner from household
- [ ] Create new personal household for removed user

---

## 7.5 Split Default Rules API

### `GET /api/household/splits` — Get split defaults

**File:** `server/api/household/splits/index.get.ts`

Returns split default rules for the household, with category names joined.

**Checklist:**
- [ ] Create endpoint
- [ ] Return global default + per-category overrides

---

### `PUT /api/household/splits` — Update split defaults

**File:** `server/api/household/splits/index.put.ts`

Owner-only. Sets the global default split and/or per-category split rules.

**Request body:**
```typescript
{
  globalDefault: {
    splitType: 'equal' | 'custom' | 'mine' | 'theirs'
    customPercentage?: number  // 0-1, owner's share
  }
  categoryOverrides: Array<{
    categoryId: string
    splitType: 'equal' | 'custom' | 'mine' | 'theirs'
    customPercentage?: number
  }>
}
```

**Checklist:**
- [ ] Create endpoint
- [ ] Verify user is household owner
- [ ] Upsert global default (categoryId = null)
- [ ] Upsert per-category overrides
- [ ] Return updated split defaults

---

## 7.6 Account Visibility API

### `PUT /api/accounts/[id]/visibility` — Change account visibility

**File:** `server/api/accounts/[id]/visibility.put.ts`

Owner of the account. Changes visibility between `private`, `shared`, and `balance_only`.

**Request body:** `{ visibility: 'shared' | 'private' | 'balance_only' }`

**Implementation notes:**
- Only the account owner can change visibility
- When changing to `shared`, set `householdId` on the account to the user's householdId
- When changing to `private`, set `householdId` to null
- When changing to `balance_only`, set `householdId` to user's householdId

**Checklist:**
- [ ] Create `server/api/accounts/[id]/visibility.put.ts`
- [ ] Verify account ownership
- [ ] Validate visibility value
- [ ] Update visibility + householdId accordingly
- [ ] Return updated account

---

## 7.7 Transaction Split Assignment

### `PUT /api/transactions/[id]/split` — Set split on a transaction

**File:** `server/api/transactions/[id]/split.put.ts`

Sets the split type and assignment for a transaction on a shared account.

**Request body:**
```typescript
{
  splitType: 'equal' | 'custom' | 'mine' | 'theirs'
  assignedTo?: string   // userId, required when splitType is 'mine' or 'theirs'
}
```

**Implementation notes:**
- Verify transaction is on a shared account
- `equal` — both share equally (no assignedTo needed)
- `custom` — uses household split default percentage for the category
- `mine` — the authenticated user bears the full cost
- `theirs` — the partner bears the full cost
- `assignedTo` is set based on splitType and who's making the request

**Checklist:**
- [ ] Create `server/api/transactions/[id]/split.put.ts`
- [ ] Verify user has access to the transaction's account
- [ ] Validate splitType
- [ ] Set assignedTo appropriately
- [ ] Return updated transaction

---

## 7.8 Household Summary API

### `GET /api/household/summary` — Dashboard summary

**File:** `server/api/household/summary.get.ts`

Returns aggregate household data for the dashboard.

**Response:**
```typescript
{
  combinedPulse: number             // aggregate pulse across shared accounts
  members: Array<{
    id: string
    name: string
    personalPulse: number           // individual pulse
  }>
  sharedAccountCount: number
  sharedExpensesThisMonth: {
    total: number                   // total shared expenses
    byMember: Array<{
      userId: string
      name: string
      amount: number                // what this member covered
    }>
    difference: number              // positive = owner paid more
  }
  sharedBudgetStatus: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
  }
}
```

**Checklist:**
- [ ] Create `server/api/household/summary.get.ts`
- [ ] Calculate combined pulse from shared checking accounts
- [ ] Calculate per-member personal pulse
- [ ] Sum shared expenses this month by member
- [ ] Calculate shared budget spending
- [ ] Return formatted response

---

## 7.9 Pulse Calculation Update

**File:** `server/api/pulse.get.ts`

The Pulse currently only queries the user's own accounts. For household members, it should include shared checking account balances.

**Changes:**
1. Fetch `dbUser` to get `householdId`
2. If `householdId` exists, query checking accounts where:
   - `userId = dbUser.id` (own accounts), OR
   - `householdId = dbUser.householdId AND visibility IN ('shared', 'balance_only')`
3. Same for credit cards, pending transactions, recurring expenses — include shared account data
4. Savings buckets: include household shared buckets
5. Add a `householdContext` flag to the response indicating shared data is included

**Updated response (additions):**
```typescript
{
  pulse: number,
  isHousehold: boolean,       // NEW — true if household data is included
  breakdown: {
    // ... existing fields ...
    sharedCheckingBalance: number,  // NEW — portion from shared accounts
  }
}
```

**Checklist:**
- [ ] Update checking accounts query to include shared household accounts
- [ ] Update credit cards query to include shared household cards
- [ ] Update recurring expenses query to include shared account bills
- [ ] Update pending transactions query to include shared account pending
- [ ] Update savings buckets query to include household shared buckets
- [ ] Add `isHousehold` flag to response
- [ ] Add `sharedCheckingBalance` to breakdown

---

## 7.10 Update Existing Endpoints for Household Awareness

Several existing endpoints need to be updated to respect household context.

### Accounts (`server/api/accounts/index.get.ts`)

Already partially household-aware. Verify it:
- Returns shared/balance_only accounts from household partners
- Does NOT return private accounts from partners
- For `balance_only` accounts, transactions should be excluded (handle on frontend or add flag)

**Checklist:**
- [ ] Verify accounts GET includes household shared + balance_only
- [ ] Add `ownerName` to account response for household accounts
- [ ] Add `isOwn` boolean to response (true if user owns the account)

### Transactions (`server/api/transactions/index.get.ts`)

- Include transactions from shared household accounts
- Exclude transactions from `balance_only` accounts (partner can see balance, not transactions)
- Include `assignedTo` user name in response
- Include `splitType` in response

**Checklist:**
- [ ] Update transactions GET to include shared account transactions
- [ ] Exclude `balance_only` account transactions for non-owners
- [ ] Add `assignedToName` to response
- [ ] Add `splitType` to response

### Categories (`server/api/categories/`)

Already household-aware. Verify:
- User sees own categories + household shared categories
- Household categories show for both members

**Checklist:**
- [ ] Verify categories include household categories
- [ ] Allow owner to set `householdId` when creating/editing categories
- [ ] Add `isHousehold` flag to category response

### Subscriptions + Savings

- Show household-shared subscriptions/savings to both members
- Allow creating shared subscriptions/savings (with `householdId`)

**Checklist:**
- [ ] Update subscriptions GET to include household shared
- [ ] Update savings GET to include household shared
- [ ] Allow setting `householdId` on create/edit for shared items

---

## 7.11 `useHousehold()` Composable

**File:** `app/composables/useHousehold.ts`

```typescript
export function useHousehold() {
  const household = ref<HouseholdResponse | null>(null)
  const members = ref<HouseholdMemberResponse[]>([])
  const splitDefaults = ref<SplitDefault[]>([])
  const pending = ref(false)

  async function fetchHousehold()
  async function updateName(name: string)
  async function invitePartner(email: string): Promise<{ token: string; inviteUrl: string }>
  async function revokeInvitation(id: string)
  async function removeMember(userId: string)
  async function leaveHousehold()
  async function updateSplitDefaults(defaults: SplitDefaultInput)

  const isOwner = computed(() => /* check auth user role */)
  const hasPartner = computed(() => members.value.length > 1)
  const partner = computed(() => /* find the other member */)

  return {
    household, members, splitDefaults, pending,
    fetchHousehold, updateName, invitePartner, revokeInvitation,
    removeMember, leaveHousehold, updateSplitDefaults,
    isOwner, hasPartner, partner,
  }
}
```

**Checklist:**
- [ ] Create `app/composables/useHousehold.ts`
- [ ] Implement all CRUD operations via `$fetch`
- [ ] Computed properties for isOwner, hasPartner, partner
- [ ] Error handling with toast notifications

---

## 7.12 Household Settings Section

**File:** `app/pages/settings.vue` (add section)

Add a "Household" section to the existing settings page.

### Layout:

```
┌──────────────────────────────────────────────────────┐
│  Household                                            │
│                                                       │
│  Household Name: [Guillaume's Budget] [Save]          │
│  Your Role: Owner                                     │
│                                                       │
│  Members                                              │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Guillaume (you)    owner    Mar 2026            │  │
│  │ Sarah              partner  Mar 2026  [Remove]  │  │
│  └─────────────────────────────────────────────────┘  │
│                                                       │
│  [Invite Partner]                                     │
│                                                       │
│  Pending Invitations                                  │
│  ┌─────────────────────────────────────────────────┐  │
│  │ sarah@email.com   Pending   Expires Mar 16      │  │
│  │                              [Copy Link] [Revoke]│  │
│  └─────────────────────────────────────────────────┘  │
│                                                       │
│  Account Visibility                                   │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Tangerine Chequing    [Shared ▾]               │  │
│  │ CIBC Visa             [Private ▾]              │  │
│  │ Savings Account       [Balance Only ▾]         │  │
│  └─────────────────────────────────────────────────┘  │
│                                                       │
│  Split Defaults                                       │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Default:     [Equal ▾]                         │  │
│  │ Groceries:   [60/40 ▾]  Owner: 60%            │  │
│  │ Rent:        [Custom ▾] Owner: 70%            │  │
│  └─────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────┘
```

**Interactions:**
- Edit household name → PUT `/api/household`
- Invite partner → modal with email input → POST `/api/household/invite` → show invite link to copy
- Remove member → confirmation dialog → DELETE `/api/household/members/[userId]`
- Change account visibility → dropdown → PUT `/api/accounts/[id]/visibility`
- Update split defaults → dropdowns + percentage inputs → PUT `/api/household/splits`
- Revoke invitation → DELETE `/api/household/invitations/[id]`

**Checklist:**
- [ ] Add household section to `settings.vue`
- [ ] Household name edit (owner only)
- [ ] Members table with remove action (owner only)
- [ ] Invite partner modal with email input
- [ ] Display invite link/token for copying (self-hosted, no email)
- [ ] Pending invitations list with copy link + revoke
- [ ] Account visibility dropdown per account
- [ ] Split defaults section with global default + per-category overrides
- [ ] Conditionally show remove/invite only to owner
- [ ] Partner sees "Leave Household" button instead

---

## 7.13 Join Household Page

**File:** `app/pages/join.vue`

A page at `/join?token=xxx` where a user accepts a household invitation.

**Flow:**
1. User receives invite link from partner (copy/paste, not email)
2. Opens `/join?token=xxx`
3. If not logged in → redirect to `/login?redirect=/join?token=xxx`
4. If logged in → show invitation details: "Guillaume invited you to join **Guillaume's Budget**"
5. "Accept Invitation" button → POST `/api/household/join`
6. On success → redirect to `/` with toast "You've joined Guillaume's Budget!"
7. If token is expired/invalid → show error state

**Checklist:**
- [ ] Create `app/pages/join.vue`
- [ ] Read token from query params
- [ ] Show invitation details (fetch from a validate endpoint or show after accept attempt)
- [ ] Accept button → POST join
- [ ] Handle expired/invalid tokens gracefully
- [ ] Redirect to dashboard on success
- [ ] Handle already-in-household case

---

## 7.14 Household Dashboard Page

**File:** `app/pages/household.vue`

A dedicated page showing the combined household financial picture.

### Layout (top to bottom):

#### 1. Household Header
- Household name
- Member avatars/names side by side

#### 2. Combined Pulse
- Large number: "Together you can spend **$1,240**"
- Side-by-side individual pulses: "Guillaume: $820" | "Sarah: $420"

#### 3. Shared Expense Summary (This Month)
- Total shared expenses this month
- Per-member contribution bar chart:
  ```
  Guillaume  ████████████████░░░░  $1,450 (55%)
  Sarah      ████████████░░░░░░░░  $1,200 (45%)
  ```
- Difference callout: "Guillaume covered $250 more in shared expenses"
- Note: This is informational, not a debt tracker

#### 4. Shared Budget Categories
- Grid of shared (household) budget categories
- Each shows: category name, spent / budgeted, progress bar
- Combined spending from both members

#### 5. Shared Accounts Overview
- Cards for each shared account with balances
- `balance_only` accounts show balance but no transaction details

#### 6. Shared Savings Goals
- Household savings buckets both members are contributing to
- Progress bars, ETAs

**Checklist:**
- [ ] Create `app/pages/household.vue`
- [ ] Fetch from `/api/household/summary`
- [ ] Combined pulse display
- [ ] Individual pulse side-by-side
- [ ] Shared expense contribution breakdown
- [ ] Shared budget category grid
- [ ] Shared accounts overview
- [ ] Shared savings goals
- [ ] Empty state if no partner yet (CTA to invite)
- [ ] Empty state if no shared accounts (CTA to share accounts in settings)

---

## 7.15 HouseholdSplit Component

**File:** `app/components/HouseholdSplit.vue`

A compact component shown on transaction rows for shared account transactions. Allows quick split assignment.

**Props:**
```typescript
{
  transactionId: string
  currentSplitType: 'equal' | 'custom' | 'mine' | 'theirs' | null
  amount: number  // dollars, for display
}
```

**Display:**
```
[50/50] [Mine] [Theirs] [Custom]  — toggle buttons, selected state highlighted
```

Or for compact view on transaction list:
```
Split: 50/50 ▾  — dropdown
```

**Emits:** `update:splitType` with the new split value

**Checklist:**
- [ ] Create `app/components/HouseholdSplit.vue`
- [ ] Toggle buttons or dropdown for split type
- [ ] Emit update on selection
- [ ] Visual indicator of current selection
- [ ] Only show when transaction is on a shared account

---

## 7.16 Transaction List Update

**File:** `app/pages/transactions.vue`

Update the transactions page to show household context.

**Changes:**
- Add split indicator column/badge for shared account transactions
- Show which member the transaction is assigned to
- Add `HouseholdSplit` component for quick split changes
- Filter: add "Shared" / "Personal" / "All" toggle
- Show account owner name for partner's shared accounts

**Checklist:**
- [ ] Add split type badge/indicator to transaction rows
- [ ] Add assignedTo name display
- [ ] Integrate `HouseholdSplit` component
- [ ] Add shared/personal filter toggle
- [ ] Show account owner name for non-own shared accounts

---

## 7.17 Navigation + Dashboard Integration

### Navigation

**File:** `app/layouts/default.vue`

Add "Household" link to nav, positioned after Subscriptions:
```typescript
{ label: 'Household', to: '/household', icon: 'i-heroicons-user-group' }
```

Only show when user has a household with a partner (or always show with an empty state).

**Optional enhancement:** Show partner's avatar/initial in the sidebar user section.

### Dashboard Integration

**File:** `app/pages/index.vue`

Add a household snapshot section when user has a partner:

- "Household" header with link to `/household`
- Combined pulse number (smaller, below main pulse)
- Shared expense summary: "Shared expenses: $2,650 this month"
- Quick stat: "Guillaume covered 55% of shared expenses"
- Link: "View household details →"

**Checklist:**
- [ ] Add "Household" nav link to `default.vue`
- [ ] Conditionally show based on `hasPartner` from `useAuth`
- [ ] Add household snapshot to dashboard `index.vue`
- [ ] Show combined pulse
- [ ] Show shared expense split summary
- [ ] Link to household page

---

## Build Order

Steps ordered for incremental delivery and testability.

### Step 1: Schema + Migration (7.1)
Add invitation and split default tables. Generate migration.

**Files created/modified:**
- `server/database/schema.ts`
- `server/database/migrations/` (new migration)

### Step 2: Auth Extension (7.2)
Update session to include household context. Create household on registration.

**Files modified:**
- `app/composables/useAuth.ts`
- `server/api/auth/register.post.ts`
- `server/api/auth/login.post.ts`
- `server/api/auth/me.get.ts`

### Step 3: Server Utilities (7.3)
Create household helper functions.

**Files created:**
- `server/utils/household.ts`

### Step 4: Household Management APIs (7.4)
Create all household CRUD + invite/join endpoints.

**Files created:**
- `server/api/household/index.get.ts`
- `server/api/household/index.put.ts`
- `server/api/household/invite.post.ts`
- `server/api/household/invitations.get.ts`
- `server/api/household/invitations/[id].delete.ts`
- `server/api/household/join.post.ts`
- `server/api/household/leave.post.ts`
- `server/api/household/members/[userId].delete.ts`

### Step 5: Split + Visibility APIs (7.5, 7.6, 7.7)
Create split defaults, account visibility, and transaction split endpoints.

**Files created:**
- `server/api/household/splits/index.get.ts`
- `server/api/household/splits/index.put.ts`
- `server/api/accounts/[id]/visibility.put.ts`
- `server/api/transactions/[id]/split.put.ts`

### Step 6: Household Summary API (7.8)
Create the aggregate summary endpoint for the dashboard.

**Files created:**
- `server/api/household/summary.get.ts`

### Step 7: Pulse Update (7.9)
Update pulse calculation to include shared household accounts.

**Files modified:**
- `server/api/pulse.get.ts`

### Step 8: Update Existing Endpoints (7.10)
Make accounts, transactions, categories, subscriptions, and savings household-aware.

**Files modified:**
- `server/api/accounts/index.get.ts`
- `server/api/transactions/index.get.ts`
- `server/api/categories/` (verify)
- `server/api/subscriptions/` (verify)
- `server/api/savings/` (verify)

### Step 9: Composable (7.11)
Create `useHousehold()` composable.

**Files created:**
- `app/composables/useHousehold.ts`

### Step 10: Settings UI (7.12)
Add household section to settings page.

**Files modified:**
- `app/pages/settings.vue`

### Step 11: Join Page (7.13)
Create the invite acceptance page.

**Files created:**
- `app/pages/join.vue`

### Step 12: Household Page (7.14)
Build the dedicated household dashboard.

**Files created:**
- `app/pages/household.vue`

### Step 13: Split Component + Transaction Updates (7.15, 7.16)
Build the split component and update transactions page.

**Files created:**
- `app/components/HouseholdSplit.vue`

**Files modified:**
- `app/pages/transactions.vue`

### Step 14: Navigation + Dashboard (7.17)
Wire everything into nav and dashboard.

**Files modified:**
- `app/layouts/default.vue`
- `app/pages/index.vue`

### Step 15: Testing + Polish
- [ ] Register a new user → verify household auto-created
- [ ] Create invite → verify token generated and link works
- [ ] Register second user → accept invite → verify they join the household
- [ ] Set account visibility to shared → verify partner sees it
- [ ] Set account visibility to balance_only → verify partner sees balance but not transactions
- [ ] Set account visibility to private → verify partner cannot see it
- [ ] Set split defaults (global + per-category) → verify they apply
- [ ] Split a transaction (equal/mine/theirs/custom) → verify assignment updates
- [ ] Verify combined pulse includes shared accounts
- [ ] Verify individual pulse only includes own + shared accounts
- [ ] Verify household page shows combined data
- [ ] Verify shared expense contribution breakdown is accurate
- [ ] Verify shared budget categories show combined spending
- [ ] Verify household nav link appears only when partner exists
- [ ] Verify dashboard household snapshot shows correctly
- [ ] Test partner leaving household → verify clean separation
- [ ] Test owner removing partner → verify clean separation
- [ ] Verify revoke invitation works
- [ ] Verify expired invitation cannot be accepted
- [ ] Verify household name can be updated by owner only
- [ ] Responsive layout check (mobile + desktop)
- [ ] Verify existing functionality (solo user) still works without household partner

---

## Definition of Done (Phase 7)

- [ ] Owner can invite a partner via email + shareable link
- [ ] Partner can accept invitation and join the household
- [ ] Both members see shared accounts (respecting visibility settings)
- [ ] Account visibility can be set to shared / private / balance_only
- [ ] Transactions on shared accounts can be split (equal / custom / mine / theirs)
- [ ] Split defaults can be set globally and per-category
- [ ] Combined Pulse aggregates shared account data
- [ ] Individual Pulse still reflects personal finances
- [ ] Household page shows combined financial picture
- [ ] Shared expense contribution breakdown is visible (informational, no IOUs)
- [ ] Shared budget categories show combined spending
- [ ] Owner can remove partner; partner can leave
- [ ] Household context visible in dashboard snapshot
- [ ] Navigation includes household link when partner exists
- [ ] Settings page includes household management section
- [ ] All API endpoints are auth-protected with proper access control
- [ ] Solo users (no partner) experience no regressions

---

## Remaining MVP Roadmap

### Phase 8
- Impulse check widget and recurring detection polish (see below)

### Phase 9
- Monthly debrief, polish pass, and Docker finalization

### Phase 10 (final)
- LLM-powered transaction categorization — see `docs/phase-llm-categorization.md`

---

# Phase 8 — Impulse Check & Recurring Detection Polish

**Goal:** Give the user a quick "should I buy this?" reality check grounded in their actual financial picture, and clean up the recurring transaction detection experience so patterns feel reliable and manageable.

The impulse check is not a lecture. It's a calm, warm response — like a financially savvy friend who knows your situation and gives you the honest picture without judgment.

---

## 8.1 Impulse Check — Server API

### `POST /api/impulse/check` — Check a potential purchase

**File:** `server/api/impulse/check.post.ts`

Receives a hypothetical purchase and returns a personalised financial reality check using live data from the user's accounts, budgets, savings goals, and Pulse.

**Request body:**
```typescript
{
  amount: number          // dollars
  description?: string    // e.g. "new headphones" — optional, for context
  categoryId?: string     // optional, to check against a specific budget
}
```

**Implementation:**
1. Auth via `requireUserSession(event)`
2. Fetch the user's current Pulse (reuse pulse calculation logic)
3. Fetch active budget category spend for `categoryId` (if provided) — remaining budget
4. Fetch this month's total discretionary spending (non-fixed, non-bill categories)
5. Fetch the closest savings goal by ETA — what impact does this purchase have on it?
6. Calculate:
   - `pulseAfter` — Pulse minus the purchase amount
   - `budgetRemaining` — remaining in the chosen category after purchase (null if no category)
   - `daysUntilNextPaycheck` — estimated from recurring income detection (best effort)
   - `savingsGoalImpact` — how many days the closest goal is pushed back (rough estimate)
7. Build a verdict and a plain-language message (see 8.2)
8. Return the structured response

**Response:**
```typescript
{
  verdict: 'go_for_it' | 'think_twice' | 'tight' | 'not_now'
  amount: number
  pulseNow: number
  pulseAfter: number
  message: string                   // warm, plain-language summary (1–2 sentences)
  details: {
    budgetCategoryName: string | null
    budgetRemaining: number | null   // dollars remaining in category after purchase
    budgetUsedPercent: number | null
    savingsGoalName: string | null
    savingsGoalDaysDelayed: number | null
    monthlyDiscretionarySpent: number
  }
}
```

**Verdict thresholds:**
| Verdict | Condition |
|---|---|
| `go_for_it` | `pulseAfter > pulseNow * 0.6` and budget not exceeded |
| `think_twice` | `pulseAfter > pulseNow * 0.3` or budget slightly exceeded |
| `tight` | `pulseAfter > 0` but `< pulseNow * 0.3` |
| `not_now` | `pulseAfter <= 0` or Pulse is already negative |

**Message examples (warm tone, not preachy):**
- `go_for_it` → "You've got room for this. Your Pulse stays healthy at $420 after."
- `think_twice` → "You can swing it, but it'll leave your Pulse at $85 — a bit thin for the rest of the month."
- `tight` → "This month is already stretched. Pulse would drop to $30. Maybe wait until next cycle?"
- `not_now` → "Your Pulse is already at its limit. This one's better left for later."

**Checklist:**
- [ ] Create `server/api/impulse/check.post.ts`
- [ ] Reuse or extract Pulse calculation into a shared util (avoid duplicating pulse logic)
- [ ] Fetch budget category spend if `categoryId` provided
- [ ] Fetch this month's discretionary spending total
- [ ] Fetch the nearest savings goal by ETA
- [ ] Calculate `pulseAfter`, `budgetRemaining`, `savingsGoalDaysDelayed`
- [ ] Determine verdict based on thresholds
- [ ] Generate plain-language message per verdict
- [ ] Return full response shape

---

## 8.2 Impulse Check — UI Widget

The impulse check is accessed from a persistent button in the dashboard or nav — always one tap away. It opens a compact modal/sheet.

### Entry point

A small floating action button on the dashboard, styled as a soft caramel pill:

```
[ ✦ Impulse Check ]
```

Also accessible from: nav (bottom of sidebar), or a quick-access button on the Pulse card.

### Modal layout

```
┌──────────────────────────────────────────────────────┐
│  Impulse Check                                    [×] │
│                                                       │
│  How much does it cost?                               │
│  [$         ]                                         │
│                                                       │
│  What is it?  (optional)                              │
│  [new headphones                    ]                 │
│                                                       │
│  Budget category  (optional)                          │
│  [Clothing & Personal ▾             ]                 │
│                                                       │
│                         [Check It]                    │
├──────────────────────────────────────────────────────┤
│                                                       │
│  ✦ You've got room for this.                          │
│    Your Pulse stays healthy at $420 after.            │
│                                                       │
│  Before:  $620   →   After:  $420                     │
│                                                       │
│  Clothing budget:  $45 remaining after this purchase  │
│  ████████████████░░░░  82% used                       │
│                                                       │
│  Savings goal "New Laptop" pushed back ~3 days        │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Verdict display:**

| Verdict | Color | Icon | Tone |
|---|---|---|---|
| `go_for_it` | Warm green | ✦ | Encouraging |
| `think_twice` | Amber | ⚠ | Gentle caution |
| `tight` | Orange | ◈ | Honest, not alarming |
| `not_now` | Muted red | ✕ | Firm, not shaming |

**Interactions:**
- Amount field auto-focuses on open
- "Check It" → `POST /api/impulse/check` → animate in result section below
- Result replaces previous result if user changes amount and re-checks
- Close button or click-outside dismisses
- Category dropdown populated from `GET /api/categories`

**Composable:** `app/composables/useImpulse.ts`

```typescript
export function useImpulse() {
  const open = ref(false)
  const amount = ref<number | null>(null)
  const description = ref('')
  const categoryId = ref<string | null>(null)
  const result = ref<ImpulseCheckResult | null>(null)
  const checking = ref(false)

  async function check(): Promise<void>
  function reset(): void

  return { open, amount, description, categoryId, result, checking, check, reset }
}
```

**Checklist:**
- [ ] Create `app/composables/useImpulse.ts`
- [ ] Create `app/components/ImpulseCheck.vue` — modal with form + result panel
- [ ] Amount input (number, dollar formatted)
- [ ] Optional description text input
- [ ] Optional category dropdown (reuse category list)
- [ ] "Check It" button → call `check()` → show result
- [ ] Animated result reveal (smooth expand, not jarring)
- [ ] Verdict badge with appropriate color + icon
- [ ] Pulse before/after display
- [ ] Budget remaining bar (only when category provided)
- [ ] Savings goal impact line (only when a goal exists)
- [ ] Add impulse check button to dashboard Pulse card
- [ ] Add to sidebar nav (bottom, subtle)

---

## 8.3 Recurring Detection Polish

Phase 2 added auto-detection of recurring transactions. This sub-phase improves the experience around managing and confirming those patterns.

### What's missing / rough today

- Detected recurring transactions show a generic indicator but offer no user control
- False positives (one-time charges flagged as recurring) have no dismiss/ignore action
- Missed patterns (real subscriptions not detected) have no "mark as recurring" action
- No clear way to see all detected recurring items in one place outside the subscription tracker
- Subscription tracker only shows subscriptions the user explicitly added or confirmed — not the pending detections backlog

### 8.3.1 Unconfirmed Recurring Transactions Panel

A new section on the Subscriptions page (or a dedicated modal from the dashboard) showing transactions flagged as recurring but not yet confirmed.

```
Unconfirmed Recurring Patterns

  Netflix                  $17.99 / month    [Add to Subscriptions]  [Not recurring]
  Spotify                  $9.99 / month     [Add to Subscriptions]  [Not recurring]
  LCBO #0234               $38 / ~6 weeks    [Add to Subscriptions]  [Not recurring]
```

- "Add to Subscriptions" → pre-fill the subscription form with detected values → user confirms
- "Not recurring" → dismiss for this merchant/pattern, don't resurface it
- Dismissed patterns stored in a `dismissed_recurring` preference (simple JSON blob on the user record, or a small table)

### 8.3.2 `GET /api/subscriptions/unconfirmed` — Pending detections

**File:** `server/api/subscriptions/unconfirmed.get.ts`

Returns transactions that match recurring patterns but haven't been matched to a subscription yet.

**Response:**
```typescript
{
  patterns: Array<{
    merchantName: string
    estimatedAmount: number     // median amount
    estimatedFrequency: string  // 'monthly' | 'weekly' | 'annual' | 'irregular'
    occurrences: number         // how many times seen
    lastSeen: string            // ISO date
    sampleTransactionIds: string[]
  }>
}
```

**Checklist:**
- [ ] Create `server/api/subscriptions/unconfirmed.get.ts`
- [ ] Reuse or extend existing recurring detection logic
- [ ] Exclude merchants already matched to a confirmed subscription
- [ ] Exclude merchants the user has dismissed
- [ ] Return patterns sorted by confidence (occurrences × recency)

### 8.3.3 `POST /api/subscriptions/dismiss-pattern` — Dismiss a recurring pattern

**File:** `server/api/subscriptions/dismiss-pattern.post.ts`

Stores a dismissal so the merchant/pattern doesn't resurface.

**Request body:** `{ merchantName: string }`

**Checklist:**
- [ ] Create dismiss endpoint
- [ ] Store in `users.dismissedPatterns` (JSON text column) or a small `dismissed_patterns` table
- [ ] Return updated dismissal list

### 8.3.4 Manual "Mark as Recurring" on Transactions

On the transactions page, add a context action to manually flag a transaction as recurring. Opens the subscription add modal pre-filled with the merchant name and amount.

**Checklist:**
- [ ] Add "Mark as recurring" action to transaction row context menu / swipe action
- [ ] Pre-fill subscription form: `name = merchant`, `amount = transaction amount`, `billingCycle = monthly` (user can change)
- [ ] On confirm, creates subscription record and dismisses the merchant from unconfirmed patterns

### 8.3.5 Dashboard "Recurring" nudge

If there are unconfirmed recurring patterns, show a subtle nudge on the dashboard:

```
3 recurring patterns detected — Review them →
```

Links to the subscriptions page with the unconfirmed panel highlighted.

**Checklist:**
- [ ] Add unconfirmed count to `GET /api/subscriptions/summary` response
- [ ] Show nudge on dashboard when count > 0
- [ ] Nudge links to `/subscriptions?review=recurring`
- [ ] Subscriptions page auto-scrolls to / highlights the unconfirmed panel when `?review=recurring` is present

---

## Build Order (Phase 8)

### Step 1: Impulse Check API (8.1)
Extract Pulse logic into a shared util if not already, create `check.post.ts`.

**Files created/modified:**
- `server/api/impulse/check.post.ts`
- `server/utils/pulse.ts` (extract from `pulse.get.ts` if needed)

### Step 2: Impulse Check UI (8.2)
Build the modal component and wire into the dashboard.

**Files created:**
- `app/composables/useImpulse.ts`
- `app/components/ImpulseCheck.vue`

**Files modified:**
- `app/pages/index.vue` — add impulse check button to Pulse card
- `app/layouts/default.vue` — add sidebar entry

### Step 3: Unconfirmed Recurring API (8.3.1–8.3.3)
Extend recurring detection to expose unconfirmed patterns and dismissals.

**Files created:**
- `server/api/subscriptions/unconfirmed.get.ts`
- `server/api/subscriptions/dismiss-pattern.post.ts`

**Files modified:**
- `server/api/subscriptions/summary.get.ts` — add `unconfirmedCount`

### Step 4: Recurring UI (8.3.4–8.3.5)
Add the unconfirmed panel to subscriptions, mark-as-recurring on transactions, and dashboard nudge.

**Files modified:**
- `app/pages/subscriptions.vue` — unconfirmed patterns panel
- `app/pages/transactions.vue` — "Mark as recurring" action
- `app/pages/index.vue` — recurring nudge

### Step 5: Testing + Polish
- [ ] Enter a purchase amount → verify verdict matches expected thresholds
- [ ] Enter amount that exceeds Pulse → verify `not_now` verdict and correct message tone
- [ ] Enter amount with a category → verify budget remaining shown correctly
- [ ] Verify savings goal delay is calculated (or gracefully absent if no goals)
- [ ] Unconfirmed patterns panel shows only non-subscription, non-dismissed merchants
- [ ] "Add to Subscriptions" pre-fills subscription form correctly
- [ ] "Not recurring" dismisses and hides pattern — doesn't reappear on refresh
- [ ] "Mark as recurring" on transaction opens subscription form pre-filled
- [ ] Dashboard nudge appears when unconfirmed count > 0
- [ ] Dashboard nudge disappears after all patterns confirmed or dismissed
- [ ] Impulse check modal is accessible from dashboard and sidebar
- [ ] Responsive layout check (modal on mobile)

---

## Definition of Done (Phase 8)

- [ ] Impulse check modal accessible from dashboard and nav
- [ ] Check returns verdict, pulse before/after, budget impact, savings goal impact
- [ ] Verdict tone is warm and non-judgmental across all four states
- [ ] Unconfirmed recurring patterns visible and actionable on subscriptions page
- [ ] Patterns can be confirmed (→ subscription) or dismissed (→ never resurfaces)
- [ ] Transactions page has "Mark as recurring" action
- [ ] Dashboard shows nudge when unconfirmed patterns exist
- [ ] All existing subscription and transaction functionality unaffected
