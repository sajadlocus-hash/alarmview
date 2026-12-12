import type { AppLanguage } from '../../shared/types';

export interface Translations {
  docTitle: string;
  nav: {
    home: string;
    workspace: string;
    watchlist: string;
    alarms: string;
    portfolio: string;
    sessions: string;
    scenarios: string;
    news: string;
    tradeExcel: string;
    checklist: string;
    flow: string;
    liveCoinWatch: string;
    logs: string;
    telegram: string;
    ownerReport: string;
    adminSettings: string;
    help: string;
  };
  prefs: {
    switchToLight: string;
    switchToDark: string;
    languageLabel: string;
    darkShort: string;
    lightShort: string;
    themeChangedDark: string;
    themeChangedLight: string;
    langChangedEn: string;
    langChangedFa: string;
  };
  chart: {
    candlesTitle: string;
    areaTitle: string;
    toggleVolumeTitle: string;
    volumeLabel: string;
    candleCloseLabel: string;
    candleCloseTooltip: string;
    hint: string;
    movingAlarmPrefix: string;
    quickAlarmPrefix: string;
    dragHintPrefix: string;
    quickAddTooltipPrefix: string;
    loadingCandles: string;
    chartFetchFailed: string;
    chartRetryHint: string;
    quickModalTitle: string;
    quickModalQuestion: string;
    quickModalSingleHint: string;
    quickModalMultiHint: string;
    quickModalConfirm: string;
    quickModalCancel: string;
    quickModalSaving: string;
    quickTextOnlyLabel: string;
    quickTextOnlyHint: string;
    pinnedPriceConfirm: string;
    mobileQuickAlarmBtn: string;
    high24hLabel: string;
    low24hLabel: string;
    vol24hLabel: string;
    feedLabel: string;
  };
  watchlist: {
    title: string;
    symbolsUnit: string;
    searchPlaceholder: string;
    addPlaceholder: string;
    addBtn: string;
    addTooltip: string;
    emptySearch: string;
    removeTooltip: string;
    notFound: string;
    newWatchlistTooltip: string;
    renameWatchlistTooltip: string;
    deleteWatchlistTooltip: string;
    createModalTitle: string;
    watchlistNamePlaceholder: string;
    copyCurrentLabel: string;
    createBtn: string;
    cancelBtn: string;
    saveNameTooltip: string;
    emptyWatchlist: string;
    emptyFlagFilter: string;
    flagAll: string;
    flagSetTooltip: string;
    flagClearTooltip: string;
    watchlistCreatedToast: string;
    watchlistRenamedToast: string;
    watchlistDeletedToast: string;
  };
  watchlistAnalysis: {
    title: string;
    subtitle: string;
    addCoinPlaceholder: string;
    addCoinBtn: string;
    addingCoinBtn: string;
    searchPlaceholder: string;
    statSaved: string;
    statAnalyzed: string;
    statBullish: string;
    statBearish: string;
    statReady: string;
    statAlarms: string;
    filterAll: string;
    filterAnalyzed: string;
    biasBullish: string;
    biasBearish: string;
    biasNeutral: string;
    biasWatching: string;
    stageResearch: string;
    stageWatching: string;
    stageReady: string;
    stageEntered: string;
    colPair: string;
    colPrice: string;
    colPlan: string;
    colLevels: string;
    colActions: string;
    noAnalysisYet: string;
    openChartBtn: string;
    removeCoinTooltip: string;
    emptyCoinsTitle: string;
    emptyCoinsHint: string;
    emptyFilterTitle: string;
    studioTitle: string;
    studioSubtitle: string;
    selectCoinPrompt: string;
    biasLabel: string;
    stageLabel: string;
    timeframeLabel: string;
    levelsTitle: string;
    entryLabel: string;
    takeProfitLabel: string;
    stopLossLabel: string;
    supportLabel: string;
    resistanceLabel: string;
    useLivePriceBtn: string;
    setAlarmAtLevelTooltip: string;
    rrRatioLabel: string;
    distanceFromLiveLabel: string;
    range24hLabel: string;
    notesLabel: string;
    notesPlaceholder: string;
    saveBtn: string;
    savingBtn: string;
    clearBtn: string;
    unsavedHint: string;
    savedToast: string;
    clearedToast: string;
    saveErrorToast: string;
    lastUpdatedPrefix: string;
    activeAlarmsTitle: string;
    noActiveAlarms: string;
    addAlarmBtn: string;
    pickFromChartTooltip: string;
    pickFromChartBannerPrefix: string;
    toggleLevelsTooltip: string;
    refreshChartTooltip: string;
    drawCursor: string;
    drawTrendline: string;
    drawRay: string;
    drawExtended: string;
    drawHLine: string;
    drawHRay: string;
    drawVLine: string;
    drawChannel: string;
    drawFib: string;
    drawRange: string;
    drawMagnet: string;
    drawToggleVisibility: string;
    drawUndo: string;
    drawDeleteSelected: string;
    drawClearAll: string;
    drawLineStyle: string;
    drawHint2Pts: string;
    drawHint3Pts: string;
    drawHint1Pt: string;
    symbolSearchTitle: string;
    symbolSearchPlaceholder: string;
    symbolSearchEmpty: string;
    openChartAction: string;
    addToListAction: string;
    inWatchlistBadge: string;
    indicatorsBtn: string;
    indicatorsTitle: string;
    indicatorsSearchPlaceholder: string;
    activeIndicatorsLabel: string;
    addMaBtn: string;
    indicatorSettingsTitle: string;
    indInputsTab: string;
    indStyleTab: string;
    indTypeLabel: string;
    indLengthLabel: string;
    indSourceLabel: string;
    indOffsetLabel: string;
    indMaTypeLabel: string;
    indMaLengthLabel: string;
    indOverboughtLabel: string;
    indOversoldLabel: string;
    indColorLabel: string;
    indMaColorLabel: string;
    indWidthLabel: string;
    indResetDefaults: string;
    indDoneBtn: string;
    alertsBtn: string;
    alertsModalTitle: string;
    alertsAllCoinsTab: string;
    alertsCurrentCoinTab: string;
    alertsTriggeredTab: string;
    alertsEmptyState: string;
    alertsCoinsSummaryLabel: string;
    alertsShowOnChartLabel: string;
    redoTooltip: string;
    pinToolsTitle: string;
    toggleFavBarTooltip: string;
    favBarPinMenuTooltip: string;
    colSymbol: string;
    colLast: string;
    colChg: string;
    colChgPct: string;
    collapseWatchlistTooltip: string;
    expandWatchlistTooltip: string;
    resizeDividerTooltip: string;
  };
  alarmPanel: {
    accountLabel: string;
    logout: string;
    createTitlePrefix: string;
    botNotConnected: string;
    configureBot: string;
    conditionLabel: string;
    above: string;
    below: string;
    targetPriceLabel: string;
    noteLabel: string;
    notePlaceholder: string;
    timeframesLabel: string;
    timeframesHint: string;
    tf1m: string;
    tf5m: string;
    tf15m: string;
    tf30m: string;
    tf1h: string;
    tf4h: string;
    tf1d: string;
    tf1w: string;
    tf1M: string;
    submitting: string;
    submitBtn: string;
    invalidTargetPrice: string;
    coinsAlarmsPrefix: string;
    itemsCountSuffix: string;
    noCoinAlarmsPrefix: string;
    noCoinAlarmsHint: string;
    testTooltip: string;
    deleteTooltip: string;
    deliveryModeLabel: string;
    modeChartBtn: string;
    modeTextOnlyBtn: string;
    textOnlyHint: string;
    textOnlyBadge: string;
    indicatorsLabel: string;
    sma7Btn: string;
    rsiBtn: string;
  };
  allAlarms: {
    title: string;
    subtitle: string;
    total: string;
    active: string;
    triggered: string;
    onChartNote: string;
    clearedFromChartNote: string;
    filterPlaceholder: string;
    filterAll: string;
    clearTriggeredBtn: string;
    emptyNone: string;
    emptyFiltered: string;
    emptyHint: string;
    createFirstBtn: string;
    colSymbol: string;
    colCondition: string;
    colTarget: string;
    colCurrent: string;
    colStatus: string;
    colNoteTime: string;
    colActions: string;
    viewChartTooltip: string;
    editPriceTooltip: string;
    savePriceTooltip: string;
    cancelEditTooltip: string;
    newAlarmForCoinTooltip: string;
    testTooltip: string;
    deleteTooltip: string;
    activityTitle: string;
    activityViewAll: string;
    activityEmpty: string;
  };
  logs: {
    title: string;
    totalEvents: string;
    sent: string;
    failed: string;
    clearBtn: string;
    emptyTitle: string;
    emptyHint: string;
    statusSent: string;
    statusFailed: string;
  };
  telegramSettings: {
    title: string;
    subtitle: string;
    connected: string;
    needsToken: string;
    summaryBotLabel: string;
    summaryDestinationLabel: string;
    summarySessionLabel: string;
    notSetYet: string;
    sessionDefaultMode: string;
    sessionOwnerPrefix: string;
    sessionReady: string;
    credentialsTitle: string;
    botTokenLabel: string;
    tokenPlaceholderExisting: string;
    tokenHelper: string;
    showToken: string;
    hideToken: string;
    chatIdLabel: string;
    detectAutoBtn: string;
    detecting: string;
    chatIdPlaceholder: string;
    detectedChatsTitle: string;
    saveBtn: string;
    savingBtn: string;
    testBtn: string;
    sendingBtn: string;
    savedSuccess: string;
    saveError: string;
    detectedSuccessSuffix: string;
    detectedError: string;
    testSuccess: string;
    testError: string;
    guideTitle: string;
    step1Title: string;
    step1Body: string;
    step2Title: string;
    step2Body: string;
    step3Title: string;
    step3Body: string;
    step4Title: string;
    step4Body: string;
    commandsTitle: string;
    commandsSubtitle: string;
    copyCmd: string;
    copiedCmd: string;
    cmdStartDesc: string;
    cmdHelpDesc: string;
    cmdChartDesc: string;
    cmdManageDesc: string;
    cmdSetDesc: string;
    cmdUsersDesc: string;
    cmdAddDesc: string;
    cmdAdminDesc: string;
    cmdUnadminDesc: string;
    cmdBanDesc: string;
    cmdPardonDesc: string;
    cmdSiteDesc: string;
    cmdAlarmsDesc: string;
    cmdClearDesc: string;
    cmdMyidDesc: string;
    cmdLangDesc: string;
    cmdThemeDesc: string;
    publicUrlTitle: string;
    publicUrlSubtitle: string;
    publicUrlLabel: string;
    publicUrlPlaceholder: string;
    publicUrlUseCurrentBtn: string;
    publicUrlSaveBtn: string;
    publicUrlSavingBtn: string;
    publicUrlSendBtn: string;
    publicUrlSendingBtn: string;
    publicUrlActiveLabel: string;
    publicUrlAutoLabel: string;
    publicUrlHttpsHint: string;
    publicUrlSavedSuccess: string;
    publicUrlSaveError: string;
    publicUrlSentSuccess: string;
    publicUrlSendError: string;
  };
  telegramLogin: {
    connectFirstTitle: string;
    connectFirstBody: string;
    goSettingsBtn: string;
    loginTitle: string;
    loginBodyPrefix: string;
    loginBodySuffix: string;
    connectedBotLabel: string;
    openBotBtn: string;
    refreshCodeBtn: string;
    preparingBtn: string;
    hintFooter: string;
    challengeError: string;
    networkError: string;
    authGateTitle: string;
    authGateSubtitle: string;
    blockedPendingTitle: string;
    blockedPendingBody: string;
    blockedBannedTitle: string;
    blockedBannedBody: string;
    ownerClaimTitle: string;
    ownerClaimBody: string;
    ownerClaimSubmitBtn: string;
    idLoginTitle: string;
    idLoginBody: string;
    idInputLabel: string;
    idInputPlaceholder: string;
    idHelperText: string;
    idSubmitBtn: string;
    sendingCodeBtn: string;
    otpSentBannerOwner: string;
    otpSentBannerLogin: string;
    otpInputLabel: string;
    otpVerifyBtn: string;
    verifyingCodeBtn: string;
    changeIdBtn: string;
    needsBotStartTitle: string;
    needsBotStartBody: string;
    needsBotStartOpenBtn: string;
    retrySendCodeBtn: string;
    orDivider: string;
  };
  ownerReport: {
    title: string;
    subtitle: string;
    refreshBtn: string;
    clearAuditBtn: string;
    clearAuditConfirmBtn: string;
    totalUsers: string;
    pendingUsers: string;
    activeAlarms: string;
    totalEvents: string;
    usersSectionTitle: string;
    usersEmpty: string;
    colUser: string;
    colRole: string;
    colUsage: string;
    colLastSeen: string;
    colActions: string;
    roleOwner: string;
    roleAdmin: string;
    roleMember: string;
    rolePending: string;
    roleBanned: string;
    allowBtn: string;
    makeAdminBtn: string;
    demoteBtn: string;
    banBtn: string;
    pardonBtn: string;
    removeBtn: string;
    removeConfirmBtn: string;
    alarmsLabel: string;
    watchlistsLabel: string;
    auditSectionTitle: string;
    auditEmpty: string;
    searchUsersPlaceholder: string;
    filterAll: string;
    sourceBot: string;
    sourceWeb: string;
    sourceSystem: string;
    roleUpdatedToast: string;
    userRemovedToast: string;
    auditClearedToast: string;
    actions: {
      bot_start: string;
      bot_start_pending: string;
      login_web: string;
      login_webapp: string;
      logout: string;
      user_role_change: string;
      user_removed: string;
      alarm_created: string;
      alarm_moved: string;
      alarm_triggered: string;
      alarm_deleted: string;
      alarms_cleared: string;
      watchlist_changed: string;
      site_link_sent: string;
      admin_config_updated: string;
    };
  };
  toasts: {
    welcomePrefix: string;
    welcomeSuffix: string;
    loggedOut: string;
    loginExpired: string;
    loginVerifyError: string;
    watchlistAddedSuffix: string;
    alarmCreatedSuffix: string;
    alarmMovedMid: string;
    alarmMovedSuffix: string;
    alarmMoveError: string;
    alarmDeleted: string;
    testSent: string;
    testFailed: string;
    testError: string;
    logsCleared: string;
    priceSelectedPrefix: string;
    priceSelectedSuffix: string;
    serverError: string;
  };
}

