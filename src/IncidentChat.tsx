import { memo, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { ArrowDownToLine, MessageSquare, Send } from 'lucide-react'
import type { IncidentChatResponse, IncidentChatTurn } from './incidents'
import { incidentRequest } from './useIncidentReports'
import './incident-chat.css'
import { downloadHostedPdf, isHostedDemo } from './hostedIncidents'

type ChatMessage = IncidentChatTurn & Pick<IncidentChatResponse, 'pdf'>

const suggestedQuestions = [
  'What happened in the latest overload?',
  'What did the engineer confirm?',
  'Send me the latest incident report as a PDF.',
]
const pdfPath = /^\/api\/incidents\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\/pdf$/i

function ChatBubble({ message }: { message: ChatMessage }) {
  const [downloadError, setDownloadError] = useState('')
  const [downloading, setDownloading] = useState(false)
  async function download() {
    setDownloadError(''); setDownloading(true)
    try { await downloadHostedPdf(message.pdf!.url.split('/')[3]) }
    catch (error) { setDownloadError(error instanceof Error ? error.message : 'Could not create the PDF.') }
    finally { setDownloading(false) }
  }
  const fromUser = message.role === 'user'
  const pdf = message.pdf
  return (
    <li className={`chat-bubble ${fromUser ? 'chat-bubble-user' : 'chat-bubble-assistant'}`}>
      <strong>{fromUser ? 'You' : 'FactoryMind'}</strong>
      <p>{message.text}</p>
      {pdf && pdfPath.test(pdf.url) ? (
        isHostedDemo ? <button className="button chat-download" type="button" onClick={() => void download()} disabled={downloading}>
          <ArrowDownToLine size={15} aria-hidden="true" /> {downloading ? 'Preparing PDF…' : 'Download report PDF'}
        </button> : <a className="button chat-download" href={pdf.url} download={pdf.fileName}>
          <ArrowDownToLine size={15} aria-hidden="true" /> Download report PDF
        </a>
      ) : null}
      {downloadError && <p role="alert">{downloadError}</p>}
    </li>
  )
}

export const IncidentChat = memo(function IncidentChat({ active }: { active: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const transcript = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (active) heading.current?.focus({ preventScroll: true })
  }, [active])

  useEffect(() => {
    const element = transcript.current
    if (active && element) element.scrollTop = element.scrollHeight
  }, [active, messages.length, pending])

  async function ask(value: string) {
    const question = value.trim()
    if (!question || inFlight.current) return
    inFlight.current = true
    composer.current?.focus({ preventScroll: true })
    setDraft('')
    setError('')
    setPending(question)

    try {
      const context = messages.slice(-6).map(({ role, text, incidentRef }) => ({
        role,
        text: text.slice(0, 600),
        incidentRef,
      }))
      const response = await incidentRequest<IncidentChatResponse>('/chat', 'POST', { question, context })
      if (typeof response?.text !== 'string' || !response.text.trim()) {
        throw new Error('FactoryMind returned an empty reply. Send your question again.')
      }
      setMessages((previous) => [...previous,
        { role: 'user', text: question },
        { role: 'assistant', text: response.text, incidentRef: response.incidentRef, pdf: response.pdf },
      ])
    } catch (failure) {
      setDraft(question)
      setError(failure instanceof Error ? failure.message : 'Could not send your question. Try again.')
    } finally {
      inFlight.current = false
      setPending('')
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void ask(draft)
  }

  function handleEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <section className="panel incident-chat" aria-labelledby="incident-chat-heading" hidden={!active}>
      <header className="panel-heading">
        <div className="panel-title">
          <MessageSquare size={17} aria-hidden="true" />
          <h2 id="incident-chat-heading" ref={heading} tabIndex={-1}>Conversation</h2>
        </div>
      </header>
      {!messages.length && !pending ? (
        <div className="chat-empty">
          <p>Ask about a saved overload, its readings, or the engineer-confirmed cause.</p>
          <ul className="chat-prompts" aria-label="Suggested questions">
            {suggestedQuestions.map((question) => (
              <li key={question}>
                <button className="button" type="button" onClick={() => void ask(question)}>{question}</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="chat-transcript" role="log" aria-label="Chat messages" ref={transcript}
        tabIndex={messages.length || pending ? 0 : undefined}>
        <ol>
          {messages.map((message, index) => <ChatBubble key={index} message={message} />)}
          {pending ? <ChatBubble key={messages.length} message={{ role: 'user', text: pending }} /> : null}
        </ol>
      </div>
      <form className="chat-form" onSubmit={submit}>
        {pending ? <p className="chat-feedback" role="status">FactoryMind is replying…</p> : null}
        {error ? <p className="chat-feedback text-warning" role="alert">{error}</p> : null}
        <label htmlFor="incident-chat-question">Message FactoryMind</label>
        <div className="chat-composer">
          <textarea
            id="incident-chat-question"
            ref={composer}
            rows={2}
            maxLength={1000}
            value={draft}
            readOnly={Boolean(pending)}
            placeholder="Ask a question about the simulation"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleEnter}
          />
          <button className="button primary" type="submit" disabled={!draft.trim() || Boolean(pending)}>
            <Send size={15} aria-hidden="true" /> Send
          </button>
        </div>
      </form>
    </section>
  )
})
