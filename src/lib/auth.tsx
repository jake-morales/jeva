import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { supabase } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'

export type Profile = Tables<'profiles'> & { organization: Pick<Tables<'organizations'>, 'id' | 'name' | 'country'> | null }

interface AuthState {
  session: Session | null
  /** true until the first getSession() resolves */
  initializing: boolean
  profile: Profile | null
  profileLoading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [initializing, setInitializing] = useState(true)
  const queryClient = useQueryClient()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setInitializing(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      // keep Realtime authorized as the user (RLS applies to postgres_changes)
      if (next) supabase.realtime.setAuth(next.access_token)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*, organization:organizations(id, name, country)')
        .eq('id', userId!)
        .maybeSingle()
      if (error) throw error
      return (data as Profile | null) ?? null
    },
  })

  const signOut = async () => {
    await supabase.auth.signOut()
    queryClient.clear()
  }

  return (
    <AuthContext.Provider
      value={{ session, initializing, profile: profile ?? null, profileLoading: !!userId && profileLoading, signOut }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export const isStaffRole = (role?: string | null) => role === 'staff' || role === 'admin'