const FA: Translations = {
  docTitle: 'AlarmView — سیستم آلارم قیمت ارز دیجیتال و ربات تلگرام',
  nav: {
    home: 'هوم',
    workspace: 'نمودار و آلارم',
    watchlist: 'واچ‌لیست و تحلیل',
    alarms: 'وضعیت کلی',
    portfolio: 'سبد ارز',
    sessions: 'سشن‌ها',
    scenarios: 'سناریونویسی',
    news: 'اخبار اقتصاد',
    tradeExcel: 'اکسل ترید',
    checklist: 'چک لیست',
    flow: 'Flow',
    liveCoinWatch: 'لایو کوین واچ',
    logs: 'تاریخچه تلگرام',
    telegram: 'تنظیمات تلگرام',
    ownerReport: 'گزارش مالک',
    adminSettings: 'تنظیمات ادمین',
    help: 'راهنما',
  },
  prefs: {
    switchToLight: 'تغییر به حالت روشن (Light Mode)',
    switchToDark: 'تغییر به حالت دارک (Dark Mode)',
    languageLabel: 'زبان برنامه و ربات',
    darkShort: 'دارک',
    lightShort: 'روشن',
    themeChangedDark: 'حالت دارک برای سایت و چارت‌های تلگرام فعال شد.',
    themeChangedLight: 'حالت روشن برای سایت و چارت‌های تلگرام فعال شد.',
    langChangedEn: 'Language switched to English.',
    langChangedFa: 'زبان سایت و ربات به فارسی تغییر یافت.',
  },
  chart: {
    candlesTitle: 'نمودار کندل‌استیک',
    areaTitle: 'نمودار خطی',
    toggleVolumeTitle: 'نمایش / مخفی کردن حجم (Volume)',
    volumeLabel: 'حجم',
    candleCloseLabel: 'بسته شدن کندل',
    candleCloseTooltip: 'زمان باقی‌مانده تا بسته شدن کندل فعلی',
    hint: 'برای ثبت سریع روی + کنار محور قیمت کلیک کنید · خطوط آلارم را با کشیدن جابه‌جا کنید',
    movingAlarmPrefix: 'جابه‌جایی آلارم به',
    quickAlarmPrefix: '+ آلارم روی',
    dragHintPrefix: 'برای جابه‌جایی آلارم بکشید:',
    quickAddTooltipPrefix: 'ثبت فوری آلارم و ارسال به تلگرام در',
    loadingCandles: 'در حال دریافت داده‌های کندل از صرافی...',
    chartFetchFailed: 'خطا در دریافت داده‌های نمودار',
    chartRetryHint: 'ارتباط با صرافی برای دریافت کندل‌ها موقتاً برقرار نشد.',
    quickModalTitle: 'ثبت آلارم سریع روی چارت',
    quickModalQuestion: 'وقتی آلارم به هدف رسید، عکس چه تایم‌فریمی به تلگرام ارسال شود؟',
    quickModalSingleHint: 'فقط تصویر همین تایم‌فریم به تلگرام ارسال می‌شود.',
    quickModalMultiHint: 'تایم‌فریم‌های انتخابی در یک تصویر ترکیبی ارسال می‌شوند.',
    quickModalConfirm: 'ثبت آلارم',
    quickModalCancel: 'انصراف',
    quickModalSaving: 'در حال ثبت...',
    quickTextOnlyLabel: 'فقط پیام متنی (بدون عکس چارت)',
    quickTextOnlyHint: 'هنگام رسیدن به قیمت هدف فقط پیام متنی فوری به تلگرام ارسال می‌شود (بدون عکس).',
    pinnedPriceConfirm: 'ثبت آلارم روی',
    mobileQuickAlarmBtn: 'آلارم سریع',
    high24hLabel: 'سقف ۲۴س',
    low24hLabel: 'کف ۲۴س',
    vol24hLabel: 'حجم ۲۴س',
    feedLabel: 'منبع',
  },
  watchlist: {
    title: 'دیده‌بان ارزها',
    symbolsUnit: 'نماد',
    searchPlaceholder: 'جستجوی ارز (مثلاً SUI)...',
    addPlaceholder: 'افزودن نماد (مثلاً WIF)',
    addBtn: 'افزودن',
    addTooltip: 'افزودن به دیده‌بان',
    emptySearch: 'ارزی با این نام در دیده‌بان پیدا نشد.',
    removeTooltip: 'حذف از این واچ‌لیست',
    notFound: 'نماد پیدا نشد',
    newWatchlistTooltip: 'ساخت واچ‌لیست جدید',
    renameWatchlistTooltip: 'تغییر نام واچ‌لیست',
    deleteWatchlistTooltip: 'حذف واچ‌لیست',
    createModalTitle: 'ساخت واچ‌لیست جدید',
    watchlistNamePlaceholder: 'نام واچ‌لیست (مثلاً اسکالپ، شورت...)',
    copyCurrentLabel: 'کپی از ارزهای لیست فعلی',
    createBtn: 'ساختن',
    cancelBtn: 'انصراف',
    saveNameTooltip: 'ذخیره نام',
    emptyWatchlist: 'این واچ‌لیست هنوز خالی است؛ از کادر بالا ارز دلخواهتان را اضافه کنید.',
    emptyFlagFilter: 'ارزی با این رنگ نشانه‌گذاری نشده است.',
    flagAll: 'همه',
    flagSetTooltip: 'انتخاب رنگ نشان (پرچم)',
    flagClearTooltip: 'حذف رنگ',
    watchlistCreatedToast: 'واچ‌لیست جدید ساخته شد.',
    watchlistRenamedToast: 'نام واچ‌لیست تغییر یافت.',
    watchlistDeletedToast: 'واچ‌لیست حذف شد.',
  },
  watchlistAnalysis: {
    title: 'واچ‌لیست اختصاصی و تحلیل ارزها',
    subtitle: 'ارزهای مدنظرتان را ذخیره کنید، روی چارت اختصاصی تحلیل کنید و سطوح ورود، تارگت و یادداشت‌هایتان را نگه دارید.',
    addCoinPlaceholder: 'ذخیره ارز جدید (مثلاً SOL، PEPE، WIF)...',
    addCoinBtn: 'ذخیره ارز',
    addingCoinBtn: 'در حال بررسی...',
    searchPlaceholder: 'جستجو در ارزها یا متن تحلیل...',
    statSaved: 'ارزهای ذخیره‌شده',
    statAnalyzed: 'تحلیل‌شده',
    statBullish: 'صعودی',
    statBearish: 'نزولی',
    statReady: 'آماده ورود',
    statAlarms: 'آلارم فعال',
    filterAll: 'همه',
    filterAnalyzed: 'تحلیل‌دار',
    biasBullish: 'صعودی',
    biasBearish: 'نزولی',
    biasNeutral: 'خنثی',
    biasWatching: 'تحت نظر',
    stageResearch: 'بررسی اولیه',
    stageWatching: 'در انتظار نقطه',
    stageReady: 'آماده ورود',
    stageEntered: 'وارد معامله',
    colPair: 'جفت‌ارز / نشان',
    colPrice: 'قیمت لحظه‌ای و ۲۴س',
    colPlan: 'جهت و وضعیت تحلیل',
    colLevels: 'ورود / تارگت / R:R',
    colActions: 'عملیات',
    noAnalysisYet: 'بدون تحلیل ثبت‌شده',
    openChartBtn: 'باز کردن چارت',
    removeCoinTooltip: 'حذف ارز از این واچ‌لیست',
    emptyCoinsTitle: 'هنوز ارزی در این واچ‌لیست ذخیره نشده است',
    emptyCoinsHint: 'از کادر بالا نام ارز دلخواهتان (مثلاً BTC یا SUI) را وارد کنید تا ذخیره و آماده تحلیل شود.',
    emptyFilterTitle: 'ارزی با این فیلتر یا جستجو پیدا نشد.',
    studioTitle: 'استودیو تحلیل تکنیکال',
    studioSubtitle: 'سطوح کلیدی، جهت بازار و یادداشت تحلیلی این ارز را ذخیره کنید',
    selectCoinPrompt: 'یک ارز را از فهرست انتخاب کنید تا تحلیل آن باز شود.',
    biasLabel: 'دیدگاه بازار (Bias)',
    stageLabel: 'مرحله ستاپ',
    timeframeLabel: 'تایم‌فریم تحلیل',
    levelsTitle: 'سطوح کلیدی قیمت (USDT)',
    entryLabel: 'نقطه ورود (Entry)',
    takeProfitLabel: 'حد سود (Target)',
    stopLossLabel: 'حد ضرر (Stop Loss)',
    supportLabel: 'حمایت کلیدی',
    resistanceLabel: 'مقاومت کلیدی',
    useLivePriceBtn: 'قیمت فعلی',
    setAlarmAtLevelTooltip: 'ثبت آلارم سریع روی این سطح قیمت',
    rrRatioLabel: 'نسبت ریسک به ریوارد (R:R)',
    distanceFromLiveLabel: 'فاصله تا قیمت لحظه‌ای',
    range24hLabel: 'محدوده ۲۴ ساعته',
    notesLabel: 'تحلیل تکنیکال، ساختار روند و شرط ورود',
    notesPlaceholder: 'مثلاً: شکست سقف ساختار ۴ ساعته، منتظر پولبک به ناحیه تقاضا با تایید کندلی و حجم بالا...',
    saveBtn: 'ذخیره تحلیل',
    savingBtn: 'در حال ذخیره...',
    clearBtn: 'پاک کردن تحلیل',
    unsavedHint: 'تغییرات ذخیره‌نشده دارید',
    savedToast: 'تحلیل ارز با موفقیت ذخیره شد.',
    clearedToast: 'تحلیل این ارز پاک شد.',
    saveErrorToast: 'خطا در ذخیره تحلیل ارز.',
    lastUpdatedPrefix: 'آخرین بروزرسانی:',
    activeAlarmsTitle: 'آلارم‌های فعال این ارز',
    noActiveAlarms: 'آلارم فعالی برای این ارز ثبت نشده است.',
    addAlarmBtn: 'ثبت آلارم جدید',
    pickFromChartTooltip: 'انتخاب قیمت این سطح با کلیک روی چارت',
    pickFromChartBannerPrefix: 'روی چارت کلیک کنید تا قیمت این سطح ثبت شود:',
    toggleLevelsTooltip: 'نمایش / مخفی کردن خطوط تحلیل روی چارت',
    refreshChartTooltip: 'بروزرسانی چارت',
    drawCursor: 'نشانگر / انتخاب و جابه‌جایی خط (Esc)',
    drawTrendline: 'خط روند (Trend Line)',
    drawRay: 'نیم‌خط روند (Ray)',
    drawExtended: 'خط روند ممتد (Extended)',
    drawHLine: 'خط افقی قیمت (Horizontal Line)',
    drawHRay: 'نیم‌خط افقی (Horizontal Ray)',
    drawVLine: 'خط عمودی زمان (Vertical Line)',
    drawChannel: 'کانال موازی (Parallel Channel)',
    drawFib: 'فیبوناچی اصلاحی (Fib Retracement)',
    drawRange: 'اندازه‌گیری درصد و بازه (Price Range)',
    drawMagnet: 'چسبندگی آهنربایی به کندل (Magnet)',
    drawToggleVisibility: 'نمایش / مخفی کردن خطوط رسم‌شده',
    drawUndo: 'بازگشت یک مرحله (Ctrl+Z)',
    drawDeleteSelected: 'حذف خط انتخاب‌شده (Delete)',
    drawClearAll: 'پاک کردن همه خطوط این ارز',
    drawLineStyle: 'تغییر خط‌چین / ممتد',
    drawHint2Pts: 'دو نقطه روی چارت کلیک کنید',
    drawHint3Pts: 'نقطه اول، دوم و سپس عرض کانال را کلیک کنید',
    drawHint1Pt: 'یک بار روی چارت کلیک کنید',
    symbolSearchTitle: 'جستجوی ارز و نماد',
    symbolSearchPlaceholder: 'نام ارز را بنویسید (مثلاً BTC، SUI، PEPE، AAVE)...',
    symbolSearchEmpty: 'ارزی پیدا نشد؛ می‌توانید نام نماد را بنویسید و Enter بزنید.',
    openChartAction: 'باز کردن چارت',
    addToListAction: 'افزودن به واچ‌لیست',
    inWatchlistBadge: 'در واچ‌لیست',
    indicatorsBtn: 'اندیکاتورها',
    indicatorsTitle: 'اندیکاتورها (استاندارد تریدینگ‌ویو)',
    indicatorsSearchPlaceholder: 'جستجوی اندیکاتور (SMA, EMA, RSI, Volume)...',
    activeIndicatorsLabel: 'اندیکاتورهای فعال روی چارت',
    addMaBtn: 'افزودن میانگین متحرک جدید',
    indicatorSettingsTitle: 'تنظیمات اندیکاتور',
    indInputsTab: 'ورودی‌ها (Inputs)',
    indStyleTab: 'ظاهر (Style)',
    indTypeLabel: 'نوع محاسبه (Type)',
    indLengthLabel: 'طول دوره (Length)',
    indSourceLabel: 'منبع قیمت (Source)',
    indOffsetLabel: 'شیفت (Offset)',
    indMaTypeLabel: 'میانگین RSI (MA Type)',
    indMaLengthLabel: 'طول خط میانگین (MA Length)',
    indOverboughtLabel: 'ناحیه اشباع خرید (Overbought)',
    indOversoldLabel: 'ناحیه اشباع فروش (Oversold)',
    indColorLabel: 'رنگ خط اصلی',
    indMaColorLabel: 'رنگ خط میانگین (MA)',
    indWidthLabel: 'ضخامت خط',
    indResetDefaults: 'بازنشانی پیش‌فرض تریدینگ‌ویو',
    indDoneBtn: 'تایید و ذخیره',
    alertsBtn: 'آلارم‌ها',
    alertsModalTitle: 'آلارم‌های ثبت‌شده',
    alertsAllCoinsTab: 'همه ارزها',
    alertsCurrentCoinTab: 'همین ارز',
    alertsTriggeredTab: 'عمل‌کرده',
    alertsEmptyState: 'آلارمی در این بخش ثبت نشده است.',
    alertsCoinsSummaryLabel: 'ارزهای دارای آلارم فعال:',
    alertsShowOnChartLabel: 'نمایش خط آلارم روی چارت',
    redoTooltip: 'بازگشت به جلو (Ctrl+Y)',
    pinToolsTitle: 'پین ابزارهای دلخواه روی صفحه',
    toggleFavBarTooltip: 'نمایش / مخفی کردن نوار ابزارهای پین‌شده',
    favBarPinMenuTooltip: 'انتخاب ابزارهای پین‌شده',
    colSymbol: 'نماد',
    colLast: 'آخرین',
    colChg: 'تغییر',
    colChgPct: '٪تغییر',
    collapseWatchlistTooltip: 'بستن پنل واچ‌لیست (چارت تمام‌صفحه)',
    expandWatchlistTooltip: 'باز کردن پنل واچ‌لیست',
    resizeDividerTooltip: 'بکشید تا عرض چارت و واچ‌لیست تغییر کند',
  },
  alarmPanel: {
    accountLabel: 'حساب:',
    logout: 'خروج',
    createTitlePrefix: 'ساخت آلارم برای',
    botNotConnected: 'ربات تلگرام هنوز متصل نشده است.',
    configureBot: 'تنظیم ربات',
    conditionLabel: 'شرط فعال‌سازی',
    above: 'بالا',
    below: 'پایین',
    targetPriceLabel: 'قیمت هدف (USDT)',
    noteLabel: 'یادداشت (اختیاری)',
    notePlaceholder: 'مثلاً تارگت اول',
    timeframesLabel: 'تایم‌فریم‌های عکس هنگام رسیدن به هدف',
    timeframesHint: 'همگی در یک تصویر به تلگرام ارسال می‌شوند',
    tf1m: '۱ دقیقه',
    tf5m: '۵ دقیقه',
    tf15m: '۱۵ دقیقه',
    tf30m: '۳۰ دقیقه',
    tf1h: '۱ ساعته',
    tf4h: '۴ ساعته',
    tf1d: 'روزانه',
    tf1w: 'هفتگی',
    tf1M: 'ماهانه',
    submitting: 'در حال ثبت...',
    submitBtn: 'ثبت آلارم',
    invalidTargetPrice: 'قیمت هدف معتبر وارد کنید.',
    coinsAlarmsPrefix: 'آلارم‌های',
    itemsCountSuffix: 'مورد',
    noCoinAlarmsPrefix: 'هنوز آلارمی برای',
    noCoinAlarmsHint: 'روی نمودار کلیک کنید یا قیمت هدف را در فرم بالا وارد کنید.',
    testTooltip: 'ارسال پیام تست این آلارم به تلگرام',
    deleteTooltip: 'حذف آلارم',
    deliveryModeLabel: 'نوع ارسال به تلگرام',
    modeChartBtn: 'عکس چارت + پیام',
    modeTextOnlyBtn: 'فقط پیام متنی (بدون عکس)',
    textOnlyHint: 'هنگام رسیدن قیمت به هدف، فقط پیام متنی سریع به تلگرام ارسال می‌شود و تصویری فرستاده نمی‌شود.',
    textOnlyBadge: '💬 فقط پیام متنی',
    indicatorsLabel: 'اندیکاتورهای روی تصویر چارت (جداگانه)',
    sma7Btn: 'SMA 7',
    rsiBtn: 'RSI (14)',
  },
  allAlarms: {
    title: 'وضعیت کلی و مدیریت آلارم‌ها',
    subtitle: 'همه ثبت‌ها، جابه‌جایی‌های قیمت، عمل‌کردن‌ها و حذف آلارم‌ها به‌صورت لحظه‌ای بین چارت، این صفحه و ربات تلگرام همگام است.',
    total: 'کل آلارم‌ها',
    active: 'فعال (روی چارت)',
    triggered: 'عمل‌کرده',
    onChartNote: 'در حال رصد روی چارت',
    clearedFromChartNote: 'یک‌بار عمل کرد و از چارت پاک شد',
    filterPlaceholder: 'جستجو بر اساس نماد یا یادداشت...',
    filterAll: 'همه',
    clearTriggeredBtn: 'پاک‌کردن عمل‌کرده‌ها',
    emptyNone: 'هنوز هیچ آلارم قیمتی ثبت نکرده‌اید.',
    emptyFiltered: 'آلارمی با این فیلتر پیدا نشد.',
    emptyHint: 'با ثبت آلارم در بخش نمودار یا ربات تلگرام، وضعیت آن بلافاصله در این صفحه نمایش داده می‌شود.',
    createFirstBtn: 'ساخت اولین آلارم',
    colSymbol: 'نماد',
    colCondition: 'شرط و تایم‌فریم',
    colTarget: 'قیمت هدف',
    colCurrent: 'قیمت لحظه‌ای / فاصله',
    colStatus: 'وضعیت',
    colNoteTime: 'یادداشت / زمان',
    colActions: 'عملیات',
    viewChartTooltip: 'مشاهده روی چارت',
    editPriceTooltip: 'ویرایش و جابه‌جایی قیمت هدف',
    savePriceTooltip: 'ذخیره قیمت جدید',
    cancelEditTooltip: 'لغو ویرایش',
    newAlarmForCoinTooltip: 'ثبت آلارم جدید روی این ارز',
    testTooltip: 'تست ارسال پیام تلگرام',
    deleteTooltip: 'حذف آلارم',
    activityTitle: 'آخرین رویدادهای متصل (ثبت، جابه‌جایی و عمل‌کردن)',
    activityViewAll: 'مشاهده تاریخچه کامل',
    activityEmpty: 'هنوز رویدادی ثبت نشده است؛ پس از ثبت، جابه‌جایی یا عمل‌کردن آلارم، گزارش لحظه‌ای اینجا ظاهر می‌شود.',
  },
  logs: {
    title: 'تاریخچه ارسال پیام‌های تلگرام',
    totalEvents: 'کل رویدادها',
    sent: 'ارسال موفق',
    failed: 'ناموفق',
    clearBtn: 'پاک‌کردن تاریخچه',
    emptyTitle: 'هنوز پیامی به تلگرام ارسال نشده است.',
    emptyHint: 'به محض فعال شدن آلارم قیمتی یا ارسال پیام تست، نتیجه ارتباط با تلگرام در این بخش ثبت می‌شود.',
    statusSent: 'ارسال موفق',
    statusFailed: 'خطا در ارسال',
  },
  telegramSettings: {
    title: 'تنظیمات ربات تلگرام و دسترسی‌ها',
    subtitle: 'اتصال ربات تلگرام را تنظیم کنید، شناسه چت مقصد را مشخص کنید و دستورات مدیریتی و ورود سریع با /start را یکپارچه کنترل کنید.',
    connected: 'اتصال ربات فعال است',
    needsToken: 'نیازمند ثبت توکن ربات',
    summaryBotLabel: 'وضعیت ربات',
    summaryDestinationLabel: 'شناسه چت مقصد (مالک)',
    summarySessionLabel: 'نشست مرورگر',
    notSetYet: 'هنوز ثبت نشده',
    sessionDefaultMode: 'حالت پیش‌فرض (مهمان)',
    sessionOwnerPrefix: 'مالک:',
    sessionReady: 'آماده',
    credentialsTitle: 'پیکربندی توکن و شناسه مقصد',
    botTokenLabel: 'توکن ربات تلگرام (Bot Token)',
    tokenPlaceholderExisting: 'برای تغییر توکن فعلی، توکن جدید را وارد کنید',
    tokenHelper: 'توکن به‌صورت امن فقط در سرور نگهداری می‌شود و نسخه کامل آن به مرورگر برگردانده نمی‌شود.',
    showToken: 'نمایش توکن',
    hideToken: 'مخفی کردن توکن',
    chatIdLabel: 'شناسه چت مقصد (Chat ID)',
    detectAutoBtn: 'یافتن خودکار Chat ID',
    detecting: 'در حال جستجو...',
    chatIdPlaceholder: 'با اولین /start در تلگرام خودکار ثبت می‌شود',
    detectedChatsTitle: 'چت‌های پیداشده از آخرین پیام‌های ربات:',
    saveBtn: 'ذخیره و تایید اتصال',
    savingBtn: 'در حال بررسی و ذخیره...',
    testBtn: 'ارسال پیام تست',
    sendingBtn: 'در حال ارسال...',
    savedSuccess: 'تنظیمات ربات ذخیره و تایید شد! از این پس با ری‌استارت هم حفظ می‌شود.',
    saveError: 'خطا در تایید توکن یا Chat ID.',
    detectedSuccessSuffix: 'چت پیدا شد. برای ثبت نهایی ذخیره را بزنید.',
    detectedError: 'چتی پیدا نشد.',
    testSuccess: 'پیام تست با موفقیت به تلگرام شما ارسال شد!',
    testError: 'ارسال پیام تست ناموفق بود.',
    guideTitle: 'مراحل راه‌اندازی و ورود یک‌کلیکی',
    step1Title: '01. ساخت ربات در @BotFather',
    step1Body: 'در تلگرام به @BotFather پیام بدهید، با /newbot ربات بسازید و توکن را در کادر مقابل ثبت کنید.',
    step2Title: '02. ارسال دستور /start به ربات',
    step2Body: 'ربات را در تلگرام باز کنید و /start بزنید تا منوی شیشه‌ای، مینی‌اپ و مالک اصلی خودکار ثبت شود.',
    step3Title: '03. تایید خودکار کاربران جدید',
    step3Body: 'هر فرد جدیدی ربات را استارت کند بلافاصله با دکمه‌های تایید/ادمین/منع به شما اطلاع داده می‌شود.',
    step4Title: '04. ثبت سریع و تصویر چندتایم‌فریمی',
    step4Body: 'با /set SUI 0.75 آلارم بگذارید و هنگام رسیدن قیمت به هدف، تصویر ترکیبی تایم‌فریم‌ها را یک‌جا دریافت کنید.',
    commandsTitle: 'مرجع سریع دستورات ربات',
    commandsSubtitle: 'روی هر دستور بزنید تا در کلیپ‌بورد کپی شود',
    copyCmd: 'کپی',
    copiedCmd: 'کپی شد',
    cmdStartDesc: 'باز کردن منوی اصلی شیشه‌ای و مینی‌اپ',
    cmdHelpDesc: 'راهنمای کامل و توضیح همه دستورات ربات با مثال',
    cmdChartDesc: 'دریافت تصویر زنده چارت و قیمت ارز (یا ارسال مستقیم نام ارز)',
    cmdManageDesc: 'مدیریت آلارم‌ها و دریافت تصویر زنده چارت',
    cmdSetDesc: 'ثبت فوری آلارم روی قیمت مشخص (با تایم‌فریم دلخواه یا فقط متن)',
    cmdUsersDesc: 'پنل شیشه‌ای کاربران، ادمین‌ها، منع و عفو',
    cmdAddDesc: 'اجازه دسترسی به کاربر با آیدی عددی یا یوزرنیم',
    cmdAdminDesc: 'ارتقای کاربر به سطح ادمین ربات',
    cmdUnadminDesc: 'عزل ادمین و تبدیل به کاربر عادی (مخصوص مالک اصلی)',
    cmdBanDesc: 'منع و مسدودسازی دسترسی کاربر',
    cmdPardonDesc: 'عفو و بازگردانی دسترسی کاربر مسدود',
    cmdSiteDesc: 'ارسال لینک ورود مستقیم و دکمه بازکردن سایت و اکسل ترید',
    cmdAlarmsDesc: 'مشاهده خلاصه سریع همه آلارم‌های فعال',
    cmdClearDesc: 'پاک‌کردن همه آلارم‌های شما با تایید امن',
    cmdMyidDesc: 'نمایش شناسه عددی چت و سطح دسترسی شما',
    cmdLangDesc: 'تغییر هم‌زمان زبان ربات و سایت',
    cmdThemeDesc: 'تغییر هم‌زمان حالت شب و روز',
    publicUrlTitle: 'لینک پابلیک سایت برای دسترسی از ربات تلگرام',
    publicUrlSubtitle: 'آدرس عمومی (Shared/Public URL) سایت را اینجا وارد کنید تا دکمه بازکردن سایت در منوی ربات، پیام /start، دستور /site و آلارم‌ها مستقیماً به همین آدرس وصل شود.',
    publicUrlLabel: 'آدرس پابلیک سایت (Public URL)',
    publicUrlPlaceholder: 'https://your-public-app-url.run.app',
    publicUrlUseCurrentBtn: 'استفاده از لینک فعلی مرورگر',
    publicUrlSaveBtn: 'ذخیره لینک پابلیک',
    publicUrlSavingBtn: 'در حال ذخیره...',
    publicUrlSendBtn: 'ارسال لینک ورود به تلگرام',
    publicUrlSendingBtn: 'در حال ارسال...',
    publicUrlActiveLabel: 'آدرس فعال فعلی در ربات:',
    publicUrlAutoLabel: 'تشخیص خودکار از مرورگر (پیشنهاد: لینک پابلیک را ثبت کنید)',
    publicUrlHttpsHint: 'برای دکمه مینی‌اپ درون‌برنامه‌ای تلگرام از آدرس https معتبر استفاده کنید؛ با کلیک روی «ارسال لینک ورود به تلگرام»، دکمه ورود به سایت بلافاصله برایتان ارسال می‌شود.',
    publicUrlSavedSuccess: 'لینک پابلیک ذخیره شد و دکمه دسترسی سریع در منوی ربات همگام‌سازی گردید!',
    publicUrlSaveError: 'آدرس واردشده معتبر نیست (باید آدرس عمومی معتبر با https:// باشد).',
    publicUrlSentSuccess: 'لینک دسترسی به سایت با دکمه ورود مستقیم به تلگرام شما ارسال شد!',
    publicUrlSendError: 'ارسال لینک سایت به تلگرام ناموفق بود.',
  },
  telegramLogin: {
    connectFirstTitle: 'ابتدا ربات تلگرام را متصل کنید',
    connectFirstBody: 'برای ورود با تلگرام و ثبت آلارم‌های شخصی، ابتدا توکن ربات خود را از @BotFather در بخش تنظیمات تلگرام ثبت کنید.',
    goSettingsBtn: 'رفتن به تنظیمات تلگرام',
    loginTitle: 'ورود به حساب با تلگرام',
    loginBodyPrefix: 'ربات تلگرام خود را باز کنید و دستور',
    loginBodySuffix: 'را بزنید. ربات بلافاصله پیام ورود را برای شما می‌فرستد.',
    connectedBotLabel: 'ربات متصل:',
    openBotBtn: 'باز کردن ربات در تلگرام و ارسال /start',
    refreshCodeBtn: 'دریافت کد ورود جدید',
    preparingBtn: 'در حال آماده‌سازی...',
    hintFooter: 'پس از زدن /start، با کلیک روی دکمه تایید در تلگرام، این صفحه خودکار باز می‌شود.',
    challengeError: 'خطا در ایجاد درخواست ورود تلگرام.',
    networkError: 'خطا در ارتباط با سرور.',
    authGateTitle: 'ورود اختصاصی با حساب تلگرام',
    authGateSubtitle: 'هر کاربر فضای کاری، واچ‌لیست و آلارم‌های کاملاً جداگانه دارد. برای ورود، ربات را استارت کنید و منتظر تایید مالک اصلی بمانید.',
    blockedPendingTitle: 'حساب شما در انتظار تایید مالک اصلی است',
    blockedPendingBody: 'درخواست ورود شما به مالک اصلی ربات ارسال شده است. به محض تایید شدن در تلگرام، دسترسی شما به این پنل باز می‌شود.',
    blockedBannedTitle: 'دسترسی حساب شما مسدود شده است',
    blockedBannedBody: 'حساب تلگرام شما توسط مالک اصلی محدود شده است و اجازه ورود به پنل را ندارد.',
    ownerClaimTitle: 'ثبت آیدی مالک اصلی ربات',
    ownerClaimBody: 'آیدی عددی تلگرام خود را وارد کنید تا مالک اصلی شناخته شوید. بلافاصله کد تایید ۶ رقمی و دکمه ورود به تلگرام شما ارسال می‌شود تا پنل سایت و مدیریت کاربران برایتان باز شود.',
    ownerClaimSubmitBtn: 'ثبت مالک اصلی و ارسال کد تایید',
    idLoginTitle: 'ورود مستقیم با آیدی عددی تلگرام',
    idLoginBody: 'آیدی عددی تلگرام خود را وارد کنید تا کد ۶ رقمی و دکمه تایید ورود مستقیماً در ربات برایتان ارسال شود.',
    idInputLabel: 'آیدی عددی تلگرام (Telegram Numeric ID)',
    idInputPlaceholder: 'مثلاً 123456789',
    idHelperText: 'برای مشاهده آیدی عددی خود، دستور /myid را در ربات یا /start را در @userinfobot بزنید.',
    idSubmitBtn: 'ارسال کد تایید به تلگرام',
    sendingCodeBtn: 'در حال ارسال کد...',
    otpSentBannerOwner: 'کد تایید مالکیت به تلگرام شما ارسال شد. کد ۶ رقمی را اینجا وارد کنید یا در تلگرام روی دکمه «تایید مالکیت» بزنید:',
    otpSentBannerLogin: 'کد ورود به تلگرام شما ارسال شد. کد ۶ رقمی را اینجا وارد کنید یا روی دکمه تایید در تلگرام بزنید:',
    otpInputLabel: 'کد تایید ۶ رقمی',
    otpVerifyBtn: 'تایید کد و ورود به سایت',
    verifyingCodeBtn: 'در حال بررسی کد...',
    changeIdBtn: 'تغییر آیدی / ارسال مجدد',
    needsBotStartTitle: 'یک‌بار ربات را در تلگرام استارت کنید',
    needsBotStartBody: 'تلگرام اجازه ارسال اولین پیام از طرف ربات را نمی‌دهد تا خودتان /start بزنید. روی دکمه زیر بزنید و /start را ارسال کنید تا این صفحه خودکار به عنوان مالک اصلی باز شود.',
    needsBotStartOpenBtn: 'باز کردن ربات و ارسال /start',
    retrySendCodeBtn: 'استارت زدم، ارسال مجدد کد',
    orDivider: 'یا ورود سریع از طریق تلگرام',
  },
  ownerReport: {
    title: 'پنل گزارش و نظارت مالک اصلی',
    subtitle: 'مشاهده وضعیت تمام کاربران، درخواست‌های در انتظار تایید، تایید یا مسدودسازی آنی و گزارش لحظه‌ای فعالیت هر کاربر.',
    refreshBtn: 'بروزرسانی گزارش',
    clearAuditBtn: 'پاکسازی لاگ فعالیت‌ها',
    clearAuditConfirmBtn: 'تایید پاکسازی لاگ',
    totalUsers: 'کل کاربران',
    pendingUsers: 'منتظر تایید',
    activeAlarms: 'کل آلارم‌های فعال',
    totalEvents: 'رویدادهای ثبت‌شده',
    usersSectionTitle: 'کاربران، درخواست‌های ورود و کنترل دسترسی',
    usersEmpty: 'هنوز کاربری به جز مالک اصلی ثبت نشده است.',
    colUser: 'کاربر',
    colRole: 'نقش / وضعیت',
    colUsage: 'آلارم و واچ‌لیست',
    colLastSeen: 'آخرین فعالیت',
    colActions: 'کنترل دسترسی',
    roleOwner: 'مالک اصلی',
    roleAdmin: 'ادمین',
    roleMember: 'کاربر مجاز',
    rolePending: 'منتظر تایید',
    roleBanned: 'مسدودشده',
    allowBtn: 'تایید کاربر',
    makeAdminBtn: 'ادمین کردن',
    demoteBtn: 'تبدیل به کاربر',
    banBtn: 'مسدود',
    pardonBtn: 'رفع مسدودیت',
    removeBtn: 'حذف',
    removeConfirmBtn: 'تایید حذف',
    alarmsLabel: 'آلارم فعال',
    watchlistsLabel: 'واچ‌لیست',
    auditSectionTitle: 'گزارش لحظه‌ای فعالیت کاربران (ربات و سایت)',
    auditEmpty: 'هنوز رویداد فعالی ثبت نشده است.',
    searchUsersPlaceholder: 'جستجوی نام، یوزرنیم یا آیدی...',
    filterAll: 'همه',
    sourceBot: 'ربات',
    sourceWeb: 'سایت',
    sourceSystem: 'سیستم',
    roleUpdatedToast: 'سطح دسترسی کاربر بروزرسانی شد و به او اطلاع داده شد.',
    userRemovedToast: 'کاربر از فهرست دسترسی‌ها حذف شد.',
    auditClearedToast: 'گزارش فعالیت‌ها پاکسازی شد.',
    actions: {
      bot_start: 'شروع ربات (/start)',
      bot_start_pending: 'درخواست عضویت جدید (/start)',
      login_web: 'ورود به سایت (مرورگر)',
      login_webapp: 'ورود از مینی‌اپ تلگرام',
      logout: 'خروج از حساب',
      user_role_change: 'تغییر سطح دسترسی',
      user_removed: 'حذف کاربر',
      alarm_created: 'ثبت آلارم جدید',
      alarm_moved: 'جابه‌جایی قیمت آلارم',
      alarm_triggered: 'عمل‌کردن آلارم',
      alarm_deleted: 'حذف آلارم',
      alarms_cleared: 'پاکسازی آلارم‌ها',
      watchlist_changed: 'تغییر در واچ‌لیست',
      site_link_sent: 'ارسال لینک سایت',
      admin_config_updated: 'بروزرسانی تنظیمات ادمین',
    },
  },
  toasts: {
    welcomePrefix: 'خوش آمدید',
    welcomeSuffix: '! با موفقیت وارد شدید.',
    loggedOut: 'از حساب کاربری خارج شدید.',
    loginExpired: 'لینک ورود منقضی شده است. دوباره /start بزنید.',
    loginVerifyError: 'خطا در تایید لینک ورود تلگرام.',
    watchlistAddedSuffix: 'به دیده‌بان اضافه شد.',
    alarmCreatedSuffix: 'ثبت شد.',
    alarmMovedMid: 'به',
    alarmMovedSuffix: 'جابه‌جا شد و به تلگرام اطلاع داده شد.',
    alarmMoveError: 'خطا در جابه‌جایی آلارم.',
    alarmDeleted: 'آلارم حذف شد.',
    testSent: 'پیام تست این آلارم با موفقیت به تلگرام ارسال شد.',
    testFailed: 'ارسال پیام تلگرام ناموفق بود.',
    testError: 'خطا در ارسال پیام تست.',
    logsCleared: 'تاریخچه پیام‌ها پاک شد.',
    priceSelectedPrefix: 'قیمت هدف',
    priceSelectedSuffix: 'از روی نمودار انتخاب شد.',
    serverError: 'خطا در ارتباط با سرور',
  },
};

