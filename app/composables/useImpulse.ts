interface ImpulseCheckResult {
  verdict: 'go_for_it' | 'think_twice' | 'tight' | 'not_now'
  amount: number
  pulseNow: number
  pulseAfter: number
  message: string
  details: {
    budgetCategoryName: string | null
    budgetRemaining: number | null
    budgetUsedPercent: number | null
    savingsGoalName: string | null
    savingsGoalDaysDelayed: number | null
    monthlyDiscretionarySpent: number
  }
}

export function useImpulse() {
  const open = useState('impulse-open', () => false)
  const amount = useState<number | null>('impulse-amount', () => null)
  const description = useState('impulse-description', () => '')
  const categoryId = useState<string | null>('impulse-category-id', () => null)
  const result = useState<ImpulseCheckResult | null>('impulse-result', () => null)
  const checking = useState('impulse-checking', () => false)

  const toast = useToast()

  async function check(): Promise<void> {
    if (!amount.value || amount.value <= 0 || checking.value) return

    checking.value = true

    try {
      result.value = await $fetch<ImpulseCheckResult>('/api/impulse/check', {
        method: 'POST',
        body: {
          amount: amount.value,
          description: description.value || undefined,
          categoryId: categoryId.value || undefined,
        },
      })
    } catch {
      toast.add({ title: 'Could not check impulse right now.', color: 'error' })
    } finally {
      checking.value = false
    }
  }

  function reset() {
    amount.value = null
    description.value = ''
    categoryId.value = null
    result.value = null
  }

  function close() {
    open.value = false
    reset()
  }

  function openModal() {
    open.value = true
  }

  function toggle() {
    if (open.value) {
      close()
      return
    }

    openModal()
  }

  return {
    open,
    amount,
    description,
    categoryId,
    result,
    checking,
    check,
    reset,
    close,
    openModal,
    toggle,
  }
}

export type { ImpulseCheckResult }
