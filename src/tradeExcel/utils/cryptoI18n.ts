export type AppLang = 'fa' | 'en';

export interface CryptoLabels {
  brand: string;
  exportExcel: string;
  fullscreenEnter: string;
  fullscreenExit: string;

  modeLive: string;
  modeBacktest: string;
  modeForward: string;
  modeProp: string;

  navCryptoShort: string;
  navAnalytics: string;
  navCalculator: string;
  navSettings: string;
  rowsWord: string;

  capitalShort: string;
  balanceShort: string;
  netPnlShort: string;

  newPosition: string;
  resetBtn: string;
  clearBtn: string;
  resetConfirm: string;
  clearConfirm: string;
  yes: string;
  cancel: string;
  dismiss: string;
  closeBtn: string;

  filterAll: string;
  sideLong: string;
  sideShort: string;
  statusAll: string;
  statusOpen: string;
  statusWin: string;
  statusLoss: string;
  statusBEShort: string;

  edit: string;
  duplicate: string;
  del: string;
  viewModeLabel: string;
  viewTable: string;
  viewCards: string;

  emptyTitle: string;
  emptyDesc: string;
  emptySearchTitle: string;
  emptySearchDesc: string;
  addFirst: string;
  clearFilters: string;

  groupPosition: string;
  groupDateTime: string;
  groupExec: string;
  groupPsych: string;
  groupConfirm: string;
  groupRisk: string;

  cols: {
    day: string;
    month: string;
    year: string;
    hour: string;
    minute: string;
    exchange: string;
    coin: string;
    touches: string;
    strategy: string;
    side: string;
    entryPrice: string;
    margin: string;
    leverage: string;
    size: string;
    orderType: string;
    timeframe: string;
    fee: string;
    mindset: string;
    total2: string;
    btcD: string;
    usdtD: string;
    marketTrend: string;
    sma: string;
    session: string;
    btcPair: string;
    rsi: string;
    volume: string;
    candleShape: string;
    stopLoss: string;
    takeProfit: string;
    rr: string;
    exitPrice: string;
    partialPct: string;
    remainingPct: string;
    remainingSize: string;
    status: string;
    pnl: string;
    images: string;
    notes: string;
  };

  orderTypes: {
    Limit: string;
    Market: string;
    'Stop Buy': string;
    'Stop Sell': string;
  };

  confirmTooltip: string;
  confirmPass: string;
  confirmFail: string;
  confirmUptrend: string;
  confirmRange: string;
  confirmDowntrend: string;
  confirmUptrendShort: string;
  confirmRangeShort: string;
  confirmDowntrendShort: string;
  confirmAddPlaceholder: string;
  confirmAddBtn: string;
  confirmDeleteItem: string;
  confirmResetDefaults: string;
  confirmEmptyChecklist: string;
  confirmSummary: string;

  photoSingular: string;
  photoPlural: string;
  addPhoto: string;
  addNotes: string;
  notesEmpty: string;
  editNotesPhotosBtn: string;
  editPositionBtn: string;

  totalPositions: string;
  winRateLabel: string;

  partialClosedLabel: string;
  partialRemainLabel: string;
  partialOrigSizeLabel: string;
  partialRemainMarginLabel: string;
  partialPnlLabel: string;
  partialSectionTitle: string;
  partialQuickPresets: string;
  partialAddBtn: string;
  partialEmptyHint: string;
  partialPercentLabel: string;
  partialPriceLabel: string;
  partialFeeLabel: string;
  partialNoteLabel: string;

  modalNewTitle: string;
  modalEditTitle: string;
  modalSubtitle: string;
  sec1: string;
  stampNow: string;
  fieldDay: string;
  fieldMonth: string;
  fieldYear: string;
  fieldHour: string;
  fieldMinute: string;
  selectOpt: string;
  sec2: string;
  sizeLabel: string;
  fieldExchange: string;
  phExchange: string;
  fieldCoin: string;
  phCoin: string;
  fieldTouches: string;
  phTouches: string;
  fieldStrategy: string;
  phStrategy: string;
  fieldSide: string;
  fieldOrderType: string;
  fieldTimeframe: string;
  fieldEntry: string;
  phEntry: string;
  fieldMargin: string;
  phMargin: string;
  fieldLeverage: string;
  phLeverage: string;
  fieldFee: string;
  phFee: string;
  fieldMindset: string;
  phMindset: string;
  mindsetQuickLabel: string;
  mindsetPresets: string[];
  sec3: string;
  confirmItems: {
    total2: string;
    btcD: string;
    usdtD: string;
    marketTrend: string;
    sma: string;
    session: string;
    btcPair: string;
    rsi: string;
    volume: string;
    candleShape: string;
  };
  sec4: string;
  fieldSL: string;
  phSL: string;
  fieldTP: string;
  phTP: string;
  fieldExit: string;
  phExit: string;
  fieldStatus: string;
  sec5: string;
  fieldNotes: string;
  phNotes: string;
  uploadProcessing: string;
  uploadDropTitle: string;
  uploadDropSub: string;
  uploadBrowse: string;
  uploadError: string;
  saveAndAdd: string;
  saveChanges: string;
  savePosition: string;

  viewerTitle: string;
  viewerPrev: string;
  viewerNext: string;
  viewerEmpty: string;
  viewerRemove: string;
  viewerShare: string;
  viewerCopy: string;
  viewerCopied: string;
  viewerDownload: string;
  viewerTelegram: string;
  viewerSending: string;
  viewerShareReady: string;
  viewerDownloaded: string;
  viewerCopiedHint: string;
  viewerTelegramSent: string;
  viewerTelegramFailed: string;
  notesSaved: string;
  saveNotes: string;

