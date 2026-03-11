# UI Primitives

This project uses small `Bp*` primitives to keep recurring layout and metric patterns consistent.

## `BpPanelSection`

- **Purpose**: Shared wrapper for panel sections that need the warm surface, accent rail, and standard section padding.
- **Location**: `app/components/BpPanelSection.vue`
- **Props**:
  - `as?: 'section' | 'div' | 'article'` (default: `'section'`)
- **Usage**:

```vue
<BpPanelSection>
  <h2 class="text-lg font-semibold text-gray-100">Title</h2>
</BpPanelSection>
```

## `BpMetricChip`

- **Purpose**: Shared stat/summary chip with consistent label/value typography.
- **Location**: `app/components/BpMetricChip.vue`
- **Props**:
  - `label: string`
  - `valueClass?: string` (default: `''`)
  - `compact?: boolean` (default: `false`)
- **Usage**:

```vue
<BpMetricChip label="Monthly Spend" value-class="text-gray-100">
  {{ formatMoney(totalMonthly) }}
</BpMetricChip>
```

## Current Adoption

- `app/pages/budget.vue`
- `app/pages/subscriptions.vue`
- `app/components/ImpulseCheck.vue`
