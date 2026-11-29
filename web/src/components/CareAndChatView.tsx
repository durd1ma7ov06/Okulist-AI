import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  createAiChat,
  getAiMessages,
  getDoctorAreaStats,
  getDoctorMe,
  getDoctorPatientDetail,
  grantConsent,
  listAiChats,
  listAvailableDoctors,
  listCareMessages,
  listCareRelationships,
  listCareThreads,
  listConsents,
  listDoctorPatients,
  requestDoctorCare,
  revokeCareRelationship,
  revokeConsent,
  sendAiMessage,
  sendCareMessage,
  upsertClinicalReview,
} from '../lib/api'
import type {
  AiConversation,
  AiMessage,
  CareMessage,
  CareRelationship,
  CareThread,
  DoctorPatientDetail,
  DoctorPatientListItem,
  DoctorSummary,
  LangCode,
  User,
} from '../types'

interface CareAndChatViewProps {
  lang: LangCode
  user: User | null
  profileId: string
  regionId?: string | null
  isOffline: boolean
  initialTab?: 'ai' | 'care' | 'doctor_panel'
  onBack: () => void
}

export function CareAndChatView({
  lang,
  user,
  profileId,
  regionId,
  isOffline,
  initialTab = 'ai',
  onBack,
}: CareAndChatViewProps) {
  const isRu = lang === 'ru'
  const isVerifiedDoctor = user?.role === 'doctor'
  const [tab, setTab] = useState<'ai' | 'care' | 'doctor_panel'>(
    initialTab === 'doctor_panel' && !isVerifiedDoctor ? 'ai' : initialTab,
  )

  // --- Faza 5: Grounded AI Chat state ---
  const [aiConv, setAiConv] = useState<AiConversation | null>(null)
  const [aiMsgs, setAiMsgs] = useState<AiMessage[]>([])
  const [aiInput, setAiInput] = useState('')
  const [aiSending, setAiSending] = useState(false)
  const [externalAiActive, setExternalAiActive] = useState(false)
  const [togglingConsent, setTogglingConsent] = useState(false)

  // --- Faza 6 & 8: Patient Care Relationships & Doctor Chat ---
  const [doctors, setDoctors] = useState<DoctorSummary[]>([])
  const [rels, setRels] = useState<CareRelationship[]>([])
  const [threads, setThreads] = useState<CareThread[]>([])
  const [activeThreadId, setActiveThreadId] = useState<string>('')
  const [careMsgs, setCareMsgs] = useState<CareMessage[]>([])
  const [careInput, setCareInput] = useState('')
  const [careSending, setCareSending] = useState(false)

  // --- Faza 7: Verified Doctor Portal state ---
  const [docMe, setDocMe] = useState<DoctorSummary | null>(null)
  const [areaStats, setAreaStats] = useState<Record<string, unknown> | null>(null)
  const [docPatients, setDocPatients] = useState<DoctorPatientListItem[]>([])
  const [selectedPatient, setSelectedPatient] = useState<DoctorPatientDetail | null>(null)
  const [reviewStatus, setReviewStatus] = useState<
    'reviewed' | 'retest_requested' | 'appointment_recommended' | 'closed'
  >('reviewed')
  const [reviewNote, setReviewNote] = useState('')
  const [reviewSaved, setReviewSaved] = useState(false)

  // Load Faza 5 AI Conversation & external_ai consent state
  useEffect(() => {
    if (isOffline || !profileId || profileId === 'local-profile') return
    listConsents(profileId)
      .then((cs) =>
        setExternalAiActive(cs.some((c) => c.consent_type === 'external_ai' && c.revoked_at === null)),
      )
      .catch(() => undefined)
    listAiChats(profileId)
      .then(async (list) => {
        const conv = list[0] ?? (await createAiChat(profileId))
        setAiConv(conv)
        setAiMsgs(await getAiMessages(conv.id))
      })
      .catch(() => undefined)
  }, [isOffline, profileId])

  const handleToggleExternalAi = async () => {
    if (isOffline || !profileId || togglingConsent) return
    setTogglingConsent(true)
    try {
      if (externalAiActive) {
        await revokeConsent(profileId, 'external_ai')
        setExternalAiActive(false)
      } else {
        await grantConsent(profileId, 'external_ai')
        setExternalAiActive(true)
      }
    } finally {
      setTogglingConsent(false)
    }
  }

  // Load Faza 6 & 8 Doctors, Relationships, Threads
  useEffect(() => {
    if (isOffline || !profileId || profileId === 'local-profile') return
    listAvailableDoctors(regionId || undefined).then(setDoctors).catch(() => undefined)
    listCareRelationships(profileId).then(setRels).catch(() => undefined)
    listCareThreads()
      .then((th) => {
        setThreads(th)
        if (th[0] && !activeThreadId) setActiveThreadId(th[0].id)
      })
      .catch(() => undefined)
  }, [activeThreadId, isOffline, profileId, regionId])

  // Load Faza 7 Doctor Portal when doctor
  useEffect(() => {
    if (isOffline || !isVerifiedDoctor) return
    getDoctorMe().then(setDocMe).catch(() => undefined)
    getDoctorAreaStats().then(setAreaStats).catch(() => undefined)
    listDoctorPatients().then(setDocPatients).catch(() => undefined)
  }, [isOffline, isVerifiedDoctor])

  useEffect(() => {
    if (!activeThreadId || isOffline) return
    listCareMessages(activeThreadId).then(setCareMsgs).catch(() => undefined)
  }, [activeThreadId, isOffline])

  const handleSendAi = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!aiConv || !aiInput.trim() || aiSending) return
    setAiSending(true)
    const prompt = aiInput.trim()
    setAiInput('')
    try {
      await sendAiMessage(aiConv.id, prompt)
      setAiMsgs(await getAiMessages(aiConv.id))
    } finally {
      setAiSending(false)
    }
  }

  const handleSelectDoctor = async (doctorId: string) => {
    if (isOffline) return
    await requestDoctorCare(profileId, doctorId)
    setRels(await listCareRelationships(profileId))
    const th = await listCareThreads()
    setThreads(th)
    const matched = th.find((t) => t.doctor_id === doctorId)
    if (matched) setActiveThreadId(matched.id)
  }

  const handleRevokeRel = async (relId: string) => {
    await revokeCareRelationship(relId)
    setRels(await listCareRelationships(profileId))
    setThreads(await listCareThreads())
  }

  const handleSendCare = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeThreadId || !careInput.trim() || careSending) return
    setCareSending(true)
    const msg = careInput.trim()
    setCareInput('')
    try {
      await sendCareMessage(activeThreadId, msg, false)
      setCareMsgs(await listCareMessages(activeThreadId))
    } finally {
      setCareSending(false)
    }
  }

  const handleOpenPatientChart = async (pid: string) => {
    const detail = await getDoctorPatientDetail(pid)
    setSelectedPatient(detail)
    setReviewSaved(false)
  }

  const handleSaveClinicalReview = async (e: React.FormEvent) => {
    e.preventDefault()
    const latestSessId = selectedPatient?.sessions[0]?.id
    if (!latestSessId || !reviewNote.trim()) return
    await upsertClinicalReview(latestSessId, {
      review_status: reviewStatus,
      clinical_note: reviewNote.trim(),
      approved_for_patient: true,
    })
    setReviewSaved(true)
    setDocPatients(await listDoctorPatients())
    setSelectedPatient(await getDoctorPatientDetail(selectedPatient.profile.id))
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Tabs — AI yordamchi vs Shifokorim (clearly separated roles) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass-panel inline-flex w-full rounded-full p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors sm:flex-initial ${
              tab === 'ai' ? 'bg-[var(--primary)] text-white shadow-xs' : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isRu ? 'ИИ-помощник' : 'AI yordamchi'}
          </button>
          <button
            type="button"
            onClick={() => setTab('care')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors sm:flex-initial ${
              tab === 'care' ? 'bg-[var(--primary)] text-white shadow-xs' : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Stethoscope className="h-3.5 w-3.5" />
            {isRu ? 'Мой врач' : 'Shifokorim'}
          </button>
          {isVerifiedDoctor && (
            <button
              type="button"
              onClick={() => setTab('doctor_panel')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                tab === 'doctor_panel' ? 'bg-[var(--primary)] text-white shadow-xs' : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              {isRu ? 'Панель врача' : 'Okulist Paneli'}
            </button>
          )}
        </div>
        <button type="button" onClick={onBack} className="glass-panel hidden rounded-full px-4 py-2 text-xs font-bold sm:inline-flex">
          {isRu ? 'Назад' : 'Orqaga'}
        </button>
      </div>

      {/* TAB 1: GROUNDED PATIENT AI CHAT (Faza 5) */}
      {tab === 'ai' && (
        <div className="glass-panel flex flex-col gap-4 rounded-[28px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--primary)]/10 p-3.5 text-xs">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
              <div>
                <p className="font-bold">
                  {externalAiActive
                    ? isRu
                      ? 'Google Gemini 2.5 Flash (Анонимно без ФИО/телефона)'
                      : 'Google Gemini 2.5 Flash (Anonim: ism va telefonsiz)'
                    : isRu
                      ? 'Локальный интерпретатор правил'
                      : 'Lokal qoidaviy talqin (Tashqi AI o‘chiq)'}
                </p>
                <p className="mt-0.5 text-[var(--muted)]">
                  {isRu
                    ? 'ИИ объясняет только ваши завершённые скрининги, не ставит диагноз и не назначает капли/лекарства.'
                    : "AI faqat yakunlangan natijalaringizni oddiy tilda tushuntiradi. Tashxis qo'ymaydi, dori yoki tomchi buyurmaydi."}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={togglingConsent || isOffline}
              onClick={handleToggleExternalAi}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                externalAiActive
                  ? 'bg-emerald-500/20 text-emerald-500'
                  : 'glass-cta'
              }`}
            >
              {togglingConsent
                ? '...'
                : externalAiActive
                  ? isRu
                    ? 'Gemini AI: ВКЛ ✓'
                    : 'Gemini AI: Yoqilgan ✓'
                  : isRu
                    ? 'Включить Gemini AI'
                    : 'Gemini AI ni yoqish'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              isRu ? 'Как прошли мои тесты?' : 'Oxirgi skrining natijam qanday chiqdi?',
              isRu ? 'Что делать дальше?' : 'Keyingi xavfsiz qadamim nima?',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setAiInput(q)}
                className="glass-sub rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--primary)]"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex max-h-[390px] min-h-[240px] flex-col gap-3 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-4">
            {aiMsgs.length === 0 ? (
              <p className="my-auto text-center text-xs text-[var(--muted)]">
                {isRu ? 'Задайте вопрос о своих результатах...' : "Natijalaringiz haqida savol bering..."}
              </p>
            ) : (
              aiMsgs.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-start gap-2.5 ${
                    m.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {m.role === 'assistant' && (
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--mint-soft)] text-[var(--primary)]">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed shadow-xs ${
                      m.role === 'user'
                        ? 'bg-[var(--primary)] text-white'
                        : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                    }`}
                  >
                    <p className="whitespace-pre-line">{m.body}</p>
                    {m.role === 'assistant' && (
                      <div className="mt-1.5 flex flex-wrap gap-2 text-[10px] text-[var(--muted)]">
                        <span>{m.model_version}</span>
                        {m.source_session_ids.length > 0 && (
                          <span>Manba: {m.source_session_ids.map((s) => s.slice(0, 8)).join(', ')}</span>
                        )}
                        {m.safety_status !== 'safe' && (
                          <span className="font-bold text-[var(--warn)]">[{m.safety_status}]</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendAi} className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1.5 pl-4">
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder={isRu ? 'Напишите сообщение...' : 'Xabar yozing...'}
              className="flex-1 bg-transparent py-1.5 text-sm outline-none"
            />
            <button
              type="submit"
              disabled={aiSending || !aiInput.trim()}
              aria-label="Send"
              className="glass-cta flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-45"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: CHOOSE DOCTOR & 2-WAY PATIENT <-> DOCTOR CHAT (Faza 6 & 8) */}
      {tab === 'care' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="glass-panel flex flex-col gap-3 rounded-[26px] p-5">
            <h3 className="text-sm font-bold">
              {isRu ? 'Подтверждённые офтальмологи' : 'Tasdiqlangan okulistlar'}
            </h3>
            {doctors.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                {isRu ? 'Пока нет подтверждённых врачей в базе.' : "Hozircha tasdiqlangan shifokorlar qo'shilmagan."}
              </p>
            ) : (
              doctors.map((d) => {
                const activeRel = rels.find((r) => r.doctor_id === d.id && r.status === 'active')
                return (
                  <div key={d.id} className="glass-sub rounded-2xl p-3 text-xs">
                    <p className="font-bold">{d.full_name}</p>
                    <p className="text-[var(--muted)]">{d.specialty}</p>
                    {d.areas.length > 0 && (
                      <p className="mt-1 text-[11px] text-[var(--primary)]">{d.areas.join(' | ')}</p>
                    )}
                    <div className="mt-2 flex gap-2">
                      {activeRel ? (
                        <button
                          type="button"
                          onClick={() => handleRevokeRel(activeRel.id)}
                          className="rounded-lg bg-[var(--bad)]/15 px-3 py-1.5 font-bold text-[var(--bad)]"
                        >
                          {isRu ? 'Отозвать доступ' : 'Ruxsatni qaytarish'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectDoctor(d.id)}
                          className="glass-cta rounded-lg px-3 py-1.5 font-bold"
                        >
                          {isRu ? 'Отправить результаты и начать чат' : 'Natijani ulash va yozishish'}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="glass-panel flex flex-col gap-3 rounded-[26px] p-5">
            <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 p-2.5 text-[11px] font-medium text-amber-500">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {isRu
                ? 'Чат не предназначен для экстренной помощи — при острой боли/потере зрения звоните 103.'
                : "Ushbu chat shoshilinch yordam kanali emas — o'tkir og'riq yoki ko'rish yo'qolishida 103 ga murojaat qiling."}
            </div>

            {threads.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {threads.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setActiveThreadId(th.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      activeThreadId === th.id ? 'bg-[var(--primary)] text-white' : 'glass-sub'
                    }`}
                  >
                    {th.doctor_name}
                  </button>
                ))}
              </div>
            )}

            <div className="glass-sub flex max-h-[340px] min-h-[200px] flex-col gap-2 overflow-y-auto rounded-2xl p-3.5">
              {!activeThreadId ? (
                <p className="my-auto text-center text-xs text-[var(--muted)]">
                  {isRu ? 'Выберите врача слева для начала переписки' : "Yozishish uchun chapdan tasdiqlangan shifokorni tanlang"}
                </p>
              ) : careMsgs.length === 0 ? (
                <p className="my-auto text-center text-xs text-[var(--muted)]">Xabarlar yo‘q.</p>
              ) : (
                careMsgs.map((cm) => (
                  <div
                    key={cm.id}
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs ${
                      cm.sender_role === 'patient'
                        ? 'ml-auto bg-[var(--primary)] text-white'
                        : 'mr-auto bg-white/85 text-slate-900 dark:bg-slate-800/85 dark:text-slate-100'
                    }`}
                  >
                    <p>{cm.body}</p>
                    <span className="mt-1 block text-[10px] opacity-65">
                      {cm.sender_role} · {new Date(cm.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>

            {activeThreadId && (
              <form onSubmit={handleSendCare} className="flex gap-2">
                <input
                  type="text"
                  value={careInput}
                  onChange={(e) => setCareInput(e.target.value)}
                  placeholder={isRu ? 'Сообщение врачу...' : 'Shifokorga xabar yozing...'}
                  className="glass-sub flex-1 rounded-xl px-4 py-2.5 text-sm outline-none"
                />
                <button type="submit" disabled={careSending} className="glass-cta rounded-xl px-4">
                  <Send className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: VERIFIED DOCTOR PORTAL (Faza 7 & 8) */}
      {tab === 'doctor_panel' && isVerifiedDoctor && (
        <div className="flex flex-col gap-4">
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-[24px] p-5">
            <div>
              <h3 className="text-lg font-extrabold">{docMe?.full_name || 'Okulist'}</h3>
              <p className="text-xs text-[var(--muted)]">
                Hududlar: {docMe?.areas.join(', ') || 'Biriktirilmagan'}
              </p>
            </div>
            <div className="glass-sub rounded-2xl px-4 py-2 text-xs">
              {areaStats?.privacy_locked
                ? `Hudud statistikasi (<10 yashirilgan): ${String(areaStats.total_screenings ?? 0)} ta`
                : `Hudud jami: ${String(areaStats?.total_screenings ?? 0)} (Yashil: ${String(areaStats?.green ?? 0)}, Qizil: ${String(areaStats?.red ?? 0)})`}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[0.85fr_1.15fr]">
            <div className="glass-panel flex flex-col gap-2.5 rounded-[26px] p-5">
              <h4 className="flex items-center gap-1.5 text-sm font-bold">
                <UserCheck className="h-4 w-4 text-[var(--primary)]" />
                Ruxsatli bemorlar ({docPatients.length})
              </h4>
              {docPatients.map((pt) => (
                <button
                  key={pt.profile_id}
                  type="button"
                  onClick={() => handleOpenPatientChart(pt.profile_id)}
                  className="glass-sub flex items-center justify-between rounded-xl p-3 text-left text-xs"
                >
                  <div>
                    <p className="font-bold">{pt.display_name}</p>
                    <p className="text-[11px] text-[var(--muted)]">{pt.location_label || '-'}</p>
                  </div>
                  <span className="rounded-full bg-[var(--primary)]/15 px-2.5 py-0.5 font-bold uppercase text-[var(--primary)]">
                    {pt.latest_overall || '-'}
                  </span>
                </button>
              ))}
            </div>

            <div className="glass-panel flex flex-col gap-3 rounded-[26px] p-5">
              {!selectedPatient ? (
                <p className="my-auto text-center text-xs text-[var(--muted)]">
                  Kartani ko‘rish uchun bemorni tanlang.
                </p>
              ) : (
                <>
                  <h4 className="text-base font-extrabold">{selectedPatient.profile.display_name}</h4>
                  <div className="glass-sub rounded-2xl p-3 text-xs whitespace-pre-line">
                    <span className="mb-1 flex items-center gap-1 font-bold text-[var(--primary)]">
                      <Sparkles className="h-3.5 w-3.5" />
                      AI Dalilli Qoralama:
                    </span>
                    {selectedPatient.ai_draft_summary}
                  </div>
                  <form onSubmit={handleSaveClinicalReview} className="space-y-2.5">
                    <select
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value as typeof reviewStatus)}
                      className="glass-sub w-full rounded-xl px-3 py-2 text-xs font-bold outline-none"
                    >
                      <option value="reviewed">Ko‘rib chiqildi (reviewed)</option>
                      <option value="retest_requested">Qayta test so‘raldi</option>
                      <option value="appointment_recommended">Uchrashuv tavsiya qilindi</option>
                      <option value="closed">Murojaat yopildi</option>
                    </select>
                    <textarea
                      rows={3}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="Shifokor klinik izohi va tavsiyasi..."
                      className="glass-sub w-full rounded-xl p-3 text-xs outline-none"
                    />
                    {reviewSaved && (
                      <p className="flex items-center gap-1 text-xs font-bold text-emerald-500">
                        <CheckCircle2 className="h-4 w-4" />
                        Klinik qayd saqlandi ✓
                      </p>
                    )}
                    <button type="submit" className="glass-cta flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold">
                      <ClipboardCheck className="h-4 w-4" />
                      Shifokor fikrini tasdiqlash
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

