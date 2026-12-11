// The building. Each floor has a name and a description.
// The description matters most: it says what is on the floor and what people say when they are headed there.
export const FLOORS = [
	{ id: 'rooftop', name: 'Rooftop café', description: 'Coffee, snacks and a view. I want a coffee, I need a break, I am meeting a friend for lunch upstairs.' },
	{ id: 'coworking', name: 'Co-working space', description: 'Desks and meeting rooms. I am here to work, I booked a desk, I have a meeting with my team.' },
	{ id: 'daycare', name: 'Daycare', description: 'Childcare for toddlers. I am picking up my daughter, dropping off my son, here for my kid.' },
	{ id: 'physio', name: 'Physiotherapy', description: 'Injury treatment and rehab. My back hurts, I hurt my knee running, I have a physio appointment.' },
	{ id: 'optician', name: 'Optician', description: 'Eye tests and glasses. I cannot read small text, I need new glasses, my contact lenses ran out.' },
	{ id: 'bikeshop', name: 'Bike repair', description: 'Bicycle service and parts. I have a flat tire, my chain keeps slipping, my brakes squeak.' },
	{ id: 'bank', name: 'Bank branch', description: 'Accounts, cards and loans. I lost my debit card, I want to open an account, I need to talk about a mortgage.' },
	{ id: 'lobby', name: 'Lobby', description: 'The way out to the street. I am leaving, I am done for today, I am going home.' },
].map( ( floor, index, all ) => ( { ...floor, number: all.length - index, closed: false } ) );

/** The text a model compares a phrase with. */
export const floorText = ( floor ) => `Floor ${floor.number}, ${floor.name}. ${floor.description}`;
