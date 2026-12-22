/**
 * Placeholder data for the screens whose backend does not exist yet.
 *
 * This is a **fixture**, not an API client and not a cache. Nothing here is
 * fetched, nothing here is saved, and every screen that reads it wears a
 * visible preview badge. It lives under `src/mock/` so that the day the sales
 * endpoints land, `grep -r "@/mock"` is the complete list of what has to
 * change.
 *
 * The figures are plausible for a pizzeria on a Saturday rather than round:
 * round numbers in a mock-up hide layout problems that real data finds -- a
 * four-digit total, a long product name, a table with eighteen rows.
 *
 * Money is a decimal string here for the same reason it is everywhere else:
 * these rows are shaped like the ones the API will send, so the screens that
 * read them will not need rewriting when it does (`lib/money.ts`).
 */

export type MenuCategory = "pizza" | "pasta" | "starter" | "drink" | "dessert";

export interface MenuItem {
  id: number;
  name: string;
  category: MenuCategory;
  /** Decimal string, as the API will send it. */
  price: string;
  /** Two initials or a short glyph: there are no product photographs yet. */
  tag: string;
  available: boolean;
}

export const MENU: readonly MenuItem[] = [
  { id: 1, name: "Margherita", category: "pizza", price: "149.00", tag: "MG", available: true },
  { id: 2, name: "Diavola", category: "pizza", price: "189.00", tag: "DV", available: true },
  {
    id: 3,
    name: "Quattro Formaggi",
    category: "pizza",
    price: "209.00",
    tag: "4F",
    available: true,
  },
  {
    id: 4,
    name: "Prosciutto e Rucola",
    category: "pizza",
    price: "219.00",
    tag: "PR",
    available: true,
  },
  { id: 5, name: "Napolitana", category: "pizza", price: "179.00", tag: "NP", available: true },
  { id: 6, name: "Vegetariana", category: "pizza", price: "169.00", tag: "VG", available: false },
  {
    id: 7,
    name: "Lasagna de la casa",
    category: "pasta",
    price: "165.00",
    tag: "LS",
    available: true,
  },
  {
    id: 8,
    name: "Spaghetti bolognesa",
    category: "pasta",
    price: "145.00",
    tag: "SB",
    available: true,
  },
  {
    id: 9,
    name: "Fettuccine Alfredo",
    category: "pasta",
    price: "155.00",
    tag: "FA",
    available: true,
  },
  { id: 10, name: "Pan de ajo", category: "starter", price: "65.00", tag: "PA", available: true },
  {
    id: 11,
    name: "Ensalada Caprese",
    category: "starter",
    price: "95.00",
    tag: "CP",
    available: true,
  },
  { id: 12, name: "Alitas BBQ", category: "starter", price: "125.00", tag: "AL", available: true },
  {
    id: 13,
    name: "Refresco 600 ml",
    category: "drink",
    price: "35.00",
    tag: "RF",
    available: true,
  },
  { id: 14, name: "Agua mineral", category: "drink", price: "30.00", tag: "AM", available: true },
  {
    id: 15,
    name: "Cerveza artesanal",
    category: "drink",
    price: "75.00",
    tag: "CV",
    available: true,
  },
  {
    id: 16,
    name: "Limonada de la casa",
    category: "drink",
    price: "45.00",
    tag: "LM",
    available: true,
  },
  { id: 17, name: "Tiramisú", category: "dessert", price: "85.00", tag: "TR", available: true },
  { id: 18, name: "Panna cotta", category: "dessert", price: "79.00", tag: "PC", available: true },
];

export type OrderChannel = "dine_in" | "takeaway" | "delivery";
export type OrderStatus = "open" | "preparing" | "ready" | "served" | "paid" | "void";

export interface Order {
  id: string;
  /** Table number, or null for takeaway and delivery. */
  table: number | null;
  channel: OrderChannel;
  status: OrderStatus;
  items: number;
  total: string;
  /** Minutes since the ticket was opened. */
  age: number;
  server: string;
}

