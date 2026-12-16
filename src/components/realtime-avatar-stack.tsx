// Supabase UI Library block (realtime-avatar-stack-react), adapted for JEVA:
// hides the viewer themselves and labels the stack, so it reads as "who else is here".
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { AvatarStack } from '@/components/avatar-stack'
import { useCurrentUserName } from '@/hooks/use-current-user-name'
import { useRealtimePresenceRoom } from '@/hooks/use-realtime-presence-room'

export const RealtimeAvatarStack = ({ roomName }: { roomName: string }) => {
  const { t } = useTranslation()
  const { users: usersMap } = useRealtimePresenceRoom(roomName)
  const me = useCurrentUserName()
  const avatars = useMemo(() => {
    let skippedSelf = false
    return Object.values(usersMap)
      .filter((user) => {
        if (!skippedSelf && user.name === me) {
          skippedSelf = true
          return false
        }
        return true
      })
      .map((user) => ({ name: user.name, image: user.image }))
  }, [usersMap, me])

  if (avatars.length === 0) return null
  return (
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      {t('report.alsoViewing')}
      <AvatarStack avatars={avatars} />
    </span>
  )
}
