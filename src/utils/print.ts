const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

/** Only a plain hex colour may reach a style attribute. */
export function safeColor(value: string, fallback = '#1B2429'): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

/**
 * Prints a small page from a hidden frame. Popup blockers never see it and it
 * needs no inline script, so the site's security policy can stay strict.
 */
export function printDocument(title: string, css: string, bodyHtml: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}</style></head><body>${bodyHtml}</body></html>`
  );
  doc.close();
  const images = Array.from(doc.images);
  void Promise.all(images.map((image) => image.decode().catch(() => undefined))).then(() => {
    win.focus();
    win.print();
    window.setTimeout(() => frame.remove(), 60_000);
  });
}
