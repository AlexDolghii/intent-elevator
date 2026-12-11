// Serves the page and makes the cloud decisions.
// The Gemini key stays on this side; the browser never sees it.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const HERE = fileURLToPath( new URL( '.', import.meta.url ) );
const PUBLIC = join( HERE, 'public' );
const PORT = Number( process.env.PORT ?? 3100 );
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

// Limits on what the page may send to Gemini.
const MAX_PHRASE = 300;
const MAX_FLOORS = 20;
const MAX_TEXT = 200;

const QUESTION = 'A person steps into the elevator of a building and says why they are there. Which floor should the elevator take them to?';

try {
	process.loadEnvFile( join( HERE, '.env' ) );
} catch {
	// No .env file. The cloud model stays off and the page says so.
}

function send( response, status, body, type = 'application/json' ) {
	response.writeHead( status, { 'content-type': `${type}; charset=utf-8` } );
	response.end( type === 'application/json' ? JSON.stringify( body ) : body );
}

async function readJson( request ) {
	let raw = '';

	for await ( const chunk of request ) {
		raw += chunk;

		if ( raw.length > 20_000 ) {
			throw new Error( 'Request too large.' );
		}
	}

	return JSON.parse( raw || '{}' );
}

const clip = ( value, max ) => String( value ?? '' ).trim().slice( 0, max );

/** Asks Gemini Decision 1 which floor a phrase is about. */
async function decideInCloud( phrase, floors ) {
	const gemini = new GoogleGenAI( { apiKey: process.env.GEMINI_API_KEY, apiVersion: 'v1beta' } );

	const decision = await gemini.decisions.create( {
		model: 'gemini-decision-1',
		input: phrase,
		questions: {
			destination: {
				type: 'choice',
				instructions: QUESTION,
				criteria: Object.fromEntries( floors.map( ( floor ) => [ floor.id, floor.text ] ) ),
			},
		},
	} );

	const { choice, confidence, probabilities } = decision.answers.destination;

	return { label: choice, confidence, probabilities, tokens: decision.usage?.total_input_tokens ?? null };
}

async function serveFile( urlPath, response ) {
	const relative = normalize( urlPath === '/' ? '/index.html' : urlPath );
	const file = join( PUBLIC, relative );

	// Never serve anything outside the public folder.
	if ( !file.startsWith( PUBLIC + sep ) ) {
		return send( response, 403, 'Forbidden', 'text/plain' );
	}

	try {
		send( response, 200, await readFile( file ), TYPES[ extname( file ) ] ?? 'application/octet-stream' );
	} catch {
		send( response, 404, 'Not found', 'text/plain' );
	}
}

const server = createServer( async ( request, response ) => {
	const { pathname } = new URL( request.url, 'http://localhost' );

	if ( request.method === 'GET' && pathname === '/api/status' ) {
		return send( response, 200, { cloud: Boolean( process.env.GEMINI_API_KEY ) } );
	}

	if ( request.method === 'POST' && pathname === '/api/decide' ) {
		if ( !process.env.GEMINI_API_KEY ) {
			return send( response, 503, { error: 'GEMINI_API_KEY is missing in .env.' } );
		}

		try {
			const body = await readJson( request );
			const phrase = clip( body.phrase, MAX_PHRASE );
			const floors = ( Array.isArray( body.floors ) ? body.floors : [] ).slice( 0, MAX_FLOORS ).map( ( floor ) => ( {
				id: clip( floor.id, 40 ),
				text: clip( floor.text, MAX_TEXT ),
			} ) ).filter( ( floor ) => floor.id && floor.text );

			if ( !phrase || floors.length < 2 ) {
				return send( response, 400, { error: 'Send a phrase and at least two floors.' } );
			}

			return send( response, 200, await decideInCloud( phrase, floors ) );
		} catch ( error ) {
			return send( response, 502, { error: error.message } );
		}
	}

	if ( request.method === 'GET' ) {
		return serveFile( pathname, response );
	}

	send( response, 405, 'Method not allowed', 'text/plain' );
} );

// Only this computer can reach the server.
server.listen( PORT, '127.0.0.1', () => {
	console.log( `Intent Elevator is at http://localhost:${PORT}` );
} );
