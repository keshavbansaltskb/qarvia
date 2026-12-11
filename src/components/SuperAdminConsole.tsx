import { useEffect, useState } from 'react';
import type {
  AdminSection,
  DomainStatus,
  PaymentRecord,
  Restaurant,
  RestaurantStatus,
  TableOrder,
  WaiterCall,
  WaiterCallStatus,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { AdminLogin } from './admin/AdminLogin';
import { AdminDashboard } from './admin/AdminDashboard';

interface SuperAdminConsoleProps {
  adminToken: string | null;
  activeSection: AdminSection;
  onSectionChange: (section: AdminSection) => void;
  cloudDatabaseConnected: boolean;
  restaurants: Restaurant[];
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
  onSetAdminToken: (token: string | null) => void;
  onUpdateDomainStatus: (restaurantId: string, status: DomainStatus) => void;
  onSetRestaurantStatus: (restaurantId: string, status: RestaurantStatus) => void;
  onInspectRestaurant: (restaurant: Restaurant) => void;
  onOpenStorefront: (slug: string) => void;
  onPreviewCustomDomain: (domain: string) => void;
  onResetDemo: () => void;
  onVerifyPaymentRecord: (paymentId: string, status: 'verified' | 'rejected') => void;
  onUpdateWaiterCallStatus: (callId: string, status: WaiterCallStatus) => void;
}

export function SuperAdminConsole({
  adminToken,
  activeSection,
  onSectionChange,
  cloudDatabaseConnected,
  restaurants,
  orders,
  waiterCalls,
  payments,
  onSetAdminToken,
  onUpdateDomainStatus,
  onSetRestaurantStatus,
  onInspectRestaurant,
  onOpenStorefront,
  onPreviewCustomDomain,
  onResetDemo,
  onVerifyPaymentRecord,
  onUpdateWaiterCallStatus,
}: SuperAdminConsoleProps) {
  const [adminEmail, setAdminEmail] = useState('');
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifyingSession, setVerifyingSession] = useState(Boolean(adminToken));

  useEffect(() => {
    if (!adminToken) {
      setVerifyingSession(false);
      return;
    }
    if (adminEmail) {
      setVerifyingSession(false);
      return;
    }

    let active = true;
    setVerifyingSession(true);
    fetch('/api/auth/super-admin', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) {
          onSetAdminToken(null);
          setAdminEmail('');
          return;
        }
        const data = (await response.json().catch(() => ({}))) as { email?: string };
        if (data.email) setAdminEmail(data.email);
      })
      .catch(() => {
        // Network errors leave the existing session untouched.
      })
      .finally(() => {
        if (active) setVerifyingSession(false);
      });

    return () => {
      active = false;
    };
  }, [adminToken, adminEmail, onSetAdminToken]);

  const handleLogin = async (email: string, password: string): Promise<boolean> => {
    setAuthError('');
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/super-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        adminToken?: string;
        email?: string;
        error?: string;
      };

      if (!response.ok || !data.ok || !data.adminToken) {
        setAuthError(data.error || 'Authentication failed. Check your admin credentials.');
        return false;
      }

      setAdminEmail(data.email || email.trim().toLowerCase());
      onSetAdminToken(data.adminToken);
      return true;
    } catch {
      setAuthError('Unable to reach the admin authentication API. Check your connection.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = () => {
    onSetAdminToken(null);
    setAdminEmail('');
    setAuthError('');
  };

  if (verifyingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#111318] px-4 text-white">
        <div className="flex flex-col items-center gap-4 text-center">
          <BrandLogo className="h-14 w-14 animate-pulse" alt="Qarvia logo" />
          <div>
            <div className="text-sm font-bold">Verifying admin session</div>
            <p className="mt-1 text-xs text-zinc-500">Securing the platform console...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!adminToken) {
    return <AdminLogin submitting={submitting} error={authError} onLogin={handleLogin} />;
  }

  return (
    <AdminDashboard
      adminEmail={adminEmail}
      activeSection={activeSection}
      onSectionChange={onSectionChange}
      onSignOut={handleSignOut}
      cloudDatabaseConnected={cloudDatabaseConnected}
      restaurants={restaurants}
      orders={orders}
      waiterCalls={waiterCalls}
      payments={payments}
      onUpdateDomainStatus={onUpdateDomainStatus}
      onSetRestaurantStatus={onSetRestaurantStatus}
      onInspectRestaurant={onInspectRestaurant}
      onOpenStorefront={onOpenStorefront}
      onPreviewCustomDomain={onPreviewCustomDomain}
      onResetDemo={onResetDemo}
      onVerifyPaymentRecord={onVerifyPaymentRecord}
      onUpdateWaiterCallStatus={onUpdateWaiterCallStatus}
    />
  );
}