const EN: Translations = {
  docTitle: 'AlarmView — Crypto Price Alerts & Telegram Bot',
  nav: {
    home: 'Home',
    workspace: 'Chart & Alarms',
    watchlist: 'Watchlist',
    alarms: 'Overview',
    portfolio: 'Portfolio',
    sessions: 'Sessions',
    scenarios: 'Scenarios',
    news: 'Macro News',
    tradeExcel: 'Trade Excel',
    checklist: 'Checklist',
    flow: 'Flow',
    liveCoinWatch: 'LiveCoinWatch',
    logs: 'Telegram Logs',
    telegram: 'Telegram Settings',
    ownerReport: 'Owner Report',
    adminSettings: 'Admin Settings',
    help: 'Help',
  },
  prefs: {
    switchToLight: 'Switch to Light Mode',
    switchToDark: 'Switch to Dark Mode',
    languageLabel: 'Switch Web & Bot Language',
    darkShort: 'Dark',
    lightShort: 'Light',
    themeChangedDark: 'Dark mode enabled for web & Telegram charts.',
    themeChangedLight: 'Light mode enabled for web & Telegram charts.',
    langChangedEn: 'Language switched to English (Web & Bot).',
    langChangedFa: 'زبان سایت و ربات به فارسی تغییر یافت.',
  },
  chart: {
    candlesTitle: 'Candlestick Chart',
    areaTitle: 'Area Chart',
    toggleVolumeTitle: 'Toggle Volume Histogram',
    volumeLabel: 'Vol',
    candleCloseLabel: 'Close',
    candleCloseTooltip: 'Time remaining until current candle closes',
    hint: 'Click + beside the price axis for instant alarm · Drag alarm lines to move',
    movingAlarmPrefix: 'Moving alarm to',
    quickAlarmPrefix: '+ Alarm @',
    dragHintPrefix: 'Drag to move alarm',
    quickAddTooltipPrefix: 'Create instant alarm & notify Telegram at',
    loadingCandles: 'Loading market candles...',
    chartFetchFailed: 'Failed to load chart data',
    chartRetryHint: 'Temporary connection issue reaching the exchange.',
    quickModalTitle: 'Quick Chart Alarm',
    quickModalQuestion: 'Which timeframe chart should be sent to Telegram on trigger?',
    quickModalSingleHint: 'Only this timeframe snapshot will be sent.',
    quickModalMultiHint: 'Selected timeframes are combined into one snapshot.',
    quickModalConfirm: 'Set Alarm',
    quickModalCancel: 'Cancel',
    quickModalSaving: 'Saving...',
    quickTextOnlyLabel: 'Text Message Only (No Chart Image)',
    quickTextOnlyHint: 'Sends a clean text alert to Telegram on trigger without rendering a chart image.',
    pinnedPriceConfirm: 'Set @',
    mobileQuickAlarmBtn: 'Quick Alarm',
    high24hLabel: '24h High',
    low24hLabel: '24h Low',
    vol24hLabel: '24h Vol',
    feedLabel: 'Feed',
  },
  watchlist: {
    title: 'Watchlist',
    symbolsUnit: 'pairs',
    searchPlaceholder: 'Search coin (e.g. SUI)...',
    addPlaceholder: 'Add ticker (e.g. WIF)',
    addBtn: 'Add',
    addTooltip: 'Add to watchlist',
    emptySearch: 'No matching pairs found.',
    removeTooltip: 'Remove from watchlist',
    notFound: 'Symbol not found',
    newWatchlistTooltip: 'Create new watchlist',
    renameWatchlistTooltip: 'Rename watchlist',
    deleteWatchlistTooltip: 'Delete watchlist',
    createModalTitle: 'New Watchlist',
    watchlistNamePlaceholder: 'Name (e.g. Scalp, Longs...)',
    copyCurrentLabel: 'Copy coins from current list',
    createBtn: 'Create',
    cancelBtn: 'Cancel',
    saveNameTooltip: 'Save name',
    emptyWatchlist: 'This watchlist is empty yet. Add any coin above.',
    emptyFlagFilter: 'No coins tagged with this flag color.',
    flagAll: 'All',
    flagSetTooltip: 'Tag coin with color flag',
    flagClearTooltip: 'Clear flag',
    watchlistCreatedToast: 'Watchlist created.',
    watchlistRenamedToast: 'Watchlist renamed.',
    watchlistDeletedToast: 'Watchlist deleted.',
  },
  watchlistAnalysis: {
    title: 'Dedicated Watchlist & Coin Analysis',
    subtitle: 'Save coins, inspect their dedicated live chart, plot key levels, and store your technical analysis notes.',
    addCoinPlaceholder: 'Save new coin (e.g. SOL, PEPE, WIF)...',
    addCoinBtn: 'Save Coin',
    addingCoinBtn: 'Checking...',
    searchPlaceholder: 'Search pairs or analysis notes...',
    statSaved: 'Saved Coins',
    statAnalyzed: 'Analyzed',
    statBullish: 'Bullish',
    statBearish: 'Bearish',
    statReady: 'Ready',
    statAlarms: 'Active Alarms',
    filterAll: 'All',
    filterAnalyzed: 'Analyzed',
    biasBullish: 'Bullish',
    biasBearish: 'Bearish',
    biasNeutral: 'Neutral',
    biasWatching: 'Watching',
    stageResearch: 'Research',
    stageWatching: 'Watching',
    stageReady: 'Ready',
    stageEntered: 'Entered',
    colPair: 'Pair / Flag',
    colPrice: 'Live Price & 24h',
    colPlan: 'Bias & Setup',
    colLevels: 'Entry / Target / R:R',
    colActions: 'Actions',
    noAnalysisYet: 'No analysis saved',
    openChartBtn: 'Open Chart',
    removeCoinTooltip: 'Remove coin from this watchlist',
    emptyCoinsTitle: 'No coins saved in this watchlist yet',
    emptyCoinsHint: 'Enter any ticker above (e.g. BTC, SUI, SOL) to save it and start writing your analysis.',
    emptyFilterTitle: 'No coins match your current search or filter.',
    studioTitle: 'Technical Analysis Studio',
    studioSubtitle: 'Record market bias, key price levels, and trade plan for this coin',
    selectCoinPrompt: 'Select any saved coin from the list to view or edit its analysis.',
    biasLabel: 'Market Bias',
    stageLabel: 'Setup Stage',
    timeframeLabel: 'Analysis Timeframe',
    levelsTitle: 'Key Price Levels (USDT)',
    entryLabel: 'Entry Zone',
    takeProfitLabel: 'Take Profit',
    stopLossLabel: 'Stop Loss',
    supportLabel: 'Key Support',
    resistanceLabel: 'Key Resistance',
    useLivePriceBtn: 'Use Live',
    setAlarmAtLevelTooltip: 'Set a quick price alarm at this level',
    rrRatioLabel: 'Risk / Reward (R:R)',
    distanceFromLiveLabel: 'Distance from Live',
    range24hLabel: '24h Range',
    notesLabel: 'Technical Analysis, Structure & Invalidation Notes',
    notesPlaceholder: 'e.g. 4H BOS confirmed above resistance, waiting for demand retest with volume confirmation...',
    saveBtn: 'Save Analysis',
    savingBtn: 'Saving...',
    clearBtn: 'Clear Analysis',
    unsavedHint: 'Unsaved changes',
    savedToast: 'Coin analysis saved.',
    clearedToast: 'Coin analysis cleared.',
    saveErrorToast: 'Failed to save coin analysis.',
    lastUpdatedPrefix: 'Updated:',
    activeAlarmsTitle: 'Active Alarms for This Coin',
    noActiveAlarms: 'No active price alarms for this coin.',
    addAlarmBtn: 'Add Alarm',
    pickFromChartTooltip: 'Click on chart to pick price for this level',
    pickFromChartBannerPrefix: 'Click anywhere on the chart to set:',
    toggleLevelsTooltip: 'Show / hide analysis lines on chart',
    refreshChartTooltip: 'Refresh chart',
    drawCursor: 'Cursor / Select & Drag Line (Esc)',
    drawTrendline: 'Trend Line',
    drawRay: 'Trend Ray',
    drawExtended: 'Extended Line',
    drawHLine: 'Horizontal Line',
    drawHRay: 'Horizontal Ray',
    drawVLine: 'Vertical Line',
    drawChannel: 'Parallel Channel',
    drawFib: 'Fib Retracement',
    drawRange: 'Price Range Measure',
    drawMagnet: 'Candle OHLC Magnet Snap',
    drawToggleVisibility: 'Show / hide drawn lines',
    drawUndo: 'Undo last change (Ctrl+Z)',
    drawDeleteSelected: 'Delete selected drawing (Delete)',
    drawClearAll: 'Clear all drawings for this coin',
    drawLineStyle: 'Toggle solid / dashed',
    drawHint2Pts: 'Click 2 points on chart',
    drawHint3Pts: 'Click 2 base points, then channel width',
    drawHint1Pt: 'Click anywhere on chart',
    symbolSearchTitle: 'Symbol Search',
    symbolSearchPlaceholder: 'Search ticker or coin name (e.g. BTC, SUI, PEPE, AAVE)...',
    symbolSearchEmpty: 'No matching pairs. Type a ticker symbol and press Enter.',
    openChartAction: 'Open Chart',
    addToListAction: 'Add to Watchlist',
    inWatchlistBadge: 'Saved',
    indicatorsBtn: 'Indicators',
    indicatorsTitle: 'Indicators (TradingView Standard)',
    indicatorsSearchPlaceholder: 'Search indicator (SMA, EMA, RSI, Volume)...',
    activeIndicatorsLabel: 'Active on Chart',
    addMaBtn: 'Add Moving Average',
    indicatorSettingsTitle: 'Indicator Settings',
    indInputsTab: 'Inputs',
    indStyleTab: 'Style',
    indTypeLabel: 'MA Method',
    indLengthLabel: 'Length',
    indSourceLabel: 'Source',
    indOffsetLabel: 'Offset',
    indMaTypeLabel: 'RSI MA Type',
    indMaLengthLabel: 'RSI MA Length',
    indOverboughtLabel: 'Upper Band (Overbought)',
    indOversoldLabel: 'Lower Band (Oversold)',
    indColorLabel: 'Line Color',
    indMaColorLabel: 'MA Line Color',
    indWidthLabel: 'Thickness',
    indResetDefaults: 'Reset TradingView Defaults',
    indDoneBtn: 'Save',
    alertsBtn: 'Alert',
    alertsModalTitle: 'My Alarms',
    alertsAllCoinsTab: 'All Coins',
    alertsCurrentCoinTab: 'Current Coin',
    alertsTriggeredTab: 'Triggered',
    alertsEmptyState: 'No alarms in this view.',
    alertsCoinsSummaryLabel: 'Coins with active alarms:',
    alertsShowOnChartLabel: 'Show alarm lines on chart',
    redoTooltip: 'Redo drawing (Ctrl+Y)',
    pinToolsTitle: 'Pin Favorite Tools to Floating Bar',
    toggleFavBarTooltip: 'Show / hide pinned floating toolbar',
    favBarPinMenuTooltip: 'Pin / unpin tools',
    colSymbol: 'Symbol',
    colLast: 'Last',
    colChg: 'Chg',
    colChgPct: 'Chg%',
    collapseWatchlistTooltip: 'Hide Watchlist panel',
    expandWatchlistTooltip: 'Show Watchlist panel',
    resizeDividerTooltip: 'Drag to resize chart & watchlist width',
  },
  alarmPanel: {
    accountLabel: 'Account:',
    logout: 'Sign Out',
    createTitlePrefix: 'Create Alarm for',
    botNotConnected: 'Telegram bot is not connected yet.',
    configureBot: 'Configure Bot',
    conditionLabel: 'Trigger Condition',
    above: 'Above',
    below: 'Below',
    targetPriceLabel: 'Target Price (USDT)',
    noteLabel: 'Note (Optional)',
    notePlaceholder: 'e.g. Take profit #1',
    timeframesLabel: 'Alert Snapshot Timeframes',
    timeframesHint: 'Combined into one Telegram chart image',
    tf1m: '1m',
    tf5m: '5m',
    tf15m: '15m',
    tf30m: '30m',
    tf1h: '1H',
    tf4h: '4H',
    tf1d: 'Daily',
    tf1w: 'Weekly',
    tf1M: 'Monthly',
    submitting: 'Saving...',
    submitBtn: 'Set Alarm',
    invalidTargetPrice: 'Please enter a valid target price.',
    coinsAlarmsPrefix: 'Alarms for',
    itemsCountSuffix: 'items',
    noCoinAlarmsPrefix: 'No alarms set for',
    noCoinAlarmsHint: 'Click on the chart or enter a target price above.',
    testTooltip: 'Send test alert to Telegram',
    deleteTooltip: 'Delete alarm',
    deliveryModeLabel: 'Telegram Alert Format',
    modeChartBtn: 'Chart Snapshot + Text',
    modeTextOnlyBtn: 'Text Message Only',
    textOnlyHint: 'Sends an instant Telegram text notification only when triggered (no chart PNG attached).',
    textOnlyBadge: '💬 Text Message Only',
    indicatorsLabel: 'Indicators on Chart Snapshot (Separate)',
    sma7Btn: 'SMA 7',
    rsiBtn: 'RSI (14)',
  },
  allAlarms: {
    title: 'Overall Status & Alarm Management',
    subtitle: 'Live synchronized view of every alarm created, moved, triggered, or deleted across the web chart and Telegram bot.',
    total: 'Total Alarms',
    active: 'Active (On Chart)',
    triggered: 'Triggered',
    onChartNote: 'Monitoring live on chart',
    clearedFromChartNote: 'Triggered once & cleared from chart',
    filterPlaceholder: 'Filter by ticker or note...',
    filterAll: 'All',
    clearTriggeredBtn: 'Clear Triggered',
    emptyNone: 'You have not created any price alarms yet.',
    emptyFiltered: 'No alarms match this filter.',
    emptyHint: 'Once created on the chart or via Telegram, all updates sync here automatically.',
    createFirstBtn: 'Create First Alarm',
    colSymbol: 'Pair',
    colCondition: 'Condition & Snapshots',
    colTarget: 'Target Price',
    colCurrent: 'Live Price / Dist',
    colStatus: 'Status',
    colNoteTime: 'Note / Time',
    colActions: 'Actions',
    viewChartTooltip: 'View on chart',
    editPriceTooltip: 'Edit & move target price',
    savePriceTooltip: 'Save new target price',
    cancelEditTooltip: 'Cancel',
    newAlarmForCoinTooltip: 'Set a new alarm for this coin',
    testTooltip: 'Send test alert to Telegram',
    deleteTooltip: 'Delete alarm',
    activityTitle: 'Recent Connected Activity (Created, Moved & Triggered)',
    activityViewAll: 'Full Telegram History',
    activityEmpty: 'No alarm activity yet. Creating, moving, or triggering an alarm appears here in real time.',
  },
  logs: {
    title: 'Telegram Notification Logs',
    totalEvents: 'Total Events',
    sent: 'Delivered',
    failed: 'Failed',
    clearBtn: 'Clear History',
    emptyTitle: 'No Telegram notifications sent yet.',
    emptyHint: 'Delivery status appears here whenever an alarm triggers, moves, or sends a test message.',
    statusSent: 'Delivered',
    statusFailed: 'Failed',
  },
  telegramSettings: {
    title: 'Telegram Bot Settings & Access',
    subtitle: 'Configure your bot token and destination Chat ID, monitor connection health, and manage /start login and bot commands in one place.',
    connected: 'Bot Connected',
    needsToken: 'Bot Token Required',
    summaryBotLabel: 'Bot Status',
    summaryDestinationLabel: 'Destination Chat ID',
    summarySessionLabel: 'Web Session',
    notSetYet: 'Not set yet',
    sessionDefaultMode: 'Guest Workspace',
    sessionOwnerPrefix: 'Owner:',
    sessionReady: 'Ready',
    credentialsTitle: 'Bot Credentials & Destination',
    botTokenLabel: 'Telegram Bot Token',
    tokenPlaceholderExisting: 'Enter a new token to replace the current one',
    tokenHelper: 'Stored securely on the server only; raw tokens are never sent back to the browser.',
    showToken: 'Show token',
    hideToken: 'Hide token',
    chatIdLabel: 'Destination Chat ID',
    detectAutoBtn: 'Auto-Detect Chat ID',
    detecting: 'Searching...',
    chatIdPlaceholder: 'Auto-saved on your first /start in Telegram',
    detectedChatsTitle: 'Recent chats detected from bot updates:',
    saveBtn: 'Save & Verify Bot',
    savingBtn: 'Verifying & Saving...',
    testBtn: 'Send Test Message',
    sendingBtn: 'Sending...',
    savedSuccess: 'Bot verified & persisted! Settings remain active across restarts.',
    saveError: 'Failed to verify Bot Token or Chat ID.',
    detectedSuccessSuffix: 'chats found. Click Save to confirm.',
    detectedError: 'No chats found.',
    testSuccess: 'Test message sent to your Telegram!',
    testError: 'Failed to send test message.',
    guideTitle: 'Setup & One-Tap Integration',
    step1Title: '01. Create a Bot via @BotFather',
    step1Body: 'Message @BotFather in Telegram, run /newbot, and paste your Bot Token here.',
    step2Title: '02. Send /start in Telegram',
    step2Body: 'Open your bot in Telegram and send /start to claim ownership and open the glass menu.',
    step3Title: '03. Instant Approval Alerts',
    step3Body: 'When any new user starts the bot, you immediately receive Approve / Admin / Ban buttons.',
    step4Title: '04. Quick Alerts & Multi-TF Snapshots',
    step4Body: 'Use /set SUI 0.75 to set instant alarms and receive multi-timeframe chart PNGs on hit.',
    commandsTitle: 'Quick Bot Command Reference',
    commandsSubtitle: 'Click any command to copy it to your clipboard',
    copyCmd: 'Copy',
    copiedCmd: 'Copied',
    cmdStartDesc: 'Open main glass panel & Mini App',
    cmdHelpDesc: 'Interactive guide & explanation of all bot commands',
    cmdChartDesc: 'Live chart snapshot & price (or send coin name directly)',
    cmdManageDesc: 'Browse alarms & live chart snapshots',
    cmdSetDesc: 'Set instant alert at target price (optional TF or text-only)',
    cmdUsersDesc: 'Glass user, admin, ban & pardon panel',
    cmdAddDesc: 'Authorize a user by numeric ID or @username',
    cmdAdminDesc: 'Promote a user to bot admin',
    cmdUnadminDesc: 'Demote an admin back to regular user (Owner only)',
    cmdBanDesc: 'Restrict / ban a user account',
    cmdPardonDesc: 'Pardon & restore a banned user',
    cmdSiteDesc: 'Get direct site, Mini App & Trade Excel launcher',
    cmdAlarmsDesc: 'Quick summary of active price alarms',
    cmdClearDesc: 'Clear all your alarms with confirmation',
    cmdMyidDesc: 'Show your Telegram Chat ID and permission role',
    cmdLangDesc: 'Sync language across web & bot',
    cmdThemeDesc: 'Sync Dark / Light appearance',
    publicUrlTitle: 'Public Website Link for Telegram Bot',
    publicUrlSubtitle: 'Enter your shared/public URL so Telegram bot buttons (/start, /site, menu button, and alerts) open this exact site directly.',
    publicUrlLabel: 'Public Site URL',
    publicUrlPlaceholder: 'https://your-public-app-url.run.app',
    publicUrlUseCurrentBtn: 'Use Current URL',
    publicUrlSaveBtn: 'Save Public Link',
    publicUrlSavingBtn: 'Saving...',
    publicUrlSendBtn: 'Send Site Link to Telegram',
    publicUrlSendingBtn: 'Sending...',
    publicUrlActiveLabel: 'Active bot link:',
    publicUrlAutoLabel: 'Auto-detected origin (save your shared URL for reliable access)',
    publicUrlHttpsHint: 'Use an https:// URL for Telegram in-app Mini App buttons. Tap Send Site Link to receive a direct launcher in Telegram.',
    publicUrlSavedSuccess: 'Public link saved and synced with your Telegram bot menu!',
    publicUrlSaveError: 'Please enter a valid public URL starting with https://.',
    publicUrlSentSuccess: 'Site launcher sent to your Telegram chat!',
    publicUrlSendError: 'Failed to send site link to Telegram.',
  },
  telegramLogin: {
    connectFirstTitle: 'Connect Telegram Bot First',
    connectFirstBody: 'To sign in with Telegram and receive price alerts, configure your @BotFather token in Telegram Settings.',
    goSettingsBtn: 'Open Telegram Settings',
    loginTitle: 'Sign In with Telegram',
    loginBodyPrefix: 'Open your Telegram bot and send',
    loginBodySuffix: '. Your bot will immediately reply with the login menu.',
    connectedBotLabel: 'Connected Bot:',
    openBotBtn: 'Open Bot & Send /start',
    refreshCodeBtn: 'Generate New Login Code',
    preparingBtn: 'Preparing...',
    hintFooter: 'After sending /start, tap Approve in Telegram to unlock this session automatically.',
    challengeError: 'Failed to start Telegram login challenge.',
    networkError: 'Server connection error.',
    authGateTitle: 'Private Telegram Sign-In Required',
    authGateSubtitle: 'Every user gets an isolated chart workspace, watchlists, and personal alerts. Start the bot to sign in or request owner approval.',
    blockedPendingTitle: 'Awaiting Main Owner Approval',
    blockedPendingBody: 'Your access request was delivered to the main owner. Once approved in Telegram, this workspace unlocks automatically.',
    blockedBannedTitle: 'Access Restricted',
    blockedBannedBody: 'Your Telegram account has been restricted by the main owner.',
    ownerClaimTitle: 'Claim Primary Owner ID',
    ownerClaimBody: 'Enter your numeric Telegram ID to register as the main owner. A 6-digit verification code and one-tap confirm button will be sent to your Telegram immediately.',
    ownerClaimSubmitBtn: 'Claim Owner & Send Verification Code',
    idLoginTitle: 'Direct Sign-In with Telegram ID',
    idLoginBody: 'Enter your numeric Telegram ID to receive a 6-digit login code and one-tap approval button directly from the bot.',
    idInputLabel: 'Telegram Numeric ID',
    idInputPlaceholder: 'e.g. 123456789',
    idHelperText: 'Send /myid to the bot (or check @userinfobot) to see your numeric Telegram ID.',
    idSubmitBtn: 'Send Verification Code',
    sendingCodeBtn: 'Sending code...',
    otpSentBannerOwner: 'Owner verification code sent to your Telegram! Enter the 6-digit code below OR tap the Confirm Owner button in Telegram:',
    otpSentBannerLogin: 'Login code sent to your Telegram! Enter the 6-digit code below OR tap Approve in Telegram:',
    otpInputLabel: '6-Digit Verification Code',
    otpVerifyBtn: 'Verify Code & Enter Site',
    verifyingCodeBtn: 'Verifying...',
    changeIdBtn: 'Change ID / Resend',
    needsBotStartTitle: 'Start the Bot Once in Telegram',
    needsBotStartBody: 'Telegram requires you to send /start to the bot once before it can message you. Tap below and send /start — this page will unlock automatically.',
    needsBotStartOpenBtn: 'Open Bot & Send /start',
    retrySendCodeBtn: 'I Sent /start — Resend Code',
    orDivider: 'Or quick sign-in via Telegram',
  },
  ownerReport: {
    title: 'Owner Activity & Access Report',
    subtitle: 'Monitor every user, approve or ban incoming bot requests, and inspect live activity across web and Telegram.',
    refreshBtn: 'Refresh Report',
    clearAuditBtn: 'Clear Activity Log',
    clearAuditConfirmBtn: 'Confirm Clear',
    totalUsers: 'Total Users',
    pendingUsers: 'Pending Approval',
    activeAlarms: 'Active Alarms',
    totalEvents: 'Logged Events',
    usersSectionTitle: 'Users, Pending Approvals & Access Control',
    usersEmpty: 'No extra users recorded yet beyond the primary owner.',
    colUser: 'User',
    colRole: 'Role / Status',
    colUsage: 'Alarms & Lists',
    colLastSeen: 'Last Seen',
    colActions: 'Actions',
    roleOwner: 'Main Owner',
    roleAdmin: 'Admin',
    roleMember: 'Approved User',
    rolePending: 'Pending',
    roleBanned: 'Banned',
    allowBtn: 'Approve',
    makeAdminBtn: 'Make Admin',
    demoteBtn: 'Set Member',
    banBtn: 'Ban',
    pardonBtn: 'Unban',
    removeBtn: 'Remove',
    removeConfirmBtn: 'Confirm Remove',
    alarmsLabel: 'active alarms',
    watchlistsLabel: 'watchlists',
    auditSectionTitle: 'Live User Activity Feed (Bot & Web)',
    auditEmpty: 'No user activity logged yet.',
    searchUsersPlaceholder: 'Search name, @username, or ID...',
    filterAll: 'All',
    sourceBot: 'Bot',
    sourceWeb: 'Web',
    sourceSystem: 'System',
    roleUpdatedToast: 'User access updated and notified in Telegram.',
    userRemovedToast: 'User removed from access list.',
    auditClearedToast: 'Activity log cleared.',
    actions: {
      bot_start: 'Bot Started (/start)',
      bot_start_pending: 'New Approval Request (/start)',
      login_web: 'Browser Sign-In',
      login_webapp: 'Mini App Sign-In',
      logout: 'Signed Out',
      user_role_change: 'Role Changed',
      user_removed: 'User Removed',
      alarm_created: 'Alarm Created',
      alarm_moved: 'Alarm Moved',
      alarm_triggered: 'Alarm Triggered',
      alarm_deleted: 'Alarm Deleted',
      alarms_cleared: 'Alarms Cleared',
      watchlist_changed: 'Watchlist Updated',
      site_link_sent: 'Site Link Sent',
      admin_config_updated: 'Admin Settings Updated',
    },
  },
  toasts: {
    welcomePrefix: 'Welcome',
    welcomeSuffix: '! Signed in successfully.',
    loggedOut: 'Signed out.',
    loginExpired: 'Login link expired. Send /start again.',
    loginVerifyError: 'Failed to verify Telegram login link.',
    watchlistAddedSuffix: 'added to watchlist.',
    alarmCreatedSuffix: 'set.',
    alarmMovedMid: 'moved to',
    alarmMovedSuffix: 'and sent to Telegram.',
    alarmMoveError: 'Failed to move alarm.',
    alarmDeleted: 'Alarm deleted.',
    testSent: 'Test alert delivered to Telegram.',
    testFailed: 'Failed to deliver Telegram message.',
    testError: 'Error sending test alert.',
    logsCleared: 'Notification history cleared.',
    priceSelectedPrefix: 'Target price',
    priceSelectedSuffix: 'picked from chart.',
    serverError: 'Server connection error',
  },
};

export function getTranslations(lang: AppLanguage): Translations {
  return lang === 'en' ? EN : FA;
}
