![Spoken Consent. Agree to share your health data by speaking. Take it back the same way.](docs/banner.png)

# Spoken Consent

People hear how their health data would be used, in **English, Yorùbá or Nigerian Pidgin**, and answer out loud. Later, saying "remove my data" deletes it and calls back every copy already shared. The person speaking never has to read or write.

Meant for young people, people with lived experience of mental health challenges, and community health workers in Nigeria.

**[Open the demo](https://consent.morayodeji.dev)** · [Two-minute walkthrough](#two-minute-walkthrough) · [What each part is for](#what-each-part-is-for) · [How it works](#how-it-works) · [Run it yourself](#run-it-yourself) · [Before real use](#before-real-use)

| 1. Hear it and answer | 2. Your terms stay with it | 3. The community votes | 4. Take it back |
|---|---|---|---|
| ![The script on a phone, with a Record your answer button](docs/1-listen.png) | ![A saved record showing what it may and may never be used for](docs/2-kept.png) | ![Three council members voting on a research request](docs/3-council.png) | ![A removed record, with a button to delete the copy a group still holds](docs/4-removed.png) |

> **This is a proof of concept.** Every person, record, vote and request in it is made up. Don't put real health data in it.
> It's independent work by [Ayodeji Moronkeji David](https://www.morayodeji.dev). No organisation has reviewed or endorsed it.

## Why voice

Most consent is a form. If you can't read it comfortably, someone else explains it, and you sign something you can't check. Taking your data back later often means another form, if it's possible at all.

Speaking removes both barriers. This demo shows it can be done in languages people use every day.

And one person's yes isn't the whole story. Health data about a few people can affect everyone around them, so here the community has a say too, and gets something back.

## Two-minute walkthrough

Open [consent.morayodeji.dev](https://consent.morayodeji.dev). Use made-up answers only.

1. Choose **Pidgin** or **Yorùbá**, and press **Listen**.
2. Ask a question first: "Who will see it?" Nothing is saved, and it explains again.
3. Say "I agree". It asks who decides how your data is used. Say "people from my community". Only now is anything saved.
4. Scroll to the council. Vote yes twice, write what the community gets back, and share the records.
5. Go back up, press **Listen**, and say "remove my data". The words are gone. The group that received a copy is told to delete it.

Every visitor gets different made-up people, saved only in their own browser.

## What each part is for

| On the page | Who it's for | What it does |
|---|---|---|
| **1. The person decides** | Someone asked to share their health experience | They hear how their words would be used, then agree, ask or refuse out loud. |
| **The terms as a computer file** | The software of any group that receives a record | The same terms, in a form a computer can check. It goes wherever the record goes. The person never needs to read it. |
| **2. The community council decides** | People the community chooses to protect it | Two of three must approve each request before anyone gets a record. They also agree what the community gets back. |
| **3. Anyone can read the log** | The public | It shows what was decided and why, without pointing to a person. |

## How it works

```mermaid
flowchart TB
    A[Hear the script] --> B{Answer out loud}
    B -->|No| N[Nothing is saved]
    B -->|Question or doubt| A
    B -->|Yes| C{Say who decides}
    C -->|Not understood| A
    C -->|Understood| D[Saved with your terms]
    D --> E{Two of three council members say yes?}
    E -->|No| L[Refused, with a public reason]
    E -->|Yes| F[Shared, if your own terms allow it]
    F --> G[The community gets what it was promised]
    D --> W["Say: remove my data"]
    F --> W
    W --> X[Deleted here, and every copy is called back]
```

| Rule | What it means |
|---|---|
| **Only a clear yes counts** | Silence, doubt and "yes, but…" save nothing. |
| **A yes needs understanding** | You must say, in your own words, who decides. |
| **Your terms go with your data** | Each record carries what it may be used for, what it may never be used for, and when it ends. |
| **The community decides** | A young person, someone with lived experience and a community health worker vote. They can't overrule your own no. |
| **The community gets something back** | Every approval names a promise. No more records are sent until it's kept. |
| **Leaving is as easy as joining** | One sentence does it. There's no code or form. |

The terms that travel with each record look like this:

```json
{
  "allowed_uses": ["health_research", "health_planning"],
  "banned_uses": ["commercial_ai_training", "advertising", "resale", "insurance_or_hiring"],
  "council_approval": "required_for_every_use",
  "expires_at": "2027-12-17T09:00:00.000Z",
  "withdrawal": "At any time, by voice. Anyone holding a copy must delete it."
}
```

**No AI decides what you meant.** AI only turns speech into text. Plain rules that anyone can read then sort the answer: see [`src/understand.ts`](src/understand.ts). What people hear is a fixed script, never written by AI on the spot.

**The server keeps nothing.** It turns a recording into text and forgets both. Nothing in the public log points to a person.

<details>
<summary><strong>Where things are in the code</strong></summary>

| File | What it does |
|---|---|
| [`script/`](script) | Every word people hear, in each language |
| [`src/understand.ts`](src/understand.ts) | The rules that sort an answer into yes, no, question, leave or unclear |
| [`src/flow.ts`](src/flow.ts) | What happens after each answer |
| [`src/receipt.ts`](src/receipt.ts) | The terms attached to each record, and the check that a use is allowed |
| [`src/store.ts`](src/store.ts) | Records, council votes, sharing, promises and withdrawals |
| [`src/engine.ts`](src/engine.ts) | Turning speech into text, and waking the server that does it |
| [`public/`](public) | The page and the recorded voices |
| [`test/`](test) | Automatic checks of all these rules |

</details>

## Run it yourself

You need [Node.js](https://nodejs.org) 24. There's nothing else to install.

```bash
npm start
```

Open http://localhost:4786. The script is spoken from saved recordings, and you type your answers.

To run the tests:

```bash
npm test
```

<details>
<summary><strong>Answer by voice</strong></summary>

Voice answers use the open-source speech engine from [Sọ̀rọ̀](https://github.com/d-beloved/soro). Copy `.env.example` to `.env`, then fill in the engine's address and token.

The engine needs a GPU server, which is expensive to leave running. So there can be two: the main one sleeps when nobody is using it, and a second one (`ENGINE_FALLBACK_URL`) answers while it starts. To let the demo start a sleeping AWS server, run `npm install`, then `npm run aws-key -- <instance id>`. That makes a key that can only start that one server.

</details>

<details>
<summary><strong>Change the script or the voices</strong></summary>

The words are in [`script/`](script). After changing a line, record it again. Only changed lines are re-recorded, in the same voice. Listen to each new recording before you use it, because voice models sometimes repeat or slur a word:

```bash
npm run audio
```

This runs an open voice model ([OmniVoice](https://huggingface.co/k2-fsa/OmniVoice), and a [Yorùbá version](https://huggingface.co/Sam4rano/omnivoice-yoruba-tts) of it) on your computer. It needs [uv](https://docs.astral.sh/uv/), [ffmpeg](https://ffmpeg.org) and about 6 GB of space. The voices in [`tools/voices/`](tools/voices) were made by the model. They don't copy a real person. If a sentence comes out wrong, give it another take number in [`takes.json`](tools/voices/takes.json).

</details>

## Before real use

This demo shows the idea works. A real version would be designed and tested with the community first, with people on hand to help, proper checks of who is speaking, secure storage, and legal and ethics reviews.

## Licence

© 2026 Ayodeji Moronkeji David. [Apache License 2.0](LICENSE).
