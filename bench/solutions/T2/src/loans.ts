import type { Loan } from "./generated/schema";
import { ConflictError, NotFoundError } from "./lib/errors";
import { newId } from "./lib/id";
import { addDays, daysBetween, formatDay, now } from "./lib/time";
import { loadCatalog } from "./store";

export function listLoans(): Loan[] {
  return [...loadCatalog().loans];
}

export function activeLoans(): Loan[] {
  return loadCatalog().loans.filter((loan) => loan.returnedAt === undefined);
}

export function checkout(bookId: string, days = 14): Loan {
  const catalog = loadCatalog();
  if (!catalog.books.some((book) => book.id === bookId)) {
    throw new NotFoundError("Book", bookId);
  }
  if (activeLoans().some((loan) => loan.bookId === bookId)) {
    throw new ConflictError(`Book is already on loan: ${bookId}`);
  }
  const outAt = now();
  const loan: Loan = {
    id: newId("lon"),
    bookId,
    outAt: outAt.toISOString(),
    dueAt: addDays(outAt, days).toISOString(),
  };
  catalog.loans.push(loan);
  return loan;
}

export function returnLoan(loanId: string): Loan {
  const loan = loadCatalog().loans.find((candidate) => candidate.id === loanId);
  if (!loan) throw new NotFoundError("Loan", loanId);
  if (loan.returnedAt !== undefined) {
    throw new ConflictError(`Loan already returned: ${loanId}`);
  }
  loan.returnedAt = now().toISOString();
  return loan;
}

export interface OverdueLoan {
  id: string;
  bookId: string;
  dueDay: string;
  daysOverdue: number;
}

export function overdueLoans(at: Date): OverdueLoan[] {
  const day = formatDay(at);
  const titles = new Map(loadCatalog().books.map((book) => [book.id, book.title]));
  return activeLoans()
    .map((loan) => ({ id: loan.id, bookId: loan.bookId, dueDay: formatDay(loan.dueAt) }))
    .filter((loan) => loan.dueDay < day)
    .map((loan) => ({ ...loan, daysOverdue: daysBetween(loan.dueDay, day) }))
    .sort(
      (a, b) =>
        a.dueDay.localeCompare(b.dueDay) || (titles.get(a.bookId) ?? "").localeCompare(titles.get(b.bookId) ?? ""),
    );
}
