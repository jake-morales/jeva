import { useAuth } from '@/lib/auth'
import { JevaMark } from '@/components/jeva-mark'
import { Button } from '@/components/ui/button'

/** Signed in, but no JEVA profile (no role assigned): the database grants nothing. */
export default function NoAccessPage() {
  const { signOut, session } = useAuth()
  return (
    <div className="grid min-h-svh place-items-center px-5">
      <div className="max-w-sm text-center">
        <JevaMark className="text-2xl" />
        <h1 className="mt-6 text-lg font-semibold">Your account isn’t set up yet</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {session?.user.email} is signed in but has no JEVA role. Ask your JEVA administrator to finish setting up your
          account.
        </p>
        <Button variant="outline" className="mt-6" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </div>
  )
}