  pnlCardBtn: string;
  pnlCardTitle: string;
  pnlCardSubtitle: string;
  pnlCardShowDollar: string;
  pnlCardStyleCertificate: string;
  pnlCardStyleTerminal: string;
  pnlCardStyleGlass: string;
  pnlCardStyleSwiss: string;
  pnlCardPickHint: string;
  pnlCardLongHint: string;
  pnlCardSavedHint: string;
  pnlCardCopiedHint: string;
  pnlCardCopy: string;
  pnlCardCopied: string;
  pnlCardShare: string;
  pnlCardDownload: string;
  pnlCardTelegram: string;
  pnlCardSending: string;
  pnlCardTelegramSent: string;
  pnlCardTelegramFailed: string;

  shareBtn: string;
  shareSelectedBtn: string;
  shareFilteredBtn: string;
  shareModalTitle: string;
  shareModalSubtitle: string;
  shareScopeLabel: string;
  shareScopeAll: string;
  shareScopeFiltered: string;
  shareScopeSelected: string;
  shareHideAmounts: string;
  shareHideAmountsHint: string;
  shareTelegramGroup: string;
  shareExternalGroup: string;
  shareSendXlsxTelegram: string;
  shareSendSummaryTelegram: string;
  shareExternalXlsx: string;
  shareExternalText: string;
  shareCopyText: string;
  shareDownloadXlsx: string;
  shareDownloadCsv: string;
  shareSentTelegramXlsx: string;
  shareSentTelegramSummary: string;
  shareTelegramFailed: string;
  shareFileReady: string;
  shareWebViewFallback: string;
  shareCopied: string;
  shareNoRows: string;
  shareSending: string;
  sharePreviewTrades: string;
  sharePreviewWinRate: string;
  sharePreviewNetPnl: string;

  analyticsBaseLabel: string;
  analyticsOpenPartialLabel: string;
  analyticsSelectedBadge: string;
  analyticsCount: string;
  analyticsWinRate: string;
  analyticsPFShort: string;
  analyticsProfitFactor: string;
  analyticsTotalFees: string;
  analyticsTotalMargin: string;
  analyticsCurrentBalance: string;
  analyticsMaxDrawdown: string;
  analyticsAvgRR: string;
  analyticsEquityCurve: string;
  analyticsEmptyDesc: string;
  analyticsNeedClosed: string;
  analyticsByCoin: string;
  analyticsCoin: string;
  analyticsPnl: string;
  analyticsNoClosed: string;
  analyticsBySideExchange: string;
  analyticsCategory: string;
  analyticsAvgWin: string;
  analyticsAvgLoss: string;
  analyticsBestTrade: string;
  analyticsWorstTrade: string;
  analyticsWinsWord: string;
  analyticsLossesWord: string;
  analyticsOpenWord: string;
  kpiPositions: string;
  kpiWinRate: string;
  kpiMarginFees: string;
  kpiNetPnl: string;

  settingsTitle: string;
  settingsSubtitle: string;
  settingsAppearance: string;
  settingsThemeDesc: string;
  settingsDarkMode: string;
  settingsLightMode: string;
  settingsLanguage: string;
  settingsLangDesc: string;
  settingsEnglish: string;
  settingsPersian: string;
  settingsAccount: string;
  settingsAccountDesc: string;
  settingsApplyBalance: string;
  settingsSaved: string;
  settingsBalanceError: string;
  settingsImportExport: string;
  settingsImportExportDesc: string;
  settingsTargetSection: string;
  importBtn: string;
  importSuccess: string;
  importError: string;
  settingsData: string;
  settingsDataDesc: string;
  settingsResetSample: string;
  settingsResetConfirm: string;
}

