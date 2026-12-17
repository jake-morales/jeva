import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'

import { sectionsKey } from '@/lib/queries'
import { ReportDraft, SECTIONS, type DraftServer, type DraftState, type SectionRow } from '@/lib/report-draft'
import { supabase } from '@/lib/supabase/client'

/** On a poor connection a request can hang for minutes. Give up sooner and retry. */
const TIMEOUT = 20_000
/** No answer, signed-out-for-now, rate limits and server trouble: worth trying again. */
const isTemporary = (status: number) => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500

function draftServer(reportId: string, qc: QueryClient): DraftServer {
  return {
    async save(section, body, baseVersion) {
      const { data, error, status } = await supabase
        .rpc('save_report_section', { p_report_id: reportId, p_section: section, p_body: body, p_base_version: baseVersion })
        .abortSignal(AbortSignal.timeout(TIMEOUT))
      if (error) {
        if (error.code === 'PT409') return { kind: 'conflict' }
        return isTemporary(status) ? { kind: 'unreachable' } : { kind: 'rejected', message: error.message }
      }
      // Keep the cache in step, so leaving and reopening the form shows what was just saved.
      qc.setQueryData<SectionRow[]>(sectionsKey(reportId), (rows) => [
        ...(rows ?? []).filter((r) => r.section !== section),
        { section, body: data.body, version: data.version },
      ])
      return { kind: 'saved', version: data.version }
    },
    async fetch(section) {
      const { data, error } = await supabase
        .from('report_sections')
        .select('section, body, version')
        .eq('report_id', reportId)
        .eq('section', section)
        .abortSignal(AbortSignal.timeout(TIMEOUT))
        .maybeSingle()
      return error ? undefined : data
    },
  }
}

/** The auto-saving draft for an open form, or null while the report can't be edited or is still loading. */
export function useReportDraft(reportId: string, userId: string | undefined, rows: SectionRow[] | undefined, editable: boolean) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<ReportDraft | null>(null)
  const latestRows = useRef<SectionRow[]>([])
  useEffect(() => {
    if (rows) latestRows.current = rows
  }, [rows])

  const ready = editable && !!rows && !!userId
  useEffect(() => {
    if (!ready || !userId) return
    const next = new ReportDraft(userId, reportId, latestRows.current, draftServer(reportId, qc))
    next.start()
    setDraft(next)
    return () => {
      setDraft(null)
      void next.stop()
    }
  }, [ready, reportId, userId, qc])

  useEffect(() => {
    if (draft && rows) draft.applyServer(rows)
  }, [draft, rows])

  return draft
}

const noSubscription = () => () => {}
const noState = () => null

export function useDraftState(draft: ReportDraft | null): DraftState | null {
  return useSyncExternalStore<DraftState | null>(draft?.subscribe ?? noSubscription, draft?.getState ?? noState)
}

export const allSectionsFilled = (state: DraftState | null) =>
  !!state && SECTIONS.every((key) => state.sections[key].body.trim() !== '')
