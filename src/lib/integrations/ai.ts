/**
 * Integração de IA no SERVIDOR — chaves nunca expostas ao navegador.
 * Suporta três provedores com opções gratuitas reais (sem cartão ou 100% locais):
 *  1. Google Gemini Free Tier (GEMINI_API_KEY) — visão + texto + JSON nativo
 *  2. Groq Free Tier (GROQ_API_KEY) — Llama 4 Scout visão + Llama 3.3 texto
 *  3. Ollama local (OLLAMA_BASE_URL) — 100% local e ilimitado (Llama 3.2 Vision)
 *
 * Registra uso e falhas em ai_usage_logs (tokens, duração, status, provedor) para o Painel Admin.
 */

import { runSql } from '../db/client'
import { fetchWithRetry, IntegrationError } from './http-retry'

export type AiProvider = 'gemini' | 'groq' | 'ollama'

export interface AiStatus {
  configured: boolean
  provider: AiProvider | null
  label: string
  detail: string
  freeSetupUrl: string | null
  setupHint: string
  alternatives: { name: string; url: string; note: string }[]
}

export function getAiStatus(): AiStatus {
  const forced = (process.env.AI_PROVIDER || '').toLowerCase().trim()
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim()
  const groqKey = (process.env.GROQ_API_KEY || '').trim()
  const ollamaUrl = (process.env.OLLAMA_BASE_URL || '').trim()

  const providers: AiProvider[] = forced === 'ollama' ? ['ollama', 'gemini', 'groq'] : forced === 'groq' ? ['groq', 'gemini', 'ollama'] : ['gemini', 'groq', 'ollama']

  for (const p of providers) {
    if (p === 'gemini' && geminiKey) {
      return {
        configured: true,
        provider: 'gemini',
        label: 'Google Gemini (Free Tier)',
        detail: `Modelo de visão/texto: ${process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'} · Chave protegida no servidor`,
        freeSetupUrl: 'https://aistudio.google.com/app/apikey',
        setupHint: 'Chave Gemini gratuita configurada no backend.',
        alternatives: alternativesInfo(),
      }
    }
    if (p === 'groq' && groqKey) {
      return {
        configured: true,
        provider: 'groq',
        label: 'Groq Cloud (Free Tier)',
        detail: `Visão: ${process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct'} · Texto: ${process.env.GROQ_CHAT_MODEL || 'llama-3.3-70b-versatile'}`,
        freeSetupUrl: 'https://console.groq.com/keys',
        setupHint: 'Chave Groq gratuita configurada no backend.',
        alternatives: alternativesInfo(),
      }
    }
    if (p === 'ollama' && ollamaUrl) {
      return {
        configured: true,
        provider: 'ollama',
        label: 'Ollama Local (100% grátis)',
        detail: `Servidor local: ${ollamaUrl} · Visão: ${process.env.OLLAMA_VISION_MODEL || 'llama3.2-vision'}`,
        freeSetupUrl: 'https://ollama.com/download',
        setupHint: 'Usando Ollama local sem enviar dados para terceiros.',
        alternatives: alternativesInfo(),
      }
    }
  }

  return {
    configured: false,
    provider: null,
    label: 'Nenhum provedor de IA configurado ainda',
    detail: 'Scanner por foto e Assistente IA precisam de um provedor gratuito. Todas as outras funções do NUTRIX já funcionam normalmente sem chave.',
    freeSetupUrl: 'https://aistudio.google.com/app/apikey',
    setupHint:
      '1) Acesse https://aistudio.google.com/app/apikey (grátis, sem cartão) e crie uma chave.\n2) Abra o arquivo .env.local na pasta do projeto (crie copiando .env.example).\n3) Coloque GEMINI_API_KEY=sua_chave e salve.\n4) Reinicie o servidor (Ctrl+C e npm run dev).',
    alternatives: alternativesInfo(),
  }
}

function alternativesInfo() {
  return [
    { name: 'Google Gemini — Free Tier (Recomendado)', url: 'https://aistudio.google.com/app/apikey', note: 'Grátis, sem cartão. Reconhecimento de imagem + texto. Variável: GEMINI_API_KEY' },
    { name: 'Groq Cloud — Free Tier', url: 'https://console.groq.com/keys', note: 'Grátis, sem cartão. Rápido, modelos Llama 4 Scout (visão) e Llama 3.3. Variável: GROQ_API_KEY' },
    { name: 'Ollama Local — 100% Gratuito', url: 'https://ollama.com', note: 'Roda na sua máquina sem internet e sem cota. Requer placa de vídeo/CPU razoável. Variável: OLLAMA_BASE_URL=http://localhost:11434' },
  ]
}

