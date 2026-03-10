# Phase — LLM-Powered Transaction Categorization

> Planned as the final phase before the monthly debrief / Docker polish pass.

**Goal:** Use a local or self-hosted LLM (Ollama by default, any OpenAI-compatible API as fallback) to propose categories for uncategorized transactions. The user reviews suggestions and accepts or rejects them in bulk.

The server makes the HTTP call to the LLM — no client-side API keys, no CORS issues, and Ollama on the local network is reachable from the server.

---

## LLM.1 LLM Provider Abstraction

A single configurable provider supports both Ollama and any OpenAI-compatible API by sharing the same chat completions interface. Configuration lives in `runtimeConfig` (env vars), not the database.

### Environment variables

```env
# LLM provider endpoint — defaults to local Ollama
NUXT_LLM_BASE_URL=http://localhost:11434   # Ollama | https://api.openai.com | any compatible
NUXT_LLM_MODEL=llama3.2                   # any model name available on the endpoint
NUXT_LLM_API_KEY=                          # optional, leave empty for Ollama
NUXT_LLM_ENABLED=true                     # feature flag — disable to hide UI entirely
```

### `nuxt.config.ts` additions

```typescript
runtimeConfig: {
  llmBaseUrl: process.env.NUXT_LLM_BASE_URL ?? 'http://localhost:11434',
  llmModel: process.env.NUXT_LLM_MODEL ?? 'llama3.2',
  llmApiKey: process.env.NUXT_LLM_API_KEY ?? '',
  public: {
    llmEnabled: process.env.NUXT_LLM_ENABLED !== 'false',
  }
}
```

### `server/utils/llm.ts`

Thin wrapper that normalises Ollama and OpenAI-compatible endpoints into one `chatCompletion()` call.

```typescript
interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface LLMResponse {
  content: string           // raw text response from the model
  model: string
  finishReason: string
}

// Detects whether baseUrl points to Ollama (/api/chat) or an OpenAI-compatible
// endpoint (/v1/chat/completions) and calls accordingly.
export async function chatCompletion(messages: LLMMessage[]): Promise<LLMResponse>

// Convenience: call chatCompletion and JSON.parse the response,
// retrying once if the model returns malformed JSON.
export async function jsonCompletion<T>(messages: LLMMessage[]): Promise<T>
```

**Detection logic:**
- If `llmBaseUrl` contains `11434` or ends in a path without `/v1` → treat as Ollama → POST to `{baseUrl}/api/chat`
- Otherwise → treat as OpenAI-compatible → POST to `{baseUrl}/v1/chat/completions`
- Both use the same `messages` array; the wrapper handles response shape differences

**Checklist:**
- [ ] Create `server/utils/llm.ts`
- [ ] `chatCompletion()` — auto-detect Ollama vs OpenAI-compatible, call with `$fetch`
- [ ] Map Ollama `{ message: { content } }` and OpenAI `{ choices[0].message.content }` to unified `LLMResponse`
- [ ] `jsonCompletion()` — parse JSON, retry once on parse failure with an "output JSON only" reminder
- [ ] Throw a meaningful error if the endpoint is unreachable (e.g. `LLM_UNAVAILABLE`)

---

## LLM.2 Categorization Prompt Design

The LLM receives the user's category list plus a batch of uncategorized transactions and returns a JSON array of suggestions.

### System prompt

```
You are a personal finance assistant. Your job is to assign categories to bank transactions.

You will receive:
1. A list of available categories (id and name)
2. A list of transactions (id, description, amount in cents, date)

Respond with a JSON array only — no explanation, no markdown, no extra text.
Each element: { "transactionId": "...", "categoryId": "...", "confidence": 0.0–1.0, "reason": "one short sentence" }

Rules:
- Only use categoryId values from the provided list.
- If no category fits, omit that transaction from the output.
- confidence: 0.9+ = very sure, 0.6–0.9 = likely, below 0.6 = uncertain.
```

### User prompt

```
Categories:
{{categories as JSON array}}

Transactions:
{{transactions as JSON array}}
```

### Batch size

Send at most **25 transactions per request** to stay within typical context windows and keep latency reasonable.

---

## LLM.3 Database — Suggestion Storage

Suggestions are stored temporarily so the user can review them without the LLM being called again. Accepted suggestions become real category assignments. Rejected or ignored suggestions are cleaned up.

### New table: `category_suggestions`

