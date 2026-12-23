import type { MenuDesignId } from '../api/_lib/plans';

export type DietaryTag = 'veg' | 'vegan' | 'gf' | 'spicy' | 'chef-special';

export type PlanTier = 'starter' | 'pro' | 'enterprise';
export type RestaurantStatus = 'active' | 'suspended';
export type DomainStatus = 'none' | 'pending_dns' | 'verified' | 'rejected';

export type BusinessType =
  | 'cafe'
  | 'restaurant'
  | 'bar'
  | 'cloud-kitchen'
  | 'food-truck'
  | 'other';

export interface CustomDomainConfig {
  domain: string;
  status: DomainStatus;
  verificationToken: string;
  sslActive: boolean;
  updatedAt: string;
}

export interface PaymentGatewayConfig {
  upiEnabled: boolean;
  upiId: string;
  merchantName: string;
  razorpayEnabled: boolean;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  hasRazorpaySecret?: boolean;
  cashEnabled: boolean;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  dietary: DietaryTag[];
  prepMinutes: number;
  available: boolean;
  calories?: number;
}

export interface TableConfig {
  id: string;
  label: string;
  seats: number;
  zone: string;
  /** Secret printed inside this table's QR code. Required to order or view its tab. */
  accessToken?: string;
}

export interface Restaurant {
  id: string;
  slug: string;
  ownerName: string;
  ownerEmail: string;
  emailVerified: boolean;
  plan: PlanTier;
  status: RestaurantStatus;
  businessType: BusinessType;
  isDemo?: boolean;
  createdAt: string;
  /** 'google' owners have no password until they set one. */
  authProvider?: 'password' | 'google';
  lastLoginAt?: string;
  menuDesign?: MenuDesignId;
  customDomain: CustomDomainConfig;
  paymentConfig: PaymentGatewayConfig;
  name: string;
  cuisineType: string;
  tagline: string;
  description: string;
  accentColor: string;
  currency: string;
  taxRate: number;
  tables: TableConfig[];
  menu: MenuItem[];
  /** Owner-defined categories that may not have dishes yet. */
  categories?: string[];
}

export interface OrderLineItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  notes?: string;
}

export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'served';

export interface TableOrder {
  id: string;
  restaurantId: string;
  tableId: string;
  tableLabel: string;
  items: OrderLineItem[];
  subtotal: number;
  tax: number;
  status: OrderStatus;
  paid: boolean;
  paymentId?: string;
  createdAt: string;
  kitchenNotes?: string;
}

export type WaiterCallReason =
  | 'Need Assistance'
  | 'Refill Water'
  | 'Extra Cutlery / Napkins'
  | 'Allergen Question'
  | 'Request Paper Bill';

export type WaiterCallStatus = 'open' | 'acknowledged' | 'resolved';

export interface WaiterCall {
  id: string;
  restaurantId: string;
  tableId: string;
  tableLabel: string;
  reason: WaiterCallReason | string;
  note?: string;
  status: WaiterCallStatus;
  createdAt: string;
}

export type PaymentMethod = 'upi' | 'razorpay' | 'cash';
export type PaymentVerificationStatus = 'verified' | 'pending_verification' | 'rejected';

export interface PaymentRecord {
  id: string;
  restaurantId: string;
  tableId: string;
  tableLabel: string;
  orderIds: string[];
  subtotal: number;
  tax: number;
  tip: number;
  total: number;
  method: PaymentMethod;
  utr?: string;
  razorpayPaymentId?: string;
  razorpayOrderId?: string;
  verificationStatus: PaymentVerificationStatus;
  last4?: string;
  paidAt: string;
}

export type StaffRole = 'kitchen' | 'waiter';

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  createdAt: string;
  lastSeenAt?: string;
}

/** News from the platform team about this restaurant. */
export interface Notice {
  id: number;
  title: string;
  text: string;
  createdAt: string;
  read: boolean;
}

export type AdminSection =
  | 'overview'
  | 'restaurants'
  | 'users'
  | 'orders'
  | 'requests'
  | 'activity';

export type DashboardPage =
  | 'overview'
  | 'tables'
  | 'menu'
  | 'design'
  | 'orders'
  | 'staff'
  | 'sales'
  | 'gateways'
  | 'settings'
  | 'domain';

export const DASHBOARD_PAGES: DashboardPage[] = [
  'overview',
  'tables',
  'menu',
  'design',
  'orders',
  'staff',
  'sales',
  'gateways',
  'settings',
  'domain',
];

export type LegalDoc = 'privacy' | 'terms';

export type AppRoute =
  | { view: 'home' }
  | { view: 'legal'; doc: LegalDoc }
  | { view: 'auth'; mode: 'signup' | 'login' }
  | { view: 'staff' }
  | { view: 'dashboard'; slug?: string; page?: DashboardPage }
  | {
      view: 'storefront';
      slug?: string;
      customDomain?: string;
      tableId?: string;
      tableToken?: string;
    }
  | { view: 'super-admin'; section?: AdminSection };
