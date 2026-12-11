// The page: reads a phrase, asks a model, applies the rules and moves the car.
import { FLOORS, floorText } from './floors.js';
import { decideLocally, localStatus } from './local-model.js';
import { plan, percent } from './rules.js';

const $ = ( id ) => document.getElementById( id );
const floors = FLOORS.map( ( floor ) => ( { ...floor } ) );
const state = { at: floors.length - 1, busy: false, cloud: false, local: 'missing', log: [], probabilities: {} };

const LOCAL_WORDS = {
	missing: 'Not in this browser',
	unavailable: 'Unavailable',
	downloadable: 'Downloads on first use',
	downloading: 'Downloading…',
	available: 'Ready',
};

const mode = () => document.querySelector( 'input[name="mode"]:checked' ).value;
const threshold = () => Number( $( 'threshold' ).value ) / 100;
const localUsable = () => [ 'available', 'downloadable', 'downloading' ].includes( state.local );

const IDEAS = [ 'my chain keeps slipping', 'I lost my debit card', 'picking up my kid', 'everything looks blurry', 'I need a haircut' ];

const el = ( tag, props = {}, ...children ) => {
	const node = Object.assign( document.createElement( tag ), props );
	node.append( ...children );
	return node;
};

/** Draws the floors, the confidence bars and the car. */
function drawBuilding( probabilities = state.probabilities ) {
	state.probabilities = probabilities;
	document.documentElement.style.setProperty( '--threshold', `${Math.round( threshold() * 100 )}%` );

	$( 'floors' ).replaceChildren( ...floors.map( ( floor, index ) => {
		const share = probabilities[ floor.id ] ?? 0;
		const fill = el( 'i' );
		fill.style.width = `${Math.round( share * 100 )}%`;

		const box = el( 'input', { type: 'checkbox', checked: floor.closed } );
		box.addEventListener( 'change', () => {
			floor.closed = box.checked;
			drawBuilding();
		} );

		return el( 'li', { className: [ index === state.at && 'here', floor.closed && 'closed' ].filter( Boolean ).join( ' ' ) },
			el( 'span', { className: 'num', textContent: floor.number } ),
			el( 'span', { className: 'icon', textContent: floor.icon, ariaHidden: 'true' } ),
			el( 'div', {},
				el( 'div', { className: 'name', textContent: floor.name, title: floor.description } ),
				el( 'div', { className: 'meter' },
					el( 'div', { className: `bar${share >= threshold() ? ' pass' : ''}` }, fill ),
					el( 'span', { className: 'pct', textContent: Object.keys( probabilities ).length ? percent( share ) : '' } ),
				),
			),
			el( 'label', { className: 'switch' }, box, 'Closed' ),
		);
	} ) );

	// The car lines up with the row of the floor it is on.
	const row = $( 'floors' ).children[ state.at ];
	$( 'car' ).style.transform = `translateY(${row.offsetTop + ( row.offsetHeight - 62 ) / 2}px)`;
	$( 'carNum' ).textContent = floors[ state.at ].number;
}

function drawLog() {
	$( 'logEmpty' ).hidden = state.log.length > 0;
	$( 'log' ).replaceChildren( ...state.log.map( ( entry ) => el( 'li', {},
		el( 'q', { textContent: entry.phrase } ),
		el( 'ul', { className: 'steps' }, ...entry.steps.map( ( step ) => el( 'li', {},
			el( 'span', { className: `tag ${step.model === 'Cloud' ? 'cloud' : 'local'}`, textContent: step.model } ),
			step.text,
		) ) ),
		el( 'p', { className: `outcome ${entry.kind}`, textContent: entry.outcome } ),
	) ) );
}

function notice( text, kind ) {
	$( 'notice' ).textContent = text;
	$( 'notice' ).className = `notice ${kind}`;
}

async function decideInCloud( phrase ) {
	const response = await fetch( '/api/decide', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify( { phrase, floors: floors.map( ( floor ) => ( { id: floor.id, text: floorText( floor ) } ) ) } ),
	} );
	const answer = await response.json();

	if ( !response.ok ) {
		throw new Error( answer.error );
	}

	return answer;
}