```typescript
// server/database/schema.ts
export const categorySuggestions = sqliteTable('category_suggestions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  transactionId: text('transaction_id').notNull().references(() => transactions.id),
  categoryId: text('category_id').notNull().references(() => categories.id),
  confidence: real('confidence').notNull(),     // 0.0 – 1.0
  reason: text('reason'),                       // short explanation from the LLM
  status: text('status', {
    enum: ['pending', 'accepted', 'rejected'],
  }).notNull().default('pending'),
  model: text('model').notNull(),               // e.g. "llama3.2" — for auditing
  createdAt: text('created_at').notNull(),
})

export type CategorySuggestion = typeof categorySuggestions.$inferSelect
```

**Checklist:**
- [ ] Add `categorySuggestions` table to schema
- [ ] Export `CategorySuggestion` type
- [ ] Run `npx drizzle-kit generate` + verify auto-migration

---

## LLM.4 Server API Endpoints

### `POST /api/categorize/suggest` — Generate suggestions

**File:** `server/api/categorize/suggest.post.ts`

Fetches the user's uncategorized transactions (up to 25), calls the LLM, stores results.

**Request body:** `{ limit?: number }` (default 25, max 25)

**Implementation:**
1. Auth via `requireUserSession(event)`
2. Query transactions where `categoryId IS NULL` for the user's accounts, newest first, limited to `limit`
3. Query all user categories
4. If no uncategorized transactions → return `{ suggestions: [], skipped: 0 }`
5. Build system + user prompts, call `jsonCompletion()`
6. Validate each item: `transactionId` exists in the fetched set, `categoryId` exists in categories, `confidence` is a number
7. Delete any existing `pending` suggestions for those transaction IDs (fresh run)
8. Insert validated suggestions with `status = 'pending'`
9. Return the suggestions with transaction and category details joined

**Response:**
```typescript
{
  suggestions: Array<{
    id: string                  // suggestion id
    transactionId: string
    transactionDescription: string
    transactionAmount: number   // cents
    transactionDate: string
    categoryId: string
    categoryName: string
    confidence: number
    reason: string
    status: 'pending'
  }>
  uncategorizedRemaining: number  // how many are left after this batch
  model: string
}
```

**Error cases:**
- LLM unreachable → `503 { error: 'LLM_UNAVAILABLE', message: '...' }`
- LLM returns invalid JSON after retry → `502 { error: 'LLM_PARSE_ERROR' }`
- No categories configured → `400 { error: 'NO_CATEGORIES' }`

**Checklist:**
- [ ] Create `server/api/categorize/suggest.post.ts`
- [ ] Query uncategorized transactions with account join (to filter by userId)
- [ ] Query user categories
- [ ] Call `jsonCompletion()` from `server/utils/llm.ts`
- [ ] Validate LLM output (check IDs, confidence range, required fields)
- [ ] Upsert suggestions (delete pending for same txn IDs, insert new)
- [ ] Return enriched suggestion list + `uncategorizedRemaining`
- [ ] Return proper error codes for LLM failures

---

### `GET /api/categorize/suggestions` — List pending suggestions

**File:** `server/api/categorize/suggestions.get.ts`

Returns all `pending` suggestions for the current user, joined with transaction and category details.

**Response:** Same shape as the `suggestions` array above.

**Checklist:**
- [ ] Create `server/api/categorize/suggestions.get.ts`
- [ ] Query `categorySuggestions` where `userId = user.id AND status = 'pending'`
- [ ] Join `transactions` and `categories` for display fields
- [ ] Order by `confidence DESC`

---

### `POST /api/categorize/accept` — Accept suggestions in bulk

**File:** `server/api/categorize/accept.post.ts`

Accepts a list of suggestion IDs. Applies the category to the transaction and marks the suggestion as accepted.

**Request body:** `{ suggestionIds: string[] }`

**Implementation:**
1. Fetch suggestions where `id IN suggestionIds AND userId = user.id AND status = 'pending'`
2. For each: update `transactions.categoryId = suggestion.categoryId`
3. Mark suggestions as `accepted`
4. Return count of accepted

**Checklist:**
- [ ] Create `server/api/categorize/accept.post.ts`
- [ ] Validate suggestion ownership
- [ ] Bulk-update transaction categories
- [ ] Mark suggestions accepted
- [ ] Return `{ accepted: number }`

---

### `POST /api/categorize/reject` — Reject suggestions in bulk

**File:** `server/api/categorize/reject.post.ts`

Rejects a list of suggestion IDs without touching the transactions.

**Request body:** `{ suggestionIds: string[] }`

**Checklist:**
- [ ] Create `server/api/categorize/reject.post.ts`
- [ ] Validate ownership
- [ ] Set status to `rejected`
- [ ] Return `{ rejected: number }`

---

### `DELETE /api/categorize/suggestions` — Clear all pending suggestions

**File:** `server/api/categorize/suggestions.delete.ts`

