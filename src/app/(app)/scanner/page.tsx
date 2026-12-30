'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Edit3,
  ExternalLink,
  ImagePlus,
  Info,
  KeyRound,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import { Badge, Button, Card, EmptyState, Input, Modal, NumberField, PrepBadge, ProgressBar, Select, TabBar, Textarea, useToast } from '@/components/ui'
import { FoodPickerModal } from '@/components/food-picker'
import { PortionQuantity } from '@/components/portion-quantity'
import { apiFetch, compressImageDataUrl, compressImageFile, formatNum, todayLocalStr } from '@/lib/client/api'
import { isNativeApp, openNativeAppSettings, pickNativePhotos, requestNativeCameraPermission, takeNativePhoto } from '@/lib/client/native'
import { MEAL_TYPES, type FoodItem } from '@/lib/nutrition/types'
import { scaleNutrients } from '@/lib/nutrition/engine'

type ScanComponent = {
  name: string
  estimatedGrams: number
  confidence: number
  prepState: string
  notes: string | null
  foodId: number | null
  matchedFood: FoodItem | null
  candidates: FoodItem[]
  nutrition: ReturnType<typeof scaleNutrients> | null
  sourceLabel: string | null
  requiresManualSelection: boolean
  portions?: { label: string; weight_g: number }[]
}

