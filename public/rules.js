// The rules. A model only suggests a floor; these rules decide whether the elevator actually moves.

/** How far ahead the best floor must be of the runner-up, as a share of 1. */
export const MARGIN = 0.1;

/**
 * Turns a model's answer into a move, or a reason to stay.
 *
 * @param answer - { label, confidence, probabilities } from either model.
 * @param floors - The floors of the building.
 * @param threshold - How sure the model has to be, from 0 to 1.
 * @returns { floor } to move, or { reason } to stay. `unsure` is true when the model itself was not confident.
 */
export function plan( answer, floors, threshold ) {
	const floor = floors.find( ( candidate ) => candidate.id === answer.label );

	if ( !floor ) {
		return { reason: 'The model picked a floor this building does not have.' };
	}

	if ( answer.confidence < threshold ) {
		return { unsure: true, reason: `Not sure enough (${percent( answer.confidence )}, needs ${percent( threshold )}).` };
	}

	// Two floors that score almost the same mean the phrase is ambiguous, even above the threshold.
	const [ best, second = 0 ] = Object.values( answer.probabilities ?? {} ).sort( ( a, b ) => b - a );

	if ( best - second < MARGIN ) {
		return { unsure: true, reason: 'Two floors fit almost equally. Say a bit more.' };
	}

	if ( floor.closed ) {
		return { reason: `${floor.name} is closed.` };
	}

	return { floor };
}

export const percent = ( value ) => `${Math.round( value * 100 )}%`;
