'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Download, ExternalLink, FlaskConical, Globe, LogOut, ShieldCheck, Trash2, UserCog } from 'lucide-react'
import { useSession } from '@/components/shell'
import { Badge, Button, Card, Input, Modal, Select, useToast } from '@/components/ui'
import { apiFetch, downloadBlob, formatDateBR, formatNum } from '@/lib/client/api'
import { AppPermissions } from '@/components/app-permissions'
import { AppUpdaterCard } from '@/components/app-updater'
import { OBJECTIVES } from '@/lib/nutrition/types'

export default function ProfilePage() {
  const { user, profile, currentGoal, refresh, logout } = useSession()
  const { toast } = useToast()
  const router = useRouter()

  const [settings, setSettings] = useState({
    country: profile?.country || 'Brasil',
    unitSystem: profile?.unitSystem || 'metric',
    targetWeightKg: profile?.targetWeightKg || '',
    climate: profile?.climate || 'temperate',
    budgetLevel: profile?.budgetLevel || 'medium',
  })
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [deleteModal, setDeleteModal] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          ...settings,
          targetWeightKg: settings.targetWeightKg === '' ? null : Number(settings.targetWeightKg),
        }),
      })
      await refresh()
      toast('Configurações salvas com sucesso!', 'success')
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function exportLgpd() {
    setExporting(true)
    try {
      const data = await apiFetch('/api/lgpd/export')
      downloadBlob(JSON.stringify(data, null, 2), `nutrix-meus-dados-${new Date().toISOString().slice(0, 10)}.json`)
      toast('Todos os seus dados foram exportados em JSON (direito de portabilidade LGPD).', 'success')
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setExporting(false)
    }
  }

  async function deleteAccount() {
    setDeleting(true)
    try {
      await apiFetch('/api/lgpd/delete', {
        method: 'POST',
        body: JSON.stringify({ password: deletePassword, confirmText: deleteConfirmText }),
      })
      toast('Sua conta e todos os seus dados pessoais foram excluídos permanentemente.', 'info')
      router.replace('/')
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Perfil e configurações</h1>
          <p className="text-sm text-nx-muted mt-1">Gerencie seus dados do atleta, preferências, metodologia e privacidade (LGPD).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/onboarding"><Button variant="secondary"><UserCog className="w-4 h-4" /> Editar perfil completo</Button></Link>
          <Button variant="outline" onClick={logout}><LogOut className="w-4 h-4" /> Sair</Button>
        </div>
      </div>

      {/* Cartão da conta */}
      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <div className="w-14 h-14 shrink-0 rounded-2xl bg-[#d4ff3f]/15 border border-[#d4ff3f]/30 flex items-center justify-center font-display text-xl font-bold text-[#d4ff3f]">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-white break-anywhere">{user.name}</h2>
            <p className="text-xs text-nx-muted break-anywhere">{user.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <Badge tone={user.role === 'admin' ? 'accent' : 'neutral'}>{user.role === 'admin' ? 'Administrador' : 'Atleta'}</Badge>
              <span className="text-[11px] text-nx-dim">Conta criada em {formatDateBR(user.created_at?.slice(0, 10) || '')}</span>
            </div>
          </div>
        </div>
        {profile && (
          <div className="flex flex-wrap gap-3 text-xs font-mono-num">
            <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-nx-border"><span className="text-nx-dim font-sans block text-[10px]">Idade</span>{profile.age} anos</div>
            <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-nx-border"><span className="text-nx-dim font-sans block text-[10px]">Altura</span>{profile.heightCm} cm</div>
            <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-nx-border"><span className="text-nx-dim font-sans block text-[10px]">Peso</span>{profile.weightKg} kg</div>
            <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-nx-border"><span className="text-nx-dim font-sans block text-[10px]">% Gordura</span>{profile.bodyFatPct != null ? `${profile.bodyFatPct}%` : 'Não inf.'}</div>
          </div>
        )}
      </Card>

      {/* Permissões nativas (somente no app Android) */}
      <AppPermissions />

      {/* Atualizações do app (somente no app Android) */}
      <AppUpdaterCard />

      {/* Metodologia */}
      {currentGoal && (
        <Card className="p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-white flex items-center gap-2"><FlaskConical className="w-4 h-4 text-[#d4ff3f]" /> Metodologia das suas metas atuais</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-nx-border">
              <span className="text-nx-muted block mb-1">Taxa Metabólica Basal (TMB)</span>
              <strong className="text-white text-lg font-mono-num">{currentGoal.bmr_kcal} kcal</strong>
              <p className="text-nx-dim mt-1">Equação: {currentGoal.method_bmr}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-nx-border">
              <span className="text-nx-muted block mb-1">Gasto Diário Total (TDEE)</span>
              <strong className="text-white text-lg font-mono-num">{currentGoal.tdee_kcal} kcal</strong>
              <p className="text-nx-dim mt-1">Estimativa — não medição calorimétrica direta.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-nx-border">
              <span className="text-nx-muted block mb-1">Meta & Objetivo</span>
              <strong className="text-[#d4ff3f] text-lg font-mono-num">{formatNum(currentGoal.calories_kcal)} kcal</strong>
              <p className="text-nx-dim mt-1">{OBJECTIVES.find((o) => o.value === currentGoal.objective)?.label || currentGoal.objective} · desde {formatDateBR(currentGoal.effective_from)}</p>
            </div>
          </div>
          <p className="text-xs text-nx-muted leading-relaxed">{currentGoal.breakdown?.bmrExplanation}</p>
          {Array.isArray(currentGoal.breakdown?.explanations) && currentGoal.breakdown.explanations.length > 0 && (
            <ul className="text-xs text-nx-muted space-y-1.5 leading-relaxed">
              {currentGoal.breakdown.explanations.slice(0, 6).map((ex: string, i: number) => (
                <li key={i} className="flex gap-2"><span className="text-[#d4ff3f]">•</span><span>{ex}</span></li>
              ))}
            </ul>
          )}
          {Array.isArray(currentGoal.breakdown?.evidenceReferences) && currentGoal.breakdown.evidenceReferences.length > 0 ? (
            <details className="text-xs text-nx-muted">
              <summary className="cursor-pointer text-[#d4ff3f] font-medium">Estudos e diretrizes usados no cálculo ({currentGoal.breakdown.evidenceReferences.length})</summary>
              <ul className="mt-2 space-y-1.5 leading-relaxed">
                {currentGoal.breakdown.evidenceReferences.map((ref: string, i: number) => (
                  <li key={i} className="flex gap-2"><span className="text-nx-dim font-mono-num">{i + 1}.</span><span>{ref}</span></li>
                ))}
              </ul>
            </details>
          ) : (
            <p className="text-[11px] text-nx-dim">Metodologia alinhada às diretrizes ISSN (2017/2018), ACSM/AND/DC (2016), IOC REDs (2023) e WHO (2023). Salve o perfil novamente para gerar as referências detalhadas.</p>
          )}
        </Card>
      )}

      {/* Preferências gerais */}
      <Card className="p-5">
        <h3 className="font-display text-base font-semibold text-white flex items-center gap-2 mb-4"><Globe className="w-4 h-4 text-nx-muted" /> Unidades, localização e orçamento</h3>
        <form onSubmit={saveSettings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div><label className="nx-label">País</label><Input value={settings.country} onChange={(e) => setSettings({ ...settings, country: e.target.value })} /></div>
            <div>
              <label className="nx-label">Sistema de unidades</label>
              <Select value={settings.unitSystem} onChange={(e) => setSettings({ ...settings, unitSystem: e.target.value })}>
                <option value="metric">Métrico (kg, cm)</option>
                <option value="imperial">Imperial (lb, in)</option>
              </Select>
            </div>
            <div><label className="nx-label">Meta de peso (kg)</label><Input type="number" step="0.1" value={settings.targetWeightKg} onChange={(e) => setSettings({ ...settings, targetWeightKg: e.target.value })} /></div>
            <div>
              <label className="nx-label">Clima predominante</label>
              <Select value={settings.climate} onChange={(e) => setSettings({ ...settings, climate: e.target.value })}>
                <option value="temperate">Temperado</option>
                <option value="hot">Quente</option>
                <option value="humid_hot">Quente e úmido</option>
              </Select>
            </div>
            <div>
              <label className="nx-label">Orçamento alimentar</label>
              <Select value={settings.budgetLevel} onChange={(e) => setSettings({ ...settings, budgetLevel: e.target.value })}>
                <option value="low">Econômico</option>
                <option value="medium">Moderado</option>
                <option value="high">Flexível</option>
              </Select>
            </div>
            <div>
              <label className="nx-label">Idioma da plataforma</label>
              <Select defaultValue={user.locale} onChange={async (e) => {
                await apiFetch('/api/profile', { method: 'PUT', body: JSON.stringify({ locale: e.target.value }) })
                toast(e.target.value === 'en' ? 'Language preference saved (interface structure ready for i18n).' : 'Preferência de idioma salva (Português Brasil).', 'info')
              }}>
                <option value="pt-BR">Português (Brasil)</option>
                <option value="en">English (estrutura i18n pronta)</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={saving}>Salvar configurações</Button>
          </div>
        </form>
      </Card>

      {/* LGPD */}
      <Card className="p-5 space-y-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#d4ff3f] shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-base font-semibold text-white">Privacidade e direitos do titular (LGPD)</h3>
            <p className="text-xs text-nx-muted mt-1">Você tem controle total sobre seus dados pessoais e de saúde.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-white/[0.02] border border-nx-border">
          <div>
            <div className="text-sm font-semibold text-white">Exportar todos os meus dados</div>
            <p className="text-xs text-nx-muted">Baixa um arquivo JSON completo com perfil, medidas, metas, diário, planos, treinos e água.</p>
          </div>
          <Button variant="secondary" loading={exporting} onClick={exportLgpd}><Download className="w-4 h-4" /> Baixar JSON</Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#f25555]/[0.04] border border-[#f25555]/20">
          <div>
            <div className="text-sm font-semibold text-[#f25555]">Excluir conta e todos os dados pessoais</div>
            <p className="text-xs text-nx-muted">Direito ao esquecimento (Art. 18, VI). A exclusão é permanente e remove diário, medidas, fotos e históricos.</p>
          </div>
          <Button variant="danger" onClick={() => setDeleteModal(true)}><Trash2 className="w-4 h-4" /> Excluir minha conta</Button>
        </div>

        <p className="text-[11px] text-nx-dim flex items-center gap-1">
          Dúvidas sobre o projeto e integrações gratuitas? <Link href="/admin" className="text-nx-muted hover:underline inline-flex items-center gap-1">Ver documentação operacional / Admin <ExternalLink className="w-3 h-3" /></Link>
        </p>
      </Card>

      <Modal open={deleteModal} onClose={() => setDeleteModal(false)} title="Excluir permanentemente minha conta" subtitle="Esta ação é irreversível.">
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-[#f25555]/10 border border-[#f25555]/25 text-xs text-[#ffb4b4]">
            Todos os seus registros de diário alimentar, medidas corporais, metas, receitas, planos, treinos, hidratação e fotos serão apagados do banco de dados.
          </div>
          <div>
            <label className="nx-label">Digite sua senha atual para confirmar</label>
            <Input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
          </div>
          <div>
            <label className="nx-label">Digite EXCLUIR em letras maiúsculas</label>
            <Input value={deleteConfirmText} onChange={(e) => setDeleteConfirmText(e.target.value)} placeholder="EXCLUIR" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteModal(false)}>Cancelar</Button>
            <Button variant="danger" loading={deleting} disabled={deleteConfirmText !== 'EXCLUIR' || !deletePassword} onClick={deleteAccount}>Excluir tudo agora</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
