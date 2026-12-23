import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import i18n from '@/i18n'
import { summarize } from '@/lib/dashboard'
import { serverErrorMessage } from '@/lib/server-errors'
import { supabase } from '@/lib/supabase/client'
import type { SectionRow } from '@/lib/report-draft'
import type { ReportStatus } from '@/lib/status'
import type { Tables } from '@/types/database'

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

type PersonRef = Pick<Tables<'profiles'>, 'id' | 'full_name' | 'email' | 'role'> | null
type OrgRef = Pick<Tables<'organizations'>, 'id' | 'name' | 'country'> | null

export type ReportListItem = Tables<'reports'> & {
  organization: OrgRef
  created_by_profile: PersonRef
  reviewer: PersonRef
  documents: { kind: Tables<'report_documents'>['kind'] }[]
}

export type ReportEvent = Tables<'report_status_events'> & { actor: PersonRef }

export type ReportDetail = Tables<'reports'> & {
  organization: OrgRef
  created_by_profile: PersonRef
  reviewer: PersonRef
  documents: (Tables<'report_documents'> & { uploader: PersonRef })[]
  events: ReportEvent[]
}

const PERSON = 'id, full_name, email, role'

// ---------------------------------------------------------------------------
// Reads (RLS decides what each role sees)
// ---------------------------------------------------------------------------

export function useReports() {
  return useQuery({
    queryKey: ['reports'],
    queryFn: async () => {
      const rows = await allRows((from, to) => supabase
        .from('reports')
        .select(
          `*, organization:organizations(id, name, country),
           created_by_profile:profiles!reports_created_by_fkey(${PERSON}),
           reviewer:profiles!reports_reviewed_by_fkey(${PERSON}),
           documents:report_documents(kind)`,
        )
        .order('id') // the page sorts them; ids don't move while we read
        .range(from, to))
      return rows as unknown as ReportListItem[]
    },
  })
}

export function useReport(id: string | undefined) {
  return useQuery({
    queryKey: ['report', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('reports')
        .select(
          `*, organization:organizations(id, name, country),
           created_by_profile:profiles!reports_created_by_fkey(${PERSON}),
           reviewer:profiles!reports_reviewed_by_fkey(${PERSON}),
           documents:report_documents(*, uploader:profiles(${PERSON})),
           events:report_status_events(*, actor:profiles(${PERSON}))`,
        )
        .eq('id', id!)
        .order('created_at', { referencedTable: 'report_documents', ascending: true })
        .order('created_at', { referencedTable: 'report_status_events', ascending: true })
        .maybeSingle()
      if (error) throw error
      return data as unknown as ReportDetail | null
    },
  })
}

/** Under the report's own key, so whatever refreshes the report refreshes its text. */
export const sectionsKey = (reportId: string) => ['report', reportId, 'sections']

export function useReportSections(reportId: string) {
  return useQuery({
    queryKey: sectionsKey(reportId),
    staleTime: 0, // the text may have been edited on another computer
    queryFn: async (): Promise<SectionRow[]> => {
      const { data, error } = await supabase.from('report_sections').select('section, body, version').eq('report_id', reportId)
      if (error) throw error
      return data
    },
  })
}

/** Supabase returns at most 1,000 rows at a time, which would quietly make totals wrong. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[]; error: null } | { data: null; error: Error }>) {
  const PAGE = 1000
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

/**
 * Everything on the dashboard, read once when the page opens. It stays as it was until the
 * page is opened again: no realtime, no refetch on focus, and nothing kept between visits.
 */
export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const [partners, reports] = await Promise.all([
        allRows((from, to) => supabase.from('organizations').select('id').order('id').range(from, to)),
        allRows((from, to) => supabase
          .from('reports')
          .select(
            `organization_id, submitted_at,
             report_sections(section), report_documents(kind),
             report_status_events(to_status, created_at, follow_up_reasons)`,
          )
          .filter('report_sections.body', 'match', '\\S') // same test submit_report uses for "filled in"
          .order('id', { referencedTable: 'report_status_events', ascending: true })
          .order('id')
          .range(from, to)),
      ])
      return summarize(partners, reports)
    },
  })
}

