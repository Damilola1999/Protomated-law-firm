// Money is stored as integer cents everywhere. All rounding goes through divRoundHalfUp.

export class ValidationError extends Error {
  override name = 'ValidationError';
}

export class StateError extends Error {
  override name = 'StateError';
}

export type Role = 'Partner' | 'Associate' | 'Paralegal';
export type BillingType = 'hourly' | 'flat';

export const RATES_CENTS: Readonly<Record<Role, number>> = Object.freeze({
  Partner: 40000,
  Associate: 25000,
  Paralegal: 12000,
});

const MAX_DESCRIPTION_LENGTH = 200;

function isRole(value: unknown): value is Role {
  return typeof value === 'string' && Object.hasOwn(RATES_CENTS, value);
}

// Integer division rounded half up (0.5 goes up). Inputs must be non-negative integers.
export function divRoundHalfUp(numerator: number, denominator: number): number {
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

function requireWholeNumber(value: unknown, name: string, min: number): number {
  if (!Number.isInteger(value)) throw new ValidationError(`${name} must be a whole number`);
  if ((value as number) < min) throw new ValidationError(`${name} must be at least ${min}`);
  return value as number;
}

function validateDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError('date must be YYYY-MM-DD');
  }
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new ValidationError(`${value} is not a real calendar date`);
  }
  return value;
}

function validateDescription(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '') throw new ValidationError('description is required');
  if (text.length > MAX_DESCRIPTION_LENGTH) {
    throw new ValidationError(`description must be at most ${MAX_DESCRIPTION_LENGTH} characters`);
  }
  return text;
}

export interface MatterInit {
  id: string;
  name: string;
  billing?: BillingType;
  flatFeeCents?: number | null;
  rateOverridesCents?: Partial<Record<Role, number>>;
}

export class Matter {
  readonly id: string;
  readonly name: string;
  readonly billing: BillingType;
  readonly flatFeeCents: number | null;
  readonly rateOverridesCents: Partial<Record<Role, number>>;

  constructor(init: MatterInit) {
    const { id, name, billing = 'hourly', flatFeeCents = null, rateOverridesCents = {} } = init;
    if (!id || !name) throw new ValidationError('matter needs an id and a name');
    if (billing !== 'hourly' && billing !== 'flat') {
      throw new ValidationError('billing must be "hourly" or "flat"');
    }
    if (billing === 'flat') {
      requireWholeNumber(flatFeeCents, 'flat fee', 1);
    } else if (flatFeeCents !== null) {
      throw new ValidationError('an hourly matter cannot have a flat fee');
    }
    for (const [role, cents] of Object.entries(rateOverridesCents)) {
      if (!isRole(role)) throw new ValidationError(`unknown role: ${role}`);
      requireWholeNumber(cents, `rate for ${role}`, 1);
    }
    this.id = id;
    this.name = name;
    this.billing = billing;
    this.flatFeeCents = flatFeeCents;
    this.rateOverridesCents = { ...rateOverridesCents };
  }

  rateFor(role: unknown): number {
    if (!isRole(role)) throw new ValidationError(`unknown role: ${String(role)}`);
    return this.rateOverridesCents[role] ?? RATES_CENTS[role];
  }
}

export interface TimeEntryInit {
  id: string;
  matter: Matter;
  person: string;
  role: Role;
  date: string;
  minutes: number;
  description: string;
}

export class TimeEntry {
  readonly id: string;
  readonly matter: Matter;
  readonly person: string;
  readonly role: Role;
  readonly date: string;
  minutes: number;
  description: string;
  // Set while the entry is on an active (finalized, not voided) invoice.
  invoice: Invoice | null = null;

  constructor(init: TimeEntryInit) {
    const { id, matter, person, role, date, minutes, description } = init;
    if (!id) throw new ValidationError('entry needs an id');
    if (!(matter instanceof Matter)) throw new ValidationError('entry needs a matter');
    if (!person || !String(person).trim()) throw new ValidationError('person is required');
    matter.rateFor(role); // throws on unknown role
    this.id = id;
    this.matter = matter;
    this.person = String(person).trim();
    this.role = role;
    this.date = validateDate(date);
    this.minutes = requireWholeNumber(minutes, 'minutes', 1);
    this.description = validateDescription(description);
  }

