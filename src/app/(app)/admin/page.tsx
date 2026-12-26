'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, Database, FileSpreadsheet, GitMerge, Play, Shield, ShieldAlert, Users, Cpu } from 'lucide-react'
import { useSession } from '@/components/shell'
import { Badge, Button, Card, EmptyState, Input, Modal, PageSkeleton, Select, StatCard, useToast } from '@/components/ui'
import { apiFetch, formatNum } from '@/lib/client/api'

export default function AdminPage() {
  const { user } = useSession()
  const { toast } = useToast()
  const [tab, setTab] = useState<'overview' | 'api' | 'users' | 'ai' | 'foods'>('overview')
  const [metrics, setMetrics] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [testingTarget, setTestingTarget] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; latencyMs: number; details: string }>>({})

  // CSV
  const [csvSource, setCsvSource] = useState<'TACO' | 'TBCA' | 'CUSTOM'>('TACO')
  const [importingCsv, setImportingCsv] = useState(false)
  const csvInputRef = useRef<HTMLInputElement | null>(null)

  // Usuários
  const [users, setUsers] = useState<any[]>([])
  const [usersQ, setUsersQ] = useState('')
  const [usersLoading, setUsersLoading] = useState(false)

  // Duplicados & Correções
  const [dupData, setDupData] = useState<{ duplicateGroups: any[]; corrections: any[] } | null>(null)
  const [mergeSelection, setMergeSelection] = useState<Record<string, { keepId?: number; removeId?: number }>>({})
  const [confirmMerge, setConfirmMerge] = useState<{ key: string; keepId: number; removeId: number } | null>(null)

  const loadMetrics = useCallback(async () => {
    try {
      const m = await apiFetch('/api/admin/metrics')
      setMetrics(m)
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  const loadUsers = useCallback(async (q = '') => {
    setUsersLoading(true)
    try {
      const res = await apiFetch(`/api/admin/users?q=${encodeURIComponent(q)}`)
      setUsers(res.users || [])
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setUsersLoading(false)
    }
  }, [toast])

  const loadDuplicates = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/duplicates')
      setDupData(res)
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }, [toast])

  useEffect(() => {
    if (user.role === 'admin') loadMetrics()
    else setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.role])

  useEffect(() => {
    if (user.role !== 'admin') return
    if (tab === 'users') loadUsers(usersQ)
    if (tab === 'foods') loadDuplicates()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  async function runApiTest(target: 'usda' | 'off' | 'ai') {
    setTestingTarget(target)
    try {
      const res = await apiFetch('/api/admin/api-tests', { method: 'POST', body: JSON.stringify({ target }) })
      setTestResults((prev) => ({ ...prev, [target]: res }))
      if (res.ok) toast(`${target.toUpperCase()} respondeu corretamente (${res.latencyMs} ms).`, 'success')
      else toast(`${target.toUpperCase()} falhou no teste: ${res.details}`, 'error')
      loadMetrics()
    } catch (err: any) {
      setTestResults((prev) => ({ ...prev, [target]: { ok: false, latencyMs: 0, details: err.message } }))
    } finally {
      setTestingTarget(null)
    }
  }

  async function importCsvFile(file: File) {
    setImportingCsv(true)
    try {
      const text = await file.text()
      const res = await apiFetch('/api/admin/duplicates', {
        method: 'POST',
        body: JSON.stringify({ action: 'import_csv', sourceCode: csvSource, csvText: text }),
      })
      toast(`Importação concluída: ${res.imported} alimentos adicionados/atualizados (${res.skipped} linhas ignoradas).`, 'success')
      loadMetrics()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setImportingCsv(false)
      if (csvInputRef.current) csvInputRef.current.value = ''
    }
  }

  async function doUserAction(userId: number, action: string, role?: string) {
    try {
      await apiFetch('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ userId, action, role }) })
      toast('Permissão do usuário atualizada.', 'success')
      loadUsers(usersQ)
      loadMetrics()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  if (user.role !== 'admin') {
    return (
      <Card className="p-8 sm:p-10 max-w-lg mx-auto mt-8 sm:mt-12 text-center overflow-hidden">
        <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-[#ff5c5c]/[0.12] blur-3xl" />
        <div className="relative w-16 h-16 rounded-2xl bg-[#ff5c5c]/10 border border-[#ff5c5c]/25 flex items-center justify-center mx-auto mb-5">
          <ShieldAlert className="w-8 h-8 text-[#ff5c5c]" />
        </div>
        <h1 className="relative font-display text-2xl font-bold text-white tracking-tight">Acesso restrito</h1>
        <p className="relative text-sm text-nx-muted mt-2 leading-relaxed">Esta área é exclusiva para administradores. Suas permissões foram verificadas tanto na interface quanto no servidor (HTTP 403 para usuários comuns).</p>
        <div className="relative mt-6">
          <Link href="/dashboard"><Button variant="primary">Voltar ao Dashboard</Button></Link>
        </div>
      </Card>
    )
  }

  if (loading || !metrics) return <PageSkeleton />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5"><Shield className="w-6 h-6 text-[#d4ff3f]" /> Painel Administrativo</h1>
          <p className="text-sm text-nx-muted mt-1">Gestão de usuários, fontes de dados, integrações de APIs, custos de IA e curadoria nutricional.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => { loadMetrics(); toast('Métricas atualizadas.', 'info') }}>Atualizar dados</Button>
      </div>

      <div className="flex gap-1.5 p-1 rounded-xl bg-[#101012] border border-nx-border w-fit overflow-x-auto max-w-full">
        {[
          { id: 'overview', label: 'Visão geral', icon: Shield },
          { id: 'api', label: 'APIs & Sincronização', icon: Database },
          { id: 'users', label: 'Usuários', icon: Users },
          { id: 'ai', label: 'IA & Custos', icon: Cpu },
          { id: 'foods', label: 'Alimentos & Duplicados', icon: GitMerge },
        ].map((t) => {
          const Icon = t.icon
          return (
            <button key={t.id} onClick={() => setTab(t.id as any)} className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${tab === t.id ? 'bg-white text-[#080808]' : 'text-nx-muted hover:text-white'}`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard label="Usuários" value={metrics.kpis.totalUsers} accent />
            <StatCard label="Ativos (7d)" value={metrics.kpis.activeLast7} />
            <StatCard label="Alimentos na base" value={formatNum(metrics.kpis.totalFoods)} />
            <StatCard label="Refeições no diário" value={formatNum(metrics.kpis.totalMeals)} />
            <StatCard label="Planos criados" value={metrics.kpis.totalPlans} />
            <StatCard label="Correções pendentes" value={metrics.kpis.pendingCorrections} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="p-5">
              <h3 className="font-display text-base font-semibold text-white mb-4">Alimentos por fonte de dados</h3>
              <div className="space-y-3">
                {metrics.foodsBySource.map((s: any) => {
                  const max = Math.max(...metrics.foodsBySource.map((x: any) => x.count), 1)
                  return (
                    <div key={s.source}>
                      <div className="flex justify-between text-xs mb-1"><span className="text-white font-medium">{s.source}</span><span className="font-mono-num text-nx-muted">{s.count} alimentos</span></div>
                      <div className="h-2 rounded-full bg-white/[0.05] overflow-hidden"><div className="h-full bg-[#d4ff3f] rounded-full" style={{ width: `${(s.count / max) * 100}%` }} /></div>
                    </div>
                  )
                })}
              </div>
              <p className="text-[11px] text-nx-dim mt-4 leading-relaxed">
                Fontes configuradas: TACO (NEPA/UNICAMP — seed local + importação CSV), TBCA (importação de planilha oficial CSV), USDA FoodData Central (API oficial) e Open Food Facts (API aberta gratuita).
              </p>
            </Card>

            <Card className="p-5">
              <h3 className="font-display text-base font-semibold text-white mb-4">Saúde das APIs externas</h3>
              {metrics.apiHealth.length === 0 ? (
                <p className="text-xs text-nx-muted py-4">Nenhuma chamada externa registrada ainda. Use a aba "APIs & Sincronização" para testar.</p>
              ) : (
                <div className="space-y-3">
                  {metrics.apiHealth.map((h: any) => (
                    <div key={h.source} className="p-3.5 rounded-xl bg-white/[0.02] border border-nx-border text-xs flex items-center justify-between">
                      <div>
                        <div className="font-semibold text-white">{h.source}</div>
                        <div className="text-nx-muted font-mono-num mt-0.5">{h.ok_calls} ok · {h.errors} erros · {h.rate_limits} rate-limit</div>
                      </div>
                      <Badge tone={h.errors === 0 ? 'ok' : h.ok_calls > 0 ? 'warn' : 'danger'}>
                        {h.total_calls > 0 ? `${Math.round((h.ok_calls / h.total_calls) * 100)}% sucesso` : 'Sem dados'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card className="p-5">
            <h3 className="font-display text-base font-semibold text-white mb-4">Falhas recentes (APIs e IA)</h3>
            {metrics.recentErrors.length === 0 ? (
              <p className="text-xs text-[#4ade80]">Nenhuma falha registrada nas últimas operações.</p>
            ) : (
              <div className="space-y-2">
                {metrics.recentErrors.map((e: any, i: number) => (
                  <div key={i} className="p-3 rounded-lg bg-[#f25555]/[0.04] border border-[#f25555]/15 text-xs flex flex-wrap justify-between gap-2">
                    <span className="text-[#ffb4b4]"><strong>{e.origin}</strong> — {e.message}</span>
                    <span className="text-nx-dim font-mono-num">{String(e.created_at).slice(0, 16)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'api' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { id: 'usda', label: 'USDA FoodData Central', desc: 'Consulta de teste real (banana SR Legacy, chave DEMO_KEY ou USDA_API_KEY).' },
              { id: 'off', label: 'Open Food Facts', desc: 'Consulta de produto real por código de barras sem chave de API.' },
              { id: 'ai', label: 'Provedor de IA', desc: 'Chama o modelo configurado no servidor com prompt mínimo real.' },
            ].map((t) => (
              <Card key={t.id} className="p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-white">{t.label}</h3>
                <p className="text-xs text-nx-muted">{t.desc}</p>
                <Button size="sm" variant="secondary" loading={testingTarget === t.id} onClick={() => runApiTest(t.id as any)}><Play className="w-3.5 h-3.5" /> Testar conexão real</Button>
                {testResults[t.id] && (
                  <div className={`p-3 rounded-xl text-xs leading-relaxed ${testResults[t.id].ok ? 'bg-[#4ade80]/[0.07] border border-[#4ade80]/25 text-[#a7f3d0]' : 'bg-[#f25555]/[0.08] border border-[#f25555]/25 text-[#ffb4b4]'}`}>
                    <strong>{testResults[t.id].ok ? 'OK' : 'FALHA'} ({testResults[t.id].latencyMs} ms):</strong> {testResults[t.id].details}
                  </div>
                )}
              </Card>
            ))}
          </div>

          {/* Importação CSV TACO / TBCA */}
          <Card className="p-5 space-y-4 border-[#d4ff3f]/20">
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="w-5 h-5 text-[#d4ff3f] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-semibold text-white">Importar planilhas oficiais TACO e TBCA (CSV)</h3>
                <p className="text-xs text-nx-muted mt-1 leading-relaxed">
                  A TBCA não possui API pública gratuita oficial — por isso integramos via importação real das planilhas que você baixa gratuitamente nos portais oficiais. Colunas reconhecidas automaticamente (com <code>;</code> ou <code>,</code> e números em formato BR): Alimento/Nome, Energia (kcal), Proteína, Carboidrato, Lipídios/Gordura, Fibra, Sódio, Preparo.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Select className="w-auto" value={csvSource} onChange={(e) => setCsvSource(e.target.value as any)}>
                <option value="TACO">Fonte: TACO (NEPA/UNICAMP)</option>
                <option value="TBCA">Fonte: TBCA (USP)</option>
                <option value="CUSTOM">Outro CSV próprio</option>
              </Select>
              <input ref={csvInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && importCsvFile(e.target.files[0])} />
              <Button variant="primary" loading={importingCsv} onClick={() => csvInputRef.current?.click()}>Selecionar arquivo .csv e importar</Button>
              <a href="https://www.nepa.unicamp.br/taco/" target="_blank" rel="noopener noreferrer" className="text-xs text-[#d4ff3f] hover:underline">Portal TACO oficial ↗</a>
              <a href="https://www.tbca.net.br/" target="_blank" rel="noopener noreferrer" className="text-xs text-[#d4ff3f] hover:underline">Portal TBCA oficial ↗</a>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-base font-semibold text-white mb-4">Registros de sincronização</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="text-nx-dim border-b border-nx-border"><th className="py-2 pr-3">Horário</th><th className="py-2 pr-3">Fonte</th><th className="py-2 pr-3">Operação</th><th className="py-2 pr-3">Consulta</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Itens</th><th className="py-2">Tempo</th></tr></thead>
                <tbody className="divide-y divide-[#17171a]">
                  {metrics.recentSync.map((s: any) => (
                    <tr key={s.id} className="text-nx-muted">
                      <td className="py-2 pr-3 font-mono-num">{String(s.created_at).slice(5, 16)}</td>
                      <td className="py-2 pr-3 font-semibold text-white">{s.source}</td>
                      <td className="py-2 pr-3">{s.operation}</td>
                      <td className="py-2 pr-3 max-w-[220px] truncate">{s.query || '—'}</td>
                      <td className="py-2 pr-3">
                        <Badge tone={s.status === 'ok' ? 'ok' : s.status === 'rate_limited' ? 'warn' : s.status === 'not_found' ? 'neutral' : 'danger'}>{s.status}</Badge>
                      </td>
                      <td className="py-2 pr-3 font-mono-num">{s.items_synced}</td>
                      <td className="py-2 font-mono-num">{s.duration_ms != null ? `${s.duration_ms}ms` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'users' && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-white">Gerenciar usuários e permissões</h3>
            <div className="flex gap-2">
              <Input placeholder="Buscar por nome ou e-mail..." value={usersQ} onChange={(e) => setUsersQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loadUsers(usersQ)} className="w-60" />
              <Button size="sm" variant="secondary" onClick={() => loadUsers(usersQ)}>Buscar</Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="text-nx-dim border-b border-nx-border"><th className="py-2.5 pr-3">Usuário</th><th className="py-2.5 pr-3">Papel</th><th className="py-2.5 pr-3">Status</th><th className="py-2.5 pr-3">Onboarding</th><th className="py-2.5 pr-3">Refeições</th><th className="py-2.5 pr-3">Último login</th><th className="py-2.5">Ações</th></tr></thead>
              <tbody className="divide-y divide-[#17171a]">
                {users.map((u) => (
                  <tr key={u.id} className="text-nx-muted">
                    <td className="py-3 pr-3">
                      <div className="text-white font-medium">{u.name}</div>
                      <div className="text-[11px] text-nx-dim">{u.email}</div>
                    </td>
                    <td className="py-3 pr-3"><Badge tone={u.role === 'admin' ? 'accent' : 'neutral'}>{u.role}</Badge></td>
                    <td className="py-3 pr-3"><Badge tone={u.status === 'active' ? 'ok' : 'danger'}>{u.status}</Badge></td>
                    <td className="py-3 pr-3">{u.onboarding_completed ? 'Concluído' : 'Pendente'}</td>
                    <td className="py-3 pr-3 font-mono-num">{u.meals_count}</td>
                    <td className="py-3 pr-3 font-mono-num">{u.last_login_at ? String(u.last_login_at).slice(0, 10) : 'Nunca'}</td>
                    <td className="py-3 flex flex-wrap gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => doUserAction(u.id, 'set_role', u.role === 'admin' ? 'user' : 'admin')}>
                        {u.role === 'admin' ? 'Tornar user' : 'Tornar admin'}
                      </Button>
                      {u.status === 'active' ? (
                        <Button size="sm" variant="danger" onClick={() => doUserAction(u.id, 'suspend')}>Suspender</Button>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => doUserAction(u.id, 'activate')}>Reativar</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {usersLoading && <p className="text-xs text-nx-muted text-center">Carregando...</p>}
        </Card>
      )}

      {tab === 'ai' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard label="Chamadas IA totais" value={formatNum(metrics.kpis.aiCallsTotal)} accent />
            <StatCard label="Tokens totais" value={formatNum(metrics.kpis.aiTokensTotal)} />
            <StatCard label="Scans bem-sucedidos" value={formatNum(metrics.kpis.aiScansOk)} />
            <StatCard label="Erros de IA" value={metrics.kpis.aiErrorsTotal} />
            <StatCard label="Tokens hoje" value={formatNum(metrics.kpis.aiTokensToday)} />
            <StatCard label="Custo externo pago" value="US$ 0" sub="Free tiers / local" accent />
          </div>

          <Card className="p-5">
            <h3 className="font-display text-base font-semibold text-white mb-3">Consumo por provedor e modelo</h3>
            <p className="text-xs text-nx-muted mb-4">Valores de tokens medidos a partir do campo <code>usage</code> retornado pelo provedor. O NUTRIX utiliza apenas provedores gratuitos configurados por você (custo direto US$ 0, respeitando cotas dos free tiers).</p>
            {metrics.aiByProviderModel.length === 0 ? (
              <EmptyState icon={Cpu} title="Nenhum uso de IA registrado ainda" description="As chamadas do Scanner de Fotos e do Assistente aparecerão aqui com contagem real de tokens, latência e erros." />
            ) : (
              <table className="w-full text-left text-xs">
                <thead><tr className="text-nx-dim border-b border-nx-border"><th className="py-2 pr-3">Provedor</th><th className="py-2 pr-3">Modelo</th><th className="py-2 pr-3">Chamadas</th><th className="py-2 pr-3">Tokens</th><th className="py-2">Erros</th></tr></thead>
                <tbody className="divide-y divide-[#17171a]">
                  {metrics.aiByProviderModel.map((r: any, i: number) => (
                    <tr key={i} className="text-nx-muted">
                      <td className="py-2.5 pr-3 text-white font-semibold">{r.provider}</td>
                      <td className="py-2.5 pr-3 font-mono-num">{r.model}</td>
                      <td className="py-2.5 pr-3 font-mono-num">{r.calls}</td>
                      <td className="py-2.5 pr-3 font-mono-num text-[#d4ff3f]">{formatNum(r.tokens || 0)}</td>
                      <td className="py-2.5 font-mono-num text-[#f25555]">{r.errors || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {tab === 'foods' && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Identificação e mesclagem de duplicados</h3>
              <p className="text-xs text-nx-muted mt-1">A mesclagem transfere todos os registros de diário, planos e receitas do item duplicado para o item mantido em uma transação SQL atômica.</p>
            </div>
            {!dupData ? (
              <p className="text-xs text-nx-muted">Carregando...</p>
            ) : dupData.duplicateGroups.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-[#4ade80] py-3"><CheckCircle2 className="w-4 h-4" /> Nenhum grupo com nomes exatamente duplicados encontrado no catálogo.</div>
            ) : (
              dupData.duplicateGroups.map((g) => {
                const sel = mergeSelection[g.key] || {}
                const defaultKeep = g.items[0]?.id
                const defaultRemove = g.items[1]?.id
                const keepId = sel.keepId || defaultKeep
                const removeId = sel.removeId && sel.removeId !== keepId ? sel.removeId : g.items.find((i: any) => i.id !== keepId)?.id || defaultRemove
                return (
                  <div key={g.key} className="p-4 rounded-xl bg-white/[0.02] border border-nx-border space-y-3">
                    <p className="text-xs font-semibold text-white uppercase">{g.key}</p>
                    {g.items.map((it: any) => (
                      <div key={it.id} className="flex flex-wrap items-center justify-between text-xs p-2.5 rounded-lg bg-white/[0.02]">
                        <span className="text-white">{it.name} <span className="text-nx-muted">({it.source_code} · {it.calories_100g} kcal · {it.prep_state})</span></span>
                        <div className="flex gap-3 text-[11px]">
                          <label className="flex items-center gap-1 cursor-pointer"><input type="radio" checked={keepId === it.id} onChange={() => setMergeSelection((prev) => ({ ...prev, [g.key]: { ...prev[g.key], keepId: it.id } }))} className="accent-[#d4ff3f]" /> Manter</label>
                          <label className="flex items-center gap-1 cursor-pointer"><input type="radio" checked={removeId === it.id} onChange={() => setMergeSelection((prev) => ({ ...prev, [g.key]: { ...prev[g.key], removeId: it.id } }))} className="accent-[#f25555]" /> Mesclar e remover</label>
                        </div>
                      </div>
                    ))}
                    <div className="flex justify-end">
                      <Button size="sm" variant="secondary" onClick={() => setConfirmMerge({ key: g.key, keepId, removeId })}><GitMerge className="w-3.5 h-3.5" /> Mesclar selecionados</Button>
                    </div>
                  </div>
                )
              })
            )}
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white">Correções de dados reportadas por usuários</h3>
            {!dupData || dupData.corrections.length === 0 ? (
              <p className="text-xs text-nx-muted">Nenhuma correção reportada até o momento.</p>
            ) : (
              dupData.corrections.map((c) => (
                <div key={c.id} className="p-4 rounded-xl bg-white/[0.02] border border-nx-border text-xs space-y-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-white font-semibold">{c.food_name || 'Alimento removido'} · <span className="text-nx-muted font-normal">{c.issue_type}</span></span>
                    <Badge tone={c.status === 'pending' ? 'warn' : c.status === 'approved' ? 'ok' : 'neutral'}>{c.status}</Badge>
                  </div>
                  <p className="text-nx-muted">{c.payload?.details || 'Sem detalhes adicionais'}</p>
                  <div className="flex justify-between items-center text-nx-dim">
                    <span>Reportado por: {c.reporter_name || 'Usuário'}</span>
                    {c.status === 'pending' && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onClick={async () => {
                          await apiFetch('/api/admin/duplicates', { method: 'POST', body: JSON.stringify({ action: 'resolve_correction', id: c.id, decision: 'rejected' }) })
                          loadDuplicates()
                        }}>Rejeitar</Button>
                        <Button size="sm" variant="secondary" onClick={async () => {
                          await apiFetch('/api/admin/duplicates', { method: 'POST', body: JSON.stringify({ action: 'resolve_correction', id: c.id, decision: 'approved' }) })
                          loadDuplicates()
                        }}>Aprovar</Button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {/* Modal confirmação merge */}
      <Modal open={Boolean(confirmMerge)} onClose={() => setConfirmMerge(null)} title="Confirmar mesclagem de alimentos" subtitle="Operação atômica e definitiva">
        <div className="space-y-4">
          <p className="text-xs text-nx-muted leading-relaxed">
            O alimento <strong className="text-white">#{confirmMerge?.removeId}</strong> será removido do catálogo e todas as referências serão migradas para <strong className="text-white">#{confirmMerge?.keepId}</strong>. O histórico alimentar dos usuários é preservado.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmMerge(null)}>Cancelar</Button>
            <Button variant="danger" onClick={async () => {
              try {
                await apiFetch('/api/admin/duplicates', { method: 'POST', body: JSON.stringify({ action: 'merge', keepId: confirmMerge!.keepId, removeId: confirmMerge!.removeId }) })
                toast('Alimentos mesclados com sucesso e referências preservadas.', 'success')
                setConfirmMerge(null)
                loadDuplicates()
                loadMetrics()
              } catch (err: any) {
                toast(err.message, 'error')
              }
            }}>Confirmar mesclagem</Button>
          </div>
        </div>
      </Modal>

      <div className="hidden"><AlertTriangle className="w-1 h-1" /><Users className="w-1 h-1" /></div>
    </div>
  )
}