/** Runs one model and records how long it took. */
async function run( name, phrase, entry ) {
	const started = performance.now();
	const answer = name === 'On-device' ? await decideLocally( phrase, floors ) : await decideInCloud( phrase );
	const ms = Math.round( performance.now() - started );
	const picked = floors.find( ( floor ) => floor.id === answer.label );

	entry.steps.push( { model: name, text: `${picked?.name ?? answer.label} at ${percent( answer.confidence )} in ${ms} ms` } );
	return answer;
}

/** Picks the model, or models, for this phrase and returns the answer to act on. */
async function ask( phrase, entry ) {
	const chosen = mode();

	if ( chosen === 'local' ) {
		if ( !localUsable() ) {
			throw new Error( 'The on-device model is not available in this browser.' );
		}
		return run( 'On-device', phrase, entry );
	}

	if ( chosen === 'cloud' || !localUsable() ) {
		if ( !state.cloud ) {
			throw new Error( 'No model is available. Enable Chrome\'s Decisions API or add a Gemini key.' );
		}
		return run( 'Cloud', phrase, entry );
	}

	// Auto: the free, private model goes first. The cloud model is only asked when it is unsure.
	const local = await run( 'On-device', phrase, entry );

	// A confident answer stands, even when the rules then refuse it (a closed floor, say). Only doubt goes to the cloud.
	if ( !plan( local, floors, threshold() ).unsure || !state.cloud ) {
		return local;
	}

	return run( 'Cloud', phrase, entry );
}

async function go( phrase ) {
	if ( !phrase || state.busy ) {
		return;
	}

	const entry = { phrase, steps: [], outcome: '', kind: 'go' };
	state.busy = true;
	$( 'ask' ).querySelector( 'button' ).disabled = true;
	notice( 'Thinking…', '' );

	try {
		const answer = await ask( phrase, entry );
		const { floor, reason } = plan( answer, floors, threshold() );

		if ( floor ) {
			state.at = floors.indexOf( floor );
			entry.outcome = `Going to floor ${floor.number}, ${floor.name}.`;
			notice( entry.outcome, 'go' );
		} else {
			entry.outcome = `Staying put. ${reason}`;
			entry.kind = 'stay';
			notice( entry.outcome, 'stay' );
		}

		drawBuilding( answer.probabilities );
	} catch ( error ) {
		entry.outcome = `Error: ${error.message}`;
		entry.kind = 'error';
		notice( entry.outcome, 'error' );
	}

	state.log.unshift( entry );
	state.log.length = Math.min( state.log.length, 12 );
	state.busy = false;
	$( 'ask' ).querySelector( 'button' ).disabled = false;
	drawLog();
	refreshStatus();
}

async function refreshStatus() {
	state.local = await localStatus( floors );
	$( 'localState' ).textContent = LOCAL_WORDS[ state.local ];
	$( 'localChip' ).className = `chip ${state.local === 'available' ? 'on' : localUsable() ? 'wait' : ''}`;

	try {
		state.cloud = ( await ( await fetch( '/api/status' ) ).json() ).cloud;
	} catch {
		state.cloud = false;
	}

	$( 'cloudState' ).textContent = state.cloud ? 'Ready' : 'No key in .env';
	$( 'cloudChip' ).className = `chip ${state.cloud ? 'on' : ''}`;
}

$( 'ask' ).addEventListener( 'submit', ( event ) => {
	event.preventDefault();
	const phrase = $( 'phrase' ).value.trim();
	$( 'phrase' ).value = '';
	go( phrase );
} );

$( 'threshold' ).addEventListener( 'input', () => {
	$( 'thresholdOut' ).textContent = percent( threshold() );
	drawBuilding();
} );

// Example phrases, one click each.
$( 'ideas' ).append( ...IDEAS.map( ( idea ) => {
	const chip = el( 'button', { type: 'button', textContent: idea } );
	chip.addEventListener( 'click', () => go( idea ) );
	return chip;
} ) );

addEventListener( 'resize', () => drawBuilding() );

$( 'thresholdOut' ).textContent = percent( threshold() );
drawBuilding();
drawLog();
refreshStatus();
