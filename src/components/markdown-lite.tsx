'use client'

import React from 'react'

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = regex.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const token = m[0]
    if (token.startsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b${i++}`} className="text-white font-semibold">
          {token.slice(2, -2)}
        </strong>,
      )
    } else {
      parts.push(
        <code key={`${keyPrefix}-c${i++}`} className="px-1 py-0.5 rounded bg-white/[0.08] text-[11px] font-mono-num text-[#e8ff9a]">
          {token.slice(1, -1)}
        </code>,
      )
    }
    last = m.index + token.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/**
 * Renderizador leve de Markdown para as respostas do Assistente:
 * títulos em negrito, listas com marcadores ou numeradas, parágrafos, negrito e trechos em código.
 */
export function MarkdownLite({ text, className }: { text: string; className?: string }) {
  const lines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
  const blocks: React.ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let para: string[] = []

  const flushList = (key: string) => {
    if (!list) return
    const items = list.items
    blocks.push(
      list.ordered ? (
        <ol key={key} className="list-decimal pl-5 space-y-1.5">
          {items.map((it, i) => (
            <li key={i}>{renderInline(it, `${key}-${i}`)}</li>
          ))}
        </ol>
      ) : (
        <ul key={key} className="space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-[#d6ff3f] shrink-0">•</span>
              <span className="min-w-0">{renderInline(it, `${key}-${i}`)}</span>
            </li>
          ))}
        </ul>
      ),
    )
    list = null
  }
  const flushPara = (key: string) => {
    if (!para.length) return
    blocks.push(
      <p key={key} className="leading-relaxed">
        {renderInline(para.join(' '), key)}
      </p>,
    )
    para = []
  }

  lines.forEach((raw, idx) => {
    const line = raw.trim()
    const key = `l${idx}`
    if (!line) {
      flushList(`${key}-list`)
      flushPara(`${key}-p`)
      return
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/)
    if (bullet) {
      flushPara(`${key}-p`)
      if (!list || list.ordered) {
        flushList(`${key}-list`)
        list = { ordered: false, items: [] }
      }
      list.items.push(bullet[1])
      return
    }
    const numbered = line.match(/^\d+[.)]\s+(.*)$/)
    if (numbered) {
      flushPara(`${key}-p`)
      if (!list || !list.ordered) {
        flushList(`${key}-list`)
        list = { ordered: true, items: [] }
      }
      list.items.push(numbered[1])
      return
    }
    flushList(`${key}-list`)
    const heading = line.match(/^#{1,4}\s+(.*)$/)
    const boldOnly = line.match(/^\*\*([^*]+)\*\*:?$/)
    if (heading || boldOnly) {
      flushPara(`${key}-p`)
      blocks.push(
        <div key={key} className="font-semibold text-white pt-1">
          {renderInline(heading ? heading[1] : boldOnly![1], key)}
        </div>,
      )
      return
    }
    para.push(line)
  })
  flushList('end-list')
  flushPara('end-p')

  return <div className={className ?? 'space-y-2.5'}>{blocks}</div>
}