/**
 * Status público da IA para o navegador/app: quando configurada, NÃO revela qual provedor,
 * modelo ou chave está em uso — apenas informa que os recursos estão ativos.
 */
export function getPublicAiStatus(): AiStatus {
  const s = getAiStatus()
  if (!s.configured) return s
  return {
    configured: true,
    provider: null,
    label: '',
    detail: 'Recursos de IA ativos.',
    freeSetupUrl: null,
    setupHint: '',
    alternatives: [],
  }
}

export interface AiCallInput {
  systemPrompt: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  images?: { mimeType: string; base64: string }[]
  jsonMode?: boolean
  temperature?: number
  userId: number | null
  feature: 'scanner_vision' | 'assistant_chat'
}

export interface AiCallResult {
  text: string
  provider: AiProvider
  model: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  durationMs: number
}

export class AiProviderError extends Error {
  code: string
  status: number
  constructor(message: string, code: string, status = 502) {
    super(message)
    this.name = 'AiProviderError'
    this.code = code
    this.status = status
  }
}

async function logAiUsage(entry: {
  ownerId: number | null
  feature: string
  provider: string
  model: string
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
  status: string
  errorCode?: string | null
  durationMs: number
}) {
  try {
    await runSql(
      `INSERT INTO ai_usage_logs (owner_id, feature, provider, model, prompt_tokens, completion_tokens, total_tokens, status, error_code, duration_ms, estimated_cost_usd)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      entry.ownerId,
      entry.feature,
      entry.provider,
      entry.model,
      entry.promptTokens ?? 0,
      entry.completionTokens ?? 0,
      entry.totalTokens ?? (entry.promptTokens ?? 0) + (entry.completionTokens ?? 0),
      entry.status,
      entry.errorCode ?? null,
      entry.durationMs,
    )
  } catch (e) {
    console.error('Falha ao registrar ai_usage_logs', e)
  }
}

export async function callAi(input: AiCallInput): Promise<AiCallResult> {
  const status = getAiStatus()
  if (!status.configured || !status.provider) {
    throw new AiProviderError(
      'IA ainda não configurada no servidor. Gere uma chave GRATUITA (sem cartão) no Google AI Studio ou Groq e adicione em .env.local.',
      'AI_NOT_CONFIGURED',
      503,
    )
  }

  const provider = status.provider
  const started = Date.now()

  try {
    let result: Omit<AiCallResult, 'provider' | 'feature'> & { provider: AiProvider }
    if (provider === 'gemini') result = await callGemini(input)
    else if (provider === 'groq') result = await callGroq(input)
    else result = await callOllama(input)

    await logAiUsage({
      ownerId: input.userId,
      feature: input.feature,
      provider,
      model: result.model,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      totalTokens: result.totalTokens,
      status: 'ok',
      durationMs: Date.now() - started,
    })
    return result as AiCallResult
  } catch (err) {
    const code = err instanceof AiProviderError ? err.code : 'AI_UNEXPECTED_ERROR'
    await logAiUsage({
      ownerId: input.userId,
      feature: input.feature,
      provider,
      model: 'unknown',
      status: 'error',
      errorCode: code,
      durationMs: Date.now() - started,
    })
    throw err
  }
}

async function callGemini(input: AiCallInput): Promise<Omit<AiCallResult, 'provider'> & { provider: 'gemini' }> {
  const key = process.env.GEMINI_API_KEY!.trim()
  const preferred = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
  // Ordem de preferência + fallbacks gratuitos conhecidos. Se o Google aposentar um modelo (HTTP 404),
  // o próprio erro indica o substituto recomendado e ele é adicionado automaticamente à fila.
  const modelsToTry = Array.from(new Set([preferred, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash']))

  const contents = input.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))
  // Anexa imagens na última mensagem do usuário
  if (input.images && input.images.length) {
    const lastUserIdx = [...contents].map((c, i) => ({ c, i })).reverse().find((x) => x.c.role === 'user')?.i ?? contents.length - 1
    if (contents[lastUserIdx]) {
      for (const img of input.images) {
        contents[lastUserIdx].parts.push({ inline_data: { mime_type: img.mimeType, data: img.base64 } } as any)
      }
    }
  }

  let lastError: AiProviderError | null = null
  for (let idx = 0; idx < modelsToTry.length && idx < 8; idx++) {
    const model = modelsToTry[idx]
    const res = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: input.systemPrompt }] },
          contents,
          generationConfig: {
            temperature: input.temperature ?? 0.2,
            maxOutputTokens: input.feature === 'scanner_vision' ? 2048 : 1536,
            ...(input.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        timeoutMs: 60000,
      },
      1,
    )

    if (res.status === 404) {
      // Modelo aposentado/indisponível para esta conta. A mensagem do Google costuma sugerir o substituto:
      // "This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite"
      let suggestion: string | null = null
      try {
        const errJson = await res.json()
        const msg = String(errJson?.error?.message || '')
        const found = msg.match(/models\/([a-zA-Z0-9._-]+)/)
        if (found && found[1] && !modelsToTry.includes(found[1])) suggestion = found[1]
      } catch {
        // corpo não-JSON: segue para o próximo modelo da fila
      }
      if (suggestion) modelsToTry.push(suggestion)
      lastError = new AiProviderError(`Modelo ${model} não está mais disponível para esta conta.`, 'AI_MODEL_NOT_FOUND', 404)
      continue
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new AiProviderError(
        'A chave GEMINI_API_KEY foi recusada ou a requisição é inválida. Verifique se a chave foi copiada corretamente do Google AI Studio (sem espaços).',
        'AI_INVALID_KEY',
        401,
      )
    }
    if (res.status === 429 || res.status >= 500) {
      // Cota do modelo ou instabilidade temporária (ex.: 503 "high demand"): tenta o próximo modelo gratuito da fila
      lastError =
        res.status === 429
          ? new AiProviderError(
              'Cota gratuita por minuto do Gemini atingida (rate limit do Free Tier). Aguarde cerca de 60 segundos e tente novamente.',
              'AI_RATE_LIMITED',
              429,
            )
          : new AiProviderError(
              `Serviço do Gemini retornou HTTP ${res.status} (instabilidade temporária do provedor). Tente novamente em instantes.`,
              'AI_UPSTREAM_ERROR',
              502,
            )
      continue
    }
    if (!res.ok) {
      throw new AiProviderError(`Serviço do Gemini retornou HTTP ${res.status}. Tente novamente em instantes.`, 'AI_UPSTREAM_ERROR', 502)
    }

    const json = await res.json()
    const parts = json.candidates?.[0]?.content?.parts || []
    const text = parts.map((p: any) => (typeof p.text === 'string' ? p.text : '')).join('').trim()
    if (!text) {
      const reason = json.candidates?.[0]?.finishReason || 'resposta vazia'
      throw new AiProviderError(`A IA não retornou conteúdo (${reason}). Verifique a imagem ou tente novamente.`, 'AI_EMPTY_RESPONSE', 502)
    }
    const promptTokens = Number(json.usageMetadata?.promptTokenCount || 0)
    const completionTokens = Number(json.usageMetadata?.candidatesTokenCount || 0)
    return { text, provider: 'gemini', model, promptTokens, completionTokens, totalTokens: Number(json.usageMetadata?.totalTokenCount || promptTokens + completionTokens), durationMs: 0 }
  }
  if (lastError && lastError.code !== 'AI_MODEL_NOT_FOUND') throw lastError
  throw new AiProviderError(
    `Nenhum modelo Gemini disponível para esta chave (tentados: ${modelsToTry.join(', ')}). Defina GEMINI_MODEL no .env.local com um modelo liberado para sua conta — ex.: gemini-3.5-flash-lite — e reinicie o servidor.`,
    'AI_NO_MODEL',
    502,
  )
}

async function callGroq(input: AiCallInput): Promise<Omit<AiCallResult, 'provider'> & { provider: 'groq' }> {
  const key = process.env.GROQ_API_KEY!.trim()
  const model = input.feature === 'scanner_vision'
    ? process.env.GROQ_VISION_MODEL?.trim() || 'meta-llama/llama-4-scout-17b-16e-instruct'
    : process.env.GROQ_CHAT_MODEL?.trim() || 'llama-3.3-70b-versatile'

  const messages: any[] = [{ role: 'system', content: input.systemPrompt }]
  for (const m of input.messages) {
    messages.push({ role: m.role, content: m.content })
  }
  if (input.images && input.images.length && input.feature === 'scanner_vision') {
    // Reescreve a última mensagem user como array multimodal
    let lastUser = -1
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        lastUser = i
        break
      }
    }
    if (lastUser >= 0) {
      const contentParts: any[] = [{ type: 'text', text: messages[lastUser].content }]
      for (const img of input.images.slice(0, 3)) {
        contentParts.push({ type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.base64}` } })
      }
      messages[lastUser] = { role: 'user', content: contentParts }
    }
  }

  const res = await fetchWithRetry('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages,
      temperature: input.temperature ?? 0.2,
      max_tokens: input.feature === 'scanner_vision' ? 2000 : 1500,
      ...(input.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
    timeoutMs: 60000,
  }, 1)

  if (res.status === 401 || res.status === 403) {
    throw new AiProviderError('Chave GROQ_API_KEY inválida. Verifique sua chave gratuita em console.groq.com/keys.', 'AI_INVALID_KEY', 401)
  }
  if (res.status === 429) {
    throw new AiProviderError('Limite gratuito da Groq por minuto atingido. Aguarde cerca de 60 segundos e tente novamente.', 'AI_RATE_LIMITED', 429)
  }
  if (!res.ok) {
    throw new AiProviderError(`Groq retornou HTTP ${res.status}. Tente novamente.`, 'AI_UPSTREAM_ERROR', 502)
  }
  const json = await res.json()
  const text = String(json.choices?.[0]?.message?.content || '').trim()
  if (!text) throw new AiProviderError('A Groq não retornou conteúdo na resposta.', 'AI_EMPTY_RESPONSE', 502)
  const u = json.usage || {}
  return {
    text,
    provider: 'groq',
    model,
    promptTokens: Number(u.prompt_tokens || 0),
    completionTokens: Number(u.completion_tokens || 0),
    totalTokens: Number(u.total_tokens || 0),
    durationMs: 0,
  }
}

