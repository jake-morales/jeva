import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import i18n from '@/i18n'
import { supabase } from '@/lib/supabase/client'
import { useAuth } from '@/lib/auth'
import { serverErrorMessage } from '@/lib/server-errors'
import type { DocumentKind } from '@/lib/status'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from '@/lib/uploads'
import { useSupabaseUpload } from '@/hooks/use-supabase-upload'
import { Dropzone, DropzoneContent, DropzoneEmptyState } from '@/components/dropzone'

const MIME: Record<DocumentKind, string[]> = {
  narrative: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/pdf',
  ],
  financial: [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/pdf',
  ],
}

/**
 * Supabase UI Library Dropzone + useSupabaseUpload, wired to JEVA:
 * files go to report-files/{org}/{report}/{kind}/, then a report_documents row
 * is recorded for each (RLS: partners only, and only while the report is a draft).
 */
type Props = { reportId: string; organizationId: string; kind: DocumentKind }

export function DocumentUploader(props: Props) {
  // Remount after each recorded batch: that resets the upload hook's file/success state.
  const [round, setRound] = useState(0)
  return <UploaderRound key={round} {...props} onDone={() => setRound((n) => n + 1)} />
}

function UploaderRound({ reportId, organizationId, kind, onDone }: Props & { onDone: () => void }) {
  const { t } = useTranslation()
  const { profile } = useAuth()
  const qc = useQueryClient()
  const path = `${organizationId}/${reportId}/${kind}`
  const upload = useSupabaseUpload({
    bucketName: 'report-files',
    path,
    allowedMimeTypes: MIME[kind],
    maxFileSize: MAX_UPLOAD_BYTES,
    maxFiles: 5,
  })
  const recorded = useRef(new Set<string>())
  const { successes, files } = upload

  useEffect(() => {
    const fresh = successes.filter((name) => !recorded.current.has(name))
    if (fresh.length === 0 || !profile) return
    fresh.forEach((n) => recorded.current.add(n))

    const rows = fresh.map((name) => {
      const file = files.find((f) => f.name === name)
      return {
        report_id: reportId,
        kind,
        storage_path: `${path}/${name}`,
        file_name: name,
        mime_type: file?.type || null,
        size_bytes: file?.size ?? null,
        uploaded_by: profile.id,
      }
    })

    supabase
      .from('report_documents')
      .insert(rows)
      .then(({ error }) => {
        if (error) {
          toast.error(i18n.t('upload.attachFailed', { message: serverErrorMessage(error.message) }))
          return
        }
        toast.success(i18n.t(`upload.attached.${kind}`))
        qc.invalidateQueries({ queryKey: ['report', reportId] })
        qc.invalidateQueries({ queryKey: ['reports'] })
        // fresh dropzone once everything in it is recorded
        if (successes.length === files.length) onDone()
      })
  }, [successes, files, onDone, kind, path, profile, qc, reportId])

  return (
    <div>
      <Dropzone {...upload} className="border-border p-5">
        <DropzoneEmptyState />
        <DropzoneContent />
      </Dropzone>
      <p className="mt-1.5 text-xs text-muted-foreground">{t(`upload.hint.${kind}`, { max: MAX_UPLOAD_LABEL })}</p>
    </div>
  )
}
