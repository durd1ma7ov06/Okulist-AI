import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  BarChart2,
  Building2,
  Eye,
  Home,
  MessageCircle,
  MessageSquare,
  Menu,
  Moon,
  PhoneCall,
  Settings,
  Sparkles,
  Stethoscope,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { CalibrationView } from './components/CalibrationView'
import { CareAndChatView } from './components/CareAndChatView'
import { ColorTestView } from './components/ColorTestView'
import { OrgDashboardView, PartnerPortalView } from './components/EcosystemViews'
import {
  AmslerTestView,
  AstigmatismTestView,
  NearVisionTestView,
} from './components/ExtraTestsView'
import { EyeExercisesView } from './components/EyeExercisesView'
import { HomeDashboardView } from './components/HomeDashboardView'
import { IntakeSurveyView, type IntakeSurveyResult } from './components/IntakeSurveyView'
import { ProfileView } from './components/ProfileView'
import { ResultsHistoryView } from './components/ResultsHistoryView'
import { ResultsView } from './components/ResultsView'
import { TestsHubView } from './components/TestsHubView'
import { VisionTestView } from './components/VisionTestView'
import { translations } from './i18n/translations'
import {
  authenticateTelegram,
  createSession,
  deleteMe,
  finishSession,
  getEyeExercises,
  getHistory,
  getMeOverview,
  runJudgeDemoSeed,
  saveExtraResult,
  saveVAResult,
  updateMe,
  updateProfile,
} from './lib/api'
import { evaluateLocally } from './lib/localEvaluator'
import { detectOptimalViewingProfile } from './lib/optotype'
import { initTelegramWebApp, triggerHaptic } from './lib/telegram'
import { playVoiceAnnouncement, stopVoiceAnnouncement } from './lib/tts'
import type {
  ExerciseSummary,
  EyeTestResultPayload,
  HistoryItem,
  LangCode,
  MeOverview,
  Profile,
  ScreeningSuite,
  SessionEvaluation,
  SessionKind,
  TestMode,
  User,
} from './types'

type Screen =
  | 'entry'
  | 'tests'
  | 'intake_survey'
  | 'emergency_alert'
  | 'cover_left'
  | 'test_od'
  | 'cover_right'
  | 'test_os'
  | 'test_color'
  | 'test_astig'
  | 'test_amsler'
  | 'test_near'
  | 'results'
  | 'history'
  | 'profile'
  | 'exercises'
  | 'ai_chat'
  | 'care_chat'
  | 'settings'
  | 'manual_calibration'
  | 'partner_portal'
  | 'org_dashboard'

const FLOW_PROGRESS: Partial<Record<Screen, number>> = {
  intake_survey: 15,
  cover_left: 30,
  test_od: 48,
  cover_right: 60,
  test_os: 75,
  test_color: 86,
  test_astig: 91,
  test_amsler: 95,
  test_near: 98,
  results: 100,
}

