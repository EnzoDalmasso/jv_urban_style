export type Service = {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  sort_order: number;
  is_active?: boolean;
  // Lo que cobra cada barbero activo por este servicio.
  staff_prices?: Array<{ staff_id: string; staff_name: string; price: number }>;
};

export type AvailabilitySlot = {
  time: string;
  startsAt: string;
  endsAt: string;
  staffId: string;
  staffName: string;
  isAvailable: boolean;
  reason?: string;
};

export type AvailabilityResponse = {
  date: string;
  timezone: string;
  serviceDurationMinutes: number;
  slots: AvailabilitySlot[];
};

export type Staff = {
  id: string;
  full_name: string;
  role?: string;
  phone?: string;
  requires_deposit?: boolean;
  timezone: string;
  is_active?: boolean;
};

export type ShopSettings = {
  cancellation_notice_minutes: number;
  deposit_percentage: number;
  require_deposit_for_late_cancellation: boolean;
  transfer_holder: string;
  transfer_alias: string;
  transfer_cbu: string;
  whatsapp_phone: string;
};

export type BusinessHours = {
  id: number;
  staff_id: string | null;
  day_of_week: number;
  opens_at: string;
  closes_at: string;
  is_closed: boolean;
};

export type SpecialHours = {
  id: string;
  staff_id: string | null;
  date: string;
  opens_at: string;
  closes_at: string;
  is_closed: boolean;
  reason: string | null;
};

export type PublicSchedule = {
  timezone: string;
  businessHours: BusinessHours[];
  specialHours: SpecialHours[];
  staff: Array<{
    id: string;
    full_name: string;
  }>;
};

export type FixedAppointment = {
  id: string;
  staff_id: string;
  day_of_week: number;
  starts_at: string;
  duration_minutes: number;
  client_name: string;
  note: string | null;
  is_active: boolean;
};

export type AdminAppointment = {
  id: string;
  publicCode: string;
  startsAt: string;
  endsAt: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';
  notes: string | null;
  totalDurationMinutes: number;
  totalPrice: number;
  depositRequired: boolean;
  depositAmount: number;
  depositStatus: string;
  clientName: string;
  clientFirstName?: string;
  clientLastName?: string;
  clientPhone: string;
  staffId: string;
  staffName: string;
  services: Array<{
    name: string;
    durationMinutes: number;
    price: number;
  }>;
  // Sello que suma este corte en la tarjeta de fidelidad (solo turnos sin atender).
  loyalty?: LoyaltyStampInfo | null;
};

export type LoyaltyStampInfo = {
  stamp: number;
  stamps: number;
  reward: string | null;
};

export type AdminSummary = {
  settings: ShopSettings;
  services: Service[];
  staff: Staff[];
  businessHours: BusinessHours[];
  specialHours: SpecialHours[];
  fixedAppointments: FixedAppointment[];
  appointments: AdminAppointment[];
  upcomingAppointments: AdminAppointment[];
};

export type CreateAppointmentResponse = {
  appointment: {
    publicCode: string;
    startsAt: string;
    endsAt: string;
    staffName: string;
    totalPrice: number;
    depositRequired: boolean;
    depositAmount: number;
    depositStatus: string;
    cancellationCutoffAt: string | null;
    businessWhatsappPhone?: string;
    staffWhatsappPhone?: string;
    loyalty?: LoyaltyStampInfo | null;
    transfer: {
      holder: string;
      alias: string;
      cbu: string;
    };
  };
};

export type GalleryMediaType = 'photo' | 'video';

export type GalleryEntry = {
  id: string;
  mediaType: GalleryMediaType;
  url: string;
  posterUrl: string | null;
  alt: string;
  sortOrder: number;
  isActive: boolean;
  staffIds?: string[];
  staffNames?: string[];
};

export type LoyaltyReward = {
  stamp: number;
  label: string;
};

export type LoyaltyConfig = {
  enabled: boolean;
  stamps: number;
  rewards: LoyaltyReward[];
};

export type LoyaltyCard = LoyaltyConfig & {
  visits: number;
  stamped: number;
};

export type LoyaltyClient = {
  firstName: string;
  lastName: string;
  visits: number;
  stamped: number;
  lastVisit: string | null;
};
