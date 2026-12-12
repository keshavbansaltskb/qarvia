import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  FileText,
  FileUp,
  FolderPlus,
  Globe,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu as MenuIcon,
  PencilLine,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DashboardPage,
  DietaryTag,
  MenuItem,
  OrderStatus,
  PaymentGatewayConfig,
  PaymentRecord,
  PlanTier,
  Restaurant,
  TableConfig,
  TableOrder,
  WaiterCall,
  WaiterCallStatus,
} from '../types';
import { getTableLimit, PLAN_PRICING } from '../data/plans';
import { parseMenuText, type ParsedMenuItem } from '../utils/menuPdf';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';
import { QrCodeCard } from './QrCodeCard';
import { CategoryIcon, DietaryBadges } from './DishArtwork';
import {
  buildPublicStorefrontUrl,
  formatMoney,
  formatRelativeTime,
  generateQrDataUrl,
} from '../utils/qr';

interface RestaurantDashboardProps {
  restaurant: Restaurant;
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
  activePage: DashboardPage;
  onNavigatePage: (page: DashboardPage) => void;
  onLogout: () => void;
  onUpdateSettings: (
    restaurantId: string,
    patch: Partial<
      Pick<
        Restaurant,
        'name' | 'cuisineType' | 'tagline' | 'description' | 'slug' | 'currency' | 'taxRate' | 'accentColor' | 'plan'
      >
    >
  ) => void;
  onUpdatePaymentConfig: (restaurantId: string, config: PaymentGatewayConfig) => void;
  onVerifyPaymentRecord: (paymentId: string, status: 'verified' | 'rejected') => void;
  onSetCustomDomain: (restaurantId: string, domain: string) => void;
  onAddMenuItem: (restaurantId: string, item: Omit<MenuItem, 'id'>) => void;
  onImportMenuItems: (restaurantId: string, items: Omit<MenuItem, 'id'>[]) => void;
  onUpdateMenuItem: (restaurantId: string, itemId: string, patch: Partial<MenuItem>) => void;
  onDeleteMenuItem: (restaurantId: string, itemId: string) => void;
  onAddCategory: (restaurantId: string, name: string) => void;
  onRenameCategory: (restaurantId: string, oldName: string, newName: string) => void;
  onDeleteCategory: (restaurantId: string, name: string) => void;
  onAddTable: (
    restaurantId: string,
    table: Omit<TableConfig, 'id'>
  ) => TableConfig | null;
  onDeleteTable: (restaurantId: string, tableId: string) => void;
  onAdvanceOrderStatus: (orderId: string, status: OrderStatus) => void;
  onUpdateWaiterCallStatus: (callId: string, status: WaiterCallStatus) => void;
  onOpenStorefront: (slug: string, tableId?: string, tableToken?: string) => void;
  onPreviewCustomDomain: (
    domain: string,
    tableId?: string,
    tableToken?: string
  ) => void;
}

type DashboardTab = DashboardPage;

const PAGE_META: Record<DashboardPage, { title: string; description: string }> = {
  overview: {
    title: 'Overview',
    description: 'Your restaurant at a glance — sales, orders and guest requests.',
  },
  tables: {
    title: 'Tables & QR codes',
    description: 'Create tables, print QR cards and track unpaid bills per table.',
  },
  menu: {
    title: 'Menu',
    description: 'Organise categories, add dishes and update prices in real time.',
  },
  orders: {
    title: 'Orders & waiter calls',
    description: 'Run the kitchen queue and respond to guest requests instantly.',
  },
  sales: {
    title: 'Sales & UTR verification',
    description: 'Review payments and confirm direct UPI transfers.',
  },
  gateways: {
    title: 'Payment gateways',
    description: 'Connect direct UPI and Razorpay so guests can pay at the table.',
  },
  settings: {
    title: 'Settings',
    description: 'Restaurant profile, public link and subscription plan.',
  },
  domain: {
    title: 'Custom domain',
    description: 'Serve your QR menu from your own domain with SSL.',
  },
};

const DIETARY_OPTIONS: { id: DietaryTag; label: string }[] = [
  { id: 'veg', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'gf', label: 'Gluten-Free' },
  { id: 'spicy', label: 'Spicy' },
  { id: 'chef-special', label: 'Chef Pick' },
];

