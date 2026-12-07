export const BOOKING_MODES = ["SHARED_ONLY", "EXCLUSIVE_ONLY", "BOTH"] as const;

export type BookingMode = (typeof BOOKING_MODES)[number];

export const SCHEDULE_AVAILABILITIES = ["OPEN", "FULL", "DISABLED"] as const;

export type ScheduleAvailability = (typeof SCHEDULE_AVAILABILITIES)[number];

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface UpdateCatalogStatusPayload {
  isActive: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicListCategoriesParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface ManageListCategoriesParams extends PublicListCategoriesParams {
  isActive?: boolean;
}

export interface CreateCategoryPayload {
  name: string;
}

export interface UpdateCategoryPayload {
  name: string;
}

export interface Provider {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicListProvidersParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface ManageListProvidersParams extends PublicListProvidersParams {
  isActive?: boolean;
}

export interface CreateProviderPayload {
  name: string;
  address?: string | null;
  phone?: string | null;
}

export interface UpdateProviderPayload {
  name?: string;
  address?: string | null;
  phone?: string | null;
}

export interface ServiceProviderRef {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface ServiceCategoryRef {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface ServiceUnitRef {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ServiceUnit {
  id: string;
  serviceId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateServiceUnitPayload {
  name: string;
}

export interface UpdateServiceUnitPayload {
  name: string;
}

export interface ServiceSummary {
  id: string;
  providerId: string;
  categoryId: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  price: number;
  capacity: number;
  bookingMode: BookingMode;
  isActive: boolean;
  provider: ServiceProviderRef;
  category: ServiceCategoryRef;
  serviceUnits: ServiceUnit[];
  createdAt: string;
  updatedAt: string;
}

export interface ServiceUpcomingSchedule {
  id: string;
  serviceUnitId: string;
  startTime: string;
  endTime: string;
  capacity: number;
  bookedCount: number;
  remainingSeats: number;
  isActive: boolean;
  availability: ScheduleAvailability;
}

export interface ServiceDetail extends ServiceSummary {
  upcomingSchedules: ServiceUpcomingSchedule[];
}

export interface ServiceAvailabilityParams {
  from: string;
  to: string;
}

export interface ServiceAvailabilityResponse {
  serviceId: string;
  serviceUnits: ServiceUnitRef[];
  slots: ServiceUpcomingSchedule[];
}

export interface PublicListServicesParams {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  categorySlug?: string;
  providerId?: string;
  bookingMode?: BookingMode;
  minPrice?: number;
  maxPrice?: number;
}

export interface ManageListServicesParams extends PublicListServicesParams {
  isActive?: boolean;
}

export interface CreateServicePayload {
  providerId: string;
  categoryId: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  capacity: number;
  bookingMode: BookingMode;
}

/** Mutable service attributes (`providerId` is immutable and omitted on updates). */
export interface UpdateServicePayload {
  categoryId?: string;
  name?: string;
  description?: string | null;
  durationMinutes?: number;
  price?: number;
  capacity?: number;
  bookingMode?: BookingMode;
}

export interface ScheduleProviderRef {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ScheduleCategoryRef {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface ScheduleServiceRef {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
  bookingMode: BookingMode;
  isActive: boolean;
  provider: ScheduleProviderRef;
  category: ScheduleCategoryRef;
}

export interface ScheduleSummary {
  id: string;
  serviceUnitId: string;
  serviceId: string;
  startTime: string;
  endTime: string;
  capacity: number;
  bookedCount: number;
  remainingSeats: number;
  isActive: boolean;
  availability: ScheduleAvailability;
  serviceUnit: ServiceUnitRef;
  service: ScheduleServiceRef;
  createdAt: string;
  updatedAt: string;
}

export interface PublicListSchedulesParams {
  page?: number;
  limit?: number;
  serviceId?: string;
  serviceUnitId?: string;
  providerId?: string;
  from?: string;
  to?: string;
}

export interface ManageListSchedulesParams extends PublicListSchedulesParams {
  isActive?: boolean;
}

export interface CreateSchedulePayload {
  serviceUnitId: string;
  startTime: string;
  endTime?: string;
  capacity?: number;
}

/** Mutable schedule attributes (`serviceId` and `serviceUnitId` are immutable and omitted on updates). */
export interface UpdateSchedulePayload {
  startTime?: string;
  endTime?: string;
  capacity?: number;
}
