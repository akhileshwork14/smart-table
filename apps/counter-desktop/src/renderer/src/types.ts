export type OrderStatus =
  | 'PENDING_ACCEPTANCE' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED' | 'REJECTED' | 'CANCELLED';

export interface OrderItem {
  id: string; name: string; quantity: number; priceMinor: number; status: OrderStatus; specialInstructions: string | null;
}
export interface Order {
  id: string; orderNo: number | string; status: OrderStatus; priority: number; createdAt: string;
  acceptedAt: string | null; rejectReason: string | null;
  tableId: string; tableCode: string; tableLabel: string; sessionId: string;
  totalMinor: number; items: OrderItem[];
}
export interface TableRow {
  id: string; code: string; label: string; capacity: number;
  state: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED'; led: 'RED_SOLID' | 'RED_BLINK' | 'GREEN'; isActive: boolean;
  sessionId?: string | null; waiterId?: string | null; assignmentType?: 'MANUAL' | 'AUTOMATIC' | null;
}
export interface WaiterLoad {
  waiterId: string; fullName: string; availability: 'AVAILABLE' | 'BUSY' | 'ON_BREAK' | 'OFFLINE';
  activeTables: number; tables: { tableId: string; code: string; sessionId: string }[];
}
export interface Unassigned { sessionId: string; tableId: string; code: string; label: string; openedAt: string }
export interface HistoryRow {
  id: number; createdAt: string; assignmentType: 'MANUAL' | 'AUTOMATIC'; reason: string | null;
  tableCode: string; sessionId: string; fromWaiter: string | null; toWaiter: string | null; assignedBy: string | null;
}
export interface MenuItem {
  id: string; name: string; description: string | null; priceMinor: number; prepTargetMinutes: number; isActive: boolean;
}
export interface MenuCategory { id: string; name: string; sortOrder: number; isActive: boolean; items: MenuItem[] }
export interface StaffUser {
  id: string; role: 'MANAGER' | 'WAITER' | 'KITCHEN'; username: string; fullName: string; isActive: boolean;
  createdAt: string; availability: string | null;
}
export interface KitchenItem {
  itemId: string; orderId: string; orderNo: number | string; priority: number; tableCode: string; tableLabel: string;
  name: string; quantity: number; specialInstructions: string | null; status: OrderStatus;
  sentToKitchenAt: string; prepTargetMinutes: number; elapsedSeconds: number; isDelayed: boolean;
}
export interface Settings { waiterCanAcceptOrders: boolean; defaultPrepTargetMinutes: number }
export interface SessionUser { id: string; role: string; fullName: string; restaurantId: string }
