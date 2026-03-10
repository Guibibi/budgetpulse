export interface CategoryOptionItem {
  id: string
  name: string
  parentId?: string | null
  isAssignable?: boolean
}

interface SelectItem {
  label?: string
  value?: string
  type?: 'item' | 'label' | 'separator'
}

function byName(a: CategoryOptionItem, b: CategoryOptionItem) {
  return a.name.localeCompare(b.name)
}

function isCategoryAssignable(
  category: CategoryOptionItem,
  categories: CategoryOptionItem[],
  childParentIdSet: Set<string>,
) {
  if (typeof category.isAssignable === 'boolean') {
    return category.isAssignable
  }

  return !childParentIdSet.has(category.id)
    && !categories.some(candidate => candidate.parentId === category.id)
}

export function getCategoryHierarchy(categories: CategoryOptionItem[]) {
  const byId = new Map(categories.map(category => [category.id, category]))
  const childParentIdSet = new Set(
    categories
      .map(category => category.parentId)
      .filter((parentId): parentId is string => typeof parentId === 'string' && parentId.length > 0),
  )

  const childrenByParentId = new Map<string, CategoryOptionItem[]>()
  const orphanLeaf: CategoryOptionItem[] = []

  for (const category of categories) {
    if (!category.parentId) continue

    if (!byId.has(category.parentId)) {
      if (isCategoryAssignable(category, categories, childParentIdSet)) {
        orphanLeaf.push(category)
      }
      continue
    }

    const list = childrenByParentId.get(category.parentId) ?? []
    list.push(category)
    childrenByParentId.set(category.parentId, list)
  }

  const groups = categories
    .filter(category => !category.parentId)
    .sort(byName)
    .map((parent) => ({
      parent,
      children: (childrenByParentId.get(parent.id) ?? []).sort(byName),
    }))
    .filter(group => group.children.length > 0)

  const groupedLeafIds = new Set(groups.flatMap(group => group.children.map(child => child.id)))
  const ungroupedLeaf = categories
    .filter((category) => {
      if (groupedLeafIds.has(category.id)) return false
      return isCategoryAssignable(category, categories, childParentIdSet)
    })
    .sort(byName)

  return {
    groups,
    ungroupedLeaf: [...orphanLeaf.filter(category => !groupedLeafIds.has(category.id)), ...ungroupedLeaf]
      .filter((category, index, list) => list.findIndex(candidate => candidate.id === category.id) === index)
      .sort(byName),
  }
}

export function buildGroupedLeafCategoryItems(
  categories: CategoryOptionItem[],
  options?: {
    emptyOption?: { label: string, value: string }
    ungroupedLabel?: string
  },
): SelectItem[][] {
  const { groups, ungroupedLeaf } = getCategoryHierarchy(categories)
  const items: SelectItem[][] = []

  if (options?.emptyOption) {
    items.push([{ label: options.emptyOption.label, value: options.emptyOption.value }])
  }

  for (const group of groups) {
    items.push([
      { type: 'label', label: group.parent.name },
      ...group.children.map(child => ({ label: child.name, value: child.id })),
    ])
  }

  if (ungroupedLeaf.length > 0) {
    items.push([
      { type: 'label', label: options?.ungroupedLabel ?? 'Ungrouped' },
      ...ungroupedLeaf.map(category => ({ label: category.name, value: category.id })),
    ])
  }

  return items
}

export function buildTopLevelCategoryItems(
  categories: CategoryOptionItem[],
  options?: {
    emptyOption?: { label: string, value: string }
  },
): SelectItem[] {
  const topLevel = categories
    .filter(category => !category.parentId)
    .sort(byName)
    .map(category => ({ label: category.name, value: category.id }))

  if (!options?.emptyOption) {
    return topLevel
  }

  return [{ label: options.emptyOption.label, value: options.emptyOption.value }, ...topLevel]
}