function ScannerInner() {
  const { toast } = useToast()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [tab, setTab] = useState<'photo' | 'barcode' | 'manual'>(() => (searchParams.get('tab') === 'barcode' ? 'barcode' : 'photo'))
  const [aiStatus, setAiStatus] = useState<any>(null)
  const [showAiHelp, setShowAiHelp] = useState(false)

  // Estado da câmera (real)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const [isNative, setIsNative] = useState(false)
  const [cameraPermDenied, setCameraPermDenied] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)
  const captureInputRef = useRef<HTMLInputElement | null>(null)

  // Imagens capturadas/selecionadas
  const [images, setImages] = useState<string[]>([])
  const [compressing, setCompressing] = useState(false)
  const [mealType, setMealType] = useState('lunch')
  const [entryDate, setEntryDate] = useState(todayLocalStr())
  const [notes, setNotes] = useState('')

  // Análise IA
  const [analyzing, setAnalyzing] = useState(false)
  const [scanResult, setScanResult] = useState<{
    dishSummary: string
    components: ScanComponent[]
    warnings: string[]
    provider: string
    model: string
    disclaimer: string
  } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [savedMealSuccess, setSavedMealSuccess] = useState(false)
  const [swapIndex, setSwapIndex] = useState<number | null>(null)
  const [selectedCandidates, setSelectedCandidates] = useState<Record<number, FoodItem[]>>({})

  // Código de barras
  const [barcode, setBarcode] = useState('')
  const [barcodeLoading, setBarcodeLoading] = useState(false)
  const [barcodeResult, setBarcodeResult] = useState<{ food: FoodItem | null; found: boolean; message?: string } | null>(null)
  const [barcodeGrams, setBarcodeGrams] = useState(100)
  const [barcodePortions, setBarcodePortions] = useState<{ label: string; weight_g: number }[]>([])
  const barcodeVideoRef = useRef<HTMLVideoElement | null>(null)
  const [barcodeScannerOn, setBarcodeScannerOn] = useState(false)
  const [supportsBarcodeDetector, setSupportsBarcodeDetector] = useState<boolean>(false)
  const barcodeLoopRef = useRef<number | null>(null)
  const [barcodeLogMeal, setBarcodeLogMeal] = useState('lunch')

  // Busca manual rápida
  const [manualOpen, setManualOpen] = useState(false)
  const [manualCart, setManualCart] = useState<{ food: FoodItem; grams: number }[]>([])
  const [manualMeal, setManualMeal] = useState('lunch')
  const [manualSaving, setManualSaving] = useState(false)

  useEffect(() => {
    apiFetch('/api/ai/status').then(setAiStatus).catch(() => {})
    setSupportsBarcodeDetector(typeof window !== 'undefined' && 'BarcodeDetector' in window)
    setIsNative(isNativeApp())
    return () => {
      stopCamera()
      stopBarcodeScanner()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraOn(false)
  }, [])

  async function startCamera() {
    if (cameraStarting || cameraOn) return
    setCameraError(null)
    setCameraPermDenied(false)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Câmera ao vivo indisponível neste dispositivo. Use "Câmera do sistema" ou "Galeria".')
      return
    }
    setCameraStarting(true)
    try {
      // 1280x720: preview fluido em tempo real e captura rápida (sem processar imagens de 12 MP)
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOn(true)
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        setCameraPermDenied(true)
        setCameraError(
          isNative
            ? 'A permissão de câmera não foi concedida. Toque em "Permitir câmera" para liberar a câmera ao vivo ou use a câmera do sistema.'
            : 'Permissão da câmera negada. Libere o acesso nas configurações do navegador ou use a câmera do celular.',
        )
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setCameraError('Nenhuma câmera foi encontrada neste dispositivo. Use o envio da galeria.')
      } else {
        setCameraError('Não foi possível abrir a câmera ao vivo agora. Use "Câmera do sistema" ou "Galeria".')
      }
      setCameraOn(false)
    } finally {
      setCameraStarting(false)
    }
  }

  // Conecta o stream ao elemento <video> assim que o preview entra na tela (sem atraso artificial)
  useEffect(() => {
    const video = videoRef.current
    const stream = streamRef.current
    if (!cameraOn || !video || !stream) return
    video.srcObject = stream
    video.play().catch(() => {})
  }, [cameraOn])

  // Abre a câmera ao vivo automaticamente ao entrar na aba Foto (experiência de scanner em tempo real)
  useEffect(() => {
    if (tab !== 'photo') return
    if (cameraOn || cameraStarting || scanResult || savedMealSuccess) return
    const t = setTimeout(() => {
      startCamera()
    }, 120)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, isNative, scanResult, savedMealSuccess])

  // ===== App Android (Capacitor): câmera e galeria nativas =====
  async function openNativeCamera() {
    setCameraError(null)
    setScanResult(null)
    setSavedMealSuccess(false)
    if (images.length >= 4) {
      toast('Máximo de 4 fotos por análise.', 'info')
      return
    }
    setCompressing(true)
    try {
      // Permissão de câmera: se ainda não concedida, o Android mostra o diálogo nativo do sistema
      const { Camera } = await import('@capacitor/camera')
      let perm = await Camera.checkPermissions()
      if (perm.camera !== 'granted') perm = await Camera.requestPermissions({ permissions: ['camera'] })
      if (perm.camera !== 'granted') {
        setCameraPermDenied(true)
        setCameraError('A permissão de câmera não foi concedida. Toque em "Permitir câmera" para tentar de novo ou abra os ajustes do aparelho e ative Câmera para o NUTRIX.')
        return
      }
      setCameraPermDenied(false)
      setCameraError(null)
      const dataUrl = await takeNativePhoto()
      if (!dataUrl) return
      const compressed = await compressImageDataUrl(dataUrl)
      setImages((prev) => [...prev, compressed].slice(0, 4))
      toast('Foto capturada! Você pode adicionar mais ângulos ou analisar agora.', 'success')
    } catch (err: any) {
      if (!/cancel/i.test(String(err?.message || err))) {
        toast('Não foi possível abrir a câmera. Verifique a permissão de câmera nas configurações do aparelho.', 'error')
      }
    } finally {
      setCompressing(false)
    }
  }

  async function openNativeGallery() {
    setCameraError(null)
    setScanResult(null)
    setSavedMealSuccess(false)
    const remaining = 4 - images.length
    if (remaining <= 0) {
      toast('Máximo de 4 fotos por análise.', 'info')
      return
    }
    setCompressing(true)
    try {
      const picked = await pickNativePhotos(remaining)
      if (!picked.length) return
      const compressed: string[] = []
      for (const d of picked.slice(0, remaining)) compressed.push(await compressImageDataUrl(d))
      setImages((prev) => [...prev, ...compressed].slice(0, 4))
      if (compressed.length) toast(`${compressed.length} imagem(ns) otimizada(s) e pronta(s) para análise.`, 'success')
    } catch (err: any) {
      if (!/cancel/i.test(String(err?.message || err))) toast('Não foi possível abrir a galeria do celular.', 'error')
    } finally {
      setCompressing(false)
    }
  }

  function captureFromVideo() {
    const video = videoRef.current
    if (!video || video.readyState < 2) {
      toast('A câmera ainda está carregando. Aguarde um instante e tente novamente.', 'info')
      return
    }
    if (images.length >= 4) {
      toast('Máximo de 4 fotos por análise.', 'info')
      return
    }
    // Captura instantânea do frame atual, já no tamanho certo (máx. 1280 px) — sem etapa lenta de redimensionamento
    const MAX_DIM = 1280
    let w = video.videoWidth || 1280
    let h = video.videoHeight || 720
    if (w > MAX_DIM || h > MAX_DIM) {
      const ratio = Math.min(MAX_DIM / w, MAX_DIM / h)
      w = Math.round(w * ratio)
      h = Math.round(h * ratio)
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, w, h)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8)
    setImages((prev) => [...prev, dataUrl].slice(0, 4))
    setScanResult(null)
    setSavedMealSuccess(false)
    toast('Foto capturada! Você pode adicionar mais ângulos ou analisar agora.', 'success')
  }

  async function handleFileSelection(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    if (images.length + files.length > 4) {
      toast(`Você já tem ${images.length} foto(s). Máximo total de 4 por análise.`, 'error')
      return
    }
    setCompressing(true)
    try {
      const compressed: string[] = []
      for (const file of files) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          toast(`Formato "${file.type || file.name}" não suportado. Use JPG, PNG ou WebP.`, 'error')
          continue
        }
        if (file.size > 20 * 1024 * 1024) {
          toast(`Arquivo ${file.name} excede 20 MB.`, 'error')
          continue
        }
        compressed.push(await compressImageFile(file))
      }
      setImages((prev) => [...prev, ...compressed].slice(0, 4))
      setScanResult(null)
      setSavedMealSuccess(false)
      if (compressed.length) toast(`${compressed.length} imagem(ns) otimizada(s) e pronta(s) para análise.`, 'success')
    } catch (err: any) {
      toast(err.message || 'Erro ao processar imagem.', 'error')
    } finally {
      setCompressing(false)
    }
  }

  async function analyzeMeal() {
    if (!images.length) {
      toast('Capture ou envie ao menos uma foto da refeição primeiro.', 'error')
      return
    }
    if (scanResult || analyzing) return
    setAnalyzing(true)
    stopCamera()
    try {
      const res = await apiFetch('/api/ai/scan', {
        method: 'POST',
        body: JSON.stringify({ images, notes, mealType, enrichLive: true }),
      })
      setScanResult(res)
      const candMap: Record<number, FoodItem[]> = {}
      res.components.forEach((c: ScanComponent, i: number) => {
        candMap[i] = c.candidates || []
      })
      setSelectedCandidates(candMap)
      toast('Componentes identificados! Confira os pesos e confirme antes de registrar.', 'success')
    } catch (err: any) {
      if (err.data?.aiStatus) setAiStatus(err.data.aiStatus)
      toast(err.message || 'Erro na análise por IA.', 'error')
    } finally {
      setAnalyzing(false)
    }
  }

  function updateCompGrams(idx: number, grams: number) {
    setScanResult((prev) => {
      if (!prev) return prev
      const comps = prev.components.map((c, i) => {
        if (i !== idx) return c
        const safeG = Math.max(0, Number(grams) || 0)
        return {
          ...c,
          estimatedGrams: safeG,
          nutrition: c.matchedFood ? scaleNutrients(c.matchedFood, safeG) : null,
        }
      })
      return { ...prev, components: comps }
    })
  }

  function replaceCompFood(idx: number, food: FoodItem, portions?: { label: string; weight_g: number }[]) {
    setScanResult((prev) => {
      if (!prev) return prev
      const comps = prev.components.map((c, i) => {
        if (i !== idx) return c
        return {
          ...c,
          matchedFood: food,
          foodId: food.id,
          nutrition: scaleNutrients(food, c.estimatedGrams || 100),
          sourceLabel: food.source_name || food.source_code,
          requiresManualSelection: false,
          prepState: food.prep_state || c.prepState,
          portions: portions || c.portions || [],
        }
      })
      return { ...prev, components: comps }
    })
  }

  const confirmedTotals = scanResult
    ? scanResult.components.reduce(
        (acc, c) => {
          if (!c.nutrition) return acc
          return {
            calories: acc.calories + (c.nutrition.calories || 0),
            protein: acc.protein + (c.nutrition.protein || 0),
            carbs: acc.carbs + (c.nutrition.carbs || 0),
            fat: acc.fat + (c.nutrition.fat || 0),
            fiber: acc.fiber + (c.nutrition.fiber || 0),
          }
        },
        { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
      )
    : null

  const unresolvedCount = scanResult?.components.filter((c) => !c.matchedFood || c.estimatedGrams <= 0).length ?? 0

  async function confirmToDiary() {
    if (!scanResult || unresolvedCount > 0) {
      toast('Resolva os alimentos sem correspondência na base antes de registrar.', 'error')
      return
    }
    setConfirming(true)
    try {
      let photoId: number | null = null
      if (images.length > 0) {
        try {
          const up = await apiFetch('/api/photos', { method: 'POST', body: JSON.stringify({ dataUrl: images[0] }) })
          photoId = up.id
        } catch {
          // Não bloqueia o registro nutricional se o upload da foto falhar
        }
      }
      const mealLabel = MEAL_TYPES.find((m) => m.value === mealType)?.label || 'Refeição'
      await apiFetch('/api/diary', {
        method: 'POST',
        body: JSON.stringify({
          entryDate,
          mealType,
          mealLabel,
          photoId,
          notes: notes ? `Scanner IA: ${notes}` : `Scanner IA — ${scanResult.dishSummary}`,
          items: scanResult.components.map((c) => ({
            foodId: c.matchedFood!.id,
            quantityG: c.estimatedGrams,
            confidence: c.confidence,
          })),
        }),
      })
      setSavedMealSuccess(true)
      toast('Refeição registrada no diário alimentar com sucesso!', 'success')
      stopCamera()
    } catch (err: any) {
      toast(err.message || 'Erro ao salvar refeição.', 'error')
    } finally {
      setConfirming(false)
    }
  }

  // ================= CÓDIGO DE BARRAS =================
  async function lookupBarcode(codeOverride?: string) {
    const code = (codeOverride || barcode).replace(/\D/g, '')
    if (code.length < 6) {
      toast('Digite um código de barras válido (mínimo 6 dígitos).', 'error')
      return
    }
    setBarcode(barcode)
    setBarcodeLoading(true)
    try {
      const res = await apiFetch(`/api/foods/barcode/${code}`)
      setBarcodeResult(res)
      setBarcodePortions(Array.isArray(res.portions) ? res.portions : [])
      if (res.food) setBarcodeGrams(res.food.unit_weight_g || res.food.serving_size_g || 100)
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setBarcodeLoading(false)
    }
  }

  async function stopBarcodeScanner() {
    if (barcodeLoopRef.current) cancelAnimationFrame(barcodeLoopRef.current)
    barcodeLoopRef.current = null
    const stream = barcodeVideoRef.current?.srcObject as MediaStream | null
    if (stream) stream.getTracks().forEach((t) => t.stop())
    setBarcodeScannerOn(false)
  }

  async function startBarcodeScanner() {
    if (!supportsBarcodeDetector) {
      toast('Este navegador não possui a API nativa BarcodeDetector. Digite os números do código de barras abaixo — a consulta é real e gratuita.', 'info')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      if (barcodeVideoRef.current) {
        barcodeVideoRef.current.srcObject = stream
        await barcodeVideoRef.current.play()
      }
      setBarcodeScannerOn(true)
      const detector = new (window as any).BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] })
      let lastCode = ''
      const loop = async () => {
        if (!barcodeVideoRef.current || barcodeVideoRef.current.readyState < 2) {
          barcodeLoopRef.current = requestAnimationFrame(loop)
          return
        }
        try {
          const codes = await detector.detect(barcodeVideoRef.current)
          if (codes.length > 0 && codes[0].rawValue !== lastCode) {
            lastCode = codes[0].rawValue
            setBarcode(lastCode)
            await stopBarcodeScanner()
            lookupBarcode(lastCode)
            return
          }
        } catch {
          // Erro pontual de decodificação de frame — continua no próximo frame
        }
        barcodeLoopRef.current = requestAnimationFrame(loop)
      }
      barcodeLoopRef.current = requestAnimationFrame(loop)
    } catch (err: any) {
      toast(err?.name === 'NotAllowedError' ? 'Permissão da câmera negada. Digite o código manualmente.' : 'Não foi possível abrir a câmera para leitura.', 'error')
    }
  }

  async function logBarcodeFood() {
    if (!barcodeResult?.food) return
    try {
      await apiFetch('/api/diary', {
        method: 'POST',
        body: JSON.stringify({ entryDate, mealType: barcodeLogMeal, items: [{ foodId: barcodeResult.food.id, quantityG: barcodeGrams }] }),
      })
      toast(`${barcodeResult.food.name} adicionado ao diário!`, 'success')
      setBarcodeResult(null)
      setBarcode('')
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  async function saveManualCart() {
    if (!manualCart.length) return
    setManualSaving(true)
    try {
      await apiFetch('/api/diary', {
        method: 'POST',
        body: JSON.stringify({ entryDate, mealType: manualMeal, items: manualCart.map((c) => ({ foodId: c.food.id, quantityG: c.grams })) }),
      })
      toast('Refeição manual registrada no diário!', 'success')
      setManualCart([])
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setManualSaving(false)
    }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Scanner de alimentos</h1>
        <p className="text-sm text-nx-muted mt-1">Reconhecimento visual por IA, leitor de código de barras e busca nutricional manual.</p>
      </div>

      {/* Status dos recursos de IA — quando ativos, nada sobre provedor/modelo é exibido */}
      {aiStatus && !aiStatus.configured && (
        <Card className="p-4 border border-[#f5b942]/25 bg-[#f5b942]/[0.04]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 w-2.5 h-2.5 rounded-full bg-[#f5b942]" />
              <div>
                <div className="text-sm font-semibold text-white">Reconhecimento por imagem indisponível no momento</div>
                <p className="text-xs text-nx-muted mt-0.5">Código de barras e busca manual continuam funcionando normalmente.</p>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setShowAiHelp(!showAiHelp)}>
              <KeyRound className="w-3.5 h-3.5 text-[#f5b942]" /> Como ativar
            </Button>
          </div>
          {showAiHelp && (
            <div className="mt-4 pt-4 border-t border-nx-border space-y-3 text-xs text-nx-muted">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {aiStatus.alternatives?.map((alt: any, i: number) => (
                  <div key={i} className="p-3 rounded-xl bg-white/[0.03] border border-nx-border">
                    <div className="font-semibold text-white mb-1">{alt.name}</div>
                    <p className="leading-relaxed">{alt.note}</p>
                    <a href={alt.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#d4ff3f] hover:underline mt-2 font-medium">
                      Abrir site oficial <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
              <pre className="whitespace-pre-wrap font-sans bg-[#080808] p-3 rounded-xl border border-nx-border text-nx-muted">{aiStatus.setupHint}</pre>
            </div>
          )}
        </Card>
      )}

      {/* Seletor de modo */}
      <TabBar
        ariaLabel="Modo do scanner"
        value={tab}
        onChange={(id) => { setTab(id as any); if (id !== 'barcode') stopBarcodeScanner(); if (id !== 'photo') stopCamera() }}
        tabs={[
          { id: 'photo', label: 'Foto / Câmera IA', shortLabel: 'Foto IA', icon: Camera },
          { id: 'barcode', label: 'Código de barras', shortLabel: 'Código', icon: Barcode },
          { id: 'manual', label: 'Busca manual', shortLabel: 'Manual', icon: Search },
        ]}
      />

      {/* TAB FOTO / CÂMERA */}
      {tab === 'photo' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          <div className="lg:col-span-2 space-y-4">
            <Card className="p-5 space-y-4">
              {/* Câmera ao vivo em tempo real (nativa no app com permissão do Android; getUserMedia no navegador) */}
              <div className="relative rounded-xl overflow-hidden bg-black border border-nx-border aspect-[4/3] flex items-center justify-center">
                {cameraOn ? (
                  <>
                    <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                    <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-white/20" />
                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-black/65 text-[#d6ff3f] font-semibold tracking-wide">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#d6ff3f] animate-pulse" /> AO VIVO
                    </span>
                  </>
                ) : (
                  <div className="text-center p-6">
                    <Camera className="w-10 h-10 text-[#d6ff3f] mx-auto mb-3" />
                    <p className="text-sm font-medium text-white">{cameraStarting ? 'Abrindo a câmera…' : 'Câmera em tempo real'}</p>
                    <p className="text-xs text-nx-muted mt-1">
                      {cameraStarting
                        ? 'Aguarde um instante.'
                        : 'Aponte para a refeição e toque em Capturar foto — a imagem é analisada na hora, sem abrir outro app.'}
                    </p>
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="p-3 rounded-xl bg-[#f25555]/[0.08] border border-[#f25555]/30 text-xs text-[#ffb4b4] leading-relaxed space-y-2.5">
                  <p>{cameraError}</p>
                  {isNative && cameraPermDenied && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          const r = await requestNativeCameraPermission()
                          if (r === 'granted') {
                            setCameraPermDenied(false)
                            setCameraError(null)
                            startCamera()
                          }
                        }}
                      >
                        <Camera className="w-3.5 h-3.5" /> Permitir câmera
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => openNativeAppSettings('app')}>
                        Abrir ajustes do app
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2">
                {!cameraOn ? (
                  <Button variant="primary" size="lg" onClick={startCamera} loading={cameraStarting}>
                    <Video className="w-4 h-4" /> Abrir câmera ao vivo
                  </Button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="primary" size="lg" onClick={captureFromVideo} disabled={images.length >= 4}>
                      <Camera className="w-4 h-4" /> Capturar foto
                    </Button>
                    <Button variant="secondary" size="lg" onClick={stopCamera}>
                      Fechar câmera
                    </Button>
                  </div>
                )}
                {isNative ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" onClick={openNativeCamera} loading={compressing} disabled={images.length >= 4}>
                      <Camera className="w-4 h-4" /> Câmera do sistema
                    </Button>
                    <Button variant="secondary" onClick={openNativeGallery} disabled={compressing || images.length >= 4}>
                      <ImagePlus className="w-4 h-4" /> Galeria
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="secondary" onClick={() => captureInputRef.current?.click()} disabled={compressing}>
                        <Camera className="w-4 h-4" /> Câmera do celular
                      </Button>
                      <Button variant="secondary" onClick={() => galleryInputRef.current?.click()} loading={compressing}>
                        <ImagePlus className="w-4 h-4" /> Galeria (múltiplas)
                      </Button>
                    </div>
                    <input ref={captureInputRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={handleFileSelection} className="hidden" />
                    <input ref={galleryInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handleFileSelection} className="hidden" />
                  </>
                )}
              </div>

              <div className="pt-3 border-t border-nx-border space-y-3">
                <div>
                  <label className="nx-label">Refeição e data de registro</label>
                  <div className="grid grid-cols-2 gap-2">
                    <Select value={mealType} onChange={(e) => setMealType(e.target.value)}>
                      {MEAL_TYPES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </Select>
                    <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className="nx-label">Observação para a IA (opcional — ajuda em ambiguidades)</label>
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex: prato fundo com arroz, feijão e frango; sem óleo extra; porção de restaurante..." />
                </div>
                <Button
                  variant="primary"
                  className="w-full"
                  size="lg"
                  loading={analyzing}
                  disabled={!images.length || Boolean(scanResult)}
                  onClick={analyzeMeal}
                >
                  <Sparkles className="w-4 h-4" /> {scanResult ? 'Refeição já analisada' : `Analisar ${images.length ? `(${images.length} foto${images.length > 1 ? 's' : ''})` : ''} com IA`}
                </Button>
                {analyzing && (
                  <p className="text-[11px] text-nx-muted text-center animate-pulse">Analisando a imagem e cruzando com o banco nutricional real...</p>
                )}
              </div>
            </Card>
          </div>

          <div className="lg:col-span-3 space-y-4">
            {/* Fotos selecionadas */}
            {images.length > 0 && (
              <Card className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-white uppercase tracking-wider">Fotos selecionadas ({images.length}/4)</span>
                  {!scanResult && (
                    <button onClick={() => setImages([])} className="text-xs text-nx-muted hover:text-white flex items-center gap-1"><RotateCcw className="w-3 h-3" /> Limpar</button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {images.map((src, i) => (
                    <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-nx-border group">
                      <img src={src} alt={`Foto ${i + 1}`} className="w-full h-full object-cover" />
                      {!scanResult && (
                        <button onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))} className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/70 text-white opacity-90 hover:bg-[#f25555] transition-colors">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Sucesso */}
            {savedMealSuccess && (
              <Card className="p-5 border-[#4ade80]/30 bg-[#4ade80]/[0.05]">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[#4ade80] shrink-0" />
                  <div className="flex-1">
                    <h3 className="font-display text-base font-semibold text-white">Refeição registrada com sucesso!</h3>
                    <p className="text-xs text-nx-muted mt-1">Os nutrientes calculados pelo banco foram adicionados ao seu diário alimentar e metas do dia.</p>
                    <div className="flex flex-wrap gap-2 mt-4">
                      <Link href={`/diario?date=${entryDate}`}><Button size="sm" variant="primary">Ver no diário</Button></Link>
                      <Button size="sm" variant="secondary" onClick={() => { setImages([]); setScanResult(null); setSavedMealSuccess(false) }}>Escanear outra refeição</Button>
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {/* Resultado da análise */}
            {scanResult && !savedMealSuccess && confirmedTotals && (
              <Card className="p-5 space-y-5 animate-slide-up">
                <div>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Badge tone="accent"><Sparkles className="w-3 h-3" /> Análise inteligente</Badge>
                    <span className="text-[11px] text-nx-dim">Estimativa por visão computacional</span>
                  </div>
                  <h3 className="font-display text-xl font-bold text-white mt-2">{scanResult.dishSummary}</h3>
                  <p className="text-xs text-nx-muted mt-1">{scanResult.disclaimer}</p>
                </div>

                <div className="space-y-2">
                  {scanResult.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-[#f5d38a] bg-[#f5b942]/[0.05] border border-[#f5b942]/20 rounded-lg p-2.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#f5b942]" /> {w}
                    </div>
                  ))}
                </div>

                {/* Componentes */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-nx-muted">Componentes identificados ({scanResult.components.length})</h4>
                  {scanResult.components.map((c, idx) => (
                    <div key={idx} className={`p-4 rounded-xl border ${c.matchedFood ? 'border-nx-border bg-white/[0.015]' : 'border-[#f5b942]/40 bg-[#f5b942]/[0.03]'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex-1 min-w-[180px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white">{c.name}</span>
                            <Badge tone={c.confidence >= 0.75 ? 'ok' : c.confidence >= 0.5 ? 'warn' : 'danger'}>
                              {Math.round(c.confidence * 100)}% confiança
                            </Badge>
                          </div>
                          {c.matchedFood ? (
                            <p className="text-xs text-nx-muted mt-1">
                              Base: <span className="text-white">{c.matchedFood.name}</span> · {c.sourceLabel} ({formatNum(c.matchedFood.calories_100g)} kcal/100g)
                            </p>
                          ) : (
                            <p className="text-xs text-[#f5b942] mt-1">Não associado com segurança à base nutricional. Troque manualmente abaixo — nenhum valor será inventado.</p>
                          )}
                          {c.notes && <p className="text-[11px] text-nx-dim mt-1 italic">{c.notes}</p>}
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => setSwapIndex(idx)}><Edit3 className="w-3.5 h-3.5" /> Trocar alimento</Button>
                      </div>

                      {/* Candidatos alternativos sugeridos */}
                      {(selectedCandidates[idx] || []).length > 0 && c.matchedFood && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          <span className="text-[10px] text-nx-dim mr-1">Candidatos:</span>
                          {selectedCandidates[idx].slice(0, 3).map((cand) => (
                            <button
                              key={cand.id}
                              onClick={() => replaceCompFood(idx, cand)}
                              className={`px-2 py-1 rounded-md text-[11px] border transition-colors ${cand.id === c.matchedFood?.id ? 'bg-[#d4ff3f]/15 border-[#d4ff3f]/40 text-[#d4ff3f]' : 'border-nx-border text-nx-muted hover:text-white'}`}
                            >
                              {cand.name.length > 28 ? cand.name.slice(0, 26) + '…' : cand.name}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 mt-3 pt-3 border-t border-white/[0.05]">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-xs text-nx-muted">Quantidade:</label>
                          <PortionQuantity compact food={c.matchedFood || { name: c.name }} portions={c.portions || []} grams={c.estimatedGrams} onGramsChange={(v) => updateCompGrams(idx, v)} />
                        </div>
                        {c.nutrition ? (
                          <div className="text-xs font-mono-num text-white">
                            <span className="text-[#d4ff3f] font-bold text-sm mr-2">{formatNum(c.nutrition.calories)} kcal</span>
                            P {formatNum(c.nutrition.protein, 1)} · C {formatNum(c.nutrition.carbs, 1)} · G {formatNum(c.nutrition.fat, 1)}g
                          </div>
                        ) : (
                          <span className="text-xs text-nx-dim">Nutrientes aguardando seleção</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Totais */}
                <div className="p-4 rounded-xl bg-[#d4ff3f]/[0.07] border border-[#d4ff3f]/25">
                  <div className="text-[10px] uppercase tracking-wider text-nx-muted mb-1">Total estimado da refeição (itens associados à base)</div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="font-mono-num text-3xl font-bold text-[#d4ff3f]">{formatNum(confirmedTotals.calories)} <span className="text-sm font-normal text-nx-muted">kcal</span></div>
                    <div className="text-xs font-mono-num text-white">P {formatNum(confirmedTotals.protein, 1)}g · C {formatNum(confirmedTotals.carbs, 1)}g · G {formatNum(confirmedTotals.fat, 1)}g · Fib {formatNum(confirmedTotals.fiber, 1)}g</div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" onClick={() => setScanResult(null)} disabled={analyzing}>Nova análise</Button>
                  <Button variant="primary" size="lg" loading={confirming} disabled={unresolvedCount > 0} onClick={confirmToDiary}>
                    <CheckCircle2 className="w-4 h-4" /> Confirmar e registrar no diário
                  </Button>
                </div>
              </Card>
            )}

            {/* Estado vazio antes de escanear */}
            {!scanResult && images.length === 0 && (
              <Card className="p-6">
                <div className="flex items-start gap-3 mb-5">
                  <Info className="w-5 h-5 text-[#60a5fa] shrink-0 mt-0.5" />
                  <div className="text-xs text-nx-muted leading-relaxed">
                    <p className="text-white font-semibold mb-1">Como funciona a precisão do scanner</p>
                    Uma fotografia 2D não mede peso com exatidão. Por isso o NUTRIX separa cada componente do prato, mostra o grau de confiança da identificação, busca os valores nutricionais em bases oficiais (TACO, USDA, Open Food Facts) e permite ajustar o peso antes de registrar.
                  </div>
                </div>
                <EmptyState
                  icon={ScanLine}
                  title="Nenhuma refeição escaneada ainda"
                  description="Fotografe pratos compostos como arroz, feijão, carne e salada: o modelo de visão identifica os componentes separadamente."
                />
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB CÓDIGO DE BARRAS */}
      {tab === 'barcode' && (
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="max-w-xl space-y-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">Consulta por código de barras (gratuita)</h3>
              <p className="text-xs text-nx-muted mt-1">Pesquisa primeiro no banco local e em seguida na API oficial Open Food Facts (milhões de produtos brasileiros e mundiais), sem nenhuma chave de API.</p>
            </div>

            <div className="flex gap-2">
              <Input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && lookupBarcode()}
                placeholder="Digite ou leia os números do código (ex: 7891000315507)"
                className="font-mono-num text-base"
              />
              <Button variant="primary" loading={barcodeLoading} onClick={() => lookupBarcode()}>Consultar</Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {supportsBarcodeDetector ? (
                !barcodeScannerOn ? (
                  <Button size="sm" variant="secondary" onClick={startBarcodeScanner}><Camera className="w-3.5 h-3.5" /> Ler com câmera ao vivo</Button>
                ) : (
                  <Button size="sm" variant="danger" onClick={stopBarcodeScanner}>Parar leitor óptico</Button>
                )
              ) : (
                <p className="text-xs text-nx-dim">{isNative ? 'Digite os números do código de barras abaixo para consultar o produto (a consulta é real e gratuita).' : 'Seu navegador não oferece decodificação óptica nativa (BarcodeDetector) — digite os dígitos ou use seu leitor externo USB.'}</p>
              )}
            </div>

            <video ref={barcodeVideoRef} autoPlay playsInline muted className={`w-full max-w-sm aspect-video rounded-xl border border-nx-border bg-black ${barcodeScannerOn ? 'block' : 'hidden'}`} />
          </div>

          {barcodeResult && !barcodeResult.found && (
            <div className="p-4 rounded-xl bg-[#f5b942]/[0.06] border border-[#f5b942]/25 text-xs text-[#f5dfab]">
              {barcodeResult.message}
              <div className="mt-3"><Link href="/alimentos"><Button size="sm" variant="secondary">Cadastrar pelo rótulo em Alimentos</Button></Link></div>
            </div>
          )}

          {barcodeResult?.food && (
            <div className="p-5 rounded-xl border border-[#d4ff3f]/25 bg-[#d4ff3f]/[0.04] max-w-xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  {barcodeResult.food.image_url && <img src={barcodeResult.food.image_url} alt={barcodeResult.food.name} className="w-20 h-20 object-contain rounded-lg bg-white/5 mb-3" referrerPolicy="no-referrer" />}
                  <h4 className="font-display text-lg font-semibold text-white">{barcodeResult.food.name}</h4>
                  <p className="text-xs text-nx-muted">{barcodeResult.food.brand || 'Sem marca informada'} · Fonte: {barcodeResult.food.source_code}</p>
                </div>
                <PrepBadge state={barcodeResult.food.prep_state} />
              </div>
              <div className="grid grid-cols-4 gap-2 text-center font-mono-num text-sm">
                <div className="p-2 rounded-lg bg-white/[0.04]"><span className="text-[#d4ff3f] font-bold">{formatNum(barcodeResult.food.calories_100g)}</span><span className="block text-[10px] text-nx-muted font-sans">kcal/100g</span></div>
                <div className="p-2 rounded-lg bg-white/[0.04]"><span className="text-white">{formatNum(barcodeResult.food.protein_100g, 1)}</span><span className="block text-[10px] text-nx-muted font-sans">Prot g</span></div>
                <div className="p-2 rounded-lg bg-white/[0.04]"><span className="text-white">{formatNum(barcodeResult.food.carbs_100g, 1)}</span><span className="block text-[10px] text-nx-muted font-sans">Carb g</span></div>
                <div className="p-2 rounded-lg bg-white/[0.04]"><span className="text-white">{formatNum(barcodeResult.food.fat_100g, 1)}</span><span className="block text-[10px] text-nx-muted font-sans">Gord g</span></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <PortionQuantity food={barcodeResult.food} portions={barcodePortions} grams={barcodeGrams} onGramsChange={setBarcodeGrams} label="Quantidade consumida (por gramas ou porções)" showChips={false} />
                </div>
                <div>
                  <label className="nx-label">Refeição</label>
                  <Select value={barcodeLogMeal} onChange={(e) => setBarcodeLogMeal(e.target.value)}>
                    {MEAL_TYPES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </Select>
                </div>
              </div>
              {(() => {
                const n = scaleNutrients(barcodeResult.food, barcodeGrams || 0)
                return (
                  <div className="p-3.5 rounded-xl bg-[#d4ff3f]/[0.06] border border-[#d4ff3f]/20 text-xs font-mono-num space-y-1">
                    <div className="flex justify-between text-white">
                      <span className="text-[#d4ff3f] font-semibold">{formatNum(n.calories)} kcal</span>
                      <span>P {formatNum(n.protein, 1)}g · C {formatNum(n.carbs, 1)}g · G {formatNum(n.fat, 1)}g</span>
                    </div>
                    <div className="text-[10px] text-nx-dim font-sans">Valores recalculados em tempo real para {formatNum(barcodeGrams, 0)} g</div>
                  </div>
                )
              })()}
              <Button variant="primary" className="w-full" onClick={logBarcodeFood}><Plus className="w-4 h-4" /> Registrar no diário</Button>
            </div>
          )}
        </Card>
      )}

      {/* TAB BUSCA MANUAL */}
      {tab === 'manual' && (
        <Card className="p-5 sm:p-6 space-y-5 max-w-2xl">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">Registro rápido por busca manual</h3>
            <p className="text-xs text-nx-muted mt-1">Alternativa direta quando não quiser usar câmera. Os nutrientes vêm da base de dados oficial.</p>
          </div>

          <Button variant="secondary" onClick={() => setManualOpen(true)}><Plus className="w-4 h-4" /> Pesquisar e adicionar alimento</Button>

          {manualCart.length > 0 && (
            <div className="space-y-2">
              {manualCart.map((it, idx) => {
                const n = scaleNutrients(it.food, it.grams)
                return (
                  <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-nx-border text-xs">
                    <div>
                      <div className="text-white font-medium">{it.food.name}</div>
                      <div className="text-nx-muted font-mono-num mt-0.5">{it.grams}g · {formatNum(n.calories)} kcal · P {formatNum(n.protein, 1)}g</div>
                    </div>
                    <button onClick={() => setManualCart((prev) => prev.filter((_, i) => i !== idx))} className="p-1.5 text-nx-dim hover:text-[#f25555]"><Trash2 className="w-4 h-4" /></button>
                  </div>
                )
              })}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <Select value={manualMeal} onChange={(e) => setManualMeal(e.target.value)}>
                  {MEAL_TYPES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </Select>
                <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
              </div>
              <Button variant="primary" className="w-full" loading={manualSaving} onClick={saveManualCart}>Salvar refeição no diário</Button>
            </div>
          )}
        </Card>
      )}

      {/* Modais compartilhados */}
      <FoodPickerModal
        open={swapIndex !== null}
        onClose={() => setSwapIndex(null)}
        onSelect={(sel) => {
          if (swapIndex !== null) {
            replaceCompFood(swapIndex, sel.food, sel.portions)
            updateCompGrams(swapIndex, sel.grams)
          }
        }}
        title="Selecionar alimento correto na base nutricional"
        actionLabel="Usar este alimento"
      />

      <FoodPickerModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSelect={(sel) => setManualCart((prev) => [...prev, { food: sel.food, grams: sel.grams }])}
        title="Adicionar alimento à refeição"
        actionLabel="Adicionar à lista"
      />
    </div>
  )
}

export default function ScannerPage() {
  return (
    <Suspense fallback={<div className="h-64 flex items-center justify-center"><ProgressBar value={50} max={100} className="w-32" /></div>}>
      <ScannerInner />
    </Suspense>
  )
}
