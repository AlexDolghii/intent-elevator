// The page: reads a phrase, asks a model, applies the rules and moves the car.
import { FLOORS, floorText } from './floors.js';
import { decideLocally, localStatus } from './local-model.js';
import { plan, percent } from './rules.js';

const $ = ( id ) => document.getElementById( id );
const floors = FLOORS.map( ( floor ) => ( { ...floor } ) );
const state = { at: floors.length - 1, busy: false, cloud: false, local: 'missing', log: [] };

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

/** Draws the floors, the confidence bars and the car. */
function drawBuilding( probabilities = {} ) {
	$( 'floors' ).replaceChildren( ...floors.map( ( floor, index ) => {
		const item = document.createElement( 'li' );
		item.className = [ index === state.at && 'here', floor.closed && 'closed' ].filter( Boolean ).join( ' ' );

		const number = Object.assign( document.createElement( 'span' ), { className: 'num', textContent: floor.number } );
		const middle = document.createElement( 'div' );
		const name = Object.assign( document.createElement( 'div' ), { className: 'name', textContent: floor.name, title: floor.description } );
		const bar = Object.assign( document.createElement( 'div' ), { className: 'bar' } );
		const fill = document.createElement( 'i' );
		fill.style.width = `${Math.round( ( probabilities[ floor.id ] ?? 0 ) * 100 )}%`;
		bar.append( fill );
		middle.append( name, bar );

		const toggle = Object.assign( document.createElement( 'label' ), { className: 'toggle' } );
		const box = Object.assign( document.createElement( 'input' ), { type: 'checkbox', checked: floor.closed } );
		box.addEventListener( 'change', () => {
			floor.closed = box.checked;
			drawBuilding( probabilities );
		} );
		toggle.append( box, 'Closed' );

		item.append( number, middle, toggle );
		return item;
	} ) );

	const height = parseFloat( getComputedStyle( document.documentElement ).getPropertyValue( '--floor-h' ) );
	$( 'car' ).style.transform = `translateY(${state.at * height}px)`;
}

function drawLog() {
	$( 'logEmpty' ).hidden = state.log.length > 0;
	$( 'log' ).replaceChildren( ...state.log.map( ( entry ) => {
		const item = document.createElement( 'li' );
		const phrase = Object.assign( document.createElement( 'q' ), { textContent: entry.phrase } );
		const steps = Object.assign( document.createElement( 'ul' ), { className: 'steps' } );

		for ( const step of entry.steps ) {
			const line = document.createElement( 'li' );
			const tag = Object.assign( document.createElement( 'span' ), { className: 'tag', textContent: step.model } );
			line.append( tag, step.text );
			steps.append( line );
		}

		const outcome = Object.assign( document.createElement( 'p' ), { className: 'outcome', textContent: entry.outcome } );
		item.append( phrase, steps, outcome );
		return item;
	} ) );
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

	if ( plan( local, floors, threshold() ).floor || !state.cloud ) {
		return local;
	}

	return run( 'Cloud', phrase, entry );
}

async function go( phrase ) {
	if ( !phrase || state.busy ) {
		return;
	}

	const entry = { phrase, steps: [], outcome: '' };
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
			notice( entry.outcome, 'stay' );
		}

		drawBuilding( answer.probabilities );
	} catch ( error ) {
		entry.outcome = `Error: ${error.message}`;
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

	try {
		state.cloud = ( await ( await fetch( '/api/status' ) ).json() ).cloud;
	} catch {
		state.cloud = false;
	}

	$( 'cloudState' ).textContent = state.cloud ? 'Ready' : 'No key in .env';
}

$( 'ask' ).addEventListener( 'submit', ( event ) => {
	event.preventDefault();
	const phrase = $( 'phrase' ).value.trim();
	$( 'phrase' ).value = '';
	go( phrase );
} );

$( 'threshold' ).addEventListener( 'input', () => {
	$( 'thresholdOut' ).textContent = percent( threshold() );
} );

$( 'thresholdOut' ).textContent = percent( threshold() );
drawBuilding();
drawLog();
refreshStatus();
