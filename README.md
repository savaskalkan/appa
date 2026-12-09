# appa

**A personal memory and speaking coach for the [Omi](https://www.omi.me) pendant.** appa listens through your Omi all day, writes down every conversation word for word, knows who said what, and helps you speak better: an evening report on how you talked, a diction coach that scores your real everyday speech, your own sentences turned into English, and a gentle check against the faults of the tongue.

It talks to the pendant directly over Bluetooth, runs on your own API keys, and keeps everything on your phone. No Omi account, no subscription, no server in between.

> The app's interface is in Turkish today and it is tuned for Turkish speech (Deepgram `language=tr`, Turkish prompts). The code is written so other languages can be added.

<table>
  <tr>
    <td><img src="docs/screenshots/welcome.jpg" width="200" alt="Welcome"></td>
    <td><img src="docs/screenshots/today.jpg" width="200" alt="Today"></td>
    <td><img src="docs/screenshots/conversation.jpg" width="200" alt="Conversation"></td>
    <td><img src="docs/screenshots/people.jpg" width="200" alt="People"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/person.jpg" width="200" alt="Person"></td>
    <td><img src="docs/screenshots/insights.jpg" width="200" alt="Insights"></td>
    <td><img src="docs/screenshots/speech.jpg" width="200" alt="Speaking style"></td>
    <td><img src="docs/screenshots/phrases.jpg" width="200" alt="Your sentences in English"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/ask.jpg" width="200" alt="Ask"></td>
    <td><img src="docs/screenshots/assistantanswer.jpg" width="200" alt="Assistant answer"></td>
    <td><img src="docs/screenshots/live.jpg" width="200" alt="Live transcript"></td>
    <td><img src="docs/screenshots/models.jpg" width="200" alt="Models and keys"></td>
  </tr>
</table>

*Screens are from the design mockups in `design/screens/`, translated to English here; the running app is in Turkish and follows them closely but is not pixel-identical.*

## What it does

**Capture**
- Pairs with the Omi consumer pendant over BLE and speaks its protocol directly (see [`docs/omi-protocol.md`](docs/omi-protocol.md)): live audio, the pendant's own storage when the phone was away, battery and charging state, time sync.
- Saves audio as 15-minute Ogg Opus files on the phone; you can play, share or re-transcribe any of them.
- Live mode: while someone is talking the audio also streams to Deepgram for an instant transcript, and saying **"appa"** starts a question.

**Understand**
- Transcription with Deepgram nova-3, then speaker turns from pyannoteAI voiceprints: it learns your voice and the people you name, word by word, and never guesses "you" for a voice that is not yours.
- Conversations are grouped automatically and get a title, a short summary and the to-dos you promised (Claude).
- **Today** and **day transcript**: every conversation of the day, the full text, who spoke when.
- **People**: talk share, interruptions, tension trend and a short note for each person you talk to.
- **Insights**: speaking pace, pauses, filler words, energy over the day and the week.

**Ask**
- Ask anything about your past ("What did I promise this week?", "What did Elif say about the deck?") by text or by voice, and hear the answer read back.
- Notes and to-dos from conversations or from the assistant, with chat threads.

**Grow**
- **Evening report**: Claude reads the whole day and scores six areas (style, richness, diction, communication, emotion, faults of the tongue). Every weak point comes with your own sentence, why it is a problem and what you could have said instead; plus strengths with quotes, tone at a few moments of the day, habit charts (filler words, slang, profanity) and up to five tasks that roll over until you check them.
- **Diction coach**: Azure pronunciation assessment on clips of your real everyday speech, gpt-audio for intonation, stress and pace; plus optional reading practice.
- **Faults of the tongue**: your lines are checked against the twenty faults from al-Ghazali's *Ihya* (backbiting, mockery, empty talk, ...), each finding with the better thing to have said. You can mark a finding as wrong.
- **Your sentences in English**: the sentences you say most, corrected (misheard words and grammar fixed), grouped by meaning so the same thing said in different words counts once, and translated into natural and casual English with audio.
- **Voice mood** (optional): emotion and energy from your own voice with Behavioral Signals.

**Keep**
- Everything lives in a SQLite database on the phone. API keys stay in the iOS Keychain.
- Optional backup of text and audio to **your own** Supabase project.

## Privacy

There is no appa server. Audio and text leave the phone only to the services whose keys you add, and only for the job each one does (transcription, speaker matching, summaries and reports, diction, voice mood, your backup). Delete the app and the data is gone, except for what you backed up to your own Supabase.

**Recording people needs their consent.** Many countries require everyone in a conversation to agree to being recorded. Using appa lawfully where you live is your responsibility.

## Requirements

- An iPhone and an [Omi](https://www.omi.me) consumer pendant. iOS only for now (the native Opus decoder in `modules/opus-pcm` is iOS).
- Node.js and Xcode to build a development build (the app uses native modules, so it does not run in Expo Go).
- Your own API keys, entered in the app under Settings > Models:

| Service | Used for | Needed |
|---|---|---|
| [Deepgram](https://deepgram.com) | transcription, live transcript, the "appa" wake word | required |
| [Anthropic](https://console.anthropic.com) (Claude) | summaries, to-dos, assistant, evening report, faults of the tongue, sentence correction and translation | recommended |
| [pyannoteAI](https://pyannote.ai) | recognising you and the people you name by voice | optional |
| [Azure AI Services](https://azure.microsoft.com/products/ai-services) | diction: Speech pronunciation assessment + a `gpt-audio-1.5` deployment (enter the resource address and region in Settings, or set `EXPO_PUBLIC_AZURE_ENDPOINT` in `.env.local` before building) | optional |
| [Behavioral Signals](https://behavioralsignals.com) | voice mood | optional |
| [Supabase](https://supabase.com) | backup to your own project | optional |

## Run it

```bash
git clone https://github.com/savaskalkan/appa.git
cd appa
npm install
npx expo run:ios --device          # development build on your iPhone
npx expo run:ios --device --configuration Release   # standalone build
```

Open the app, pair the pendant, add your keys, then record your voice once (Settings > Models > "Sesini tanıt") so appa knows which lines are yours.

## Develop

```bash
npm test             # unit and store tests (Node + an in-memory SQLite shim)
npx tsc --noEmit     # typecheck
```

- `src/app/`: screens (Expo Router). `src/omi/`: the pendant's BLE protocol. `src/audio/`: Ogg Opus reading and writing.
- `src/services/`: transcription, speaker matching, the pipeline, the assistant, the report, diction, faults of the tongue, sentences. Pure logic sits in `*-core.ts` files so it can be tested in Node.
- `src/db/`: the SQLite schema, writes and queries.
- `scripts/test-*.ts`: tests; `scripts/live-*.ts`: manual checks against the real services with your own keys.
- `design/screens/`: the design mockups the screens were built from.

## License

[MIT](LICENSE). appa is an independent project and is not affiliated with Omi or Based Hardware.