const NEXT_ORDER_STATUS: Record<OrderStatus, { next?: OrderStatus; label: string; badge: string }> = {
  pending: {
    next: 'preparing',
    label: 'Start Preparing',
    badge: 'bg-red-100 text-red-800 border-red-200',
  },
  preparing: {
    next: 'ready',
    label: 'Mark Ready',
    badge: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  ready: {
    next: 'served',
    label: 'Mark Served',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  served: {
    label: 'Served',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export function RestaurantDashboard({
  restaurant,
  orders,
  waiterCalls,
  payments,
  activePage,
  onNavigatePage,
  onLogout,
  onUpdateSettings,
  onUpdatePaymentConfig,
  onVerifyPaymentRecord,
  onSetCustomDomain,
  onAddMenuItem,
  onImportMenuItems,
  onUpdateMenuItem,
  onDeleteMenuItem,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onAddTable,
  onDeleteTable,
  onAdvanceOrderStatus,
  onUpdateWaiterCallStatus,
  onOpenStorefront,
  onPreviewCustomDomain,
}: RestaurantDashboardProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [baseUrl, setBaseUrl] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.location.origin;
    }
    return 'https://resturant.keshavbansal.in';
  });
  const [useCustomDomainForQr, setUseCustomDomainForQr] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Dish modal
  const [showDishModal, setShowDishModal] = useState(false);
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [dName, setDName] = useState('');
  const [dCategory, setDCategory] = useState('Mains');
  const [dPrice, setDPrice] = useState('250');
  const [dPrep, setDPrep] = useState('12');
  const [dCalories, setDCalories] = useState('');
  const [dDesc, setDDesc] = useState('');
  const [dDietary, setDDietary] = useState<DietaryTag[]>([]);
  const [dAvailable, setDAvailable] = useState(true);

  // Category manager
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryMsg, setCategoryMsg] = useState('');
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [categoryPendingDelete, setCategoryPendingDelete] = useState<string | null>(null);
  const [planPendingChange, setPlanPendingChange] = useState<PlanTier | null>(null);

  // Add Table
  const [newTableLabel, setNewTableLabel] = useState('');
  const [newTableZone, setNewTableZone] = useState('Main Hall');
  const [newTableSeats, setNewTableSeats] = useState('4');
  const [tableLimitMsg, setTableLimitMsg] = useState('');

  // PDF / pasted menu import
  const [showImportModal, setShowImportModal] = useState(false);
  const [importError, setImportError] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [parsedItems, setParsedItems] = useState<ParsedMenuItem[]>([]);

  // Post-signup setup checklist
  const [setupDismissed, setSetupDismissed] = useState(false);

  // Domain & settings
  const [slugInput, setSlugInput] = useState(restaurant.slug);
  const [domainInput, setDomainInput] = useState(restaurant.customDomain.domain);
  const [taglineInput, setTaglineInput] = useState(restaurant.tagline);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  // Payment Gateways form (self-serve UPI + Razorpay)
  const [upiEnabled, setUpiEnabled] = useState(restaurant.paymentConfig.upiEnabled);
  const [upiId, setUpiId] = useState(restaurant.paymentConfig.upiId);
  const [merchantName, setMerchantName] = useState(
    restaurant.paymentConfig.merchantName || restaurant.name
  );
  const [paytmMid, setPaytmMid] = useState(restaurant.paymentConfig.paytmMid ?? '');
  const [rzpEnabled, setRzpEnabled] = useState(restaurant.paymentConfig.razorpayEnabled);
  const [rzpKeyId, setRzpKeyId] = useState(restaurant.paymentConfig.razorpayKeyId);
  const [rzpKeySecret, setRzpKeySecret] = useState(restaurant.paymentConfig.razorpayKeySecret);
  const [cashEnabled, setCashEnabled] = useState(restaurant.paymentConfig.cashEnabled);
  const [gatewaySavedMsg, setGatewaySavedMsg] = useState('');
  const [upiVerification, setUpiVerification] = useState<{
    verified: boolean;
    message: string;
  }>({ verified: Boolean(restaurant.paymentConfig.upiVerified), message: '' });
  const [upiVerifyBusy, setUpiVerifyBusy] = useState(false);

  const restOrders = useMemo(
    () => orders.filter((o) => o.restaurantId === restaurant.id),
    [orders, restaurant.id]
  );

  const restCalls = useMemo(
    () => waiterCalls.filter((c) => c.restaurantId === restaurant.id),
    [waiterCalls, restaurant.id]
  );

  const restPayments = useMemo(
    () => payments.filter((p) => p.restaurantId === restaurant.id),
    [payments, restaurant.id]
  );

  const pendingUpiVerifications = restPayments.filter(
    (p) => p.verificationStatus === 'pending_verification'
  );

  const openCallsCount = restCalls.filter((c) => c.status !== 'resolved').length;
  const activeOrdersCount = restOrders.filter((o) => o.status !== 'served').length;

  const allCategories = useMemo(() => {
    const names = new Map<string, string>();
    for (const name of restaurant.categories ?? []) {
      if (name.trim()) names.set(name.toLowerCase(), name.trim());
    }
    for (const item of restaurant.menu) {
      if (!names.has(item.category.toLowerCase())) {
        names.set(item.category.toLowerCase(), item.category);
      }
    }
    return Array.from(names.values());
  }, [restaurant.categories, restaurant.menu]);

  const tableLimit = getTableLimit(restaurant.plan);
  const atTableLimit = tableLimit !== null && restaurant.tables.length >= tableLimit;
  const hasPaymentSetup =
    Boolean(restaurant.paymentConfig.upiEnabled && restaurant.paymentConfig.upiId.trim()) ||
    Boolean(
      restaurant.paymentConfig.razorpayEnabled &&
        (restaurant.paymentConfig.razorpayKeyId || restaurant.paymentConfig.hasRazorpaySecret)
    );
  const showSetupGuide =
    !restaurant.isDemo &&
    !setupDismissed &&
    (!hasPaymentSetup || restaurant.customDomain.status === 'none');

  const groupedMenu = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const category of restaurant.categories ?? []) {
      if (category.trim() && !map.has(category)) map.set(category, []);
    }
    for (const item of restaurant.menu) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [restaurant.menu, restaurant.categories]);

  const todayKey = new Date().toDateString();
  const todayOrders = restOrders.filter(
    (o) => new Date(o.createdAt).toDateString() === todayKey
  );
  const todayRevenue = restPayments
    .filter(
      (p) =>
        p.verificationStatus === 'verified' &&
        new Date(p.paidAt).toDateString() === todayKey
    )
    .reduce((sum, p) => sum + p.total, 0);
  const unpaidTablesCount = new Set(
    restOrders.filter((o) => !o.paid).map((o) => o.tableId)
  ).size;
  const recentOrders = [...restOrders].slice(0, 6);

  const hostedPublicUrl = buildPublicStorefrontUrl(baseUrl, restaurant, undefined, false);

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(hostedPublicUrl).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2500);
  };

  const openCreateDish = (category?: string) => {
    setEditingDish(null);
    setDName('');
    setDCategory(category ?? allCategories[0] ?? groupedMenu[0]?.[0] ?? 'Mains');
    setDPrice('250');
    setDPrep('12');
    setDCalories('');
    setDDesc('');
    setDDietary([]);
    setDAvailable(true);
    setShowDishModal(true);
  };

  const openEditDish = (item: MenuItem) => {
    setEditingDish(item);
    setDName(item.name);
    setDCategory(item.category);
    setDPrice(item.price.toFixed(2));
    setDPrep(String(item.prepMinutes));
    setDCalories(item.calories ? String(item.calories) : '');
    setDDesc(item.description);
    setDDietary(item.dietary);
    setDAvailable(item.available);
    setShowDishModal(true);
  };

  const handleSaveDish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dName.trim()) return;
    const payload: Omit<MenuItem, 'id'> = {
      name: dName.trim(),
      category: dCategory.trim() || 'Mains',
      price: Math.max(1, Number(dPrice) || 100),
      prepMinutes: Math.max(1, Number(dPrep) || 10),
      calories: dCalories ? Number(dCalories) : undefined,
      description: dDesc.trim() || 'Prepared fresh to order.',
      dietary: dDietary,
      available: dAvailable,
    };
    if (editingDish) {
      onUpdateMenuItem(restaurant.id, editingDish.id, payload);
    } else {
      onAddMenuItem(restaurant.id, payload);
    }
    onAddCategory(restaurant.id, payload.category);
    setShowDishModal(false);
  };

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCategoryName.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (allCategories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      setCategoryMsg(`“${name}” already exists.`);
      return;
    }
    onAddCategory(restaurant.id, name);
    setNewCategoryName('');
    setCategoryMsg(`Category “${name}” added.`);
    window.setTimeout(() => setCategoryMsg(''), 3000);
  };

  const handleRenameCategory = (oldName: string) => {
    const name = renameValue.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (
      name.toLowerCase() !== oldName.toLowerCase() &&
      allCategories.some((c) => c.toLowerCase() === name.toLowerCase())
    ) {
      setCategoryMsg(`“${name}” already exists.`);
      return;
    }
    onRenameCategory(restaurant.id, oldName, name);
    setRenamingCategory(null);
    setRenameValue('');
    setCategoryMsg(`Renamed to “${name}”.`);
    window.setTimeout(() => setCategoryMsg(''), 3000);
  };

  const handleDeleteCategory = (name: string, itemCount: number) => {
    if (itemCount > 0) {
      setCategoryMsg(
        `“${name}” still has ${itemCount} dish${itemCount === 1 ? '' : 'es'}. Move or delete them first.`
      );
      return;
    }
    setCategoryPendingDelete(name);
  };

  const handleAddTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (atTableLimit) {
      setTableLimitMsg(
        `Starter includes ${tableLimit} table QR codes. Upgrade to Pro Growth for unlimited tables.`
      );
      return;
    }
    const nextNum = restaurant.tables.length + 1;
    const created = onAddTable(restaurant.id, {
      label: newTableLabel.trim() || `Table ${nextNum}`,
      zone: newTableZone.trim() || 'Main Hall',
      seats: Math.max(1, Number(newTableSeats) || 4),
    });
    if (!created) {
      setTableLimitMsg(
        `You've reached the ${tableLimit}-table limit on Starter. Upgrade to add more QR codes.`
      );
      return;
    }
    setTableLimitMsg('');
    setNewTableLabel('');
  };

  const applyParsedMenu = (items: ParsedMenuItem[]) => {
    setParsedItems(items);
    setImportError(
      items.length === 0
        ? 'No priced dishes were found. Try pasting the menu text below, or add dishes manually.'
        : ''
    );
  };

  const handleImportPdf = async (file: File | undefined) => {
    if (!file) return;
    setImportError('');
    setImportBusy(true);
    setImportFileName(file.name);
    try {
      const { extractText } = await import('unpdf');
      const result = await extractText(file, { mergePages: true });
      const text = Array.isArray(result.text) ? result.text.join('\n') : result.text;
      applyParsedMenu(parseMenuText(text));
    } catch {
      setImportError(
        'This PDF could not be read automatically (it may be scanned as an image). Paste the menu text below instead.'
      );
      setParsedItems([]);
    } finally {
      setImportBusy(false);
    }
  };

  const handleParsePaste = () => {
    setImportError('');
    setImportFileName('');
    if (!pasteText.trim()) {
      setImportError('Paste a menu first — one dish and price per line works best.');
      return;
    }
    applyParsedMenu(parseMenuText(pasteText));
  };

  const handleConfirmImport = () => {
    if (parsedItems.length === 0) return;
    onImportMenuItems(
      restaurant.id,
      parsedItems.map((item) => ({
        name: item.name,
        description: 'Imported from your menu — edit to add a description.',
        price: item.price,
        category: item.category || 'Imported Menu',
        dietary: [],
        prepMinutes: 10,
        available: true,
      }))
    );
    setShowImportModal(false);
    setParsedItems([]);
    setPasteText('');
    setImportFileName('');
    setImportError('');
  };

  const handleVerifyUpi = async () => {
    const value = upiId.trim();
    if (!value) {
      setUpiVerification({ verified: false, message: 'Enter a UPI ID first.' });
      return;
    }
    setUpiVerifyBusy(true);
    try {
      const resp = await fetch('/api/payments/upi-id-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ upiId: value }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        verified?: boolean;
        formatValid?: boolean;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setUpiVerification({
          verified: false,
          message: data.error || 'Could not verify this UPI ID.',
        });
        return;
      }
      setUpiVerification({
        verified: Boolean(data.verified),
        message:
          data.message ||
          (data.verified
            ? 'UPI ID verified successfully.'
            : data.formatValid
            ? 'UPI ID format is valid. Live bank verification needs platform Razorpay keys.'
            : 'UPI ID format is not valid.'),
      });
    } catch {
      setUpiVerification({
        verified: false,
        message: 'Network error while verifying the UPI ID.',
      });
    } finally {
      setUpiVerifyBusy(false);
    }
  };

  const handlePrintAllTableQrs = async () => {
    const cards = await Promise.all(
      restaurant.tables.map(async (t) => {
        const url = buildPublicStorefrontUrl(
          baseUrl,
          restaurant,
          t.id,
          useCustomDomainForQr,
          t.accessToken
        );
        const dataUrl = await generateQrDataUrl(url, '#18181B');
        return { table: t, url, dataUrl };
      })
    );
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>${restaurant.name} — All Table QR Codes</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 24px; color: #18181B; }
            h1 { margin: 0 0 4px; }
            .sub { color: #52525B; margin-bottom: 24px; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
            .card { border: 1.5px solid #18181B; border-radius: 14px; padding: 16px; text-align: center; page-break-inside: avoid; }
            .badge { display: inline-block; padding: 3px 12px; border-radius: 999px; background: #FEF2F2; color: #991B1B; font-weight: 700; font-size: 13px; margin: 6px 0; }
            img { width: 165px; height: 165px; margin: 8px auto; display: block; }
            .hint { font-size: 11px; color: #52525B; }
            @media print { .grid { grid-template-columns: repeat(2, 1fr); } }
          </style>
        </head>
        <body>
          <h1>${restaurant.name}</h1>
          <div class="sub">${restaurant.cuisineType} • Scan any table QR to view menu, call waiter &amp; pay</div>
          <div class="grid">
            ${cards
              .map(
                (c) => `
              <div class="card">
                <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:${restaurant.accentColor};font-weight:700;">${restaurant.name}</div>
                <div class="badge">${c.table.label} • ${c.table.zone}</div>
                <img src="${c.dataUrl}" alt="${c.table.label} QR" />
                <div class="hint"><strong>Scan to Order &amp; Pay</strong></div>
              </div>
            `
              )
              .join('')}
          </div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleSaveSlugAndProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(restaurant.id, {
      slug: slugInput,
      tagline: taglineInput,
    });
    setSettingsSavedMsg('Restaurant link & profile updated.');
    window.setTimeout(() => setSettingsSavedMsg(''), 3000);
  };

  const handleSaveDomain = (e: React.FormEvent) => {
    e.preventDefault();
    onSetCustomDomain(restaurant.id, domainInput);
    setSettingsSavedMsg(
      domainInput.trim()
        ? 'Custom domain submitted! Follow the DNS records below or verify it in Platform Admin.'
        : 'Custom domain removed.'
    );
    window.setTimeout(() => setSettingsSavedMsg(''), 4000);
  };

  const handleSaveGateways = (e: React.FormEvent) => {
    e.preventDefault();
    const hasSecret = Boolean(
      rzpKeySecret.trim() || restaurant.paymentConfig.hasRazorpaySecret
    );
    onUpdatePaymentConfig(restaurant.id, {
      upiEnabled: upiId.trim() ? true : upiEnabled,
      upiId: upiId.trim(),
      merchantName: merchantName.trim() || restaurant.name,
      paytmMid: paytmMid.trim(),
      razorpayEnabled: rzpEnabled,
      razorpayKeyId: rzpKeyId.trim(),
      razorpayKeySecret: rzpKeySecret.trim(),
      hasRazorpaySecret: hasSecret,
      upiVerified: upiVerification.verified,
      upiVerifiedAt: upiVerification.verified
        ? restaurant.paymentConfig.upiVerifiedAt || new Date().toISOString()
        : undefined,
      cashEnabled,
    });
    setGatewaySavedMsg('Payment gateway settings saved! Diners will immediately see your updated options at checkout.');
    window.setTimeout(() => setGatewaySavedMsg(''), 4000);
  };

  const totalCollected = restPayments
    .filter((p) => p.verificationStatus === 'verified')
    .reduce((s, p) => s + p.total, 0);
  const unpaidTotalAllTables = restOrders
    .filter((o) => !o.paid)
    .reduce((s, o) => s + o.subtotal + o.tax, 0);

  const navItems: {
    id: DashboardPage;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    tone?: 'danger' | 'warning';
  }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'tables', label: 'Tables & QRs', icon: QrCode, badge: restaurant.tables.length },
    { id: 'menu', label: 'Menu', icon: UtensilsCrossed, badge: restaurant.menu.length },
    {
      id: 'orders',
      label: 'Orders & calls',
      icon: BellRing,
      badge: activeOrdersCount + openCallsCount,
      tone: 'danger',
    },
    {
      id: 'sales',
      label: 'Sales & UTR',
      icon: Receipt,
      badge: pendingUpiVerifications.length,
      tone: 'warning',
    },
    { id: 'gateways', label: 'Payment gateways', icon: CreditCard },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'domain', label: 'Custom domain', icon: Globe },
  ];

  const pageMeta = PAGE_META[activePage];

  const sidebarContent = (
    <>
      <div className="flex items-center gap-2.5 px-2">
        <div
          className="w-10 h-10 rounded-xl text-white flex items-center justify-center font-black text-lg shrink-0"
          style={{ backgroundColor: restaurant.accentColor }}
        >
          {restaurant.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#18181B] truncate">{restaurant.name}</div>
          <div className="text-[11px] text-[#71717A] truncate">{restaurant.cuisineType}</div>
        </div>
      </div>

      <div className="mt-3 px-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          {PLAN_PRICING[restaurant.plan].name}
        </span>
      </div>

      <nav className="mt-5 flex-1 space-y-1 overflow-y-auto" aria-label="Dashboard sections">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigatePage(item.id);
                setMobileNavOpen(false);
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                active
                  ? 'bg-[#18181B] text-white shadow-sm'
                  : 'text-[#52525B] hover:bg-white hover:text-[#18181B]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#71717A]'}`}
                aria-hidden="true"
              />
              <span className="flex-1 text-left">{item.label}</span>
              {item.badge ? (
                <span
                  className={`min-w-5 px-1.5 py-0.5 rounded-full text-[10px] font-bold text-center ${
                    active
                      ? 'bg-white/20 text-white'
                      : item.tone === 'danger'
                      ? 'bg-[#DC2626] text-white'
                      : item.tone === 'warning'
                      ? 'bg-amber-500 text-white'
                      : 'bg-[#F3F4F6] text-[#52525B]'
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="mt-4 space-y-2 border-t border-[#F3D8D8] pt-4">
        {restaurant.plan === 'starter' && (
          <button
            type="button"
            onClick={() => onNavigatePage('settings')}
            className="w-full text-left rounded-xl bg-gradient-to-br from-[#18181B] to-zinc-800 text-white px-3.5 py-3 hover:from-zinc-800 hover:to-zinc-700 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <TrendingUp className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              Upgrade to Pro Growth
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Unlimited tables, priority support
            </p>
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenStorefront(restaurant.slug)}
          className="w-full inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border border-[#F3D8D8] bg-white hover:bg-[#FEF2F2] text-xs font-semibold text-[#18181B]"
        >
          <ExternalLink className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
          View live storefront
        </button>
        {!restaurant.isDemo && (
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#52525B] hover:bg-white hover:text-[#18181B]"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Log out
          </button>
        )}
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[#F7F5F2]">
      {/* Mobile top bar */}
      <div className="md:hidden sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#F3D8D8] no-print">
        <div className="px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-8 h-8 rounded-lg text-white flex items-center justify-center font-black shrink-0"
              style={{ backgroundColor: restaurant.accentColor }}
            >
              {restaurant.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#18181B] truncate">{restaurant.name}</div>
              <div className="text-[10px] text-[#71717A] truncate">{pageMeta.title}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open dashboard menu"
            className="p-2 rounded-lg border border-[#F3D8D8] text-[#18181B] hover:bg-[#FEF2F2]"
          >
            <MenuIcon className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="md:flex md:min-h-screen">
        {/* Desktop sidebar */}
        <aside className="hidden md:flex md:w-60 xl:w-72 shrink-0 flex-col sticky top-0 h-screen bg-[#FFFDFB] border-r border-[#F3D8D8] p-4 no-print">
          {sidebarContent}
        </aside>

        {/* Mobile drawer */}
        {mobileNavOpen && (
          <div className="md:hidden fixed inset-0 z-50 no-print">
            <div
              className="absolute inset-0 bg-[#18181B]/50 backdrop-blur-[2px]"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute inset-y-0 left-0 w-[280px] bg-[#FFFDFB] border-r border-[#F3D8D8] p-4 flex flex-col animate-in slide-in-from-left">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close dashboard menu"
                className="self-end p-1.5 rounded-lg text-[#71717A] hover:bg-[#FEF2F2] mb-2"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
              {sidebarContent}
            </div>
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
            {restaurant.status === 'suspended' && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-center gap-3 text-sm text-red-900"
              >
                <AlertTriangle className="w-5 h-5 text-red-700 shrink-0" aria-hidden="true" />
                <span>
                  This restaurant is currently marked <strong>Suspended</strong> by the Platform Admin.
                </span>
              </div>
            )}

            {/* Page header */}
            <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Dashboard / {pageMeta.title}
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-0.5">
                  {pageMeta.title}
                </h1>
                <p className="text-sm text-[#52525B] mt-1">{pageMeta.description}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenStorefront(restaurant.slug)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Storefront
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#F3D8D8] bg-white hover:bg-[#FEF2F2] text-xs font-semibold text-[#18181B]"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy link
                    </>
                  )}
                </button>
              </div>
            </header>


      {activePage === 'overview' && showSetupGuide && (
        <section className="rounded-2xl border border-[#FECACA] bg-gradient-to-br from-[#FFF7F7] to-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="p-2 rounded-xl bg-white border border-[#FECACA] text-[#DC2626]">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Finish your setup</h2>
                <p className="text-sm text-[#52525B]">
                  Your workspace is live. Complete these steps whenever you&apos;re ready — you can change everything later.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSetupDismissed(true)}
              aria-label="Dismiss setup checklist"
              className="p-1.5 rounded-lg text-[#71717A] hover:bg-white hover:text-[#18181B]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              {
                label: 'Review your menu',
                detail: `${restaurant.menu.length} dishes preloaded`,
                done: restaurant.menu.length > 0,
                tab: 'menu' as DashboardTab,
              },
              {
                label: 'Add your UPI ID',
                detail: 'Zero-commission direct payments',
                done: Boolean(
                  restaurant.paymentConfig.upiEnabled && restaurant.paymentConfig.upiId.trim()
                ),
                tab: 'gateways' as DashboardTab,
              },
              {
                label: 'Connect a gateway',
                detail: 'Cards & netbanking via Razorpay',
                done: Boolean(
                  restaurant.paymentConfig.razorpayEnabled &&
                    (restaurant.paymentConfig.razorpayKeyId ||
                      restaurant.paymentConfig.hasRazorpaySecret)
                ),
                tab: 'gateways' as DashboardTab,
              },
              {
                label: 'Add a custom domain',
                detail: 'Optional — available on Custom Domain Pro',
                done: restaurant.customDomain.status !== 'none',
                tab: 'domain' as DashboardTab,
              },
            ].map((step) => (
              <button
                key={step.label}
                type="button"
                onClick={() => onNavigatePage(step.tab)}
                className={`text-left rounded-xl border p-3 transition-colors ${
                  step.done
                    ? 'border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50'
                    : 'border-[#F3D8D8] bg-white hover:bg-[#FEF2F2]'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {step.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <span className="h-4 w-4 rounded-full border-2 border-[#D4D4D8]" aria-hidden="true" />
                  )}
                  <span className="text-xs font-bold text-[#18181B]">{step.label}</span>
                </div>
                <div className="text-[11px] text-[#52525B] mt-1">{step.detail}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* PAGE: OVERVIEW */}
      {activePage === 'overview' && (
        <div className="space-y-6">
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              {
                label: "Today's revenue",
                value: formatMoney(todayRevenue, restaurant.currency),
                hint: `${restPayments.filter((p) => p.verificationStatus === 'pending_verification').length} UTR pending`,
                icon: Receipt,
              },
              {
                label: 'Orders today',
                value: String(todayOrders.length),
                hint: `${activeOrdersCount} active in kitchen`,
                icon: UtensilsCrossed,
              },
              {
                label: 'Open tables',
                value: String(unpaidTablesCount),
                hint: `${formatMoney(unpaidTotalAllTables, restaurant.currency)} unpaid`,
                icon: Store,
              },
              {
                label: 'Waiter calls',
                value: String(openCallsCount),
                hint: openCallsCount > 0 ? 'Needs attention' : 'All clear',
                icon: BellRing,
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="bg-white border border-[#F3D8D8] rounded-2xl p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-[#71717A]">{stat.label}</div>
                    <span className="p-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-2 text-2xl font-extrabold text-[#18181B]">{stat.value}</div>
                  <div className="text-[11px] text-[#71717A] mt-0.5">{stat.hint}</div>
                </div>
              );
            })}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-[#F3D8D8] rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-[#F3D8D8] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-[#18181B]">Recent orders</h2>
                  <p className="text-xs text-[#71717A]">Latest rounds across all tables.</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigatePage('orders')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:text-[#B91C1C]"
                >
                  View all <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              {recentOrders.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#71717A]">
                  No orders yet. Open a table QR and place a test order.
                </div>
              ) : (
                <ul className="divide-y divide-[#F3D8D8]">
                  {recentOrders.map((order) => (
                    <li key={order.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#18181B] truncate">
                          {order.tableLabel}
                          <span className="text-[#A1A1AA] font-normal">
                            {' '}
                            · {order.items.reduce((s, i) => s + i.quantity, 0)} items
                          </span>
                        </div>
                        <div className="text-[11px] text-[#71717A]">
                          {formatRelativeTime(order.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize border ${
                            NEXT_ORDER_STATUS[order.status].badge
                          }`}
                        >
                          {order.status}
                        </span>
                        <span className="text-sm font-bold text-[#18181B]">
                          {formatMoney(order.subtotal + order.tax, restaurant.currency)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="lg:col-span-5 space-y-6">
              <section className="bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm">
                <h2 className="text-lg font-bold text-[#18181B]">Quick actions</h2>
                <p className="text-xs text-[#71717A] mb-3">Jump straight to the task you need.</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Add a dish', page: 'menu' as DashboardPage, icon: Plus },
                    { label: 'Add a table', page: 'tables' as DashboardPage, icon: QrCode },
                    { label: 'Payment setup', page: 'gateways' as DashboardPage, icon: CreditCard },
                    { label: 'Verify UTRs', page: 'sales' as DashboardPage, icon: Receipt },
                    { label: 'Custom domain', page: 'domain' as DashboardPage, icon: Globe },
                    { label: 'Settings', page: 'settings' as DashboardPage, icon: Settings },
                  ].map((action) => {
                    const Icon = action.icon;
                    return (
                      <button
                        key={action.label}
                        type="button"
                        onClick={() => onNavigatePage(action.page)}
                        className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-[#F3D8D8] bg-[#FFFDFB] hover:bg-[#FEF2F2] text-xs font-semibold text-[#18181B] text-left"
                      >
                        <Icon className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
                        {action.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h2 className="text-lg font-bold text-[#18181B]">Floor activity</h2>
                  <button
                    type="button"
                    onClick={() => onNavigatePage('orders')}
                    className="text-xs font-semibold text-[#DC2626] hover:text-[#B91C1C]"
                  >
                    Open queue
                  </button>
                </div>
                {openCallsCount === 0 && unpaidTablesCount === 0 ? (
                  <p className="text-sm text-[#71717A] py-2">
                    Everything is under control right now.
                  </p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {unpaidTablesCount > 0 && (
                      <li className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FFFDFB] border border-[#F3D8D8]">
                        <span className="inline-flex items-center gap-2 text-[#18181B]">
                          <Store className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
                          {unpaidTablesCount} table{unpaidTablesCount === 1 ? '' : 's'} with open bills
                        </span>
                        <span className="text-xs font-bold">
                          {formatMoney(unpaidTotalAllTables, restaurant.currency)}
                        </span>
                      </li>
                    )}
                    {openCallsCount > 0 && (
                      <li className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                        <span className="inline-flex items-center gap-2 text-amber-900">
                          <BellRing className="w-4 h-4" aria-hidden="true" />
                          {openCallsCount} waiter request{openCallsCount === 1 ? '' : 's'} waiting
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigatePage('orders')}
                          className="text-xs font-bold text-amber-900 underline"
                        >
                          Respond
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: TABLES & QR CODES */}
      {activePage === 'tables' && (
        <section className="space-y-5">
          <div className="bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-5 space-y-2">
              <label htmlFor="qr-base-url" className="block text-xs font-bold uppercase tracking-wider text-[#52525B]">
                QR Destination Base URL
              </label>
              <input
                id="qr-base-url"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] bg-[#FFFDFB] text-sm font-mono text-[#18181B]"
              />
              {restaurant.customDomain.status === 'verified' && restaurant.customDomain.domain && (
                <label className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <input
                    type="checkbox"
                    checked={useCustomDomainForQr}
                    onChange={(e) => setUseCustomDomainForQr(e.target.checked)}
                    className="accent-emerald-700"
                  />
                  Encode verified custom domain ({restaurant.customDomain.domain}) in QR codes
                </label>
              )}
            </div>

            <form
              onSubmit={handleAddTableSubmit}
              className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
            >
              <div>
                <label htmlFor="new-table-label" className="block text-xs font-bold text-[#52525B]">
                  Table Name
                </label>
                <input
                  id="new-table-label"
                  type="text"
                  value={newTableLabel}
                  onChange={(e) => setNewTableLabel(e.target.value)}
                  placeholder={`Table ${restaurant.tables.length + 1}`}
                  disabled={atTableLimit}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] bg-[#FFFDFB] text-sm disabled:opacity-50"
                />
              </div>
              <div>
                <label htmlFor="new-table-zone" className="block text-xs font-bold text-[#52525B]">
                  Zone
                </label>
                <input
                  id="new-table-zone"
                  type="text"
                  value={newTableZone}
                  onChange={(e) => setNewTableZone(e.target.value)}
                  placeholder="Patio / Indoor"
                  disabled={atTableLimit}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] bg-[#FFFDFB] text-sm disabled:opacity-50"
                />
              </div>
              <div className="flex gap-2">
                <div className="w-20">
                  <label htmlFor="new-table-seats" className="block text-xs font-bold text-[#52525B]">
                    Seats
                  </label>
                  <input
                    id="new-table-seats"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={24}
                    value={newTableSeats}
                    onChange={(e) => setNewTableSeats(e.target.value)}
                    disabled={atTableLimit}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] bg-[#FFFDFB] text-sm disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={atTableLimit}
                  className="self-end flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#18181B] hover:bg-zinc-800 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  {atTableLimit ? 'Limit' : 'Add'}
                </button>
              </div>
            </form>

            <div className="lg:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={handlePrintAllTableQrs}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#18181B] bg-white hover:bg-[#FEF2F2] text-sm font-semibold text-[#18181B]"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                Print All QRs
              </button>
            </div>
          </div>

          {(tableLimitMsg || atTableLimit) && (
            <div
              role="status"
              className={`rounded-xl border p-3.5 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                tableLimitMsg
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              }`}
            >
              <span>
                {tableLimitMsg ||
                  `Starter includes ${tableLimit} table QR codes. You've used all ${tableLimit}.`}
              </span>
              <button
                type="button"
                onClick={() => onUpdateSettings(restaurant.id, { plan: 'pro' })}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold"
              >
                Upgrade to Pro Growth
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {restaurant.tables.map((table) => {
              const unpaidTotal = restOrders
                .filter((o) => o.tableId === table.id && !o.paid)
                .reduce((s, o) => s + o.subtotal + o.tax, 0);
              const hasOpenCall = restCalls.some(
                (c) => c.tableId === table.id && c.status !== 'resolved'
              );
              return (
                <QrCodeCard
                  key={table.id}
                  restaurant={restaurant}
                  table={table}
                  baseUrl={baseUrl}
                  useCustomDomainForQr={useCustomDomainForQr}
                  unpaidTotal={unpaidTotal}
                  hasOpenCall={hasOpenCall}
                  onSimulateScan={(slug, tid, token) => onOpenStorefront(slug, tid, token)}
                  onDeleteTable={
                    restaurant.tables.length > 1
                      ? (tid) => onDeleteTable(restaurant.id, tid)
                      : undefined
                  }
                />
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 2: MENU BUILDER */}
      {activePage === 'menu' && (
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm">
            <div>
              <h2 className="text-xl font-bold text-[#18181B]">
                Menu Catalog — {restaurant.name}
              </h2>
              <p className="text-sm text-[#52525B]">
                Add dishes, adjust pricing, or toggle availability. Changes sync immediately to every table QR menu.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowImportModal(true);
                  setImportError('');
                }}
                className="whitespace-nowrap inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#F3D8D8] bg-white hover:bg-[#FEF2F2] text-[#18181B] text-sm font-semibold transition-colors"
              >
                <FileUp className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
                Import PDF menu
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCategoryModal(true);
                  setCategoryMsg('');
                  setNewCategoryName('');
                  setRenamingCategory(null);
                }}
                className="whitespace-nowrap inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#F3D8D8] bg-white hover:bg-[#FEF2F2] text-[#18181B] text-sm font-semibold transition-colors"
              >
                <Tag className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
                Categories
              </button>
              <button
                type="button"
                onClick={() => openCreateDish()}
                className="whitespace-nowrap inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Menu Item
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#F3D8D8] bg-white p-3.5 flex items-center gap-2.5 text-xs text-[#52525B]">
            <FileText className="w-4 h-4 text-[#DC2626] shrink-0" aria-hidden="true" />
            <span>
              <strong className="text-[#18181B]">Already have a menu?</strong> Upload an existing PDF and go live in under 60 seconds — review the parsed dishes before importing.
            </span>
          </div>

          {groupedMenu.length === 0 ? (
            <div className="bg-white border border-dashed border-[#FECACA] rounded-2xl p-10 text-center space-y-3">
              <UtensilsCrossed className="w-10 h-10 mx-auto text-[#DC2626]" aria-hidden="true" />
              <h3 className="text-lg font-bold text-[#18181B]">No menu items yet</h3>
              <p className="text-sm text-[#52525B] max-w-md mx-auto">
                Upload your PDF menu or add starters, mains, drinks and desserts for {restaurant.name}.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#18181B] hover:bg-zinc-800 text-white text-sm font-semibold"
                >
                  <FileUp className="w-4 h-4" aria-hidden="true" />
                  Import PDF Menu
                </button>
                <button
                  type="button"
                  onClick={() => openCreateDish()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add First Dish
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedMenu.map(([category, items]) => (
                <div key={category} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                      <CategoryIcon category={category} className="w-4 h-4" />
                    </span>
                    <h3 className="text-lg font-bold text-[#18181B]">{category}</h3>
                    <span className="text-xs text-[#52525B]">({items.length})</span>
                    <button
                      type="button"
                      onClick={() => openCreateDish(category)}
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F3D8D8] bg-white hover:bg-[#FEF2F2] text-xs font-semibold text-[#18181B]"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
                      Add dish
                    </button>
                  </div>

                  {items.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => openCreateDish(category)}
                      className="w-full rounded-2xl border border-dashed border-[#FECACA] bg-[#FFFDFB] p-6 text-center hover:bg-[#FEF2F2] transition-colors"
                    >
                      <FolderPlus className="w-6 h-6 mx-auto text-[#DC2626]" aria-hidden="true" />
                      <div className="mt-1.5 text-sm font-semibold text-[#18181B]">
                        No dishes in {category} yet
                      </div>
                      <div className="text-xs text-[#71717A]">
                        Add the first dish to publish this category.
                      </div>
                    </button>
                  ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className={`bg-white border rounded-2xl p-4 shadow-sm transition-all flex flex-col justify-between gap-3 ${
                          item.available
                            ? 'border-[#F3D8D8]'
                            : 'border-slate-200 bg-slate-50/70 opacity-75'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="font-bold text-base text-[#18181B]">{item.name}</h4>
                              {!item.available && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700">
                                  Sold Out
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-[#52525B] leading-relaxed">
                              {item.description}
                            </p>
                            <DietaryBadges tags={item.dietary} />
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-base font-bold text-[#18181B]">
                              {formatMoney(item.price, restaurant.currency)}
                            </div>
                            <div className="text-xs text-[#52525B] inline-flex items-center gap-1 mt-0.5">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              {item.prepMinutes}m
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#F3D8D8]/70 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateMenuItem(restaurant.id, item.id, {
                                available: !item.available,
                              })
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                              item.available
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {item.available ? 'In Stock' : 'Mark Available'}
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditDish(item)}
                              aria-label={`Edit ${item.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F3D8D8] text-xs font-semibold text-[#18181B] hover:bg-[#FEF2F2]"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMenuItem(restaurant.id, item.id)}
                              aria-label={`Delete ${item.name}`}
                              className="p-1.5 rounded-lg border border-[#F3D8D8] text-[#52525B] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: LIVE ORDERS & WAITER CALLS */}
      {activePage === 'orders' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#18181B] flex items-center gap-2">
                <BellRing className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
                Waiter Call Queue
              </h2>
              <span className="text-xs font-semibold text-[#52525B]">{openCallsCount} active</span>
            </div>

            {restCalls.length === 0 ? (
              <div className="bg-white border border-[#F3D8D8] rounded-2xl p-6 text-center text-sm text-[#52525B]">
                No waiter calls right now.
              </div>
            ) : (
              <div className="space-y-3">
                {restCalls.map((call) => (
                  <div
                    key={call.id}
                    className={`bg-white border rounded-2xl p-4 shadow-sm space-y-3 ${
                      call.status === 'open'
                        ? 'border-red-300 ring-2 ring-red-100'
                        : call.status === 'acknowledged'
                        ? 'border-amber-200'
                        : 'border-slate-200 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#18181B] text-white">
                            {call.tableLabel}
                          </span>
                          <span className="text-xs text-[#52525B]">
                            {formatRelativeTime(call.createdAt)}
                          </span>
                        </div>
                        <h3 className="mt-1.5 font-bold text-base text-[#18181B]">
                          {call.reason}
                        </h3>
                        {call.note && (
                          <p className="text-sm text-[#52525B] mt-0.5">“{call.note}”</p>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          call.status === 'open'
                            ? 'bg-red-100 text-red-800'
                            : call.status === 'acknowledged'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {call.status}
                      </span>
                    </div>

                    {call.status !== 'resolved' && (
                      <div className="flex gap-2 pt-2 border-t border-[#F3D8D8]/70">
                        {call.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => onUpdateWaiterCallStatus(call.id, 'acknowledged')}
                            className="flex-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                          >
                            Acknowledge (On My Way)
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onUpdateWaiterCallStatus(call.id, 'resolved')}
                          className="flex-1 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#18181B] flex items-center gap-2">
                <ChefHat className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
                Live Kitchen Tickets
              </h2>
              <span className="text-xs font-semibold text-[#52525B]">
                {restOrders.length} total orders
              </span>
            </div>

            {restOrders.length === 0 ? (
              <div className="bg-white border border-[#F3D8D8] rounded-2xl p-6 text-center text-sm text-[#52525B]">
                No orders yet. Open any table QR menu and place an order to see it appear here live.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {restOrders.map((order) => {
                  const statusMeta = NEXT_ORDER_STATUS[order.status];
                  return (
                    <div
                      key={order.id}
                      className="bg-white border border-[#F3D8D8] rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#18181B] text-white">
                              {order.tableLabel}
                            </span>
                            <span className="text-xs text-[#52525B]">
                              {formatRelativeTime(order.createdAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${statusMeta.badge}`}
                            >
                              {order.status}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                order.paid
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-50 text-amber-900 border-amber-200'
                              }`}
                            >
                              {order.paid ? 'Paid' : 'Unpaid'}
                            </span>
                          </div>
                        </div>

                        <ul className="divide-y divide-[#F3D8D8]/60 text-sm">
                          {order.items.map((line, idx) => (
                            <li key={`${order.id}-${line.menuItemId}-${idx}`} className="py-1.5">
                              <div className="flex justify-between font-medium text-[#18181B]">
                                <span>
                                  {line.quantity}× {line.name}
                                </span>
                                <span>
                                  {formatMoney(line.price * line.quantity, restaurant.currency)}
                                </span>
                              </div>
                              {line.notes && (
                                <p className="text-xs text-[#B45309] mt-0.5">Note: {line.notes}</p>
                              )}
                            </li>
                          ))}
                        </ul>

                        {order.kitchenNotes && (
                          <div className="p-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                            Kitchen note: {order.kitchenNotes}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#F3D8D8]/70 flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#18181B]">
                          Total: {formatMoney(order.subtotal + order.tax, restaurant.currency)}
                        </span>
                        {statusMeta.next ? (
                          <button
                            type="button"
                            onClick={() => onAdvanceOrderStatus(order.id, statusMeta.next!)}
                            className="px-3.5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold"
                          >
                            {statusMeta.label}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            Completed
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 4: SALES & PENDING UPI UTR VERIFICATIONS */}
      {activePage === 'sales' && (
        <section className="space-y-5">
          {pendingUpiVerifications.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-950 font-bold">
                <Smartphone className="w-5 h-5 text-amber-700" aria-hidden="true" />
                <span>
                  Pending UPI UTR Confirmations ({pendingUpiVerifications.length})
                </span>
              </div>
              <p className="text-xs text-amber-900">
                Match the 12-digit UTR in your UPI/bank app, then click Confirm Paid to finalize the customer’s receipt.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingUpiVerifications.map((p) => (
                  <div
                    key={p.id}
                    className="bg-white border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-sm text-[#18181B]">
                        {p.tableLabel} • {formatMoney(p.total, restaurant.currency)}
                      </div>
                      <div className="text-xs font-mono text-[#52525B]">
                        UTR: <strong className="text-[#18181B]">{p.utr}</strong>
                      </div>
                      <div className="text-[11px] text-[#52525B]">
                        {formatRelativeTime(p.paidAt)}
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onVerifyPaymentRecord(p.id, 'verified')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Confirm Paid
                      </button>
                      <button
                        type="button"
                        onClick={() => onVerifyPaymentRecord(p.id, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                Verified Sales
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#18181B]">
                {formatMoney(totalCollected, restaurant.currency)}
              </div>
              <div className="text-xs text-[#52525B] mt-1">
                Confirmed checkouts
              </div>
            </div>

            <div className="bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                Open Unpaid Tabs
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#B45309]">
                {formatMoney(unpaidTotalAllTables, restaurant.currency)}
              </div>
              <div className="text-xs text-[#52525B] mt-1">Pending guest payment</div>
            </div>

            <div className="bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                Tips Received
              </div>
              <div className="mt-2 text-2xl font-extrabold text-emerald-700">
                {formatMoney(
                  restPayments
                    .filter((p) => p.verificationStatus === 'verified')
                    .reduce((s, p) => s + p.tip, 0),
                  restaurant.currency
                )}
              </div>
              <div className="text-xs text-[#52525B] mt-1">Staff gratuities</div>
            </div>
          </div>

          <div className="bg-white border border-[#F3D8D8] rounded-2xl overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-[#F3D8D8] flex items-center gap-2">
              <Receipt className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[#18181B]">Table Payments Ledger</h2>
            </div>

            {restPayments.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#52525B]">
                No payments recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#FFFDFB] text-xs uppercase tracking-wider text-[#52525B] border-b border-[#F3D8D8]">
                    <tr>
                      <th className="px-5 py-3">Receipt</th>
                      <th className="px-5 py-3">Table</th>
                      <th className="px-5 py-3">Method / Ref</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Total</th>
                      <th className="px-5 py-3">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3D8D8]/60">
                    {restPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FEF2F2]/40">
                        <td className="px-5 py-3 font-mono text-xs">{p.id}</td>
                        <td className="px-5 py-3 font-semibold">{p.tableLabel}</td>
                        <td className="px-5 py-3 text-xs">
                          <span className="uppercase font-semibold">{p.method}</span>
                          {p.utr && <div className="font-mono text-[#52525B]">UTR: {p.utr}</div>}
                          {p.razorpayPaymentId && (
                            <div className="font-mono text-[#52525B]">{p.razorpayPaymentId}</div>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                              p.verificationStatus === 'verified'
                                ? 'bg-emerald-100 text-emerald-800'
                                : p.verificationStatus === 'pending_verification'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {p.verificationStatus.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-5 py-3 font-bold text-emerald-700">
                          {formatMoney(p.total, restaurant.currency)}
                        </td>
                        <td className="px-5 py-3 text-xs text-[#52525B]">
                          {formatRelativeTime(p.paidAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 5: SELF-SERVE PAYMENT GATEWAYS (FREE UPI + RAZORPAY) */}
      {activePage === 'gateways' && (
        <section className="space-y-5">
          {gatewaySavedMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              {gatewaySavedMsg}
            </div>
          )}

          <form onSubmit={handleSaveGateways} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Free Direct UPI Gateway (upi-gateway architecture) */}
            <div className="bg-white border border-[#F3D8D8] rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Smartphone className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-[#18181B]">
                      Free Direct UPI Gateway (0% Fee)
                    </h2>
                    <p className="text-xs text-[#52525B]">
                      Money settles directly into your bank UPI ID via dynamic QR + UTR verification
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={upiEnabled}
                    onChange={(e) => setUpiEnabled(e.target.checked)}
                    className="w-4 h-4 accent-emerald-700"
                  />
                  Enable
                </label>
              </div>

              <div>
                <label htmlFor="gw-upi-id" className="block text-xs font-bold text-[#18181B]">
                  Merchant UPI ID (VPA) *
                </label>
                <input
                  id="gw-upi-id"
                  type="text"
                  value={upiId}
                  onChange={(e) => {
                    setUpiId(e.target.value);
                    setUpiVerification({ verified: false, message: '' });
                  }}
                  placeholder="e.g. yourrestaurant@okaxis or 9876543210@ybl"
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleVerifyUpi}
                    disabled={upiVerifyBusy || !upiId.trim()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    {upiVerifyBusy ? 'Verifying...' : 'Verify UPI ID'}
                  </button>
                  {upiVerification.verified && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      Verified
                    </span>
                  )}
                  {upiVerification.message && (
                    <span
                      className={`text-[11px] ${
                        upiVerification.verified ? 'text-emerald-800' : 'text-amber-800'
                      }`}
                    >
                      {upiVerification.message}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[#52525B]">
                  We check the VPA format and, when platform Razorpay keys are
                  configured, validate the UPI ID with the bank network.
                </p>
              </div>

              <div>
                <label htmlFor="gw-merchant-name" className="block text-xs font-bold text-[#18181B]">
                  Display Merchant Name on UPI Apps
                </label>
                <input
                  id="gw-merchant-name"
                  type="text"
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                />
              </div>

              <div>
                <label htmlFor="gw-paytm-mid" className="block text-xs font-bold text-[#18181B]">
                  Paytm for Business MID (Optional — Auto Verification)
                </label>
                <input
                  id="gw-paytm-mid"
                  type="text"
                  value={paytmMid}
                  onChange={(e) => setPaytmMid(e.target.value)}
                  placeholder="Optional Paytm Merchant ID for auto status check"
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
                />
                <p className="mt-1 text-[11px] text-[#52525B]">
                  Leave blank to use 12-digit UTR submission + one-click owner confirmation (just like upi-gateway).
                </p>
              </div>
            </div>

            {/* Razorpay Gateway (Cards, UPI, Netbanking) */}
            <div className="bg-white border border-[#F3D8D8] rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="p-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-[#18181B]">
                      Razorpay (Cards, Netbanking &amp; UPI)
                    </h2>
                    <p className="text-xs text-[#52525B]">
                      Connect your own Razorpay account for instant card &amp; automated signature verification
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={rzpEnabled}
                    onChange={(e) => setRzpEnabled(e.target.checked)}
                    className="w-4 h-4 accent-blue-700"
                  />
                  Enable
                </label>
              </div>

              <div>
                <label htmlFor="gw-rzp-id" className="block text-xs font-bold text-[#18181B]">
                  Razorpay Key ID
                </label>
                <input
                  id="gw-rzp-id"
                  type="text"
                  value={rzpKeyId}
                  onChange={(e) => setRzpKeyId(e.target.value)}
                  placeholder="rzp_test_xxxxxxxxxxxx or rzp_live_xxxxxxxxxxxx"
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
                />
              </div>

              <div>
                <label htmlFor="gw-rzp-secret" className="block text-xs font-bold text-[#18181B]">
                  Razorpay Key Secret
                </label>
                <input
                  id="gw-rzp-secret"
                  type="password"
                  value={rzpKeySecret}
                  onChange={(e) => setRzpKeySecret(e.target.value)}
                  placeholder={
                    restaurant.paymentConfig.hasRazorpaySecret
                      ? 'Saved securely on server — enter new secret to replace'
                      : 'Used on /api/payments/razorpay-verify to verify HMAC signature'
                  }
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
                />
              </div>

              <div className="pt-2 border-t border-[#F3D8D8] flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                  <input
                    type="checkbox"
                    checked={cashEnabled}
                    onChange={(e) => setCashEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#DC2626]"
                  />
                  Allow Cash at Table
                </label>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold shadow-sm"
                >
                  Save Payment Gateways
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* PAGE: SETTINGS (PROFILE, LINK, PLAN) */}
      {activePage === 'settings' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {settingsSavedMsg && (
            <div className="lg:col-span-12 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              {settingsSavedMsg}
            </div>
          )}

          <form
            onSubmit={handleSaveSlugAndProfile}
            className="lg:col-span-8 lg:col-start-3 bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2">
              <Link2 className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[#18181B]">Hosted Restaurant Link</h2>
            </div>

            <div>
              <label htmlFor="slug-input" className="block text-xs font-bold text-[#18181B]">
                Restaurant URL Slug
              </label>
              <input
                id="slug-input"
                type="text"
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
              />
              <p className="mt-1 text-xs text-[#52525B] font-mono break-all">
                Public URL: {hostedPublicUrl}
              </p>
            </div>

            <div>
              <label htmlFor="tagline-input" className="block text-xs font-bold text-[#18181B]">
                Public Tagline
              </label>
              <input
                id="tagline-input"
                type="text"
                value={taglineInput}
                onChange={(e) => setTaglineInput(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
              />
            </div>

            <div>
              <span className="block text-xs font-bold text-[#18181B] mb-1.5">
                Subscription Plan
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['starter', 'pro', 'enterprise'] as PlanTier[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => {
                      if (tier === 'starter' && restaurant.tables.length > 5) {
                        setPlanPendingChange(tier);
                        return;
                      }
                      onUpdateSettings(restaurant.id, { plan: tier });
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs ${
                      restaurant.plan === tier
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-[#FFFDFB] text-[#18181B] border-[#F3D8D8]'
                    }`}
                  >
                    <div className="font-bold">{PLAN_PRICING[tier].name}</div>
                    <div className="opacity-75">₹{PLAN_PRICING[tier].monthly}/mo</div>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#18181B] hover:bg-zinc-800 text-white text-sm font-semibold"
            >
              Save Link &amp; Profile
            </button>
          </form>
        </section>
      )}

      {/* PAGE: CUSTOM DOMAIN */}
      {activePage === 'domain' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {settingsSavedMsg && (
            <div className="lg:col-span-12 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              {settingsSavedMsg}
            </div>
          )}

          <form
            onSubmit={handleSaveDomain}
            className="lg:col-span-8 lg:col-start-3 bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#18181B]">Custom Restaurant Domain</h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  restaurant.customDomain.status === 'verified'
                    ? 'bg-emerald-100 text-emerald-800'
                    : restaurant.customDomain.status === 'pending_dns'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {restaurant.customDomain.status === 'verified'
                  ? 'Verified'
                  : restaurant.customDomain.status === 'pending_dns'
                  ? 'Pending DNS'
                  : 'Not Configured'}
              </span>
            </div>

            <p className="text-sm text-[#52525B]">
              Serve your QR menu on your own domain (e.g. <span className="font-mono">menu.yourrestaurant.in</span>). Once saved, verify it inside Platform Admin.
            </p>

            <div>
              <label htmlFor="custom-domain-input" className="block text-xs font-bold text-[#18181B]">
                Custom Domain / Subdomain
              </label>
              <input
                id="custom-domain-input"
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="menu.yourrestaurant.in"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
              />
            </div>

            {restaurant.customDomain.domain && (
              <div className="p-3.5 rounded-xl bg-[#FFFDFB] border border-[#F3D8D8] space-y-2 text-xs">
                <div className="font-bold text-[#18181B] uppercase tracking-wider">
                  Required DNS Records
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono">
                  <div className="p-2 rounded bg-white border border-[#F3D8D8]">
                    <div className="text-[#52525B]">Type: CNAME</div>
                    <div className="font-bold text-[#18181B] break-all">
                      {restaurant.customDomain.domain} → cname.vercel-dns.com
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white border border-[#F3D8D8]">
                    <div className="text-[#52525B]">Type: TXT (_verify)</div>
                    <div className="font-bold text-[#18181B] break-all">
                      {restaurant.customDomain.verificationToken}
                    </div>
                  </div>
                </div>

                {restaurant.customDomain.status === 'verified' && (
                  <button
                    type="button"
                    onClick={() =>
                      onPreviewCustomDomain(
                        restaurant.customDomain.domain,
                        restaurant.tables[0]?.id,
                        restaurant.tables[0]?.accessToken
                      )
                    }
                    className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Preview Custom Domain Live ({restaurant.customDomain.domain})
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold"
            >
              Save Custom Domain
            </button>
          </form>
        </section>
      )}

          </div>
        </div>
      </div>

      {/* MODAL: ADD / EDIT MENU ITEM */}
      <Modal
        open={showDishModal}
        onClose={() => setShowDishModal(false)}
        title={editingDish ? 'Edit Menu Item' : 'Add Menu Item'}
        subtitle={`For ${restaurant.name}`}
      >
        <form onSubmit={handleSaveDish} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="dish-name" className="block text-xs font-bold text-[#18181B]">
                Dish Name *
              </label>
              <input
                id="dish-name"
                required
                type="text"
                value={dName}
                onChange={(e) => setDName(e.target.value)}
                placeholder="e.g. Paneer Tikka Masala"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
              />
            </div>
            <div>
              <label htmlFor="dish-category" className="block text-xs font-bold text-[#18181B]">
                Category *
              </label>
              <input
                id="dish-category"
                required
                list="category-suggestions"
                type="text"
                value={dCategory}
                onChange={(e) => setDCategory(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
              />
              <datalist id="category-suggestions">
                {allCategories.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
              <p className="mt-1 text-[11px] text-[#71717A]">
                Pick an existing category or type a new name to create one.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="dish-price" className="block text-xs font-bold text-[#18181B]">
                Price ({restaurant.currency}) *
              </label>
              <input
                id="dish-price"
                required
                type="number"
                inputMode="decimal"
                step="0.5"
                min="1"
                value={dPrice}
                onChange={(e) => setDPrice(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
              />
            </div>
            <div>
              <label htmlFor="dish-prep" className="block text-xs font-bold text-[#18181B]">
                Prep (mins)
              </label>
              <input
                id="dish-prep"
                type="number"
                inputMode="numeric"
                min={1}
                value={dPrep}
                onChange={(e) => setDPrep(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
              />
            </div>
            <div>
              <label htmlFor="dish-cal" className="block text-xs font-bold text-[#18181B]">
                Calories
              </label>
              <input
                id="dish-cal"
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="Optional"
                value={dCalories}
                onChange={(e) => setDCalories(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="dish-desc" className="block text-xs font-bold text-[#18181B]">
              Description
            </label>
            <textarea
              id="dish-desc"
              rows={2}
              value={dDesc}
              onChange={(e) => setDDesc(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
            />
          </div>

          <div>
            <span className="block text-xs font-bold text-[#18181B] mb-1.5">
              Dietary &amp; Highlight Tags
            </span>
            <div className="flex flex-wrap gap-2">
              {DIETARY_OPTIONS.map((opt) => {
                const selected = dDietary.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setDDietary((prev) =>
                        selected ? prev.filter((t) => t !== opt.id) : [...prev, opt.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      selected
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-white text-[#52525B] border-[#F3D8D8] hover:bg-[#FEF2F2]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm font-medium text-[#18181B]">
            <input
              type="checkbox"
              checked={dAvailable}
              onChange={(e) => setDAvailable(e.target.checked)}
              className="w-4 h-4 accent-[#DC2626]"
            />
            Currently available to order
          </label>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowDishModal(false)}
              className="px-4 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-semibold text-[#52525B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold shadow-sm"
            >
              {editingDish ? 'Save Changes' : 'Add to Menu'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: MENU CATEGORIES */}
      <Modal
        open={showCategoryModal}
        onClose={() => {
          setShowCategoryModal(false);
          setCategoryMsg('');
          setRenamingCategory(null);
        }}
        title="Menu categories"
        subtitle="Add, rename or remove categories. Dishes stay attached to their category."
      >
        <div className="space-y-4">
          <form onSubmit={handleAddCategorySubmit} className="flex items-end gap-2">
            <div className="flex-1">
              <label htmlFor="new-category" className="block text-xs font-bold text-[#18181B]">
                New category
              </label>
              <input
                id="new-category"
                type="text"
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="e.g. Wood-Fired Pizza"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add
            </button>
          </form>

          {categoryMsg && (
            <div className="p-3 rounded-xl bg-[#FFF7ED] border border-amber-200 text-xs font-semibold text-amber-900">
              {categoryMsg}
            </div>
          )}

          <ul className="divide-y divide-[#F3D8D8] border border-[#F3D8D8] rounded-xl overflow-hidden">
            {allCategories.length === 0 && (
              <li className="p-4 text-sm text-[#71717A]">No categories yet.</li>
            )}
            {allCategories.map((category) => {
              const itemCount = restaurant.menu.filter(
                (item) => item.category === category
              ).length;
              const renaming = renamingCategory === category;
              return (
                <li key={category} className="px-3 py-2.5 flex items-center gap-2 bg-white">
                  <CategoryIcon category={category} className="w-4 h-4 text-[#DC2626] shrink-0" />
                  {renaming ? (
                    <form
                      className="flex-1 flex items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleRenameCategory(category);
                      }}
                    >
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        aria-label={`Rename ${category}`}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#F3D8D8] text-sm"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1.5 rounded-lg bg-[#18181B] text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingCategory(null)}
                        className="px-2 py-1.5 text-xs font-semibold text-[#71717A]"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="flex-1 text-sm font-semibold text-[#18181B]">
                        {category}
                      </span>
                      <span className="text-[11px] text-[#71717A] mr-1">
                        {itemCount} dish{itemCount === 1 ? '' : 'es'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingCategory(category);
                          setRenameValue(category);
                        }}
                        aria-label={`Rename ${category}`}
                        className="p-1.5 rounded-lg text-[#52525B] hover:bg-[#FEF2F2] hover:text-[#18181B]"
                      >
                        <PencilLine className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(category, itemCount)}
                        aria-label={`Delete ${category}`}
                        className="p-1.5 rounded-lg text-[#52525B] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="text-[11px] text-[#71717A]">
            Categories with dishes cannot be deleted until you move or delete those dishes.
            Removing a dish from this list is not possible while it is in use.
          </p>
        </div>
      </Modal>

      <Modal
        open={showImportModal}
        onClose={() => {
          setShowImportModal(false);
          setImportError('');
        }}
        title="Import your existing menu"
        subtitle="Upload an existing menu and go live in under 60 seconds."
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 flex items-start gap-2.5 text-xs text-[#7F1D1D]">
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              We read the text and prices from your PDF, then show an editable
              preview. Works best with text-based PDFs; scanned images can be
              pasted below.
            </span>
          </div>

          <label className="block rounded-2xl border-2 border-dashed border-[#FECACA] bg-[#FFFDFB] hover:bg-[#FEF2F2]/60 p-5 text-center cursor-pointer transition-colors">
            <Upload className="w-6 h-6 mx-auto text-[#DC2626]" aria-hidden="true" />
            <span className="block text-sm font-bold text-[#18181B] mt-2">
              {importBusy ? 'Reading your PDF...' : 'Choose a PDF menu'}
            </span>
            <span className="block text-[11px] text-[#52525B] mt-0.5">
              {importFileName || 'PDF up to 10 MB — one dish and price per line works best'}
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              disabled={importBusy}
              onChange={(e) => {
                void handleImportPdf(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>

          <div className="relative">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-[#F3D8D8]" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-2 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                or paste menu text
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="menu-paste" className="block text-xs font-bold text-[#18181B]">
              Paste your menu
            </label>
            <textarea
              id="menu-paste"
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'STARTERS\nPaneer Tikka 320\nChicken Seekh Kebab 380\n\nMAINS\nDal Makhani 340'}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
            />
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={handleParsePaste}
                disabled={!pasteText.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                Parse pasted menu
              </button>
              {parsedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setParsedItems([]);
                    setImportError('');
                  }}
                  className="text-xs font-semibold text-[#52525B] hover:text-[#18181B]"
                >
                  Clear preview
                </button>
              )}
            </div>
          </div>

          {importError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {importError}
            </div>
          )}

          {parsedItems.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#18181B]">
                  Preview — {parsedItems.length} dish{parsedItems.length === 1 ? '' : 'es'}
                </h3>
                <span className="text-[11px] text-[#52525B]">Remove any incorrect rows</span>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-[#F3D8D8] divide-y divide-[#F3D8D8]/70">
                {parsedItems.map((item, index) => (
                  <div
                    key={`${item.name}-${item.price}-${index}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 bg-white"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#18181B] truncate">
                        {item.name}
                      </div>
                      <div className="text-[10px] text-[#71717A]">{item.category}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-[#18181B]">
                        {formatMoney(item.price, restaurant.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setParsedItems((prev) => prev.filter((_, i) => i !== index))
                        }
                        aria-label={`Remove ${item.name}`}
                        className="p-1 rounded text-[#A1A1AA] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row sm:justify-end gap-2 border-t border-[#F3D8D8]">
            <button
              type="button"
              onClick={() => {
                setShowImportModal(false);
                setImportError('');
              }}
              className="px-4 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-semibold text-[#52525B] hover:bg-[#FFFDFB]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={parsedItems.length === 0}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileUp className="w-4 h-4" aria-hidden="true" />
              Import {parsedItems.length || ''} item{parsedItems.length === 1 ? '' : 's'} to menu
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(categoryPendingDelete)}
        title="Delete this category?"
        description={`“${categoryPendingDelete ?? ''}” is empty, so guests will no longer see it on your menu.`}
        confirmLabel="Delete category"
        cancelLabel="Keep category"
        onCancel={() => setCategoryPendingDelete(null)}
        onConfirm={() => {
          const name = categoryPendingDelete;
          setCategoryPendingDelete(null);
          if (!name) return;
          onDeleteCategory(restaurant.id, name);
          setCategoryMsg(`Category “${name}” removed.`);
          window.setTimeout(() => setCategoryMsg(''), 3000);
        }}
      />

      <ConfirmDialog
        open={Boolean(planPendingChange)}
        title="Switch to Starter?"
        description={`Starter includes 5 table QR codes. Switching will keep your first 5 tables and remove ${
          restaurant.tables.length - 5
        } more. Printed QR codes for removed tables stop working.`}
        confirmLabel="Switch to Starter"
        cancelLabel="Stay on current plan"
        onCancel={() => setPlanPendingChange(null)}
        onConfirm={() => {
          const tier = planPendingChange;
          setPlanPendingChange(null);
          if (tier) onUpdateSettings(restaurant.id, { plan: tier });
        }}
      />
    </div>
  );
}