export const ORDERS: readonly Order[] = [
  {
    id: "A-1042",
    table: 7,
    channel: "dine_in",
    status: "preparing",
    items: 4,
    total: "612.00",
    age: 8,
    server: "Ana",
  },
  {
    id: "A-1041",
    table: 3,
    channel: "dine_in",
    status: "ready",
    items: 2,
    total: "284.00",
    age: 14,
    server: "Ana",
  },
  {
    id: "A-1040",
    table: null,
    channel: "delivery",
    status: "preparing",
    items: 3,
    total: "398.00",
    age: 21,
    server: "Luis",
  },
  {
    id: "A-1039",
    table: 12,
    channel: "dine_in",
    status: "served",
    items: 6,
    total: "1148.00",
    age: 34,
    server: "Marta",
  },
  {
    id: "A-1038",
    table: null,
    channel: "takeaway",
    status: "paid",
    items: 2,
    total: "214.00",
    age: 41,
    server: "Luis",
  },
  {
    id: "A-1037",
    table: 5,
    channel: "dine_in",
    status: "paid",
    items: 5,
    total: "879.00",
    age: 52,
    server: "Marta",
  },
  {
    id: "A-1036",
    table: null,
    channel: "delivery",
    status: "paid",
    items: 4,
    total: "536.00",
    age: 58,
    server: "Luis",
  },
  {
    id: "A-1035",
    table: 9,
    channel: "dine_in",
    status: "void",
    items: 1,
    total: "149.00",
    age: 63,
    server: "Ana",
  },
  {
    id: "A-1034",
    table: 2,
    channel: "dine_in",
    status: "paid",
    items: 3,
    total: "423.00",
    age: 71,
    server: "Marta",
  },
  {
    id: "A-1033",
    table: null,
    channel: "takeaway",
    status: "paid",
    items: 1,
    total: "189.00",
    age: 80,
    server: "Luis",
  },
];

export interface KitchenTicket {
  id: string;
  table: number | null;
  channel: OrderChannel;
  /** Minutes on the rail. Over 15 is late for a pizzeria. */
  age: number;
  lines: readonly { quantity: number; name: string; note?: string }[];
  stage: "queued" | "firing" | "ready";
}

export const KITCHEN: readonly KitchenTicket[] = [
  {
    id: "A-1042",
    table: 7,
    channel: "dine_in",
    age: 3,
    stage: "queued",
    lines: [
      { quantity: 2, name: "Margherita" },
      { quantity: 1, name: "Diavola", note: "sin picante" },
      { quantity: 1, name: "Pan de ajo" },
    ],
  },
  {
    id: "A-1043",
    table: 11,
    channel: "dine_in",
    age: 6,
    stage: "queued",
    lines: [
      { quantity: 1, name: "Quattro Formaggi" },
      { quantity: 2, name: "Limonada de la casa" },
    ],
  },
  {
    id: "A-1040",
    table: null,
    channel: "delivery",
    age: 12,
    stage: "firing",
    lines: [
      { quantity: 1, name: "Prosciutto e Rucola" },
      { quantity: 1, name: "Lasagna de la casa", note: "extra queso" },
    ],
  },
  {
    id: "A-1044",
    table: 4,
    channel: "dine_in",
    age: 18,
    stage: "firing",
    lines: [{ quantity: 3, name: "Napolitana" }],
  },
  {
    id: "A-1041",
    table: 3,
    channel: "dine_in",
    age: 14,
    stage: "ready",
    lines: [
      { quantity: 1, name: "Spaghetti bolognesa" },
      { quantity: 1, name: "Ensalada Caprese" },
    ],
  },
];

export type TableState = "free" | "seated" | "ordered" | "bill" | "dirty";

export interface ShopTable {
  number: number;
  seats: number;
  state: TableState;
  /** Minutes the party has been seated. */
  occupiedFor?: number;
  total?: string;
}

export const TABLES: readonly ShopTable[] = [
  { number: 1, seats: 2, state: "free" },
  { number: 2, seats: 2, state: "dirty" },
  { number: 3, seats: 4, state: "bill", occupiedFor: 52, total: "284.00" },
  { number: 4, seats: 4, state: "ordered", occupiedFor: 23, total: "537.00" },
  { number: 5, seats: 4, state: "free" },
  { number: 6, seats: 6, state: "seated", occupiedFor: 4 },
  { number: 7, seats: 6, state: "ordered", occupiedFor: 18, total: "612.00" },
  { number: 8, seats: 2, state: "free" },
  { number: 9, seats: 2, state: "dirty" },
  { number: 10, seats: 4, state: "ordered", occupiedFor: 31, total: "445.00" },
  { number: 11, seats: 4, state: "seated", occupiedFor: 7 },
  { number: 12, seats: 8, state: "bill", occupiedFor: 74, total: "1148.00" },
];