export function useOrganizations() {
  return useQuery({
    queryKey: ['organizations'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('organizations').select('*').order('name')
      if (error) throw error
      return data
    },
  })
}

export function useAccounts() {
  return useQuery({
    queryKey: ['accounts'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*, organization:organizations(id, name, country)')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as unknown as (Tables<'profiles'> & { organization: OrgRef })[]
    },
  })
}

// ---------------------------------------------------------------------------
// Realtime: any change to reports or their history refreshes what's on screen.
// Realtime enforces RLS, so partners only receive their own organization's rows.
// ---------------------------------------------------------------------------

export function useRealtimeReports(enabled: boolean) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!enabled) return
    const refresh = (reportId?: string) => {
      qc.invalidateQueries({ queryKey: ['reports'] })
      if (reportId) qc.invalidateQueries({ queryKey: ['report', reportId] })
    }
    const channel = supabase
      .channel('jeva-reports')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, (payload) => {
        const row = (payload.new ?? payload.old) as { id?: string }
        refresh(row?.id)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'report_status_events' }, (payload) => {
        refresh((payload.new as { report_id?: string }).report_id)
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [enabled, qc])
}

// ---------------------------------------------------------------------------
// Workflow actions: each one is a Postgres function (RPC). The database checks
// role, organization and current status; errors come back as plain
// English sentences, which serverErrorMessage() translates.
// ---------------------------------------------------------------------------

function useWorkflowAction<TArgs>(
  fn: (args: TArgs) => PromiseLike<{ error: { message: string } | null }>,
  success: 'submitted' | 'reopened' | 'reviewStarted' | 'decided',
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: TArgs) => {
      const { error } = await fn(args)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reports'] })
      qc.invalidateQueries({ queryKey: ['report'] })
      toast.success(i18n.t(`report.toast.${success}`))
    },
    onError: (err) => toast.error(serverErrorMessage(err.message)),
  })
}

export const useSubmitReport = () =>
  useWorkflowAction((id: string) => supabase.rpc('submit_report', { p_report_id: id }), 'submitted')

export const useReopenReport = () =>
  useWorkflowAction((id: string) => supabase.rpc('reopen_report', { p_report_id: id }), 'reopened')

export const useStartReview = () =>
  useWorkflowAction((id: string) => supabase.rpc('start_review', { p_report_id: id }), 'reviewStarted')

export const useDecideReport = () =>
  useWorkflowAction(
    (a: { id: string; decision: Extract<ReportStatus, 'approved' | 'rejected' | 'changes_requested'>; comment?: string }) =>
      supabase.rpc('decide_report', { p_report_id: a.id, p_decision: a.decision, p_comment: a.comment }),
    'decided',
  )

export function useCreateReport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { title: string; period: string }) => {
      const { data, error } = await supabase.rpc('create_report', { p_title: a.title, p_reporting_period: a.period })
      if (error) throw new Error(error.message)
      return data as string
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reports'] }),
    onError: (err) => toast.error(serverErrorMessage(err.message)),
  })
}

export function useRemoveDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (doc: { id: string; storage_path: string; report_id: string }) => {
      // Row first (RLS: partner + draft only), then the file.
      const { error } = await supabase.from('report_documents').delete().eq('id', doc.id)
      if (error) throw new Error(error.message)
      const { error: storageError } = await supabase.storage.from('report-files').remove([doc.storage_path])
      if (storageError) throw new Error(storageError.message)
      return doc.report_id
    },
    onSuccess: (reportId) => {
      qc.invalidateQueries({ queryKey: ['report', reportId] })
      qc.invalidateQueries({ queryKey: ['reports'] })
    },
    onError: (err) => toast.error(serverErrorMessage(err.message)),
  })
}

export async function downloadDocument(path: string, fileName: string) {
  const { data, error } = await supabase.storage.from('report-files').createSignedUrl(path, 60, { download: fileName })
  if (error || !data) {
    toast.error(error ? serverErrorMessage(error.message) : i18n.t('report.downloadFailed'))
    return
  }
  window.location.assign(data.signedUrl)
}
