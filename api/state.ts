import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin, isDatabaseConfigured } from './_lib/db.js';
import { hashPassword } from './_lib/crypto.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isDatabaseConfigured()) {
    return res.status(200).json({ ok: true, configured: false });
  }

  const sb = getSupabaseAdmin()!;

  if (req.method === 'GET') {
    const [restRes, ordRes, callRes, payRes] = await Promise.all([
      sb.from('restaurants').select('*').order('created_at', { ascending: true }),
      sb.from('table_orders').select('*').order('created_at', { ascending: false }),
      sb.from('waiter_calls').select('*').order('created_at', { ascending: false }),
      sb.from('payments').select('*').order('paid_at', { ascending: false }),
    ]);

    const firstErr = restRes.error || ordRes.error || callRes.error || payRes.error;
    if (firstErr) {
      return res.status(500).json({ ok: false, error: firstErr.message });
    }

    const restaurants = (restRes.data ?? []).map((row) => {
      const cfg = (row.payment_config ?? {}) as Record<string, unknown>;
      return {
        id: row.id,
        slug: row.slug,
        ownerName: row.owner_name,
        ownerEmail: row.owner_email,
        ownerPassword: '',
        emailVerified: Boolean(row.email_verified),
        plan: row.plan,
        status: row.status,
        createdAt: row.created_at,
        customDomain: row.custom_domain,
        paymentConfig: {
          ...cfg,
          razorpayKeySecret: '',
          hasRazorpaySecret: Boolean(cfg.razorpayKeySecret),
        },
        name: row.name,
        cuisineType: row.cuisine_type,
        tagline: row.tagline,
        description: row.description,
        accentColor: row.accent_color,
        currency: row.currency,
        taxRate: Number(row.tax_rate),
        tables: row.tables ?? [],
        menu: row.menu ?? [],
      };
    });

    const orders = (ordRes.data ?? []).map((row) => ({
      id: row.id,
      restaurantId: row.restaurant_id,
      tableId: row.table_id,
      tableLabel: row.table_label,
      items: row.items ?? [],
      subtotal: Number(row.subtotal),
      tax: Number(row.tax),
      status: row.status,
      paid: Boolean(row.paid),
      paymentId: row.payment_id ?? undefined,
      kitchenNotes: row.kitchen_notes ?? undefined,
      createdAt: row.created_at,
    }));

    const waiterCalls = (callRes.data ?? []).map((row) => ({
      id: row.id,
      restaurantId: row.restaurant_id,
      tableId: row.table_id,
      tableLabel: row.table_label,
      reason: row.reason,
      note: row.note ?? undefined,
      status: row.status,
      createdAt: row.created_at,
    }));

    const payments = (payRes.data ?? []).map((row) => ({
      id: row.id,
      restaurantId: row.restaurant_id,
      tableId: row.table_id,
      tableLabel: row.table_label,
      orderIds: row.order_ids ?? [],
      subtotal: Number(row.subtotal),
      tax: Number(row.tax),
      tip: Number(row.tip),
      total: Number(row.total),
      method: row.method,
      utr: row.utr ?? undefined,
      razorpayPaymentId: row.razorpay_payment_id ?? undefined,
      razorpayOrderId: row.razorpay_order_id ?? undefined,
      verificationStatus: row.verification_status ?? 'verified',
      last4: row.last4 ?? undefined,
      paidAt: row.paid_at,
    }));

    return res.status(200).json({
      ok: true,
      configured: true,
      restaurants,
      orders,
      waiterCalls,
      payments,
    });
  }

  if (req.method === 'POST') {
    const { action, payload } = (req.body ?? {}) as {
      action?: string;
      payload?: Record<string, unknown>;
    };

    if (!action || !payload) {
      return res.status(400).json({ ok: false, error: 'Missing action or payload.' });
    }

    try {
      if (action === 'upsert_restaurant') {
        const r = payload as Record<string, unknown>;
        const incomingCfg = (r.paymentConfig ?? {}) as Record<string, unknown>;
        const { data: existing } = await sb
          .from('restaurants')
          .select('owner_password_hash, payment_config')
          .eq('id', r.id)
          .maybeSingle();

        const existingCfg = (existing?.payment_config ?? {}) as Record<string, unknown>;
        const mergedCfg: Record<string, unknown> = {
          ...incomingCfg,
          razorpayKeySecret:
            typeof incomingCfg.razorpayKeySecret === 'string' &&
            incomingCfg.razorpayKeySecret.trim()
              ? incomingCfg.razorpayKeySecret.trim()
              : (existingCfg.razorpayKeySecret as string) || '',
        };
        delete mergedCfg.hasRazorpaySecret;

        const passwordHash =
          typeof r.ownerPassword === 'string' && r.ownerPassword.trim()
            ? hashPassword(r.ownerPassword)
            : (existing?.owner_password_hash as string) || hashPassword('managed');

        const { error } = await sb.from('restaurants').upsert({
          id: r.id,
          slug: r.slug,
          owner_name: r.ownerName,
          owner_email: r.ownerEmail,
          owner_password_hash: passwordHash,
          email_verified: Boolean(r.emailVerified),
          plan: r.plan,
          status: r.status,
          name: r.name,
          cuisine_type: r.cuisineType,
          tagline: r.tagline,
          description: r.description,
          accent_color: r.accentColor,
          currency: r.currency,
          tax_rate: r.taxRate,
          custom_domain: r.customDomain,
          payment_config: mergedCfg,
          tables: r.tables,
          menu: r.menu,
          created_at: r.createdAt,
        });
        if (error) throw error;
      } else if (action === 'insert_order') {
        const o = payload as Record<string, unknown>;
        const { error } = await sb.from('table_orders').insert({
          id: o.id,
          restaurant_id: o.restaurantId,
          table_id: o.tableId,
          table_label: o.tableLabel,
          items: o.items,
          subtotal: o.subtotal,
          tax: o.tax,
          status: o.status,
          paid: Boolean(o.paid),
          kitchen_notes: o.kitchenNotes ?? null,
          created_at: o.createdAt,
        });
        if (error) throw error;
      } else if (action === 'update_order_status') {
        const { error } = await sb
          .from('table_orders')
          .update({ status: payload.status })
          .eq('id', payload.orderId);
        if (error) throw error;
      } else if (action === 'insert_call') {
        const c = payload as Record<string, unknown>;
        const { error } = await sb.from('waiter_calls').insert({
          id: c.id,
          restaurant_id: c.restaurantId,
          table_id: c.tableId,
          table_label: c.tableLabel,
          reason: c.reason,
          note: c.note ?? null,
          status: c.status,
          created_at: c.createdAt,
        });
        if (error) throw error;
      } else if (action === 'update_call_status') {
        const { error } = await sb
          .from('waiter_calls')
          .update({ status: payload.status })
          .eq('id', payload.callId);
        if (error) throw error;
      } else if (action === 'record_payment') {
        const p = payload as Record<string, unknown>;
        const { error } = await sb.from('payments').insert({
          id: p.id,
          restaurant_id: p.restaurantId,
          table_id: p.tableId,
          table_label: p.tableLabel,
          order_ids: p.orderIds,
          subtotal: p.subtotal,
          tax: p.tax,
          tip: p.tip,
          total: p.total,
          method: p.method,
          utr: p.utr ?? null,
          razorpay_payment_id: p.razorpayPaymentId ?? null,
          razorpay_order_id: p.razorpayOrderId ?? null,
          verification_status: p.verificationStatus ?? 'verified',
          last4: p.last4 ?? null,
          paid_at: p.paidAt,
        });
        if (error) throw error;
        const orderIds = (p.orderIds as string[]) ?? [];
        if (orderIds.length > 0 && p.verificationStatus !== 'rejected') {
          await sb
            .from('table_orders')
            .update({ paid: true, payment_id: p.id })
            .in('id', orderIds);
        }
      } else if (action === 'seed_demo') {
        const s = payload as {
          restaurants?: Array<Record<string, unknown>>;
          orders?: Array<Record<string, unknown>>;
          waiterCalls?: Array<Record<string, unknown>>;
          payments?: Array<Record<string, unknown>>;
        };
        for (const r of s.restaurants ?? []) {
          await sb.from('restaurants').upsert({
            id: r.id,
            slug: r.slug,
            owner_name: r.ownerName,
            owner_email: r.ownerEmail,
            owner_password_hash: hashPassword(String(r.ownerPassword || 'demo123')),
            email_verified: Boolean(r.emailVerified),
            plan: r.plan,
            status: r.status,
            name: r.name,
            cuisine_type: r.cuisineType,
            tagline: r.tagline,
            description: r.description,
            accent_color: r.accentColor,
            currency: r.currency,
            tax_rate: r.taxRate,
            custom_domain: r.customDomain,
            payment_config: r.paymentConfig,
            tables: r.tables,
            menu: r.menu,
            created_at: r.createdAt,
          });
        }
        for (const o of s.orders ?? []) {
          await sb.from('table_orders').upsert({
            id: o.id,
            restaurant_id: o.restaurantId,
            table_id: o.tableId,
            table_label: o.tableLabel,
            items: o.items,
            subtotal: o.subtotal,
            tax: o.tax,
            status: o.status,
            paid: Boolean(o.paid),
            payment_id: o.paymentId ?? null,
            kitchen_notes: o.kitchenNotes ?? null,
            created_at: o.createdAt,
          });
        }
        for (const c of s.waiterCalls ?? []) {
          await sb.from('waiter_calls').upsert({
            id: c.id,
            restaurant_id: c.restaurantId,
            table_id: c.tableId,
            table_label: c.tableLabel,
            reason: c.reason,
            note: c.note ?? null,
            status: c.status,
            created_at: c.createdAt,
          });
        }
        for (const p of s.payments ?? []) {
          await sb.from('payments').upsert({
            id: p.id,
            restaurant_id: p.restaurantId,
            table_id: p.tableId,
            table_label: p.tableLabel,
            order_ids: p.orderIds,
            subtotal: p.subtotal,
            tax: p.tax,
            tip: p.tip,
            total: p.total,
            method: p.method,
            utr: p.utr ?? null,
            razorpay_payment_id: p.razorpayPaymentId ?? null,
            razorpay_order_id: p.razorpayOrderId ?? null,
            verification_status: p.verificationStatus ?? 'verified',
            last4: p.last4 ?? null,
            paid_at: p.paidAt,
          });
        }
      } else if (action === 'update_payment_verification') {
        const { error } = await sb
          .from('payments')
          .update({ verification_status: payload.verificationStatus })
          .eq('id', payload.paymentId);
        if (error) throw error;
        if (payload.verificationStatus === 'rejected' && Array.isArray(payload.orderIds)) {
          await sb
            .from('table_orders')
            .update({ paid: false, payment_id: null })
            .in('id', payload.orderIds as string[]);
        }
      }
      return res.status(200).json({ ok: true });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Database write failed.',
      });
    }
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}