export function App() {
  const [lang, setLang] = useState<LangCode>('uz-latn')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [largeFont, setLargeFont] = useState(false)
  const [voiceTrainConsent, setVoiceTrainConsent] = useState(false)
  const [screen, setScreen] = useState<Screen>('entry')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const [testMode, setTestMode] = useState<TestMode>('letters')
  const [sessionKind, setSessionKind] = useState<SessionKind>('combined')
  const [suite, setSuite] = useState<ScreeningSuite>('quick')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const [initData, setInitData] = useState('')
  const [isOffline, setIsOffline] = useState(false)
  const [authReady, setAuthReady] = useState(false)

  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [meOverview, setMeOverview] = useState<MeOverview | null>(null)
  const [exerciseSummary, setExerciseSummary] = useState<ExerciseSummary | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [selectedProfileId, setSelectedProfileId] = useState<string>('')
  const [intakeData, setIntakeData] = useState<IntakeSurveyResult | null>(null)

  const [deviceKind, setDeviceKind] = useState<'mobile' | 'tablet' | 'desktop'>('desktop')
  const [pxPerMm, setPxPerMm] = useState<number>(3.78)
  const [distanceMm, setDistanceMm] = useState<number>(1000)
  const [manualCalibrated, setManualCalibrated] = useState(false)

  const [sessionId, setSessionId] = useState<string | null>(null)
  const [odResult, setOdResult] = useState<EyeTestResultPayload | null>(null)
  const [osResult, setOsResult] = useState<EyeTestResultPayload | null>(null)
  const [evaluation, setEvaluation] = useState<SessionEvaluation | null>(null)
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([])
  const [busy, setBusy] = useState(false)

  const t = translations[lang]

  useEffect(() => {
    if (!authReady || isOffline || !selectedProfileId) return
    getHistory(selectedProfileId).then(setHistoryItems).catch(() => setHistoryItems([]))
  }, [authReady, isOffline, selectedProfileId])

  const refreshUserOverview = useCallback(async (profId?: string) => {
    try {
      const ov = await getMeOverview()
      setMeOverview(ov)
      setCurrentUser(ov.user)
      setProfiles(ov.profiles)
      const targetProf = profId || ov.profiles[0]?.id
      if (targetProf) {
        const ex = await getEyeExercises(targetProf)
        setExerciseSummary(ex)
      }
    } catch {
      // ignore offline
    }
  }, [])

  useEffect(() => {
    const tg = initTelegramWebApp()
    setInitData(tg.initData)
    setTheme(tg.colorScheme)

    const autoView = detectOptimalViewingProfile()
    setDeviceKind(autoView.deviceKind)
    setPxPerMm(autoView.pxPerMm)
    setDistanceMm(autoView.distanceMm)

    const bootAuth = async () => {
      try {
        // Inside Telegram WebApp, always authenticate via signed initData.
        // Outside Telegram in regular browser, restore existing JWT session if still valid,
        // otherwise authenticate an isolated per-browser account via client_key.
        if (!tg.initData.trim()) {
          try {
            const ov = await getMeOverview()
            setCurrentUser(ov.user)
            setMeOverview(ov)
            setLang((ov.user.lang as LangCode) || 'uz-latn')
            setLargeFont(ov.user.large_font)
            setVoiceTrainConsent(ov.user.voice_train_consent)
            setProfiles(ov.profiles)
            const defId = ov.profiles[0]?.id ?? ''
            setSelectedProfileId(defId)
            if (defId) {
              setExerciseSummary(await getEyeExercises(defId).catch(() => null))
            }
            setIsOffline(false)
            return
          } catch {
            // Token missing or expired -> create/restore browser client_key account
          }
        }
        const res = await authenticateTelegram(tg.initData, 'uz-latn')
        setCurrentUser(res.user)
        setLang((res.user.lang as LangCode) || 'uz-latn')
        setLargeFont(res.user.large_font)
        setVoiceTrainConsent(res.user.voice_train_consent)
        setSelectedProfileId(res.default_profile_id)
        await refreshUserOverview(res.default_profile_id)
        setIsOffline(false)
      } catch {
        setIsOffline(true)
        const fallbackProfile: Profile = {
          id: 'local-profile',
          display_name: '',
          birth_year: null,
          uses_glasses: false,
          created_at: new Date().toISOString(),
        }
        setProfiles([fallbackProfile])
        setSelectedProfileId(fallbackProfile.id)
      } finally {
        setAuthReady(true)
      }
    }

    bootAuth()
  }, [refreshUserOverview])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.setAttribute('data-large-font', String(largeFont))
  }, [largeFont])

  // Voice announcements for prep screens (cover_left & cover_right)
  useEffect(() => {
    if (screen === 'cover_left' && voiceEnabled) {
      const key = deviceKind === 'desktop' ? 'prep_desktop' : 'prep_mobile'
      playVoiceAnnouncement(key, lang, t.coverLeftBody, false)
      return () => stopVoiceAnnouncement()
    }
    if (screen === 'cover_right' && voiceEnabled) {
      playVoiceAnnouncement('cover_right', lang, t.coverRightBody, false)
      return () => stopVoiceAnnouncement()
    }
    return undefined
  }, [deviceKind, lang, screen, t.coverLeftBody, t.coverRightBody, voiceEnabled])

  const handleLangChange = (next: LangCode) => {
    setLang(next)
    if (!isOffline) updateMe({ lang: next }).catch(() => undefined)
  }

  const handleLargeFontToggle = () => {
    const next = !largeFont
    setLargeFont(next)
    if (!isOffline) updateMe({ large_font: next }).catch(() => undefined)
  }

  const handleVoiceTrainToggle = () => {
    const next = !voiceTrainConsent
    setVoiceTrainConsent(next)
    if (!isOffline) updateMe({ voice_train_consent: next }).catch(() => undefined)
  }

  // After Ism Familiya + 5 questions -> auto-configure device & start test immediately (no card measurement!)
  const handleIntakeSubmit = async (data: IntakeSurveyResult) => {
    setIntakeData(data)
    triggerHaptic('light')

    if (data.urgentSymptoms) {
      triggerHaptic('warning')
      setScreen('emergency_alert')
      return
    }

    const autoView = detectOptimalViewingProfile()
    const usePxPerMm = manualCalibrated ? pxPerMm : autoView.pxPerMm
    const useDistanceMm = manualCalibrated ? distanceMm : autoView.distanceMm
    setDeviceKind(autoView.deviceKind)
    setPxPerMm(usePxPerMm)
    setDistanceMm(useDistanceMm)
    setOdResult(null)
    setOsResult(null)
    setEvaluation(null)
    setSaveError(null)

    if (!isOffline && selectedProfileId) {
      try {
        await updateMe({ consent_accepted: true })
        await updateProfile(selectedProfileId, {
          display_name: data.fullName,
          birth_year: data.birthYear ?? undefined,
          uses_glasses: data.usesGlasses,
        })
        const sess = await createSession({
          profile_id: selectedProfileId,
          org_id: activeOrgId,
          session_kind: sessionKind,
          calibration_method: manualCalibrated ? 'card_manual' : 'estimated',
          distance_mm: useDistanceMm,
          px_per_mm: usePxPerMm,
          input_mode: sessionKind === 'color' ? 'buttons' : 'voice',
        })
        setSessionId(sess.id)
        await saveExtraResult(sess.id, 'survey', {
          full_name: data.fullName,
          screen_hours: data.screenHours,
          dry_eyes: data.dryEyes,
          blurry_vision: data.blurryVision,
          family_history: data.familyHistory,
          uses_glasses: data.usesGlasses,
        })
      } catch (err) {
        setSessionId(null)
        setSaveError(
          err instanceof Error
            ? `Seansni serverga saqlashda xatolik: ${err.message}`
            : 'Seansni serverga saqlab bo‘lmadi.',
        )
      }
    } else {
      setSessionId(null)
    }

    if (sessionKind === 'color') {
      setScreen('test_color')
    } else {
      setScreen('cover_left')
    }
  }

  const finalizeAll = async (finalOs: EyeTestResultPayload | null = osResult) => {
    setBusy(true)
    const ageYears =
      intakeData?.birthYear != null
        ? new Date().getFullYear() - intakeData.birthYear
        : null

    if (sessionId && !isOffline) {
      try {
        const evalOut = await finishSession(sessionId, [])
        setEvaluation(evalOut)
        await refreshUserOverview(selectedProfileId)
        setBusy(false)
        setScreen('results')
        return
      } catch (err) {
        setSaveError(
          err instanceof Error
            ? `Natijani yakunlashda xatolik: ${err.message}`
            : 'Natijani saqlashda xatolik yuz berdi.',
        )
      }
    }
    setEvaluation(evaluateLocally(lang, odResult, finalOs, ageYears))
    setBusy(false)
    setScreen('results')
  }

  const handleODComplete = (res: EyeTestResultPayload) => {
    setOdResult(res)
    if (sessionId && !isOffline) {
      saveVAResult(sessionId, res).catch((err) => {
        setSaveError(err instanceof Error ? err.message : "O'ng ko'z natijasini saqlashda xatolik")
      })
    }
    setScreen('cover_right')
  }

  const handleOSComplete = async (res: EyeTestResultPayload) => {
    setOsResult(res)
    if (sessionId && !isOffline) {
      try {
        await saveVAResult(sessionId, res)
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Chap ko'z natijasini saqlashda xatolik")
      }
    }
    if (sessionKind === 'letters' || sessionKind === 'e_chart') {
      await finalizeAll(res)
    } else {
      setScreen('test_color')
    }
  }

  const handleColorComplete = async (res: {
    total: number
    errors: number
    controlPassed: boolean
    protanDeutanErrors: number
    tritanErrors: number
  }) => {
    if (sessionId && !isOffline) {
      try {
        await saveExtraResult(sessionId, 'color', res, {
          errors: res.errors,
          protanDeutanErrors: res.protanDeutanErrors,
          tritanErrors: res.tritanErrors,
        })
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Rang testi natijasini saqlashda xatolik')
      }
    }
    if (suite === 'full' || sessionKind === 'full') {
      setScreen('test_astig')
    } else {
      await finalizeAll()
    }
  }

  const handleJudgeDemo = async () => {
    if (isOffline) return
    setBusy(true)
    try {
      const demo = await runJudgeDemoSeed()
      setSessionId(demo.session_id)
      setEvaluation(demo.evaluation)
      setScreen('results')
    } finally {
      setBusy(false)
    }
  }

  const openHistory = async () => {
    if (!isOffline && selectedProfileId) {
      try {
        setHistoryItems(await getHistory(selectedProfileId))
      } catch {
        setHistoryItems([])
      }
    }
    setScreen('history')
  }

  const handleDeleteAllData = async () => {
    if (!window.confirm(t.deleteDataConfirm)) return
    if (!isOffline) {
      await deleteMe().catch(() => undefined)
      await authenticateTelegram(initData, lang)
        .then(async (res) => {
          setCurrentUser(res.user)
          setSelectedProfileId(res.default_profile_id)
          await refreshUserOverview(res.default_profile_id)
        })
        .catch(() => undefined)
    }
    setHistoryItems([])
    setEvaluation(null)
    setExerciseSummary(null)
    setIntakeData(null)
    window.alert(t.deleteDataDone)
    setScreen('entry')
  }

  const progress = FLOW_PROGRESS[screen]
  const activeDisplayName =
    intakeData?.fullName || profiles.find((p) => p.id === selectedProfileId)?.display_name || ''

  const startPatientTest = (kind: SessionKind) => {
    setActiveOrgId(null)
    setSessionKind(kind)
    setTestMode(kind === 'e_chart' ? 'e_chart' : 'letters')
    setSuite(kind === 'full' ? 'full' : 'quick')
    setScreen('intake_survey')
  }

  const navigateTo = (target: Screen) => {
    stopVoiceAnnouncement()
    setMobileMenuOpen(false)
    if (target === 'history') {
      openHistory()
      return
    }
    if (target === 'entry') {
      setActiveOrgId(null)
    }
    setScreen(target)
  }

  const patientNav = [
    { id: 'entry' as const, label: lang === 'ru' ? 'Главная' : 'Bosh sahifa', icon: Home },
    { id: 'tests' as const, label: lang === 'ru' ? 'Тесты' : 'Testlar', icon: Eye },
    { id: 'history' as const, label: lang === 'ru' ? 'Результаты' : 'Natijalar', icon: BarChart2 },
    { id: 'ai_chat' as const, label: lang === 'ru' ? 'Чат' : 'Chat', icon: MessageCircle },
    { id: 'profile' as const, label: lang === 'ru' ? 'Профиль' : 'Profil', icon: UserCheck },
  ]
  const showPatientNav = [
    'entry', 'tests', 'history', 'ai_chat', 'care_chat', 'profile', 'exercises',
  ].includes(screen)

  const navGroups = [
    {
      heading: lang === 'ru' ? 'Пациент' : 'Bemor',
      items: patientNav,
    },
    {
      heading: lang === 'ru' ? 'Дополнительно' : "Qo'shimcha",
      items: [
        { id: 'care_chat' as const, label: lang === 'ru' ? 'Мой врач' : 'Shifokorim', icon: MessageSquare },
        { id: 'exercises' as const, label: lang === 'ru' ? 'Отдых для глаз' : "Ko'zga dam", icon: Sparkles },
      ],
    },
    {
      heading: lang === 'ru' ? 'Экосистема' : 'Ekotizim',
      items: [
        { id: 'partner_portal' as const, label: lang === 'ru' ? 'Клиникам' : 'Hamkor portali', icon: Stethoscope },
        { id: 'org_dashboard' as const, label: lang === 'ru' ? 'Организациям' : 'Tashkilot / Operator', icon: Building2 },
        { id: 'settings' as const, label: t.settingsBtn, icon: Settings },
      ],
    },
  ]

  const renderSidebarInner = (isDrawer = false) => (
    <div className="flex h-full flex-col justify-between gap-4">
      <div>
        <div className="mb-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigateTo('entry')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="glass-cta flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl">
              <Eye className="h-5 w-5" />
            </div>
            <div>
              <span className="block font-[Manrope] text-lg font-extrabold tracking-tight leading-none">
                {t.appTitle}
              </span>
              <span className="text-[11px] font-medium text-[var(--muted)]">
                {lang === 'ru' ? 'Скрининг зрения' : "Ovozli ko'rish skriningi"}
              </span>
            </div>
          </button>
          {isDrawer && (
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileMenuOpen(false)}
              className="glass-sub flex h-9 w-9 items-center justify-center rounded-xl"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex flex-col gap-4" aria-label="Main navigation">
          {navGroups.map((group) => (
            <div key={group.heading} className="flex flex-col gap-1">
              <span className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-[var(--muted)]">
                {group.heading}
              </span>
              {group.items.map((item) => {
                const Icon = item.icon
                const active = screen === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`flex min-h-[42px] items-center gap-2.5 rounded-2xl px-3.5 py-2 text-left text-xs font-bold transition-all ${
                      active
                        ? 'glass-cta shadow-sm'
                        : 'text-[var(--text)]/80 hover:bg-white/40 dark:hover:bg-white/5'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-[var(--primary)]'}`} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.id === 'profile' && currentUser?.telegram_linked && (
                      <span className="h-2 w-2 rounded-full bg-emerald-400" title="Bot synced" />
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Sidebar Bottom Footer: Lang & Dark Mode */}
      <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-3">
        <div className="glass-sub flex rounded-xl p-0.5 text-xs font-semibold">
          {(
            [
              ['uz-latn', 'UZ'],
              ['uz-cyrl', 'ЎЗ'],
              ['ru', 'RU'],
            ] as const
          ).map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => handleLangChange(code)}
              className={`min-h-[32px] flex-1 rounded-lg transition-colors duration-150 ${
                lang === code
                  ? 'bg-[var(--primary)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          className="glass-sub flex min-h-[38px] items-center justify-between rounded-xl px-3 text-xs font-semibold"
        >
          <span>{theme === 'dark' ? (lang === 'ru' ? 'Тёмная тема' : 'Tungi rejim') : (lang === 'ru' ? 'Светлая тема' : 'Kunduzgi rejim')}</span>
          {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </div>
  )

  return (
    <div className={`mx-auto flex min-h-screen w-full max-w-[1440px] flex-col gap-4 px-3 py-3 sm:px-6 sm:py-5 lg:flex-row lg:gap-6 lg:px-8 lg:py-6 ${showPatientNav ? 'pb-[calc(88px+var(--safe-bottom))] lg:pb-6' : ''}`}>
      {/* Mobile / Tablet Compact Top Bar (< lg) */}
      <header className="glass-panel sticky top-[var(--safe-top)] z-30 flex items-center justify-between gap-2 rounded-[18px] px-3 py-2.5 lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
            className="glass-sub flex h-10 w-10 items-center justify-center rounded-xl"
          >
            <Menu className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => navigateTo('entry')}
            className="flex items-center gap-2 text-left"
          >
            <div className="glass-cta flex h-9 w-9 items-center justify-center rounded-xl">
              <Eye className="h-4 w-4" />
            </div>
            <span className="font-[Manrope] text-base font-extrabold tracking-tight">{t.appTitle}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => navigateTo('profile')}
            className="glass-sub flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold"
          >
            <UserCheck className="h-4 w-4 text-[var(--primary)]" />
            <span className="hidden max-w-[90px] truncate sm:inline">
              {activeDisplayName || (lang === 'ru' ? 'Профиль' : 'Profil')}
            </span>
          </button>
          <button
            type="button"
            aria-label={t.darkModeLabel}
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="glass-sub flex h-9 w-9 items-center justify-center rounded-xl"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Side Drawer (< lg) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="glass-panel relative z-10 h-full w-72 overflow-y-auto p-4 shadow-2xl">
            {renderSidebarInner(true)}
          </aside>
        </div>
      )}

      {/* Desktop Persistent Left Side Menu (lg+) */}
      <aside className="glass-panel hidden w-64 shrink-0 overflow-y-auto rounded-[28px] p-4 lg:sticky lg:top-6 lg:block lg:h-[calc(100vh-3rem)]">
        {renderSidebarInner(false)}
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">

      {/* Progress bar during screening */}
      {progress !== undefined && (
        <div className="glass-sub mb-4 h-2 w-full overflow-hidden rounded-full p-0.5">
          <div
            className="glass-cta h-full rounded-full transition-[width] duration-300 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {/* Explicit Save/Server Error Banner (Faza 0: never hide failures silently) */}
      {saveError && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-[var(--bad)]/40 bg-[var(--bad)]/12 px-4 py-3 text-xs font-semibold text-[var(--bad)]">
          <span>{saveError}</span>
          <button type="button" onClick={() => setSaveError(null)} className="underline">
            ✕
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.main
          key={screen}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="flex-1"
        >
          {screen === 'entry' && (
            <HomeDashboardView
              lang={lang}
              authReady={authReady}
              profile={profiles.find((p) => p.id === selectedProfileId) ?? null}
              activeDisplayName={activeDisplayName}
              historyItems={historyItems}
              onStartLetters={() => startPatientTest('letters')}
              onStartColor={() => startPatientTest('color')}
              onOpenExercises={() => navigateTo('exercises')}
              onOpenHistory={openHistory}
              onOpenAiChat={() => navigateTo('ai_chat')}
              onOpenDoctorChat={() => navigateTo('care_chat')}
              onOpenProfile={() => navigateTo('profile')}
            />
          )}

          {screen === 'tests' && (
            <TestsHubView
              lang={lang}
              authReady={authReady}
              isOffline={isOffline}
              busy={busy}
              onStartLetters={() => startPatientTest('letters')}
              onStartColor={() => startPatientTest('color')}
              onStartCombined={() => startPatientTest('combined')}
              onStartFullSuite={() => startPatientTest('full')}
              onOpenExercises={() => navigateTo('exercises')}
              onRunJudgeDemo={handleJudgeDemo}
            />
          )}

          {/* SCREEN 2: ISM-FAMILIYA + 5 KO'Z SAVOLI + JONLI MIKROFON SINOVI */}
          {screen === 'intake_survey' && (
            <IntakeSurveyView
              lang={lang}
              sessionKind={sessionKind}
              initialName={activeDisplayName}
              onSubmit={handleIntakeSubmit}
              onBack={() => setScreen('entry')}
            />
          )}

          {screen === 'emergency_alert' && (
            <div className="flex flex-col gap-4">
              <div className="glass-panel rounded-[28px] border-2 border-[var(--emergency)] bg-[var(--emergency)]/10 p-6 text-center">
                <AlertTriangle className="mx-auto mb-3 h-14 w-14 text-[var(--emergency)]" />
                <h2 className="text-2xl font-extrabold text-[var(--emergency)]">
                  {t.emergencyAlertTitle}
                </h2>
                <p className="mt-3 text-base font-medium">{t.emergencyAlertBody}</p>
              </div>
              <a
                href="tel:103"
                className="flex min-h-[58px] w-full items-center justify-center gap-2 rounded-[20px] bg-[var(--emergency)] px-6 font-bold text-white"
              >
                <PhoneCall className="h-5 w-5" />
                {t.emergencyCall103}
              </a>
              <button
                type="button"
                onClick={() => setScreen('entry')}
                className="glass-panel min-h-[54px] w-full rounded-[20px] px-6 font-semibold"
              >
                {t.back}
              </button>
            </div>
          )}

          {screen === 'cover_left' && (
            <div className="flex flex-col gap-4">
              <div className="glass-panel rounded-[28px] p-6 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--primary)]/14 text-[var(--primary)]">
                  <Eye className="h-8 w-8" />
                </div>
                <h2 className="text-2xl font-bold">{t.coverLeftTitle}</h2>
                <p className="mt-2.5 text-sm text-[var(--muted)]">
                  {deviceKind === 'desktop'
                    ? t.coverLeftBody
                    : lang === 'ru'
                      ? 'Держите телефон на расстоянии вытянутой руки на уровне глаз. Мягко прикройте левый глаз ладонью.'
                      : "Telefonni qo'lingiz to'liq cho'zilgan masofada ko'z darajasida tuting va chap ko'zingizni kaftingiz bilan muloyim yoping."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopVoiceAnnouncement()
                  setScreen('test_od')
                }}
                className="glass-cta min-h-[58px] w-full rounded-[20px] px-6 text-base font-bold"
              >
                {t.readyEyeBtn}
              </button>
            </div>
          )}

          {screen === 'test_od' && (
            <VisionTestView
              lang={lang}
              eye="OD"
              mode={testMode}
              pxPerMm={pxPerMm}
              distanceMm={distanceMm}
              sessionId={sessionId}
              voiceEnabled={voiceEnabled}
              onExit={() => navigateTo('tests')}
              onComplete={handleODComplete}
            />
          )}

          {screen === 'cover_right' && (
            <div className="flex flex-col gap-4">
              <div className="glass-panel rounded-[28px] p-6 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--primary)]/14 text-[var(--primary)]">
                  <Eye className="h-8 w-8" />
                </div>
                <h2 className="text-2xl font-bold">{t.coverRightTitle}</h2>
                <p className="mt-2.5 text-sm text-[var(--muted)]">{t.coverRightBody}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopVoiceAnnouncement()
                  setScreen('test_os')
                }}
                className="glass-cta min-h-[58px] w-full rounded-[20px] px-6 text-base font-bold"
              >
                {t.readyEyeBtn}
              </button>
            </div>
          )}

          {screen === 'test_os' && (
            <VisionTestView
              lang={lang}
              eye="OS"
              mode={testMode}
              pxPerMm={pxPerMm}
              distanceMm={distanceMm}
              sessionId={sessionId}
              voiceEnabled={voiceEnabled}
              onExit={() => navigateTo('tests')}
              onComplete={handleOSComplete}
            />
          )}

          {screen === 'test_color' &&
            (busy ? (
              <div className="flex min-h-[45vh] items-center justify-center text-base font-semibold">
                {t.loading}
              </div>
            ) : (
              <ColorTestView
                lang={lang}
                onExit={() => navigateTo('tests')}
                onComplete={handleColorComplete}
              />
            ))}

          {screen === 'test_astig' && (
            <AstigmatismTestView
              lang={lang}
              onComplete={async (res) => {
                if (sessionId && !isOffline) {
                  await saveExtraResult(sessionId, 'astig', res).catch(() => undefined)
                }
                setScreen('test_amsler')
              }}
            />
          )}

          {screen === 'test_amsler' && (
            <AmslerTestView
              lang={lang}
              onComplete={async (res) => {
                if (sessionId && !isOffline) {
                  await saveExtraResult(sessionId, 'amsler', res).catch(() => undefined)
                }
                setScreen('test_near')
              }}
            />
          )}

          {screen === 'test_near' && (
            <NearVisionTestView
              lang={lang}
              pxPerMm={pxPerMm}
              onComplete={async (res) => {
                if (sessionId && !isOffline) {
                  await saveExtraResult(sessionId, 'near', res, {}, 400).catch(() => undefined)
                }
                await finalizeAll()
              }}
            />
          )}

          {screen === 'results' && evaluation && (
            <ResultsView
              lang={lang}
              evaluation={evaluation}
              isOfflineFallback={isOffline || evaluation.session_id === 'local-offline'}
              onRetake={() => setScreen('intake_survey')}
              onOpenExercises={() => setScreen('exercises')}
              onHome={() => setScreen('entry')}
            />
          )}

          {screen === 'profile' && (
            <ProfileView
              lang={lang}
              user={currentUser}
              profile={profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null}
              overview={meOverview}
              isOffline={isOffline}
              onAuthSynced={async ({ user, default_profile_id }) => {
                setCurrentUser(user)
                setSelectedProfileId(default_profile_id)
                setLang((user.lang as LangCode) || lang)
                setLargeFont(user.large_font)
                await refreshUserOverview(default_profile_id)
              }}
              onRefreshOverview={() => refreshUserOverview(selectedProfileId)}
              onOpenHistory={openHistory}
              onOpenExercises={() => setScreen('exercises')}
              onBack={() => setScreen('entry')}
            />
          )}

          {screen === 'exercises' && (
            <EyeExercisesView
              lang={lang}
              profileId={selectedProfileId}
              isOffline={isOffline}
              summary={exerciseSummary}
              onSummaryUpdated={(next) => {
                setExerciseSummary(next)
                refreshUserOverview(selectedProfileId).catch(() => undefined)
              }}
              onBack={() => setScreen('entry')}
            />
          )}

          {screen === 'partner_portal' && (
            <PartnerPortalView lang={lang} onBack={() => setScreen('entry')} />
          )}

          {screen === 'org_dashboard' && (
            <OrgDashboardView
              lang={lang}
              onStartOperatorTest={(orgId) => {
                setActiveOrgId(orgId)
                setScreen('intake_survey')
              }}
              onBack={() => setScreen('entry')}
            />
          )}

          {screen === 'manual_calibration' && (
            <CalibrationView
              lang={lang}
              initialPxPerMm={pxPerMm}
              voiceEnabled={voiceEnabled}
              onToggleVoice={setVoiceEnabled}
              onConfirm={(nextPx, nextDist) => {
                setPxPerMm(nextPx)
                setDistanceMm(nextDist)
                setManualCalibrated(true)
                setScreen('settings')
              }}
              onBack={() => setScreen('settings')}
            />
          )}

          {(screen === 'ai_chat' || screen === 'care_chat') && (
            <CareAndChatView
              lang={lang}
              user={currentUser}
              profileId={selectedProfileId}
              regionId={profiles.find((p) => p.id === selectedProfileId)?.region_id}
              isOffline={isOffline}
              initialTab={
                screen === 'ai_chat'
                  ? 'ai'
                  : currentUser?.role === 'doctor'
                    ? 'doctor_panel'
                    : 'care'
              }
              onBack={() => setScreen('entry')}
            />
          )}

          {screen === 'history' && (
            <ResultsHistoryView
              lang={lang}
              items={historyItems}
              profileName={activeDisplayName}
              onOpenChat={() => navigateTo('ai_chat')}
              onStartTest={() => startPatientTest('letters')}
            />
          )}

          {screen === 'settings' && (
            <div className="flex flex-col gap-4">
              <div className="glass-panel rounded-[26px] p-5">
                <h2 className="mb-4 text-xl font-bold">{t.settingsTitle}</h2>
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={handleLargeFontToggle}
                    className="glass-sub flex min-h-[54px] items-center justify-between rounded-2xl px-4 text-sm font-semibold"
                  >
                    <span>{t.largeFontLabel}</span>
                    <span>{largeFont ? t.yes : t.no}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    className="glass-sub flex min-h-[54px] items-center justify-between rounded-2xl px-4 text-sm font-semibold"
                  >
                    <span>{t.darkModeLabel}</span>
                    <span>{theme === 'dark' ? t.yes : t.no}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleVoiceTrainToggle}
                    className="glass-sub flex min-h-[54px] items-center justify-between rounded-2xl px-4 text-left text-sm font-semibold"
                  >
                    <span>
                      {lang === 'ru'
                        ? 'Разрешить улучшение голосовой модели (M4)'
                        : 'Ovoz modelini yaxshilash uchun rozilik (M4)'}
                    </span>
                    <span>{voiceTrainConsent ? t.yes : t.no}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScreen('manual_calibration')}
                    className="glass-sub flex min-h-[54px] items-center justify-between rounded-2xl px-4 text-left text-sm font-semibold"
                  >
                    <span>
                      {lang === 'ru'
                        ? 'Ручная калибровка экрана (опционально)'
                        : "Ekran o'lchamini qo'lda sozlash (ixtiyoriy)"}
                    </span>
                    <span className="tabular-nums text-xs text-[var(--muted)]">
                      {pxPerMm.toFixed(1)} px/mm
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDeleteAllData}
                    className="mt-2 flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[var(--bad)]/40 bg-[var(--bad)]/10 px-4 text-sm font-bold text-[var(--bad)]"
                  >
                    <Trash2 className="h-4 w-4" />
                    {t.deleteDataBtn}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setScreen('entry')}
                className="glass-panel min-h-[54px] w-full rounded-[20px] px-6 font-semibold"
              >
                {t.back}
              </button>
            </div>
          )}
        </motion.main>
      </AnimatePresence>
      </div>
      {showPatientNav && (
        <nav
          aria-label={lang === 'ru' ? 'Навигация пациента' : 'Bemor bo‘limlari'}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 shadow-[0_-8px_24px_rgba(23,52,56,0.08)] backdrop-blur-lg lg:hidden"
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 px-1 py-1.5">
            {patientNav.map((item) => {
              const Icon = item.icon
              const active = screen === item.id || (item.id === 'ai_chat' && screen === 'care_chat')
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigateTo(item.id)}
                  className={`flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-center transition-colors ${active ? 'text-[var(--primary)]' : 'text-[var(--muted)]'}`}
                >
                  <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${active ? 'stroke-[2.6]' : ''}`} />
                  <span className="w-full truncate text-[10px] font-bold leading-tight min-[375px]:text-[11px]">{item.label}</span>
                </button>
              )
            })}
          </div>
        </nav>
      )}
    </div>
  )
}

export default App
