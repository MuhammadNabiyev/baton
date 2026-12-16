import type { Task } from "./tasks.js";

export interface ReviewComment {
  check: string;
  comment: string;
}

/** The simulated reviewer: one comment for every failed check that has a comment in review.json. */
export function reviewComments(task: Task, failedChecks: string[]): ReviewComment[] {
  return failedChecks.filter((check) => task.review[check] !== undefined).map((check) => ({ check, comment: task.review[check] as string }));
}

/** What gets stored in Meko: self-contained, and anchored to the ticket so a later search for the same work finds it. */
export function reviewMemoryText(task: Task, comment: ReviewComment): string {
  return `[review] Code review of "${task.title}" (${task.id}): ${comment.comment}`;
}