export const CRYPTO_LABELS: Record<AppLang, CryptoLabels> = {
  fa: {
    brand: 'اکسل ترید',
    exportExcel: 'خروجی اکسل',
    fullscreenEnter: 'تمام‌صفحه',
    fullscreenExit: 'خروج از تمام‌صفحه',

    modeLive: 'اکسل ترید',
    modeBacktest: 'بک‌تست',
    modeForward: 'فوروارد تست',
    modeProp: 'پراپ',

    navCryptoShort: 'اکسل کریپتو',
    navAnalytics: 'تحلیل عملکرد',
    navCalculator: 'ماشین حساب',
    navSettings: 'تنظیمات',
    rowsWord: 'ردیف',

    capitalShort: 'سرمایه:',
    balanceShort: 'موجودی:',
    netPnlShort: 'سود خالص:',

    newPosition: 'پوزیشن جدید',
    resetBtn: 'پاک‌سازی',
    clearBtn: 'پاک‌سازی',
    resetConfirm: 'همه ردیف‌ها پاک شوند؟',
    clearConfirm: 'همه ردیف‌ها پاک شوند؟',
    yes: 'بله',
    cancel: 'لغو',
    dismiss: 'بستن',
    closeBtn: 'بستن',

    filterAll: 'همه',
    sideLong: 'لانگ',
    sideShort: 'شورت',
    statusAll: 'همه وضعیت‌ها',
    statusOpen: 'باز',
    statusWin: 'سود',
    statusLoss: 'ضرر',
    statusBEShort: 'سر به سر',

    edit: 'ویرایش',
    duplicate: 'کپی',
    del: 'حذف',
    viewModeLabel: 'حالت نمایش',
    viewTable: 'جدول',
    viewCards: 'کارت‌ها',

    emptyTitle: 'هنوز پوزیشنی ثبت نشده است',
    emptyDesc: 'اولین معامله خود را ثبت کنید تا سود و ضرر، R:R و نمودار رشد سرمایه به‌صورت خودکار محاسبه شود.',
    emptySearchTitle: 'معامله‌ای با این فیلتر پیدا نشد',
    emptySearchDesc: 'فیلترهای جهت یا وضعیت را پاک کنید تا همه پوزیشن‌ها نمایش داده شوند.',
    addFirst: 'ثبت اولین پوزیشن',
    clearFilters: 'پاک کردن فیلترها',

    groupPosition: 'پوزیشن',
    groupDateTime: 'تاریخ و زمان',
    groupExec: 'اجرا و مدیریت حجم',
    groupPsych: 'روانشناسی',
    groupConfirm: 'وضعیت تاییدیه‌های ورود',
    groupRisk: 'ریسک، تارگت و نتیجه',

    cols: {
      day: 'روز',
      month: 'ماه',
      year: 'سال',
      hour: 'ساعت',
      minute: 'دقیقه',
      exchange: 'صرافی',
      coin: 'ارز',
      touches: 'تاچ',
      strategy: 'استراتژی',
      side: 'جهت',
      entryPrice: 'ورود',
      margin: 'مارجین ($)',
      leverage: 'لوریج',
      size: 'حجم ($)',
      orderType: 'نوع سفارش',
      timeframe: 'تایم‌فریم',
      fee: 'کارمزد ($)',
      mindset: 'حال روحی',
      total2: 'TOTAL2',
      btcD: 'BTC.D',
      usdtD: 'USDT.D',
      marketTrend: 'روند',
      sma: 'SMA',
      session: 'سشن',
      btcPair: 'جفت BTC',
      rsi: 'RSI',
      volume: 'حجم',
      candleShape: 'کندل',
      stopLoss: 'حد ضرر',
      takeProfit: 'حد سود',
      rr: 'R:R',
      exitPrice: 'خروج',
      partialPct: 'سیو سود (%)',
      remainingPct: 'مانده (%)',
      remainingSize: 'حجم مانده ($)',
      status: 'وضعیت',
      pnl: 'سود خالص ($)',
      images: 'چارت‌ها',
      notes: 'یادداشت',
    },

    orderTypes: {
      Limit: 'لیمیت',
      Market: 'مارکت',
      'Stop Buy': 'استاپ بای',
      'Stop Sell': 'استاپ سل',
    },

    confirmTooltip: 'دوبار کلیک برای تغییر بین صعودی / رنج / نزولی / خالی',
    confirmPass: 'تایید',
    confirmFail: 'رد',
    confirmUptrend: 'صعودی (Uptrend)',
    confirmRange: 'رنج (Range)',
    confirmDowntrend: 'نزولی (Downtrend)',
    confirmUptrendShort: 'صعودی',
    confirmRangeShort: 'رنج',
    confirmDowntrendShort: 'نزولی',
    confirmAddPlaceholder: 'نام مورد جدید (مثلاً BTC یا نقدینگی)...',
    confirmAddBtn: 'افزودن مورد',
    confirmDeleteItem: 'حذف این مورد از چک‌لیست',
    confirmResetDefaults: 'بازگردانی پیش‌فرض‌ها',
    confirmEmptyChecklist: 'موردی در چک‌لیست نیست. از بالا مورد جدید اضافه کنید یا پیش‌فرض‌ها را برگردانید.',
    confirmSummary: 'دوبار کلیک روی هر سلول برای ویرایش سریع',

    photoSingular: 'عکس',
    photoPlural: 'عکس',
    addPhoto: 'افزودن چارت',
    addNotes: 'افزودن یادداشت',
    notesEmpty: 'هنوز یادداشتی ثبت نشده است.',
    editNotesPhotosBtn: 'یادداشت و عکس‌ها',
    editPositionBtn: 'ویرایش کامل',

    totalPositions: 'کل پوزیشن‌ها:',
    winRateLabel: 'وین‌ریت:',

    partialClosedLabel: 'سیو سود شده',
    partialRemainLabel: 'باقی‌مانده',
    partialOrigSizeLabel: 'حجم اولیه',
    partialRemainMarginLabel: 'مارجین مانده',
    partialPnlLabel: 'سود سیو شده',
    partialSectionTitle: 'سیو سود مرحله‌ای (Partial Close)',
    partialQuickPresets: 'افزودن سریع:',
    partialAddBtn: 'مرحله جدید',
    partialEmptyHint: 'اگر بخشی از معامله را زودتر بسته‌اید، از دکمه‌های بالا درصد و قیمت خروج مرحله‌ای را اضافه کنید.',
    partialPercentLabel: 'درصد (%)',
    partialPriceLabel: 'قیمت خروج',
    partialFeeLabel: 'کارمزد ($)',
    partialNoteLabel: 'برچسب',

    modalNewTitle: 'ثبت پوزیشن جدید',
    modalEditTitle: 'ویرایش پوزیشن',
    modalSubtitle: 'تمام محاسبات حجم، R:R و سود خالص خودکار انجام می‌شود',
    sec1: '۱. تاریخ و زمان',
    stampNow: 'ثبت زمان فعلی',
    fieldDay: 'روز',
    fieldMonth: 'ماه',
    fieldYear: 'سال',
    fieldHour: 'ساعت',
    fieldMinute: 'دقیقه',
    selectOpt: 'انتخاب...',
    sec2: '۲. مشخصات معامله و حجم',
    sizeLabel: 'حجم کل:',
    fieldExchange: 'صرافی',
    phExchange: 'مثلاً Binance',
    fieldCoin: 'ارز (Coin)',
    phCoin: 'BTC/USDT',
    fieldTouches: 'تعداد تاچ',
    phTouches: 'مثلاً 3',
    fieldStrategy: 'استراتژی',
    phStrategy: 'Breakout',
    fieldSide: 'جهت',
    fieldOrderType: 'نوع سفارش',
    fieldTimeframe: 'تایم‌فریم',
    fieldEntry: 'قیمت ورود',
    phEntry: '92400',
    fieldMargin: 'مارجین ($)',
    phMargin: '500',
    fieldLeverage: 'لوریج (x)',
    phLeverage: '10',
    fieldFee: 'کارمزد ($)',
    phFee: '0',
    fieldMindset: 'حال روحی / ذهنیت',
    phMindset: 'آرام و متمرکز',
    mindsetQuickLabel: 'انتخاب سریع حال روحی:',
    mindsetPresets: ['آرام', 'متمرکز', 'مطمئن', 'منظم', 'مضطرب', 'فومو', 'انتقامی', 'عجول'],
    sec3: '۳. چک‌لیست تاییدیه‌های ورود',
    confirmItems: {
      total2: 'TOTAL2',
      btcD: 'BTC.D',
      usdtD: 'USDT.D',
      marketTrend: 'روند بازار',
      sma: 'SMA',
      session: 'سشن',
      btcPair: 'جفت BTC',
      rsi: 'RSI',
      volume: 'حجم',
      candleShape: 'کندل',
    },
    sec4: '۴. تارگت‌ها، خروج و وضعیت',
    fieldSL: 'حد ضرر (SL)',
    phSL: '91600',
    fieldTP: 'حد سود (TP)',
    phTP: '94800',
    fieldExit: 'قیمت خروج نهایی',
    phExit: '94650',
    fieldStatus: 'وضعیت',
    sec5: '۵. یادداشت و تصاویر چارت',
    fieldNotes: 'یادداشت و تحلیل معامله',
    phNotes: 'دلیل ورود، اشتباهات یا نکات مهم معامله را اینجا بنویسید...',
    uploadProcessing: 'در حال بهینه‌سازی تصویر...',
    uploadDropTitle: 'تصویر چارت را اینجا بکشید، پیست (Ctrl+V) کنید یا کلیک کنید',
    uploadDropSub: 'پشتیبانی از PNG / JPG — ذخیره با فشرده‌سازی هوشمند',
    uploadBrowse: 'انتخاب تصویر',
    uploadError: 'خطا در خواندن تصویر انتخاب‌شده.',
    saveAndAdd: 'ذخیره و ثبت بعدی',
    saveChanges: 'ذخیره تغییرات',
    savePosition: 'ذخیره پوزیشن',

    viewerTitle: 'چارت و یادداشت پوزیشن',
    viewerPrev: 'تصویر قبلی',
    viewerNext: 'تصویر بعدی',
    viewerEmpty: 'هنوز تصویری برای این پوزیشن ثبت نشده است',
    viewerRemove: 'حذف تصویر',
    viewerShare: 'اشتراک‌گذاری',
    viewerCopy: 'کپی تصویر',
    viewerCopied: 'کپی شد',
    viewerDownload: 'دانلود',
    viewerTelegram: 'ارسال به تلگرام',
    viewerSending: 'در حال ارسال...',
    viewerShareReady: 'تصویر به برنامه انتخاب‌شده ارسال شد.',
    viewerDownloaded: 'تصویر ذخیره شد؛ می‌توانید در هر اپی ارسال کنید.',
    viewerCopiedHint: 'تصویر در کلیپ‌بورد کپی شد (با Ctrl+V ارسال کنید).',
    viewerTelegramSent: 'تصویر پوزیشن به ربات تلگرام ارسال شد.',
    viewerTelegramFailed: 'ارسال تصویر به تلگرام ناموفق بود.',
    notesSaved: 'ذخیره شد',
    saveNotes: 'ذخیره یادداشت',

    pnlCardBtn: 'کارت سود',
    pnlCardTitle: 'ساخت کارت نتیجه معامله (PnL Card)',
    pnlCardSubtitle: 'قالب دلخواه را انتخاب و با کیفیت بالا ذخیره یا به اشتراک بگذارید',
    pnlCardShowDollar: 'نمایش مبلغ ($)',
    pnlCardStyleCertificate: 'گواهی طلایی',
    pnlCardStyleTerminal: 'ترمینال صرافی',
    pnlCardStyleGlass: 'شیشه‌ای نئون',
    pnlCardStyleSwiss: 'چاپ روشن',
    pnlCardPickHint: 'انتخاب قالب کارت:',
    pnlCardLongHint: 'می‌توانید تصویر را کپی، دانلود یا مستقیماً با دیگر اپ‌ها و تلگرام به اشتراک بگذارید.',
    pnlCardSavedHint: 'تصویر کارت PnL ذخیره شد؛ آماده ارسال در هر اپ است.',
    pnlCardCopiedHint: 'کارت PnL در کلیپ‌بورد کپی شد.',
    pnlCardCopy: 'کپی تصویر',
    pnlCardCopied: 'کپی شد',
    pnlCardShare: 'اشتراک‌گذاری',
    pnlCardDownload: 'دانلود PNG',
    pnlCardTelegram: 'ارسال به تلگرام',
    pnlCardSending: 'در حال ارسال...',
    pnlCardTelegramSent: 'کارت PnL با موفقیت به ربات تلگرام ارسال شد.',
    pnlCardTelegramFailed: 'ارسال کارت PnL به تلگرام ناموفق بود.',

    shareBtn: 'اشتراک‌گذاری',
    shareSelectedBtn: 'اشتراک‌گذاری',
    shareFilteredBtn: 'اشتراک فیلترشده',
    shareModalTitle: 'اشتراک‌گذاری اکسل ترید',
    shareModalSubtitle: 'فایل واقعی اکسل (.xlsx) یا گزارش خلاصه را به تلگرام یا هر برنامه دیگری برای بقیه ارسال کنید',
    shareScopeLabel: 'محدوده پوزیشن‌ها',
    shareScopeAll: 'همه پوزیشن‌ها',
    shareScopeFiltered: 'نتایج فیلتر',
    shareScopeSelected: 'انتخاب‌شده‌ها',
    shareHideAmounts: 'مخفی‌کردن مبالغ دلاری ($)',
    shareHideAmountsHint: 'مقادیر دلاری ورود، مارجین، حجم و سود به *** تغییر می‌کند',
    shareTelegramGroup: 'ارسال مستقیم به ربات تلگرام',
    shareExternalGroup: 'ارسال به دیگران و اپلیکیشن‌ها',
    shareSendXlsxTelegram: 'ارسال فایل اکسل (.xlsx) به تلگرام',
    shareSendSummaryTelegram: 'ارسال گزارش خلاصه متنی به تلگرام',
    shareExternalXlsx: 'اشتراک‌گذاری فایل .xlsx',
    shareExternalText: 'اشتراک‌گذاری گزارش متنی',
    shareCopyText: 'کپی گزارش متنی',
    shareDownloadXlsx: 'دانلود .xlsx',
    shareDownloadCsv: 'دانلود .csv',
    shareSentTelegramXlsx: 'فایل اکسل با موفقیت به تلگرام ارسال شد.',
    shareSentTelegramSummary: 'گزارش خلاصه به تلگرام ارسال شد.',
    shareTelegramFailed: 'ارسال به تلگرام ناموفق بود.',
    shareFileReady: 'فایل اکسل آماده ارسال است.',
    shareWebViewFallback: 'مرورگر داخلی تلگرام اشتراک فایل را مسدود کرد؛ فایل ذخیره شد یا از دکمه تلگرام ارسال کنید.',
    shareCopied: 'گزارش متنی در کلیپ‌بورد کپی شد.',
    shareNoRows: 'هیچ پوزیشنی در این محدوده وجود ندارد.',
    shareSending: 'در حال ارسال...',
    sharePreviewTrades: 'تعداد معامله',
    sharePreviewWinRate: 'وین‌ریت',
    sharePreviewNetPnl: 'سود / ضرر خالص',

    analyticsBaseLabel: 'سرمایه پایه',
    analyticsOpenPartialLabel: 'سیو سود باز',
    analyticsSelectedBadge: 'بخش فعال',
    analyticsCount: 'تعداد',
    analyticsWinRate: 'وین‌ریت',
    analyticsPFShort: 'PF',
    analyticsProfitFactor: 'پرافیت فکتور',
    analyticsTotalFees: 'کل کارمزدها',
    analyticsTotalMargin: 'مجموع مارجین',
    analyticsCurrentBalance: 'موجودی فعلی',
    analyticsMaxDrawdown: 'بیشترین افت سرمایه',
    analyticsAvgRR: 'میانگین R:R:',
    analyticsEquityCurve: 'نمودار رشد سرمایه (Equity Curve)',
    analyticsEmptyDesc: 'هنوز معامله‌ای در این بخش ثبت نشده است.',
    analyticsNeedClosed: 'برای رسم نمودار، حداقل یک معامله بسته یا سیو سود ثبت کنید.',
    analyticsByCoin: 'عملکرد به تفکیک ارز',
    analyticsCoin: 'ارز',
    analyticsPnl: 'سود/ضرر',
    analyticsNoClosed: 'معامله بسته‌ای وجود ندارد.',
    analyticsBySideExchange: 'عملکرد به تفکیک جهت و صرافی',
    analyticsCategory: 'دسته',
    analyticsAvgWin: 'میانگین سود',
    analyticsAvgLoss: 'میانگین ضرر',
    analyticsBestTrade: 'بهترین معامله',
    analyticsWorstTrade: 'بدترین معامله',
    analyticsWinsWord: 'سود',
    analyticsLossesWord: 'ضرر',
    analyticsOpenWord: 'باز',
    kpiPositions: 'تعداد پوزیشن‌ها',
    kpiWinRate: 'نرخ برد (Win Rate)',
    kpiMarginFees: 'مارجین و کارمزد',
    kpiNetPnl: 'سود / ضرر خالص',

    settingsTitle: 'تنظیمات اکسل ترید',
    settingsSubtitle: 'مدیریت سرمایه اولیه هر بخش، ورود/خروجی فایل اکسل و پاک‌سازی داده‌ها',
    settingsAppearance: 'ظاهر برنامه',
    settingsThemeDesc: 'هماهنگ با تم اصلی AlarmView',
    settingsDarkMode: 'حالت تاریک',
    settingsLightMode: 'حالت روشن',
    settingsLanguage: 'زبان رابط کاربری',
    settingsLangDesc: 'هماهنگ با زبان اصلی AlarmView',
    settingsEnglish: 'English',
    settingsPersian: 'فارسی',
    settingsAccount: 'سرمایه اولیه هر بخش',
    settingsAccountDesc: 'سرمایه پایه برای محاسبه درصد بازدهی و نمودار رشد سرمایه',
    settingsApplyBalance: 'ذخیره سرمایه',
    settingsSaved: 'ذخیره شد',
    settingsBalanceError: 'لطفاً مقادیر عددی معتبر (صفر یا مثبت) وارد کنید.',
    settingsImportExport: 'ورود و خروج اکسل (Excel / CSV)',
    settingsImportExportDesc: 'پشتیبان‌گیری یا وارد کردن معاملات از فایل .xlsx یا .csv',
    settingsTargetSection: 'بخش انتخاب‌شده:',
    importBtn: 'وارد کردن فایل',
    importSuccess: 'فایل با موفقیت وارد شد',
    importError: 'ردیف معتبری در فایل پیدا نشد.',
    settingsData: 'پاک‌سازی داده‌های بخش فعال',
    settingsDataDesc: 'تمام معاملات بخش انتخاب‌شده پاک می‌شوند.',
    settingsResetSample: 'پاک‌سازی معاملات',
    settingsResetConfirm: 'مطمئن هستید؟ این عملیات برگشت‌پذیر نیست.',
  },
  en: {
    brand: 'Trade Excel',
    exportExcel: 'Export Excel',
    fullscreenEnter: 'Fullscreen',
    fullscreenExit: 'Exit Fullscreen',

    modeLive: 'Trade Excel',
    modeBacktest: 'Backtest',
    modeForward: 'Forward Test',
    modeProp: 'Prop',

    navCryptoShort: 'Crypto Excel',
    navAnalytics: 'Analytics',
    navCalculator: 'Calculator',
    navSettings: 'Settings',
    rowsWord: 'rows',

    capitalShort: 'Capital:',
    balanceShort: 'Balance:',
    netPnlShort: 'Net PnL:',

    newPosition: 'New Position',
    resetBtn: 'Reset',
    clearBtn: 'Clear',
    resetConfirm: 'Clear all rows?',
    clearConfirm: 'Clear all rows?',
    yes: 'Yes',
    cancel: 'Cancel',
    dismiss: 'Dismiss',
    closeBtn: 'Close',

    filterAll: 'All',
    sideLong: 'Long',
    sideShort: 'Short',
    statusAll: 'All Status',
    statusOpen: 'Open',
    statusWin: 'Win',
    statusLoss: 'Loss',
    statusBEShort: 'BE',

    edit: 'Edit',
    duplicate: 'Duplicate',
    del: 'Delete',
    viewModeLabel: 'View mode',
    viewTable: 'Table',
    viewCards: 'Cards',

    emptyTitle: 'No positions recorded yet',
    emptyDesc: 'Add your first crypto trade to automatically track PnL, R:R, partial closes, and your equity curve.',
    emptySearchTitle: 'No positions match these filters',
    emptySearchDesc: 'Clear side or status filters to view all recorded positions.',
    addFirst: 'Add First Position',
    clearFilters: 'Clear Filters',

    groupPosition: 'Position',
    groupDateTime: 'Date & Time',
    groupExec: 'Execution & Sizing',
    groupPsych: 'Psychology',
    groupConfirm: 'Entry Confirmations',
    groupRisk: 'Risk, Targets & Outcome',

    cols: {
      day: 'Day',
      month: 'Month',
      year: 'Year',
      hour: 'Hour',
      minute: 'Min',
      exchange: 'Exchange',
      coin: 'Coin',
      touches: 'Touches',
      strategy: 'Strategy',
      side: 'Side',
      entryPrice: 'Entry',
      margin: 'Margin ($)',
      leverage: 'Lev (x)',
      size: 'Size ($)',
      orderType: 'Order Type',
      timeframe: 'Timeframe',
      fee: 'Fee ($)',
      mindset: 'Mindset',
      total2: 'TOTAL2',
      btcD: 'BTC.D',
      usdtD: 'USDT.D',
      marketTrend: 'Trend',
      sma: 'SMA',
      session: 'Session',
      btcPair: 'BTC Pair',
      rsi: 'RSI',
      volume: 'Volume',
      candleShape: 'Candle',
      stopLoss: 'Stop Loss',
      takeProfit: 'Take Profit',
      rr: 'R:R',
      exitPrice: 'Exit Price',
      partialPct: 'Partial (%)',
      remainingPct: 'Remain (%)',
      remainingSize: 'Remain Size ($)',
      status: 'Status',
      pnl: 'Net PnL ($)',
      images: 'Charts',
      notes: 'Notes',
    },

    orderTypes: {
      Limit: 'Limit',
      Market: 'Market',
      'Stop Buy': 'Stop Buy',
      'Stop Sell': 'Stop Sell',
    },

    confirmTooltip: 'Double-click to cycle Uptrend / Range / Downtrend / Empty',
    confirmPass: 'Pass',
    confirmFail: 'Fail',
    confirmUptrend: 'Uptrend',
    confirmRange: 'Range',
    confirmDowntrend: 'Downtrend',
    confirmUptrendShort: 'Uptrend',
    confirmRangeShort: 'Range',
    confirmDowntrendShort: 'Downtrend',
    confirmAddPlaceholder: 'New item name (e.g. BTC, Funding)...',
    confirmAddBtn: 'Add Item',
    confirmDeleteItem: 'Remove this checklist item',
    confirmResetDefaults: 'Reset defaults',
    confirmEmptyChecklist: 'No checklist items yet. Add one above or reset defaults.',
    confirmSummary: 'Double-click any cell for quick inline editing',

    photoSingular: 'photo',
    photoPlural: 'photos',
    addPhoto: 'Add Chart',
    addNotes: 'Add Notes',
    notesEmpty: 'No notes added yet.',
    editNotesPhotosBtn: 'Notes & Photos',
    editPositionBtn: 'Edit Position',

    totalPositions: 'Total Positions:',
    winRateLabel: 'Win Rate:',

    partialClosedLabel: 'Partial Closed',
    partialRemainLabel: 'Remaining',
    partialOrigSizeLabel: 'Original Size',
    partialRemainMarginLabel: 'Remain Margin',
    partialPnlLabel: 'Partial PnL',
    partialSectionTitle: 'Partial Profit Taking (Scale Out)',
    partialQuickPresets: 'Quick add:',
    partialAddBtn: 'Add Slice',
    partialEmptyHint: 'Record staged profit-taking slices here to track remaining exposure and realized partial PnL.',
    partialPercentLabel: 'Close (%)',
    partialPriceLabel: 'Exit Price',
    partialFeeLabel: 'Fee ($)',
    partialNoteLabel: 'Label',

    modalNewTitle: 'New Position',
    modalEditTitle: 'Edit Position',
    modalSubtitle: 'Position size, R:R, partial closes & net PnL calculate automatically',
    sec1: '1. Date & Time',
    stampNow: 'Use Current Time',
    fieldDay: 'Day',
    fieldMonth: 'Month',
    fieldYear: 'Year',
    fieldHour: 'Hour',
    fieldMinute: 'Min',
    selectOpt: 'Select...',
    sec2: '2. Execution, Sizing & Fees',
    sizeLabel: 'Size:',
    fieldExchange: 'Exchange',
    phExchange: 'e.g. Binance',
    fieldCoin: 'Coin / Pair',
    phCoin: 'BTC/USDT',
    fieldTouches: 'Touches',
    phTouches: 'e.g. 3',
    fieldStrategy: 'Strategy',
    phStrategy: 'Breakout',
    fieldSide: 'Side',
    fieldOrderType: 'Order Type',
    fieldTimeframe: 'Timeframe',
    fieldEntry: 'Entry Price',
    phEntry: '92400',
    fieldMargin: 'Margin ($)',
    phMargin: '500',
    fieldLeverage: 'Leverage (x)',
    phLeverage: '10',
    fieldFee: 'Fee ($)',
    phFee: '0',
    fieldMindset: 'Mindset',
    phMindset: 'Calm & focused',
    mindsetQuickLabel: 'Quick mindset presets:',
    mindsetPresets: ['Calm', 'Focused', 'Confident', 'Disciplined', 'Anxious', 'FOMO', 'Revenge', 'Impatient'],
    sec3: '3. Entry Confirmations Checklist',
    confirmItems: {
      total2: 'TOTAL2',
      btcD: 'BTC.D',
      usdtD: 'USDT.D',
      marketTrend: 'Trend',
      sma: 'SMA',
      session: 'Session',
      btcPair: 'BTC Pair',
      rsi: 'RSI',
      volume: 'Volume',
      candleShape: 'Candle',
    },
    sec4: '4. Targets, Exit & Status',
    fieldSL: 'Stop Loss',
    phSL: '91600',
    fieldTP: 'Take Profit',
    phTP: '94800',
    fieldExit: 'Final Exit Price',
    phExit: '94650',
    fieldStatus: 'Status',
    sec5: '5. Chart Screenshots & Notes',
    fieldNotes: 'Trade Notes',
    phNotes: 'Write your entry thesis, execution notes, or lessons learned...',
    uploadProcessing: 'Optimizing image...',
    uploadDropTitle: 'Drop chart screenshots here, paste (Ctrl+V), or click to browse',
    uploadDropSub: 'Supports PNG / JPG — stored cleanly in browser IndexedDB',
    uploadBrowse: 'Browse Images',
    uploadError: 'Could not read the selected image.',
    saveAndAdd: 'Save & Add Another',
    saveChanges: 'Save Changes',
    savePosition: 'Save Position',

    viewerTitle: 'Position Charts & Notes',
    viewerPrev: 'Previous image',
    viewerNext: 'Next image',
    viewerEmpty: 'No chart screenshots uploaded yet',
    viewerRemove: 'Remove Image',
    viewerShare: 'Share',
    viewerCopy: 'Copy Image',
    viewerCopied: 'Copied',
    viewerDownload: 'Download',
    viewerTelegram: 'Send to Telegram',
    viewerSending: 'Sending...',
    viewerShareReady: 'Image shared successfully.',
    viewerDownloaded: 'Image saved — ready to share in any app.',
    viewerCopiedHint: 'Image copied to clipboard.',
    viewerTelegramSent: 'Position image sent to Telegram bot.',
    viewerTelegramFailed: 'Failed to send image to Telegram.',
    notesSaved: 'Saved',
    saveNotes: 'Save Notes',

    pnlCardBtn: 'PnL Card',
    pnlCardTitle: 'Generate Shareable PnL Card',
    pnlCardSubtitle: 'Pick a template and download or share a crisp high-res snapshot',
    pnlCardShowDollar: 'Show USD ($)',
    pnlCardStyleCertificate: 'Gold Certificate',
    pnlCardStyleTerminal: 'Exchange Pro',
    pnlCardStyleGlass: 'Aurora Glass',
    pnlCardStyleSwiss: 'Light Editorial',
    pnlCardPickHint: 'Choose card template:',
    pnlCardLongHint: 'Copy, download, or share your verified trade card to other apps or Telegram.',
    pnlCardSavedHint: 'PnL card PNG saved — ready to attach in any app.',
    pnlCardCopiedHint: 'PnL card copied to clipboard.',
    pnlCardCopy: 'Copy Image',
    pnlCardCopied: 'Copied',
    pnlCardShare: 'Share',
    pnlCardDownload: 'Download PNG',
    pnlCardTelegram: 'Send to Telegram',
    pnlCardSending: 'Sending...',
    pnlCardTelegramSent: 'PnL card sent to Telegram bot.',
    pnlCardTelegramFailed: 'Failed to send PnL card to Telegram.',

    shareBtn: 'Share',
    shareSelectedBtn: 'Share',
    shareFilteredBtn: 'Share Filtered',
    shareModalTitle: 'Share Trade Excel',
    shareModalSubtitle: 'Send the real .xlsx workbook or text report to Telegram or share with anyone',
    shareScopeLabel: 'Positions Scope',
    shareScopeAll: 'All Trades',
    shareScopeFiltered: 'Filtered',
    shareScopeSelected: 'Selected',
    shareHideAmounts: 'Hide dollar amounts ($)',
    shareHideAmountsHint: 'Masks entry prices, margin, size, and USD PnL with ***',
    shareTelegramGroup: 'Send directly to Telegram bot',
    shareExternalGroup: 'Share with other people & apps',
    shareSendXlsxTelegram: 'Send .xlsx Workbook to Telegram',
    shareSendSummaryTelegram: 'Send Text Summary to Telegram',
    shareExternalXlsx: 'Share .xlsx File',
    shareExternalText: 'Share Text Report',
    shareCopyText: 'Copy Report',
    shareDownloadXlsx: 'Download .xlsx',
    shareDownloadCsv: 'Download .csv',
    shareSentTelegramXlsx: 'Excel workbook sent to Telegram.',
    shareSentTelegramSummary: 'Text summary sent to Telegram.',
    shareTelegramFailed: 'Failed to send to Telegram.',
    shareFileReady: 'Excel file is ready to share.',
    shareWebViewFallback: 'In-app browser blocked native file share; downloaded file or send via Telegram.',
    shareCopied: 'Text report copied to clipboard.',
    shareNoRows: 'No trades found in the selected scope.',
    shareSending: 'Sending...',
    sharePreviewTrades: 'Trades',
    sharePreviewWinRate: 'Win Rate',
    sharePreviewNetPnl: 'Net PnL',

    analyticsBaseLabel: 'Initial Capital',
    analyticsOpenPartialLabel: 'Open Partial',
    analyticsSelectedBadge: 'Active Mode',
    analyticsCount: 'Trades',
    analyticsWinRate: 'Win Rate',
    analyticsPFShort: 'PF',
    analyticsProfitFactor: 'Profit Factor',
    analyticsTotalFees: 'Total Fees',
    analyticsTotalMargin: 'Total Margin',
    analyticsCurrentBalance: 'Current Balance',
    analyticsMaxDrawdown: 'Max Drawdown',
    analyticsAvgRR: 'Avg R:R:',
    analyticsEquityCurve: 'Equity Curve',
    analyticsEmptyDesc: 'No trades recorded in this section yet.',
    analyticsNeedClosed: 'Close a position or record a partial close to plot your equity curve.',
    analyticsByCoin: 'Performance by Coin',
    analyticsCoin: 'Coin',
    analyticsPnl: 'Net PnL',
    analyticsNoClosed: 'No closed trades yet.',
    analyticsBySideExchange: 'Performance by Side & Exchange',
    analyticsCategory: 'Category',
    analyticsAvgWin: 'Avg Win',
    analyticsAvgLoss: 'Avg Loss',
    analyticsBestTrade: 'Best Trade',
    analyticsWorstTrade: 'Worst Trade',
    analyticsWinsWord: 'Wins',
    analyticsLossesWord: 'Losses',
    analyticsOpenWord: 'Open',
    kpiPositions: 'Positions',
    kpiWinRate: 'Win Rate',
    kpiMarginFees: 'Margin & Fees',
    kpiNetPnl: 'Net PnL',

    settingsTitle: 'Trade Excel Settings',
    settingsSubtitle: 'Configure starting capital per mode, import/export Excel files, or reset data',
    settingsAppearance: 'Appearance',
    settingsThemeDesc: 'Synced globally with AlarmView theme',
    settingsDarkMode: 'Dark Mode',
    settingsLightMode: 'Light Mode',
    settingsLanguage: 'Interface Language',
    settingsLangDesc: 'Synced globally with AlarmView language',
    settingsEnglish: 'English',
    settingsPersian: 'فارسی (Persian)',
    settingsAccount: 'Starting Capital per Mode',
    settingsAccountDesc: 'Base capital used for return % and equity curve calculations',
    settingsApplyBalance: 'Save Capital',
    settingsSaved: 'Saved',
    settingsBalanceError: 'Please enter valid non-negative numbers.',
    settingsImportExport: 'Excel & CSV Import / Export',
    settingsImportExportDesc: 'Backup or import trades from .xlsx or .csv files',
    settingsTargetSection: 'Target section:',
    importBtn: 'Import File',
    importSuccess: 'Imported successfully',
    importError: 'No valid trade rows found in file.',
    settingsData: 'Clear Active Section Data',
    settingsDataDesc: 'Deletes all positions in the selected mode.',
    settingsResetSample: 'Clear Positions',
    settingsResetConfirm: 'Are you sure? This cannot be undone.',
  },
};