export interface Customer {
  id: number;
  name: string;
  phone: string;
  visits: number;
  spent: string;
  lastVisit: string;
  tier: "regular" | "frequent" | "vip";
}

export const CUSTOMERS: readonly Customer[] = [
  {
    id: 1,
    name: "Rocío Hernández",
    phone: "55 1234 5678",
    visits: 42,
    spent: "18420.00",
    lastVisit: "2026-12-20",
    tier: "vip",
  },
  {
    id: 2,
    name: "Jorge Medina",
    phone: "55 2345 6789",
    visits: 28,
    spent: "11260.00",
    lastVisit: "2026-12-19",
    tier: "frequent",
  },
  {
    id: 3,
    name: "Familia Castillo",
    phone: "55 3456 7890",
    visits: 23,
    spent: "15780.00",
    lastVisit: "2026-12-21",
    tier: "vip",
  },
  {
    id: 4,
    name: "Paola Jiménez",
    phone: "55 4567 8901",
    visits: 14,
    spent: "4890.00",
    lastVisit: "2026-12-14",
    tier: "frequent",
  },
  {
    id: 5,
    name: "Andrés Lira",
    phone: "55 5678 9012",
    visits: 9,
    spent: "3120.00",
    lastVisit: "2026-12-12",
    tier: "regular",
  },
  {
    id: 6,
    name: "Oficina Polanco 4º",
    phone: "55 6789 0123",
    visits: 7,
    spent: "8940.00",
    lastVisit: "2026-12-18",
    tier: "frequent",
  },
  {
    id: 7,
    name: "Daniela Ruiz",
    phone: "55 7890 1234",
    visits: 4,
    spent: "1360.00",
    lastVisit: "2026-11-30",
    tier: "regular",
  },
  {
    id: 8,
    name: "Héctor Sandoval",
    phone: "55 8901 2345",
    visits: 2,
    spent: "640.00",
    lastVisit: "2026-11-22",
    tier: "regular",
  },
];

/** Takings per hour of service, 12:00 to 23:00. */
export const SALES_BY_HOUR: readonly { hour: string; amount: string }[] = [
  { hour: "12", amount: "1840.00" },
  { hour: "13", amount: "3420.00" },
  { hour: "14", amount: "4180.00" },
  { hour: "15", amount: "2260.00" },
  { hour: "16", amount: "1180.00" },
  { hour: "17", amount: "1540.00" },
  { hour: "18", amount: "2980.00" },
  { hour: "19", amount: "5240.00" },
  { hour: "20", amount: "6820.00" },
  { hour: "21", amount: "5960.00" },
  { hour: "22", amount: "3480.00" },
  { hour: "23", amount: "1240.00" },
];

/** How the day was paid for. */
export const PAYMENT_MIX: readonly {
  method: "card" | "cash" | "transfer" | "app";
  amount: string;
}[] = [
  { method: "card", amount: "22140.00" },
  { method: "cash", amount: "9860.00" },
  { method: "app", amount: "6420.00" },
  { method: "transfer", amount: "1720.00" },
];

export const TOP_ITEMS: readonly { name: string; sold: number; revenue: string }[] = [
  { name: "Margherita", sold: 64, revenue: "9536.00" },
  { name: "Diavola", sold: 41, revenue: "7749.00" },
  { name: "Lasagna de la casa", sold: 33, revenue: "5445.00" },
  { name: "Quattro Formaggi", sold: 27, revenue: "5643.00" },
  { name: "Pan de ajo", sold: 58, revenue: "3770.00" },
];

/** Takings for the last seven days, oldest first. */
export const SALES_BY_DAY: readonly { day: string; amount: string }[] = [
  { day: "2026-12-15", amount: "24180.00" },
  { day: "2026-12-16", amount: "21640.00" },
  { day: "2026-12-17", amount: "26720.00" },
  { day: "2026-12-18", amount: "33480.00" },
  { day: "2026-12-19", amount: "41260.00" },
  { day: "2026-12-20", amount: "46820.00" },
  { day: "2026-12-21", amount: "38140.00" },
];

/** The IVA rate the till applies. */
export const TAX_PERCENT = 16;
