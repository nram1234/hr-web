import type { Criterion } from '@/features/evaluations/api'

/** Auto criteria of the projects/discipline groups are scored by the server, not by the evaluator. */
export const isAutoCriterion = (c: Pick<Criterion, 'kind' | 'criteria_group'>) =>
  c.kind === 'auto' && (c.criteria_group === 'projects' || c.criteria_group === 'discipline')

/** Ids of active manual criteria without a 1..5 score (submit_evaluation rejects these). */
export function missingScores(criteria: Criterion[], scores: Record<string, number>): string[] {
  return criteria
    .filter((c) => c.active && !isAutoCriterion(c))
    .filter((c) => !(Number.isInteger(scores[c.id]) && scores[c.id]! >= 1 && scores[c.id]! <= 5))
    .map((c) => c.id)
}
