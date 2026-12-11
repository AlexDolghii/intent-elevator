// The on-device model: Chrome's Decisions API. Runs on this computer, free, and nothing typed leaves it.
import { floorText } from './floors.js';

const QUESTION = 'A person steps into the elevator of a building and says why they are there. Which floor should the elevator take them to?';

const schemaFor = ( floors ) => ( {
	expectedInputs: [ { type: 'text', languages: [ 'en' ] } ],
	questions: [ {
		id: 'destination',
		type: 'choice',
		prompt: QUESTION,
		options: floors.map( ( floor ) => ( { label: floor.id, description: floorText( floor ) } ) ),
	} ],
} );

// Preparing a model for a list of floors is the slow part, so one model is kept until the floors change.
let model;
let modelKey;

/**
 * Says whether Chrome can run its decision model here.
 *
 * @returns 'missing' without the API, otherwise Chrome's word: 'unavailable', 'downloadable', 'downloading' or 'available'.
 */
export async function localStatus( floors ) {
	if ( !( 'DecisionModel' in globalThis ) ) {
		return 'missing';
	}

	try {
		return await DecisionModel.availability( schemaFor( floors ) );
	} catch {
		return 'unavailable';
	}
}

/** Asks Chrome's model which floor a phrase is about. */
export async function decideLocally( phrase, floors ) {
	const key = JSON.stringify( floors.map( floorText ) );

	if ( key !== modelKey ) {
		model?.destroy();
		model = await DecisionModel.create( schemaFor( floors ) );
		modelKey = key;
	}

	const { label, confidence, probabilities } = ( await model.decide( phrase ) ).destination;

	return { label, confidence, probabilities };
}
