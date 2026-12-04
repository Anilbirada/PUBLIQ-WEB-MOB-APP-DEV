export type CanonicalTableStatus =
  | "AVAILABLE"
  | "OCCUPIED"
  | "PAYMENT_PENDING"
  | "PAYMENT_COMPLETED"
  | "RELEASED"
  | "RESERVED"
  | "UNAVAILABLE";

export interface TableStatusStyle {
  key: CanonicalTableStatus;
  label: string;
  meaning: string;
  cardClass: string;
  badgeClass: string;
  dotClass: string;
}

export const TABLE_STATUS_CONFIG: Record<CanonicalTableStatus, TableStatusStyle> = {
  AVAILABLE: {
    key: "AVAILABLE",
    label: "Available",
    meaning: "Table is free and ready for customers",
    cardClass: "bg-emerald-50 border-emerald-500 text-emerald-950 hover:bg-emerald-100/80",
    badgeClass: "bg-emerald-600 text-white",
    dotClass: "bg-emerald-500",
  },
  OCCUPIED: {
    key: "OCCUPIED",
    label: "Occupied",
    meaning: "Customer is currently using the table",
    cardClass: "bg-blue-50 border-blue-500 text-blue-950 hover:bg-blue-100/80",
    badgeClass: "bg-blue-600 text-white",
    dotClass: "bg-blue-500",
  },
  PAYMENT_PENDING: {
    key: "PAYMENT_PENDING",
    label: "Payment Pending",
    meaning: "Customer has completed dining but payment is pending",
    cardClass: "bg-orange-50 border-orange-500 text-orange-950 hover:bg-orange-100/80",
    badgeClass: "bg-orange-600 text-white",
    dotClass: "bg-orange-500",
  },
  PAYMENT_COMPLETED: {
    key: "PAYMENT_COMPLETED",
    label: "Payment Completed",
    meaning: "Payment completed, awaiting table clearance",
    cardClass: "bg-purple-50 border-purple-500 text-purple-950 hover:bg-purple-100/80",
    badgeClass: "bg-purple-600 text-white",
    dotClass: "bg-purple-500",
  },
  RELEASED: {
    key: "RELEASED",
    label: "Released / Cleaned",
    meaning: "Table is released and ready for the next customer",
    cardClass: "bg-slate-100 border-slate-400 text-slate-900 hover:bg-slate-200/80",
    badgeClass: "bg-slate-500 text-white",
    dotClass: "bg-slate-400",
  },
  RESERVED: {
    key: "RESERVED",
    label: "Reserved",
    meaning: "Table is reserved",
    cardClass: "bg-yellow-50 border-yellow-500 text-yellow-950 hover:bg-yellow-100/80",
    badgeClass: "bg-yellow-500 text-slate-950",
    dotClass: "bg-yellow-400",
  },
  UNAVAILABLE: {
    key: "UNAVAILABLE",
    label: "Unavailable",
    meaning: "Table cannot currently be used",
    cardClass: "bg-red-50 border-red-500 text-red-950 hover:bg-red-100/80",
    badgeClass: "bg-red-600 text-white",
    dotClass: "bg-red-500",
  },
};

export function normalizeTableStatus(rawStatus?: string): CanonicalTableStatus {
  const s = (rawStatus || "AVAILABLE").toUpperCase().trim();
  if (s === "AVAILABLE") return "AVAILABLE";
  if (s === "PAYMENT_PENDING" || s === "BILLING") return "PAYMENT_PENDING";
  if (s === "PAYMENT_COMPLETED") return "PAYMENT_COMPLETED";
  if (s === "RELEASED" || s === "CLEANING" || s === "CLEANED") return "RELEASED";
  if (s === "RESERVED") return "RESERVED";
  if (s === "UNAVAILABLE") return "UNAVAILABLE";
  // Any active dining / prep sub-stage maps to OCCUPIED (Blue)
  return "OCCUPIED";
}

export function getTableStatusStyle(rawStatus?: string): TableStatusStyle {
  return TABLE_STATUS_CONFIG[normalizeTableStatus(rawStatus)];
}
