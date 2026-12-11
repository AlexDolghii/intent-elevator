# Intent Elevator

An elevator with no buttons. You step in, say why you are there, and it works out which floor you need.

"My chain keeps slipping" takes you to the bike repair shop. "I lost my debit card" takes you to the bank. "Everything is blurry lately" takes you to the optician.

I built this at GDG Cloud Toronto DevFest 2026 to try out two tools that were presented there: Chrome's on-device **Decisions API** and Google's **Gemini Decision 1** model.

## The idea

Most interfaces make you learn their labels: you read the buttons and work out which one matches what you want. A decision model flips that. You describe what you want in your own words, and the model picks one option from a list the developer wrote.

That last part is what makes it safe to build on. The model never writes text or invents an option. It can only choose from the menu I gave it, and it reports how confident it is in each choice, so my code stays in charge of what happens next.

## How it works

1. **The building is the menu.** Each floor has a name and a short description of what is there and what people say when they are headed to it ([`public/floors.js`](public/floors.js)).
2. **A model picks a floor.** The phrase and the floors go to a decision model, which returns the floor it picked and a probability for every floor.
3. **Rules decide whether to move.** The model only suggests. The elevator stays put if the model is not sure enough, if two floors score almost the same, or if the floor is closed ([`public/rules.js`](public/rules.js)).

### Two models, one fallback

| | On-device | Cloud |
|---|---|---|
| Tool | Chrome's Decisions API | Gemini Decision 1 |
| Runs | In the browser, on your computer | On Google's servers, through a small Node server |
| Cost | Free | Free tier, then paid per call |
| Privacy | Nothing you type leaves the computer | The phrase is sent to Google |
| Code | [`public/local-model.js`](public/local-model.js) | [`server.js`](server.js) |

The default **Auto** mode asks the on-device model first. If it answers confidently, that is the end of it: no network call and no cost. Only when it is unsure, or when the browser does not have the Decisions API at all, does the app ask Gemini. Every decision in the log shows which model answered, how confident it was, and how long it took.

The Gemini key lives in a `.env` file that only the server reads, so it never reaches the browser.

## Run it

You need Node 22 or newer.

```bash
npm install
npm start
```

Then open http://localhost:3100.

**For the cloud model:** copy `.env.example` to `.env` and add a Gemini API key from [Google AI Studio](https://aistudio.google.com/api-keys).

**For the on-device model:** use Chrome 157 or newer, set `chrome://flags/#decisions-api` to Enabled, relaunch, and check that On-device AI is on in `chrome://settings/ai`. The Decisions API is still an experiment behind a flag, so this part only works on a computer set up that way. Chrome downloads the model the first time you send a phrase.

Without either, the page still loads and tells you which model is missing.

## What I learned

- **The floor descriptions do the real work.** A name like "Unit 4" tells the model nothing. Writing what people actually say on their way to a floor is what makes it accurate.
- **A threshold is a product decision.** How sure is sure enough depends on the cost of being wrong. An elevator going to the wrong floor is annoying, so mine also refuses to move when the top two floors are within 10 points of each other.
- **Plain `if` statements still matter.** Closed floors and low confidence are handled by ordinary rules in code, not by the model.
- **Preparing the on-device model is the slow part.** Creating it for a list of floors takes far longer than asking it a question, so the app keeps one model and only rebuilds it when the floors change.
- **Local first, cloud second is a practical pattern today.** The on-device API is not available to regular visitors yet, so a cloud fallback is what makes the same idea usable now.

## Limits

- The on-device path depends on an experimental Chrome flag and may change or disappear.
- The building is fixed in code; there is no editor for floors.
- English phrases only.

## Acknowledgements

The concept of an elevator that understands where you want to go comes from Agustin Barrientos's DevFest Toronto 2026 workshop, "Let's build an interface that understands what we want to do". This is my own implementation of that idea; his talk and article are the place to learn the tools properly: [agustinbarrientos.com](https://agustinbarrientos.com/writing/senior-eye/interfaces-that-understand-what-we-want).