Deletes all pending suggestions for the user (to start fresh).

**Checklist:**
- [ ] Create `server/api/categorize/suggestions.delete.ts`
- [ ] Delete where `userId = user.id AND status = 'pending'`

---

### `GET /api/categorize/status` — LLM health check

**File:** `server/api/categorize/status.get.ts`

Returns whether the configured LLM is reachable, for the settings UI.

**Response:**
```typescript
{
  enabled: boolean       // NUXT_LLM_ENABLED
  reachable: boolean     // ping succeeded
  model: string
  baseUrl: string        // masked — only show host, not API key
  uncategorizedCount: number  // how many transactions need categorization
  pendingSuggestions: number  // how many suggestions await review
}
```

**Implementation:** Make a lightweight call to the LLM endpoint (Ollama: `GET {baseUrl}/api/tags`; OpenAI-compatible: `GET {baseUrl}/v1/models`) with a short timeout (3s). If it responds 200, `reachable = true`.

**Checklist:**
- [ ] Create `server/api/categorize/status.get.ts`
- [ ] Ping endpoint with 3s timeout
- [ ] Count uncategorized transactions for user
- [ ] Count pending suggestions for user
- [ ] Mask API key in baseUrl response

---

## LLM.5 LLM Settings Section

**File:** `app/pages/settings.vue`

Add an "AI Categorization" section to settings.

### Layout:

```
┌──────────────────────────────────────────────────────┐
│  AI Categorization                                    │
│                                                       │
│  Status:  ● Connected  llama3.2 on localhost:11434    │
│           ● Unreachable — check your Ollama server    │
│           ○ Disabled                                  │
│                                                       │
│  LLM Endpoint    [http://localhost:11434        ]     │
│  Model           [llama3.2                      ]     │
│  API Key         [•••••••••••  (optional)       ]     │
│                                    [Test Connection]  │
│                                                       │
│  Note: Set NUXT_LLM_BASE_URL / NUXT_LLM_MODEL in     │
│  your .env file. Restart the server after changes.    │
│                                                       │
│  25 transactions need categorization                  │
│  3 suggestions awaiting your review  [Review Now →]   │
└──────────────────────────────────────────────────────┘
```

**Notes:**
- The endpoint/model/key fields are read-only displays of current config — they cannot be saved from the UI (they are env vars). Show a note explaining this.
- "Test Connection" calls `GET /api/categorize/status` and shows the result inline.
- "Review Now →" links to the `/transactions` page with the suggestions panel open (or a query param).

**Checklist:**
- [ ] Add AI Categorization section to `settings.vue`
- [ ] Fetch status from `GET /api/categorize/status` on mount
- [ ] Display connection status with color indicator
- [ ] Show current config (read-only) with env var instructions
- [ ] "Test Connection" button → re-fetch status
- [ ] Show uncategorized count + pending suggestions count
- [ ] "Review Now" link

---

## LLM.6 Categorization Review UI

The review experience lives on the transactions page. When pending suggestions exist, a dismissible banner appears at the top. Clicking it opens a full review panel.

### Banner (in `app/pages/transactions.vue`)

```
┌────────────────────────────────────────────────────────────┐
│  ✦  AI found categories for 18 transactions   [Review] [×] │
└────────────────────────────────────────────────────────────┘
```

### Review Panel / Modal

A slide-over or modal showing all pending suggestions:

```
AI Category Suggestions                    [Accept All] [Reject All] [×]

  ─────────────────────────────────────────────────────────────
  Starbucks #4821          $6.50   Nov 12     →  Coffee & Dining
  ●●●●○  High confidence  "Coffee shop based on merchant name"
                                              [✓ Accept]  [✗ Skip]

  Amazon Prime              $14.99  Nov 11    →  Subscriptions
  ●●●●● Very high          "Recurring Amazon Prime subscription"
                                              [✓ Accept]  [✗ Skip]

  LCBO #0234               $38.00  Nov 10    →  Groceries
  ●●○○○  Uncertain         "Liquor store — could be groceries"
                                              [✓ Accept]  [✗ Skip]
  ─────────────────────────────────────────────────────────────

  [Accept Selected (12)]   [Generate More]
```

**Interactions:**
- "Accept All" → `POST /api/categorize/accept` with all pending IDs
- "Reject All" → `POST /api/categorize/reject` with all pending IDs
- Individual accept/reject → same endpoints with single ID
- "Generate More" → `POST /api/categorize/suggest` to get the next batch
- After all accepted/rejected, panel closes and transaction list refreshes

**Composable:** `app/composables/useCategorize.ts`

