export const SERVICE_TYPES = [
  { id: "PAYMENT_TRANSFER", label: "Money Transfer" },
  { id: "PAYMENT_WITHDRAWAL", label: "Withdrawal" },
  { id: "CREDIT_CARD_CASH", label: "Credit Card Cash" },
  { id: "AEPS_WITHDRAWAL", label: "AEPS Withdrawal" },
  { id: "MONEY_RECEIVED", label: "Money Received" },
] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number]["id"];

export function isServiceType(value: string): value is ServiceType {
  return SERVICE_TYPES.some((item) => item.id === value);
}

export function serviceLabel(value: string): string {
  return SERVICE_TYPES.find((item) => item.id === value)?.label ?? value;
}

export const INCOME_CATEGORIES = ["Miscellaneous", "Service income", "Other"] as const;

export const STAFF_PRESETS: { id: string; label: string; modules: string[] }[] = [
  { id: "manager", label: "Manager", modules: ["desk", "customers", "transactions", "dues", "reports", "expenses", "accounts", "cards", "commission"] },
  { id: "operator", label: "Operator", modules: ["desk", "transactions", "customers"] },
  { id: "cashier", label: "Cashier", modules: ["desk", "accounts", "expenses"] },
  { id: "collector", label: "Collector", modules: ["desk", "dues", "customers"] },
];
