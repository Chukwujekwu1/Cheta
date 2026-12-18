import React, {useMemo, useRef, useState} from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Laptop,
  Monitor,
  Moon,
  RotateCcw,
  Share,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {usePWAInstall, type DevicePlatform} from '../hooks/usePWAInstall';
import type {
  ClearedLedgerBatch,
  CurrencyCode,
  DebtorRecord,
  MarketPurchase,
  OjaBookStore,
  ShopSettings,
  ThemeMode,
} from '../types';
import {exportDebtorsCsv, exportJsonBackup, exportPurchasesCsv} from '../utils/export';
import {
  CURRENCY_OPTIONS,
  formatDateTimeLabel,
  formatMoney,
  getOverdueThreshold,
} from '../utils/format';
import {purgeExpiredClearedBatches, validateStorePayload} from '../utils/storage';

interface SettingsViewProps {
  store: OjaBookStore;
  onUpdateSettings: (next: ShopSettings) => void;
  onRestoreBackup: (next: OjaBookStore) => void;
  onClearAll: () => void;
  onRestoreClearedBatch: (batchId: string) => void;
  onDeleteClearedBatchPermanently: (batchId: string) => void;
  onNotify: (message: string) => void;
}

function formatRemainingRetention(expiresAt: string): string {
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Expiring soon';
  const dayMs = 86_400_000;
  const days = Math.ceil(diffMs / dayMs);
  if (days <= 1) {
    const hours = Math.max(1, Math.ceil(diffMs / 3_600_000));
    return hours >= 24 ? '1 day left' : `${hours}h left`;
  }
  return `${days} days left`;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  store,
  onUpdateSettings,
  onRestoreBackup,
  onClearAll,
  onRestoreClearedBatch,
  onDeleteClearedBatchPermanently,
  onNotify,
}) => {
  const [shopName, setShopName] = useState(store.settings.shopName);
  const [defaultMarket, setDefaultMarket] = useState(store.settings.defaultMarket);
  const [paymentDetails, setPaymentDetails] = useState(
    store.settings.paymentDetails ?? '',
  );
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>(
    store.settings.currencyCode,
  );
  const [overdueDays, setOverdueDays] = useState<string>(
    String(getOverdueThreshold(store.settings)),
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    data: OjaBookStore;
  } | null>(null);

  const {isInstallable, isInstalled, environment, install} = usePWAInstall();
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [guidePlatform, setGuidePlatform] = useState<DevicePlatform>(
    environment.platform,
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentTheme: ThemeMode = store.settings.theme ?? 'system';

  const selectedCurrency =
    CURRENCY_OPTIONS.find((c) => c.code === currencyCode) ?? CURRENCY_OPTIONS[0];

  const normalizedDraftDays = useMemo(() => {
    const parsed = parseInt(overdueDays, 10);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.min(365, parsed) : 7;
  }, [overdueDays]);

  const isDirty =
    shopName.trim() !== store.settings.shopName.trim() ||
    defaultMarket.trim() !== store.settings.defaultMarket.trim() ||
    paymentDetails.trim() !== (store.settings.paymentDetails ?? '').trim() ||
    currencyCode !== store.settings.currencyCode ||
    normalizedDraftDays !== getOverdueThreshold(store.settings);

  const reminderPreview = useMemo(() => {
    const shopLabel = shopName.trim() || 'our shop';
    const sampleAmount = formatMoney(14500, selectedCurrency.symbol);
    const payTo = paymentDetails.trim()
      ? ` Pay to: ${paymentDetails.trim()}.`
      : '';
    return `Hello Mama Chinedu, gentle reminder from ${shopLabel} regarding your balance of ${sampleAmount} (owing for 7 days).${payTo} Thank you!`;
  }, [shopName, paymentDetails, selectedCurrency.symbol]);

  const clearedBatches: ClearedLedgerBatch[] = useMemo(
    () => purgeExpiredClearedBatches(store.clearedBatches),
    [store.clearedBatches],
  );

  const applyStoreToForm = (settings: ShopSettings) => {
    setShopName(settings.shopName);
    setDefaultMarket(settings.defaultMarket);
    setPaymentDetails(settings.paymentDetails ?? '');
    setCurrencyCode(settings.currencyCode);
    setOverdueDays(String(getOverdueThreshold(settings)));
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setOverdueDays(String(normalizedDraftDays));
    onUpdateSettings({
      ...store.settings,
      shopName: shopName.trim(),
      defaultMarket: defaultMarket.trim(),
      paymentDetails: paymentDetails.trim(),
      currencyCode: selectedCurrency.code,
      currencySymbol: selectedCurrency.symbol,
      overdueDaysThreshold: normalizedDraftDays,
    });
    onNotify('Settings saved');
  };

  const handleThemeSelect = (nextTheme: ThemeMode) => {
    onUpdateSettings({
      ...store.settings,
      theme: nextTheme,
    });
    onNotify(
      nextTheme === 'system'
        ? 'Theme set to match device'
        : nextTheme === 'dark'
          ? 'Dark mode enabled'
          : 'Light mode enabled',
    );
  };

  const handleInstallAction = async () => {
    setGuidePlatform(environment.platform);
    if (isInstalled) {
      setInstallGuideOpen((prev) => !prev);
      return;
    }
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onNotify('Cheta installed on this device');
        return;
      }
    }
    setInstallGuideOpen(true);
  };

  const handleCopyAppLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      onNotify('App link copied');
    } catch {
      onNotify('Copy the web address from your browser bar');
    }
  };

  const applyRestoredBackup = (valid: OjaBookStore) => {
    onRestoreBackup(valid);
    applyStoreToForm(valid.settings);
    setPendingRestore(null);
    onNotify(
      `Restored ${valid.purchases.length} goods ${valid.purchases.length === 1 ? 'record' : 'records'} and ${valid.debtors.length} ${valid.debtors.length === 1 ? 'debtor' : 'debtors'}`,
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const valid = validateStorePayload(parsed);
      if (!valid) {
        onNotify('Invalid backup file format');
        return;
      }

      if (store.purchases.length === 0 && store.debtors.length === 0) {
        applyRestoredBackup(valid);
      } else {
        setPendingRestore({filename: file.name, data: valid});
      }
    } catch {
      onNotify('Could not read that JSON file');
    } finally {
      e.target.value = '';
    }
  };

  const purchases: MarketPurchase[] = store.purchases;
  const debtors: DebtorRecord[] = store.debtors;

  const isMatchedPlatform = guidePlatform === environment.platform;
  const isIOSNonSafari =
    guidePlatform === 'ios' &&
    isMatchedPlatform &&
    environment.browser !== 'safari';
  const isAndroidSpecialBrowser =
    guidePlatform === 'android' &&
    isMatchedPlatform &&
    (environment.browser === 'firefox' ||
      environment.browser === 'samsung' ||
      environment.browser === 'inapp');
  const isDesktopSafari =
    guidePlatform === 'desktop' &&
    isMatchedPlatform &&
    environment.browser === 'safari';
  const isDesktopFirefox =
    guidePlatform === 'desktop' &&
    isMatchedPlatform &&
    (environment.browser === 'firefox' || environment.browser === 'inapp');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize appearance, shop profile, device installation, and backups.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Shop &amp; Reminder Preferences
            </h2>
            {isDirty && (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                Unsaved changes
              </span>
            )}
          </div>

          <div>
            <label
              htmlFor="shopName"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Shop or Business Name
            </label>
            <input
              id="shopName"
              type="text"
              maxLength={60}
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Chukwu Provisions Store"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Shown at the top of Overview and in copied debtor reminders.
            </p>
          </div>

          <div>
            <label
              htmlFor="defaultMarket"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Usual Supplier / Market
            </label>
            <input
              id="defaultMarket"
              type="text"
              maxLength={60}
              value={defaultMarket}
              onChange={(e) => setDefaultMarket(e.target.value)}
              placeholder="e.g. Mile 12 Market or Onitsha Main Market"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Pre-fills the supplier field whenever you record a new goods sheet.
            </p>
          </div>

          <div>
            <label
              htmlFor="paymentDetails"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Payment / Bank Details (optional)
            </label>
            <input
              id="paymentDetails"
              type="text"
              maxLength={100}
              value={paymentDetails}
              onChange={(e) => setPaymentDetails(e.target.value)}
              placeholder="e.g. OPay 8012345678 - Chukwu Provisions"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Added to copied debt reminders so customers know where to transfer.
            </p>
          </div>

          <div>
            <label
              htmlFor="currencyCode"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Default Currency
            </label>
            <select
              id="currencyCode"
              value={currencyCode}
              onChange={(e) => setCurrencyCode(e.target.value as CurrencyCode)}
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base font-medium text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} — {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="overdueDays"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Flag Debtor as Overdue After (Days)
            </label>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              People owing longer than this appear in Follow Up on Overview.
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <input
                id="overdueDays"
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                value={overdueDays}
                onChange={(e) => setOverdueDays(e.target.value)}
                className="h-11 w-24 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-base font-semibold text-slate-900 tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
              />
              {[3, 7, 14, 30].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setOverdueDays(String(preset))}
                  className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition whitespace-nowrap ${
                    Number(overdueDays) === preset
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {preset} days
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Copied Reminder Preview
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {reminderPreview}
            </p>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {!isDirty && <Check className="h-4 w-4" />}
            {isDirty ? 'Save Settings' : 'Settings Saved'}
          </button>
        </form>

        <div className="space-y-6">
          {/* Appearance (Light / Dark / System) */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Appearance
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Choose light mode, dark mode, or follow your phone&apos;s system theme.
              </p>
            </div>

            <div
              role="group"
              aria-label="Theme preference"
              className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
            >
              {(
                [
                  {id: 'light', label: 'Light', icon: <Sun className="h-4 w-4" />},
                  {id: 'dark', label: 'Dark', icon: <Moon className="h-4 w-4" />},
                  {id: 'system', label: 'System', icon: <Monitor className="h-4 w-4" />},
                ] as const
              ).map((opt) => {
                const active = currentTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleThemeSelect(opt.id)}
                    className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Install on Device (Device-Aware Instructions & Recommended Settings) */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Install on Device
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Detected:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {environment.deviceLabel} · {environment.browserLabel}
                  </strong>
                </p>
              </div>
              {isInstalled && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 whitespace-nowrap">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Installed
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleInstallAction}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
              >
                {isInstalled ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    {installGuideOpen
                      ? 'Hide Device Recommendations'
                      : 'Recommended Device Settings'}
                  </>
                ) : isInstallable ? (
                  <>
                    <Download className="h-4 w-4 shrink-0" />
                    Install on {environment.deviceLabel}
                  </>
                ) : (
                  <>
                    <Smartphone className="h-4 w-4 shrink-0" />
                    Install on {environment.deviceLabel}
                  </>
                )}
              </button>

              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => {
                    setGuidePlatform(environment.platform);
                    setInstallGuideOpen((prev) => !prev);
                  }}
                  aria-expanded={installGuideOpen}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  {installGuideOpen ? (
                    <>
                      Hide Steps
                      <ChevronUp className="h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Guide
                      <ChevronDown className="h-4 w-4" />
                    </>
                  )}
                </button>
              )}
            </div>

            {installGuideOpen && (
              <div className="space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div
                  role="group"
                  aria-label="Choose device instructions"
                  className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                >
                  {(
                    [
                      {
                        id: 'ios',
                        label: 'iPhone / iPad',
                        icon: <Smartphone className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'android',
                        label: 'Android',
                        icon: <Smartphone className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'desktop',
                        label: 'Desktop',
                        icon: <Laptop className="h-3.5 w-3.5" />,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setGuidePlatform(tab.id)}
                      className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                        guidePlatform === tab.id
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.icon}
                      {tab.label}
                    </button>
                  ))}
                </div>

                {isInstalled ? (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/40">
                    <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      Cheta is installed on this {environment.deviceLabel}
                    </p>
                    <p className="text-xs leading-relaxed text-emerald-800 dark:text-emerald-300">
                      Recommended setting: Your records stay stored offline on this device. Download a JSON backup below from time to time before switching phones or resetting your browser.
                    </p>
                  </div>
                ) : guidePlatform === 'ios' ? (
                  <div className="space-y-3">
                    {isIOSNonSafari && (
                      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-800/70 dark:bg-amber-950/40">
                        <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                          Recommended Setting for {environment.deviceLabel}: Open in Safari
                        </p>
                        <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-300">
                          You are currently viewing Cheta in{' '}
                          <strong>{environment.browserLabel}</strong>. Apple only lets Safari add full offline apps to your Home Screen.
                        </p>
                        <button
                          type="button"
                          onClick={handleCopyAppLink}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy Cheta Link for Safari
                        </button>
                      </div>
                    )}

                    <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                      <li className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          1
                        </span>
                        <span>
                          Open this page in <strong>Safari</strong> (not Private Browsing), then tap the{' '}
                          <strong className="inline-flex items-center gap-1">
                            Share <Share className="inline h-3.5 w-3.5" />
                          </strong>{' '}
                          button on the Safari toolbar.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          2
                        </span>
                        <span>
                          Scroll down in the share sheet and tap{' '}
                          <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          3
                        </span>
                        <span>
                          Always launch Cheta from the new <strong>Home Screen icon</strong> so it opens full-screen and works offline.
                        </span>
                      </li>
                    </ol>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/70">
                      <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        Recommended iPhone / iPad Settings
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        Avoid Private Browsing tabs and avoid clearing <strong>Settings → Safari → Clear History and Website Data</strong> unless you have downloaded a backup first.
                      </p>
                    </div>
                  </div>
                ) : guidePlatform === 'android' ? (
                  <div className="space-y-3">
                    {isAndroidSpecialBrowser && (
                      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-800/70 dark:bg-amber-950/40">
                        <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                          Tip for {environment.browserLabel} on Android
                        </p>
                        <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-300">
                          {environment.browser === 'inapp'
                            ? 'You opened Cheta inside an in-app browser. Open it in Google Chrome for the cleanest offline app install.'
                            : environment.browser === 'samsung'
                              ? 'In Samsung Internet, tap the bottom Menu (≡) → Add page to → Home screen.'
                              : 'In Firefox, tap the Menu (⋮) → Install to add Cheta to your Home screen, or use Chrome for automatic prompt support.'}
                        </p>
                        {environment.browser === 'inapp' && (
                          <button
                            type="button"
                            onClick={handleCopyAppLink}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Copy Link for Chrome
                          </button>
                        )}
                      </div>
                    )}

                    <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                      <li className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          1
                        </span>
                        <span>
                          Tap <strong>Install on Android</strong> above if prompted, or open your browser&apos;s{' '}
                          <strong>⋮ Menu</strong> in the top-right corner.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          2
                        </span>
                        <span>
                          Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and confirm <strong>Install</strong>.
                        </span>
                      </li>
                    </ol>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/70">
                      <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        Recommended Android Settings
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        Use <strong>Google Chrome</strong> (standard profile, not Incognito) and do not run phone cleaner apps on Chrome site storage so your ledger stays saved offline.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(isDesktopSafari || isDesktopFirefox) && (
                      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-800/70 dark:bg-amber-950/40">
                        <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                          {isDesktopSafari
                            ? 'Safari on Mac Instructions'
                            : 'Recommended Browser for Desktop App Install'}
                        </p>
                        <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-300">
                          {isDesktopSafari
                            ? 'On macOS Sonoma or newer, click File → Add to Dock in Safari to run Cheta as its own Mac app.'
                            : 'Firefox on desktop does not install standalone web apps natively. Open Cheta in Chrome or Microsoft Edge to install it as a desktop app.'}
                        </p>
                        {isDesktopFirefox && (
                          <button
                            type="button"
                            onClick={handleCopyAppLink}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Copy Link for Chrome / Edge
                          </button>
                        )}
                      </div>
                    )}

                    <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                      <li className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          1
                        </span>
                        <span>
                          In <strong>Chrome</strong> or <strong>Edge</strong>, click the{' '}
                          <strong>Install icon</strong> on the right side of the address bar, or open{' '}
                          <strong>⋮ Menu → Cast, save, and share → Install Cheta</strong>.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          2
                        </span>
                        <span>
                          On <strong>Mac Safari</strong>, click <strong>File → Add to Dock</strong>.
                        </span>
                      </li>
                    </ol>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/70">
                      <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        Recommended Desktop Settings
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        Use a regular browser profile (not Guest/Incognito) and keep cookies/site data allowed on exit so your shop ledger stays intact.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Backup &amp; Export
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">
                  {purchases.length} goods{' '}
                  {purchases.length === 1 ? 'record' : 'records'}
                </span>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">
                  {debtors.length} {debtors.length === 1 ? 'debtor' : 'debtors'}
                </span>
                <span aria-hidden="true"> · </span>
                <span>
                  Last backup:{' '}
                  {store.settings.lastBackupAt
                    ? formatDateTimeLabel(store.settings.lastBackupAt)
                    : 'Not yet'}
                </span>
              </p>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Device Backup (Move or Restore All Records)
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    const nowIso = new Date().toISOString();
                    const nextSettings: ShopSettings = {
                      ...store.settings,
                      lastBackupAt: nowIso,
                    };
                    exportJsonBackup({...store, settings: nextSettings});
                    onUpdateSettings(nextSettings);
                    onNotify('Full backup file downloaded');
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <Download className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  Download Backup
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <Upload className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  Restore Backup
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              {pendingRestore && (
                <div className="space-y-2.5 border-t border-amber-200 pt-3 dark:border-amber-800">
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    Replace current records with{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {pendingRestore.filename}
                    </strong>{' '}
                    ({pendingRestore.data.purchases.length} goods,{' '}
                    {pendingRestore.data.debtors.length} debtors)?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => applyRestoredBackup(pendingRestore.data)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      Replace Current Data
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRestore(null)}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Spreadsheets (Excel / Google Sheets)
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={purchases.length === 0}
                  onClick={() => {
                    exportPurchasesCsv(purchases);
                    onNotify('Goods CSV downloaded');
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  Goods CSV
                </button>

                <button
                  type="button"
                  disabled={debtors.length === 0}
                  onClick={() => {
                    exportDebtorsCsv(debtors);
                    onNotify('Debtors CSV downloaded');
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  Debtors CSV
                </button>
              </div>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Clear Ledger
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Clearing all records moves them to a 14-day recovery list before permanent deletion. Individual deletes in Goods and Debtors remove records immediately.
              </p>
            </div>

            {!confirmClear ? (
              <button
                type="button"
                disabled={purchases.length === 0 && debtors.length === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                Clear All Records
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-rose-700 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-800"
                >
                  Confirm Clear (14-Day Hold)
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            )}

            {clearedBatches.length > 0 && (
              <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Recently Cleared ({clearedBatches.length})
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <Clock className="h-3.5 w-3.5" />
                    Auto-deletes after 14 days
                  </span>
                </div>

                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {clearedBatches.map((batch) => {
                    const confirmingEarlyDelete = confirmDeleteBatchId === batch.id;
                    return (
                      <li key={batch.id} className="space-y-2.5 py-3 first:pt-1 last:pb-0">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <span className="tabular-nums">
                                {batch.purchases.length} goods
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">
                                {batch.debtors.length}{' '}
                                {batch.debtors.length === 1 ? 'debtor' : 'debtors'}
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>Cleared {formatDateTimeLabel(batch.clearedAt)}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                                {formatRemainingRetention(batch.expiresAt)}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>
                                Permanent delete {formatDateTimeLabel(batch.expiresAt)}
                              </span>
                            </p>
                          </div>
                        </div>

                        {!confirmingEarlyDelete ? (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => onRestoreClearedBatch(batch.id)}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                              Restore Records
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBatchId(batch.id)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-950/50 whitespace-nowrap"
                            >
                              <Trash2 className="h-3.5 w-3.5 shrink-0" />
                              Delete Now
                            </button>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteClearedBatchPermanently(batch.id);
                                setConfirmDeleteBatchId(null);
                              }}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                            >
                              Confirm Permanent Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBatchId(null)}
                              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