  // Billed in 6-minute tenths, rounded up. 1 minute bills 0.1 hour.
  get billableTenths(): number {
    return Math.floor((this.minutes + 5) / 6);
  }

  update(changes: { minutes?: number; description?: string }): this {
    if (this.invoice) {
      throw new StateError(`entry ${this.id} is on invoice ${this.invoice.number}`);
    }
    if (changes.minutes !== undefined) {
      this.minutes = requireWholeNumber(changes.minutes, 'minutes', 1);
    }
    if (changes.description !== undefined) {
      this.description = validateDescription(changes.description);
    }
    return this;
  }
}

export interface InvoiceLine {
  description: string;
  amountCents: number;
  entryId?: string;
  date?: string;
  person?: string;
  role?: Role;
  tenths?: number;
  rateCents?: number;
}

export interface Invoice {
  number: string;
  matter: Matter;
  issueDate: string;
  lines: InvoiceLine[];
  entries: TimeEntry[];
  subtotalCents: number;
  discountPercent: number;
  discountCents: number;
  totalCents: number;
  status: 'finalized' | 'voided';
}

export interface InvoiceRequest {
  matter: Matter;
  entries: TimeEntry[];
  issueDate: string;
  discountPercent?: number;
}

export class Billing {
  private readonly invoices: Invoice[] = [];
  private readonly lastNumberByYear = new Map<string, number>();

  invoice({ matter, entries, issueDate, discountPercent = 0 }: InvoiceRequest): Invoice {
    if (!(matter instanceof Matter)) throw new ValidationError('invoice needs a matter');
    validateDate(issueDate);
    requireWholeNumber(discountPercent, 'discount', 0);
    if (discountPercent > 100) throw new ValidationError('discount cannot exceed 100%');
    if (!Array.isArray(entries)) throw new ValidationError('entries must be an array');
    if (new Set(entries).size !== entries.length) throw new ValidationError('an entry is listed twice');

    for (const e of entries) {
      if (e.matter !== matter) throw new ValidationError(`entry ${e.id} belongs to another matter`);
      if (e.invoice) throw new StateError(`entry ${e.id} is already on invoice ${e.invoice.number}`);
    }

    if (matter.billing === 'flat') {
      const active = this.invoices.some((i) => i.matter === matter && i.status === 'finalized');
      if (active) throw new StateError(`${matter.name} is flat-fee and already has an active invoice`);
    } else if (entries.length === 0) {
      throw new ValidationError('an hourly invoice needs at least one entry');
    }

    const lines: InvoiceLine[] = matter.billing === 'flat'
      ? [{ description: 'Flat fee', amountCents: matter.flatFeeCents ?? 0 }]
      : entries.map((e) => {
          const rateCents = matter.rateFor(e.role);
          return {
            entryId: e.id,
            date: e.date,
            person: e.person,
            role: e.role,
            description: e.description,
            tenths: e.billableTenths,
            rateCents,
            amountCents: divRoundHalfUp(e.billableTenths * rateCents, 10),
          };
        });

    const subtotalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
    const discountCents = divRoundHalfUp(subtotalCents * discountPercent, 100);

    const invoice: Invoice = {
      number: this.nextNumber(issueDate.slice(0, 4)),
      matter,
      issueDate,
      lines,
      entries: [...entries],
      subtotalCents,
      discountPercent,
      discountCents,
      totalCents: subtotalCents - discountCents,
      status: 'finalized',
    };
    for (const e of entries) e.invoice = invoice;
    this.invoices.push(invoice);
    return invoice;
  }

  void(invoice: Invoice): void {
    if (invoice.status !== 'finalized') throw new StateError('only a finalized invoice can be voided');
    invoice.status = 'voided';
    for (const e of invoice.entries) e.invoice = null;
  }

  billedCents(matter: Matter): number {
    return this.invoices
      .filter((i) => i.matter === matter && i.status === 'finalized')
      .reduce((sum, i) => sum + i.totalCents, 0);
  }

  private nextNumber(year: string): string {
    const n = (this.lastNumberByYear.get(year) ?? 0) + 1;
    this.lastNumberByYear.set(year, n);
    return `INV-${year}-${String(n).padStart(4, '0')}`;
  }
}
