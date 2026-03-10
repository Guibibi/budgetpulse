import { listAccessibleCategories } from '../../utils/categories'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const db = useDB()

  const rows = await listAccessibleCategories(db, session.user.id)
  const sorted = rows.sort((a, b) => a.name.localeCompare(b.name))

  const parentIds = new Set(
    sorted
      .map(row => row.parentId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  )

  return sorted.map((category) => {
    const hasChildren = parentIds.has(category.id)
    return {
      ...category,
      isHousehold: category.householdId != null,
      hasChildren,
      isAssignable: !hasChildren,
    }
  })
})
