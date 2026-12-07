import type { BookingMode } from "../catalog/catalogTypes";

export const BOOKING_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "REJECTED",
  "CANCELLED",
  "COMPLETED",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface CreateBookingRequest {
  scheduleId: string;
  quantity: number;
  isExclusive?: boolean;
}

export interface CreateBatchBookingRequest {
  items: CreateBookingRequest[];
}

export interface BookingServiceUnitRef {
  id: string;
  name: string;
  isActive: boolean;
}

export interface BookingCustomerRef {
  id: string;
  email: string;
  fullName: string;
}

export interface BookingProviderRef {
  id: string;
  name: string;
  isActive: boolean;
}

export interface BookingCategoryRef {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface BookingServiceRef {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
  bookingMode: BookingMode;
  isActive: boolean;
  provider: BookingProviderRef;
  category: BookingCategoryRef;
}

export interface BookingScheduleRef {
  id: string;
  serviceUnitId: string;
  serviceId: string;
  startTime: string;
  endTime: string;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
  serviceUnit: BookingServiceUnitRef;
  service: BookingServiceRef;
}

export interface BatchBookingResponse {
  bookings: BookingSummary[];
  totalAmount: number;
}

export interface BookingSummary {
  id: string;
  customerId: string;
  scheduleId: string;
  processedById: string | null;
  cancelledById: string | null;
  quantity: number;
  isExclusive: boolean;
  reservedSeats: number;
  status: BookingStatus;
  unitPrice: number;
  totalPrice: number;
  cancellationFee: number;
  bookedAt: string;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer: BookingCustomerRef;
  schedule: BookingScheduleRef;
}

export interface ListMyBookingsQuery {
  status?: BookingStatus;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface ManageListBookingsQuery extends ListMyBookingsQuery {
  customerId?: string;
  serviceId?: string;
  serviceUnitId?: string;
  providerId?: string;
  scheduleId?: string;
}

export interface BookingsReportQuery {
  from?: string;
  to?: string;
}

export interface StatusBreakdownItem {
  status: BookingStatus;
  count: number;
  grossAmount: number;
  cancellationFees: number;
  realizedRevenue: number;
}

export interface MonthlyBookingsReportItem {
  month: string;
  totalBookings: number;
  pendingCount: number;
  confirmedCount: number;
  rejectedCount: number;
  cancelledCount: number;
  completedCount: number;
  grossAmount: number;
  cancellationFees: number;
  realizedRevenue: number;
}

export interface BookingsReportResponse {
  totalBookings: number;
  grossAmount: number;
  cancellationFees: number;
  realizedRevenue: number;
  byStatus: StatusBreakdownItem[];
  byMonth: MonthlyBookingsReportItem[];
}
