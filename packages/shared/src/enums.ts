export const Role = {
  COUNTER: 'COUNTER',
  MANAGER: 'MANAGER',
  WAITER: 'WAITER',
  KITCHEN: 'KITCHEN',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const WaiterStatus = {
  AVAILABLE: 'AVAILABLE',
  BUSY: 'BUSY',
  ON_BREAK: 'ON_BREAK',
  OFFLINE: 'OFFLINE',
} as const;
export type WaiterStatus = (typeof WaiterStatus)[keyof typeof WaiterStatus];

export const TableState = {
  AVAILABLE: 'AVAILABLE',
  OCCUPIED: 'OCCUPIED',
  RESERVED: 'RESERVED',
} as const;
export type TableState = (typeof TableState)[keyof typeof TableState];

export const SessionStatus = {
  ACTIVE: 'ACTIVE',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  CLOSED: 'CLOSED',
} as const;
export type SessionStatus = (typeof SessionStatus)[keyof typeof SessionStatus];

export const AssignmentType = { MANUAL: 'MANUAL', AUTOMATIC: 'AUTOMATIC' } as const;
export type AssignmentType = (typeof AssignmentType)[keyof typeof AssignmentType];

export const ItemStatus = {
  PENDING_ACCEPTANCE: 'PENDING_ACCEPTANCE',
  ACCEPTED: 'ACCEPTED',
  PREPARING: 'PREPARING',
  READY: 'READY',
  SERVED: 'SERVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
} as const;
export type ItemStatus = (typeof ItemStatus)[keyof typeof ItemStatus];

export const LedState = { RED_SOLID: 'RED_SOLID', RED_BLINK: 'RED_BLINK', GREEN: 'GREEN' } as const;
export type LedState = (typeof LedState)[keyof typeof LedState];
