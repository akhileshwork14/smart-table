export const c = {
  bg: '#f4f5f7', card: '#ffffff', ink: '#16181d', muted: '#6b7280', line: '#e5e7eb',
  brand: '#e4572e', brandInk: '#ffffff', ok: '#16a34a', warn: '#d97706', bad: '#dc2626', info: '#2563eb',
};
export const statusColor: Record<string, string> = {
  PENDING_ACCEPTANCE: c.warn, ACCEPTED: c.info, PREPARING: c.info, READY: c.ok,
  SERVED: c.muted, REJECTED: c.bad, CANCELLED: c.muted,
};
export const ledColor: Record<string, string> = { RED_SOLID: '#dc2626', RED_BLINK: '#f97316', GREEN: '#16a34a' };
