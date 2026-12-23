import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowUp, Loader2, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AGENT_MODELS, isAgentModel, MAX_QUESTION, useAsk, useConversation, useConversations, type AgentModel } from '@/lib/agent'
import { serverErrorMessage } from '@/lib/server-errors'
import { timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'
import { AgentProgress, AgentQuestion, AgentTurnView } from '@/components/agent-turn'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

const MODEL_KEY = 'jeva-agent-model'
const EXAMPLES = ['waiting', 'turnaround', 'changes', 'overview'] as const

export default function AgentPage() {
  const { t } = useTranslation()
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const conversations = useConversations()
  const conversation = useConversation(conversationId)

  // Go to a new conversation's own address once it exists, unless the admin has moved on meanwhile
  const current = useRef(conversationId)
  useEffect(() => {
    current.current = conversationId
  }, [conversationId])
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => void (mounted.current = false)
  }, [])
  const onStarted = useCallback(
    (id: string) => {
      if (mounted.current && current.current === undefined) navigate(`/agent/${id}`, { replace: true })
    },
    [navigate],
  )
  const { ask, live, error } = useAsk(onStarted)

  const liveHere = live && live.conversationId === conversationId ? live : null
  const turns = conversation.data?.filter((turn) => turn.id !== liveHere?.turnId) ?? []
  const loading = !!conversationId && conversation.isLoading && !liveHere
  const missing = !!conversationId && conversation.data === null && !liveHere
  const empty = !conversationId && !liveHere

  // Bring a new question into view. The answer then grows below it, so reading isn't interrupted.
  const liveRef = useRef<HTMLDivElement>(null)
  const asking = liveHere?.question
  useEffect(() => {
    if (asking) liveRef.current?.scrollIntoView({ block: 'start' })
  }, [asking])

  return (
    <>
      <PageHeader
        title={t('agent.title')}
        description={t('agent.description')}
        actions={
          !empty && (
            <Button variant="outline" asChild>
              <Link to="/agent">
                <Plus className="size-4" aria-hidden /> {t('agent.new')}
              </Link>
            </Button>
          )
        }
      >
        {!!conversations.data?.length && (
          <div className="mt-4 lg:hidden">
            <Select value={conversationId ?? ''} onValueChange={(id) => navigate(`/agent/${id}`)}>
              <SelectTrigger className="w-full" aria-label={t('agent.conversations')}>
                <SelectValue placeholder={t('agent.choose')} />
              </SelectTrigger>
              <SelectContent position="popper">
                {conversations.data.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <span className="line-clamp-1">{c.title}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </PageHeader>

      <div className="lg:grid lg:min-h-[calc(100svh-7rem)] lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="mx-auto flex w-full max-w-3xl flex-col px-5 md:px-8">
          <div className="grid grid-cols-1 gap-10 py-6">
            {loading && (
              <div className="grid gap-3">
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-16 w-full" />
              </div>
            )}
            {missing && <p className="text-sm text-muted-foreground">{t('agent.notFound')}</p>}
            {conversation.error && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm" role="alert">
                <p className="font-medium text-destructive">{t('agent.loadFailed')}</p>
                <p className="mt-1 text-muted-foreground">{serverErrorMessage(conversation.error.message)}</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => conversation.refetch()}>
                  {t('agent.retry')}
                </Button>
              </div>
            )}
            {turns.map((turn) => (
              <AgentTurnView key={turn.id} turn={turn} />
            ))}
            {liveHere && (
              <div ref={liveRef} className="min-h-[50svh] scroll-mt-4">
                <AgentQuestion text={liveHere.question} />
                <AgentProgress steps={liveHere.steps} />
              </div>
            )}
            {empty && (
              <div>
                <h2 className="text-base font-semibold">{t('agent.emptyTitle')}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t('agent.emptyBody')}</p>
              </div>
            )}
          </div>

          {!missing && (
            <Composer
              busy={!!live}
              error={error}
              examples={empty}
              onAsk={(question, model) => ask(question, model, conversationId)}
            />
          )}
        </div>

        <ConversationList current={conversationId} query={conversations} />
      </div>
    </>
  )
}

function Composer({
  busy,
  error,
  examples,
  onAsk,
}: {
  busy: boolean
  error: string | null
  examples: boolean
  onAsk: (question: string, model: AgentModel) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [model, setModel] = useState<AgentModel>(() => {
    const saved = localStorage.getItem(MODEL_KEY)
    return isAgentModel(saved) ? saved : 'opus'
  })

  const submit = async (question: string) => {
    const asked = question.trim()
    if (!asked || busy) return
    setText('')
    // Not accepted: give the text back, unless something new has been typed
    if (!(await onAsk(asked, model))) setText((now) => now || asked)
  }

  return (
    <div className={cn('pb-6', !examples && 'sticky bottom-0 bg-background pt-3')}>
      {error && (
        <p className="mb-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit(text)
        }}
      >
        <Textarea
          aria-label={t('agent.question')}
          placeholder={t('agent.placeholder')}
          value={text}
          maxLength={MAX_QUESTION}
          autoFocus
          className="max-h-48"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit(text)
            }
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <Select
            value={model}
            onValueChange={(v) => {
              setModel(v as AgentModel)
              localStorage.setItem(MODEL_KEY, v)
            }}
          >
            <SelectTrigger aria-label={t('agent.model')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {AGENT_MODELS.map((m) => (
                <SelectItem key={m} value={m}>
                  {t(`agent.modelHint.${m}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" disabled={busy || !text.trim()}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
            {t('agent.send')}
          </Button>
        </div>
      </form>
      {examples && (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-lg border border-border">
          {EXAMPLES.map((key) => (
            <li key={key}>
              <button
                type="button"
                disabled={busy}
                className="w-full px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
                onClick={() => submit(t(`agent.examples.${key}`))}
              >
                {t(`agent.examples.${key}`)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {examples && <p className="mt-4 text-xs text-muted-foreground">{t('agent.privacy')}</p>}
    </div>
  )
}

function ConversationList({ current, query }: { current: string | undefined; query: ReturnType<typeof useConversations> }) {
  const { t } = useTranslation()
  return (
    <aside className="hidden border-l border-border lg:block">
      <nav aria-label={t('agent.conversations')} className="sticky top-0 max-h-svh overflow-y-auto p-4">
        <h2 className="px-2.5 text-sm font-semibold">{t('agent.conversations')}</h2>
        {query.isLoading && <Skeleton className="mx-2.5 mt-3 h-5" />}
        {query.error && (
          <p className="mt-2 px-2.5 text-sm text-destructive" role="alert">
            {t('agent.listFailed')}
          </p>
        )}
        {query.data?.length === 0 && <p className="mt-2 px-2.5 text-sm text-muted-foreground">{t('agent.noConversations')}</p>}
        <ul className="mt-2 grid gap-0.5">
          {query.data?.map((c) => (
            <li key={c.id}>
              <Link
                to={`/agent/${c.id}`}
                aria-current={c.id === current ? 'page' : undefined}
                className={cn(
                  'block rounded-md px-2.5 py-1.5 text-sm transition-colors hover:bg-muted',
                  c.id === current && 'bg-accent text-accent-foreground hover:bg-accent',
                )}
              >
                <span className="line-clamp-2">{c.title}</span>
                <span className="tabular text-xs text-muted-foreground">{timeAgo(c.updated_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  )
}
