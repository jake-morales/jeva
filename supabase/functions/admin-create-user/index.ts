// admin-create-user
//
// The only way new JEVA accounts are created (public sign-up is disabled).
// Creating a user for someone else needs the secret (service-role) key, which
// must never reach the browser, so this runs server-side:
//
//   1. withSupabase({ auth: 'user' }) verifies the caller's JWT
//   2. we confirm the caller's profile has role 'admin' (RLS-scoped client)
//   3. we create the auth user (temporary password) with app_metadata { role, organization_id, full_name }
//      -> the on_auth_user_created trigger writes the matching profiles row
//
// Frontend: supabase.functions.invoke('admin-create-user', { body: {...} })

import { withSupabase } from 'npm:@supabase/server@1'

type Role = 'partner' | 'staff' | 'admin'

interface CreateUserBody {
  email?: string
  full_name?: string
  role?: Role
  organization_id?: string | null
  password?: string // temporary password the admin shares with the new user
}

const ROLES: Role[] = ['partner', 'staff', 'admin']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function fail(status: number, message: string) {
  return Response.json({ error: message }, { status })
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'Use POST')

    // --- 1. Authorize: caller must be an admin --------------------------------
    const callerId = ctx.userClaims?.id
    if (!callerId) return fail(401, 'Not signed in')

    const { data: caller, error: callerError } = await ctx.supabase
      .from('profiles')
      .select('role')
      .eq('id', callerId)
      .single()

    if (callerError || caller?.role !== 'admin') {
      return fail(403, 'Only admins can create accounts')
    }

    // --- 2. Validate input ----------------------------------------------------
    let body: CreateUserBody
    try {
      body = await req.json()
    } catch {
      return fail(400, 'Body must be JSON')
    }

    const email = body.email?.trim().toLowerCase() ?? ''
    const fullName = body.full_name?.trim() ?? ''
    const role = body.role
    const organizationId = role === 'partner' ? (body.organization_id ?? null) : null

    if (!EMAIL_RE.test(email)) return fail(400, 'Enter a valid email address')
    if (!fullName) return fail(400, 'Enter a full name')
    if (!role || !ROLES.includes(role)) return fail(400, 'Role must be partner, staff or admin')
    if (role === 'partner' && !organizationId) {
      return fail(400, 'Partners must belong to an organization')
    }
    if (!body.password || body.password.length < 8) {
      return fail(400, 'Password must be at least 8 characters')
    }

    if (organizationId) {
      const { data: org } = await ctx.supabaseAdmin
        .from('organizations')
        .select('id')
        .eq('id', organizationId)
        .maybeSingle()
      if (!org) return fail(400, 'Organization not found')
    }

    // --- 3. Create the account --------------------------------------------------
    // app_metadata (not user_metadata) carries role/org: users cannot edit it.
    const app_metadata = { role, organization_id: organizationId, full_name: fullName }

    const result = await ctx.supabaseAdmin.auth.admin.createUser({
      email,
      password: body.password,
      email_confirm: true,
      app_metadata,
      user_metadata: { full_name: fullName },
    })

    if (result.error || !result.data.user) {
      const message = result.error?.message ?? 'Could not create user'
      const status = /already been registered|already exists/i.test(message) ? 409 : 400
      return fail(status, message)
    }

    return Response.json(
      { id: result.data.user.id, email, full_name: fullName, role, organization_id: organizationId },
      { status: 201 },
    )
  }),
}