```typescript
export function useCategorize() {
  const suggestions = ref<CategorySuggestion[]>([])
  const status = ref<CategorizeStatus | null>(null)
  const generating = ref(false)

  async function fetchSuggestions()
  async function generateSuggestions()
  async function acceptSuggestions(ids: string[])
  async function rejectSuggestions(ids: string[])
  async function acceptAll()
  async function rejectAll()
  async function clearAll()

  const hasPending = computed(() => suggestions.value.length > 0)
  const highConfidence = computed(() => suggestions.value.filter(s => s.confidence >= 0.85))

  return { suggestions, status, generating, hasPending, highConfidence,
           fetchSuggestions, generateSuggestions, acceptSuggestions,
           rejectSuggestions, acceptAll, rejectAll, clearAll }
}
```

**Checklist:**
- [ ] Create `app/composables/useCategorize.ts`
- [ ] Create suggestion banner component (conditional, dismissible)
- [ ] Create review panel/modal with suggestion list
- [ ] Confidence indicator (dots or bar)
- [ ] Individual accept/reject per suggestion
- [ ] "Accept All" / "Reject All" bulk actions
- [ ] "Generate More" triggers new batch
- [ ] Panel closes and list refreshes after all suggestions resolved
- [ ] Wire banner to `app/pages/transactions.vue`
- [ ] Show suggestion count in banner
- [ ] Handle empty state (no more uncategorized transactions)
- [ ] Handle LLM error state with friendly message

---

## LLM.7 Auto-Suggest on Sync

After a SimpleFIN sync completes, if new uncategorized transactions were added and an LLM is configured, automatically trigger a suggestion run in the background.

**File:** `server/api/sync/` (wherever the sync endpoint completes)

Add a non-blocking call after sync:

```typescript
// After sync completes — fire and forget
if (config.llmEnabled) {
  triggerSuggestionsForUser(userId).catch(() => {}) // non-blocking
}
```

**`triggerSuggestionsForUser(userId)`** is a shared server utility that runs the same logic as `suggest.post.ts` but is callable internally.

**Checklist:**
- [ ] Extract suggestion logic into `server/utils/categorize.ts` (shared between API and auto-trigger)
- [ ] Call `triggerSuggestionsForUser()` at end of sync (fire and forget)
- [ ] Only trigger if `llmEnabled` config is true
- [ ] Add 30s timeout guard so a slow LLM doesn't hang the sync response

---

## Build Order

### Step 1: Schema + Migration (LLM.3)
- Add `categorySuggestions` table
- Generate migration

### Step 2: LLM Utility (LLM.1)
- Create `server/utils/llm.ts`
- Test Ollama locally with a simple prompt

### Step 3: Core API Endpoints (LLM.4)
- `suggest.post.ts`, `suggestions.get.ts`, `accept.post.ts`, `reject.post.ts`
- `suggestions.delete.ts`, `status.get.ts`

### Step 4: Composable (LLM.6)
- Create `useCategorize.ts`

### Step 5: Review UI (LLM.6)
- Suggestion banner on transactions page
- Review panel/modal

### Step 6: Settings Section (LLM.5)
- Add AI Categorization section to settings

### Step 7: Auto-Suggest on Sync (LLM.7)
- Extract `server/utils/categorize.ts`
- Wire into sync endpoint

### Step 8: Polish + Testing
- [ ] Start Ollama locally with `llama3.2` → verify status shows "Connected"
- [ ] Import a batch of uncategorized transactions → trigger suggest → verify JSON response
- [ ] Verify malformed LLM response triggers retry and graceful error
- [ ] Accept all suggestions → verify transactions have categories applied
- [ ] Reject suggestions → verify transactions unchanged
- [ ] Run sync → verify auto-suggest triggers
- [ ] Test with no categories configured → verify `NO_CATEGORIES` error shown
- [ ] Test with Ollama unreachable → verify banner shows graceful error
- [ ] Test with an OpenAI-compatible endpoint (e.g., set `NUXT_LLM_BASE_URL=https://api.openai.com`) → verify same flow works
- [ ] Responsive check for review panel on mobile

---

## Definition of Done

- [ ] LLM provider configured via env vars; supports Ollama and any OpenAI-compatible API
- [ ] Server fetches uncategorized transactions and calls LLM for suggestions
- [ ] Suggestions stored in DB with confidence + reason
- [ ] User can review, accept, and reject suggestions in a focused review panel
- [ ] "Accept All" applies categories to all transactions in one action
- [ ] Auto-suggest triggers silently after bank sync
- [ ] Settings page shows LLM status and uncategorized count
- [ ] LLM unreachable shows graceful error, no crashes
- [ ] All existing functionality unaffected when LLM is disabled or unconfigured
