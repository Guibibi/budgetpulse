declare module '#auth-utils' {
  interface User {
    id: string
    name: string
    email: string
    householdId: string | null
    householdName: string | null
    role: 'owner' | 'partner'
  }
}

export {}