async function callOllama(input: AiCallInput): Promise<Omit<AiCallResult, 'provider'> & { provider: 'ollama' }> {
  const base = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '')
  const model = input.feature === 'scanner_vision'
    ? process.env.OLLAMA_VISION_MODEL || 'llama3.2-vision'
    : process.env.OLLAMA_CHAT_MODEL || 'llama3.2'

  const messages: any[] = [{ role: 'system', content: input.systemPrompt }, ...input.messages.map((m) => ({ role: m.role, content: m.content }))]
  if (input.images && input.images.length && input.feature === 'scanner_vision') {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        messages[i].images = input.images.slice(0, 3).map((img) => img.base64)
        break
      }
    }
  }

  let res: Response
  try {
    res = await fetchWithRetry(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        temperature: input.temperature ?? 0.2,
        ...(input.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      timeoutMs: 180000,
    }, 0)
  } catch {
    throw new AiProviderError(
      `Não foi possível conectar ao Ollama em ${base}. Verifique se o aplicativo Ollama está aberto e se rodou: ollama pull ${model}`,
      'AI_OLLAMA_OFFLINE',
      503,
    )
  }
  if (!res.ok) {
    throw new AiProviderError(`Ollama retornou HTTP ${res.status}. Certifique-se de ter baixado o modelo com: ollama pull ${model}`, 'AI_UPSTREAM_ERROR', 502)
  }
  const json = await res.json()
  const text = String(json.choices?.[0]?.message?.content || '').trim()
  if (!text) throw new AiProviderError('O Ollama retornou resposta vazia.', 'AI_EMPTY_RESPONSE', 502)
  return {
    text,
    provider: 'ollama',
    model,
    promptTokens: Number(json.usage?.prompt_tokens || 0),
    completionTokens: Number(json.usage?.completion_tokens || 0),
    totalTokens: Number(json.usage?.total_tokens || 0),
    durationMs: 0,
  }
}

export function toFriendlyAiError(err: unknown): { status: number; code: string; message: string; statusInfo?: AiStatus } {
  if (err instanceof AiProviderError) {
    return { status: err.status, code: err.code, message: err.message, statusInfo: getAiStatus() }
  }
  if (err instanceof IntegrationError) {
    return { status: err.status, code: err.code, message: err.message }
  }
  const m = err instanceof Error ? err.message : 'Erro inesperado ao chamar a IA.'
  return { status: 502, code: 'AI_UNKNOWN', message: m }
}
