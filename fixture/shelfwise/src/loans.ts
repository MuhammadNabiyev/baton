import type { Loan } from "./generated/schema";
import { ConflictError, NotFoundError } from "./lib/errors";
import { newId } from "./lib/id";
import { addDays, now } from "./lib/time";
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
