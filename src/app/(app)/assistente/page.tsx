'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bot, ExternalLink, KeyRound, Send, Sparkles, Square, Trash2, User } from 'lucide-react'
import { Badge, Button, Card, Skeleton, useToast } from '@/components/ui'
import { apiFetch, formatNum } from '@/lib/client/api'

const STARTER_QUESTIONS = [
  'Estou consumindo proteína suficiente hoje?',
  'Quantas calorias ainda posso consumir hoje?',
  'O que posso comer antes do treino respeitando minhas restrições?',
  'Minha dieta está compatível com meu objetivo?',
  'Como melhorar minha distribuição de carboidratos no dia?',
  'Como substituir meu almoço com opções equivalentes?',
]

export default function AssistantPage() {
  const { toast } = useToast()
  const [messages, setMessages] = useState<any[]>([])
  const [input, setInput] = useState('')
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [sending, setSending] = useState(false)
  const [aiStatus, setAiStatus] = useState<any>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch('/api/ai/chat?conversationId=main')
      setMessages(res.messages || [])
      setAiStatus(res.aiStatus)
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLoadingHistory(false)
    }
  }, [toast])

  useEffect(() => {
    loadHistory()
    return () => abortRef.current?.abort()
  }, [loadHistory])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  async function sendMessage(text?: string) {
    const content = (text ?? input).trim()
    if (!content || sending) return
    setErrorBanner(null)
    if (!aiStatus?.configured) {
      toast('Ative um provedor gratuito de IA para conversar (veja o cartão acima).', 'info')
      return
    }

    setInput('')
    const tempUser = { id: `temp-${Date.now()}`, role: 'user', content }
    setMessages((prev) => [...prev, tempUser])
    setSending(true)
    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        signal: controller.signal,
        body: JSON.stringify({ message: content, conversationId: 'main' }),
      })
      const data = await res.json()
      if (!res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== tempUser.id))
        setErrorBanner(data.error || 'A IA não conseguiu responder agora.')
        if (data.aiStatus) setAiStatus(data.aiStatus)
        return
      }
      setMessages((prev) => [...prev.filter((m) => m.id !== tempUser.id), { ...tempUser, id: `u-${Date.now()}` }, { id: `a-${Date.now()}`, role: 'assistant', content: data.answer, meta: { summary: data.contextUsed }, model: data.model, provider: data.provider }])
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setMessages((prev) => prev.filter((m) => m.id !== tempUser.id))
        toast('Geração interrompida por você.', 'info')
      } else {
        setErrorBanner('Falha de conexão com o servidor. Verifique a internet e tente novamente.')
      }
    } finally {
      setSending(false)
      abortRef.current = null
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-[#d4ff3f]" /> Assistente Nutricional
          </h1>
          <p className="text-sm text-nx-muted mt-1">Consulta seus dados reais de perfil, metas, refeições do dia, água e plano alimentar antes de responder.</p>
        </div>
        {messages.length > 0 && (
          <Button size="sm" variant="ghost" onClick={async () => {
            await apiFetch('/api/ai/chat?conversationId=main', { method: 'DELETE' })
            setMessages([])
            toast('Histórico desta conversa apagado.', 'info')
          }}><Trash2 className="w-3.5 h-3.5" /> Limpar conversa</Button>
        )}
      </div>

      {aiStatus && !aiStatus.configured && (
        <Card className="p-5 border-[#f5b942]/30 bg-[#f5b942]/[0.05] space-y-3">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-[#f5b942] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-white">Ative a IA gratuita para liberar o Assistente (leva 1 minuto, sem cartão)</h3>
              <p className="text-xs text-nx-muted mt-1 leading-relaxed">
                O NUTRIX não cobra pela IA nem usa APIs pagas. Ele se conecta ao free tier oficial do Google Gemini ou Groq usando uma chave gratuita guardada no servidor.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="primary">Gerar chave grátis no Google AI Studio <ExternalLink className="w-3 h-3" /></Button>
            </a>
            <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="secondary">Alternativa: Groq Free Tier <ExternalLink className="w-3 h-3" /></Button>
            </a>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-xs bg-[#080808] p-3.5 rounded-xl border border-nx-border text-nx-muted leading-relaxed">{aiStatus.setupHint}</pre>
        </Card>
      )}

      {errorBanner && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-[#f25555]/10 border border-[#f25555]/30 text-xs text-[#ffb4b4]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#f25555]" />
          <p>{errorBanner}</p>
        </div>
      )}

      <Card className="flex flex-col h-[62vh] min-h-[480px] bg-[#0b0b0d]">
        {/* Área de mensagens */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {loadingHistory ? (
            <div className="space-y-4"><Skeleton className="h-16 w-3/4" /><Skeleton className="h-16 w-2/3 ml-auto" /></div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-6">
              <div className="w-14 h-14 rounded-2xl bg-[#d4ff3f]/10 border border-[#d4ff3f]/25 flex items-center justify-center mb-4">
                <Bot className="w-7 h-7 text-[#d4ff3f]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">Como posso ajudar na sua nutrição hoje?</h3>
              <p className="text-xs text-nx-muted mt-2 max-w-md leading-relaxed">
                Consulto seus registros reais do NUTRIX (incluindo se você ainda não registrou refeições hoje) e respeito alergias, restrições e sinais clínicos do seu perfil.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-7 w-full max-w-2xl text-left">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    onClick={() => sendMessage(q)}
                    disabled={!aiStatus?.configured || sending}
                    className="p-3 rounded-xl border border-nx-border bg-white/[0.02] hover:bg-white/[0.05] hover:border-[#d4ff3f]/30 text-xs text-white text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''} animate-fade-in`}>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${m.role === 'user' ? 'bg-white/[0.08]' : 'bg-[#d4ff3f]/15 text-[#d4ff3f]'}`}>
                  {m.role === 'user' ? <User className="w-4 h-4 text-white" /> : <Bot className="w-4 h-4" />}
                </div>
                <div className={`max-w-[85%] space-y-2 ${m.role === 'user' ? 'text-right' : ''}`}>
                  <div className={`inline-block p-3.5 rounded-2xl text-left text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${m.role === 'user' ? 'bg-white text-[#080808]' : 'bg-[#151518] border border-nx-border text-white'}`}>
                    {m.content}
                  </div>
                  {m.role === 'assistant' && (m.meta?.summary || m.model) && (
                    <div className="flex flex-wrap gap-1.5">
                      {m.meta?.summary?.caloriesToday !== undefined && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.03] text-nx-dim border border-nx-border font-mono-num">
                          Base real consultada: {formatNum(m.meta.summary.caloriesToday)} kcal hoje · {m.meta.summary.mealsToday} refeições · {formatNum(m.meta.summary.waterMlToday)} ml água
                        </span>
                      )}
                      {m.provider && <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.02] text-nx-dim border border-nx-border">{m.provider}</span>}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex gap-3 items-center">
              <div className="w-8 h-8 rounded-xl bg-[#d4ff3f]/15 text-[#d4ff3f] flex items-center justify-center"><Bot className="w-4 h-4" /></div>
              <div className="px-4 py-3 rounded-2xl bg-[#151518] border border-nx-border text-xs text-nx-muted flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#d4ff3f] animate-ping" /> Consultando seus dados e gerando resposta...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="p-3 sm:p-4 border-t border-nx-border bg-[#0f0f11] rounded-b-card">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={aiStatus?.configured ? 'Pergunte sobre sua proteína, calorias, pré-treino, substituições...' : 'Configure a IA gratuita acima para enviar mensagens'}
              disabled={!aiStatus?.configured || sending}
              className="nx-input flex-1"
            />
            {sending ? (
              <Button type="button" variant="secondary" onClick={() => abortRef.current?.abort()}><Square className="w-4 h-4" /> Parar</Button>
            ) : (
              <Button type="submit" variant="primary" disabled={!aiStatus?.configured || input.trim().length < 2}><Send className="w-4 h-4" /></Button>
            )}
          </form>
          <p className="text-[10px] text-nx-dim mt-2 flex flex-wrap items-center gap-2">
            <Badge tone="neutral" className="text-[9px]">Educativo · Não substitui nutricionista</Badge>
            <span>Não realiza diagnósticos médicos nem recomenda medicamentos, esteroides ou substâncias perigosas.</span>
          </p>
        </div>
      </Card>
    </div>
  )
}
