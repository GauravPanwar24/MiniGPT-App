# MiniGPT / MiniChatGPT — Technical Project Documentation

**Project:** MiniGPT-App  
**Repository:** https://github.com/GauravPanwar24/MiniGPT-App  
**Live frontend:** https://minigpt-app.panwargaurav24.workers.dev  
**Cloudflare API Worker:** https://patient-credit-c11dminigpt-api.panwargaurav24.workers.dev  
**Documentation scope:** implementation history, architecture, deployment, features, and representative code patterns.

> **Accuracy note:** This document consolidates the implementation details available from the project work. The repository's complete current source tree was not available for a line-by-line audit while preparing this document. Code samples below are explanatory/representative patterns, not a claim that every line is copied verbatim from the current deployed source. Verify exact filenames, routes, bindings, and environment-variable names against the current `main` branch before using the samples as drop-in code.

---

## 1. Project overview

MiniGPT is a full-stack conversational AI application. It began as a locally hosted Python/FastAPI application using Qwen 2.5 with project-specific LoRA adapters, then evolved into a Cloudflare-hosted application so that the public chatbot could remain available without requiring the developer's laptop to stay running.

The deployed version uses:

- **Frontend:** React, TypeScript, and Vite.
- **Serverless API:** Cloudflare Workers.
- **Model inference:** Cloudflare Workers AI, using a Qwen model. A LoRA fine-tune was also created and tested during development.
- **Persistence:** Cloudflare D1 for conversation and message data.
- **Streaming:** Server-Sent Events (SSE), so generated text can be displayed incrementally.
- **Voice:** browser voice input, text-to-speech (TTS) audio generation, and queued audio playback.
- **Administration:** an authenticated admin area for protected administrative access.

The public application is available at:

https://minigpt-app.panwargaurav24.workers.dev

## 2. How the architecture fits together

```text
User (browser)
    |
    v
React + TypeScript frontend (Cloudflare deployment)
    |  chat request / voice request
    v
Cloudflare Worker API
    |------------------------------|
    |                              |
    v                              v
Workers AI (Qwen inference)      Cloudflare D1
    |                              |
    v                              v
Generated tokens / response     Conversations and messages
    |
    v
SSE stream to frontend
    |
    v
Incremental UI rendering + optional speech chunk queue
```

### Request lifecycle

1. The user types a message or supplies recognized speech in the React interface.
2. The frontend associates the request with a conversation ID. The conversation ID is reused for follow-up messages.
3. The frontend sends the message and selected model to the Worker API.
4. The Worker invokes the configured model through `env.AI` (Workers AI) and uses the D1 binding (`env.DB`) for persistent conversation data.
5. Text is streamed back to the browser using SSE where streaming is enabled.
6. The frontend reads the stream, extracts text chunks, and updates the displayed assistant response progressively.
7. When voice mode is enabled, suitable text chunks are sent to the TTS endpoint and audio is queued for playback.

## 3. Project evolution: local model to hosted application

### Original local Python backend

The initial version used FastAPI and a local SQLite database. Its backend structure included:

```text
backend/
  app/
    config.py
    database.py
    main.py
    model_service.py
    schemas.py
  models/
    v7/
    v7_1/
  requirements.txt
  minigpt.db            # local database; not intended for source control
```

The FastAPI service exposed application/health routes, chat functionality, and conversation operations. The model service loaded the Qwen base model and selected a local adapter for the requested MiniGPT version.

### Fine-tuned adapters

The V7 and V7.1 experiments used **Qwen/Qwen2.5-0.5B-Instruct** as the base model with PEFT LoRA adapters. The project notes recorded rank 16, with attention projection and MLP projection target modules. The adapter weights were approximately 35 MB each.

The training experiments used the Dolly 15k dataset (approximately 15,011 records) and were run in a Google Colab T4 environment. V7 was trained for 1,000 steps; V7.1 was trained for 500 steps with gradient accumulation. These are project-development experiments, not the model configuration currently guaranteed to serve every request on the public deployment.

### Why the deployment changed

The local model required Python dependencies and substantial model memory. The development machine did not have a local NVIDIA GPU, and keeping the application online by running the laptop was not acceptable. The project therefore moved toward a free/no-card serverless deployment using Cloudflare Pages/Workers and Workers AI.

**Important distinction:** the current public deployment's Qwen inference through Workers AI is not automatically the same thing as serving the original local V7/V7.1 adapters. A Cloudflare fine-tuning job named `minigpt-v7-1-test` was created and tested separately. Do not describe the original local adapters as active in production unless the current Worker configuration confirms that the inference request is using that fine-tune ID.

## 4. Frontend implementation

The frontend is a Vite React application written in TypeScript. Its responsibilities include:

- Rendering the chat interface and message history.
- Managing the selected model and active conversation ID.
- Sending user messages to the API.
- Reading streamed responses and appending new text as it arrives.
- Managing voice mode, speech recognition, TTS requests, and audio playback.
- Displaying loading/error states and administrative UI where authorized.

The frontend model selector has historically included labels such as `Qwen 2.5 Base`, `MiniGPT V7`, `MiniGPT V7.1`, and a hosted Qwen option. The options exposed by the live deployment should be checked against the current `/api/models` response because the available models changed during deployment iterations.

### Representative streaming pattern

The following illustrates the core browser-side pattern used to consume a streamed response. It is intentionally simplified and must be adapted to the exact response format in the current Worker:

```ts
const response = await fetch(`${API_URL}/api/chat`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    message: text,
    conversation_id: activeConversationId,
    model: selectedModel,
  }),
});

if (!response.ok || !response.body) {
  throw new Error("Unable to get a response from MiniGPT");
}

const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = "";

while (true) {
  const { value, done } = await reader.read();
  if (done) break;

  buffer += decoder.decode(value, { stream: true });
  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";

  for (const line of lines) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;

    const event = JSON.parse(payload);
    const token = event.response ?? event.choices?.[0]?.delta?.content;
    if (token) {
      // Append the new token to the assistant message in React state.
    }
  }
}
```

The actual implementation should preserve the deployed Worker’s SSE event format, error handling, and conversation fields. The project also used a recent-message window in the frontend request path to keep the conversation context bounded.

## 5. Serverless API and model integration

The Cloudflare Worker acts as the backend API. It receives frontend requests, invokes Workers AI, handles CORS, and connects to D1.

Known Worker environment bindings from the deployment work:

- `AI` — Workers AI binding used for model inference.
- `DB` — D1 database binding used for persistence.

### Model inference pattern

A simplified Workers AI invocation looks like this:

```js
const result = await env.AI.run("@cf/qwen/qwen3.8-27b", {
  messages: [
    { role: "user", content: userMessage }
  ],
  stream: true
});
```

The exact model identifier, request options, and streaming response handling must match the active Worker code. During development, the project tested a Qwen Workers AI model and also tested a fine-tuned model route using a fine-tune ID. The deployed model list changed during iterations, so `/api/models` is the source of truth for what the current Worker advertises.

### API routes discussed/implemented

| Route | Purpose |
|---|---|
| `GET /` | API status and deployment information; later included database connection status. |
| `GET /health` | Health check in the original FastAPI backend. |
| `GET /api/models` | Returns the models currently exposed by the API. |
| `POST /api/chat` | Accepts chat input and returns a model response, with streaming support in the hosted implementation. |
| `POST /api/tts` | Generates speech audio for text chunks. |
| `/admin` | Protected admin interface/route; unauthenticated access returns an authorization message. |

The original FastAPI backend also supported conversation create/list/get/delete operations. The Cloudflare Worker version uses D1 persistence; verify the exact current route names before documenting them as public API contracts.

## 6. Conversation persistence with Cloudflare D1

The project moved from local SQLite persistence to Cloudflare D1 so conversation data could be stored by the hosted application.

Confirmed implementation/deployment details:

- A D1 database was created and attached to the Worker through the `DB` binding (dashboard binding label recorded as `minigpt-db`).
- A database connectivity check was exposed from the API root response.
- A test conversation and its user/assistant messages were verified in D1.
- The stored records included a conversation identifier, message roles/content, and timestamps.

Conceptually, the data model is:

```text
conversations
  id
  visitor_id / owner identifier
  created_at
  updated_at

messages
  id
  conversation_id
  role              # user or assistant
  content
  created_at
```

This is a conceptual schema summary, not a verified SQL migration. Use the actual D1 schema/migrations in the repository or Cloudflare dashboard as the definitive definition.

### Privacy and access control considerations

A public chatbot must not expose every visitor's private conversations to other visitors. Conversation queries should be scoped to the correct visitor/session or authenticated account, and admin endpoints must enforce server-side authorization. Do not rely only on hiding an admin link in the frontend. Do not put admin secrets or API keys in React source code.

## 7. Voice interaction and TTS

Voice work added a spoken interaction path to the chat experience:

1. Browser speech recognition captures the user's speech and converts it into text.
2. The recognized text is sent through the same chat flow as typed input.
3. As assistant text arrives, the frontend accumulates it in a speech buffer.
4. The buffer is split into sentence-sized or bounded chunks.
5. Each chunk is sent to `POST /api/tts` to generate audio.
6. Audio promises are queued and played sequentially to avoid overlapping speech.
7. Voice mode can fall back to browser speech if remote TTS fails.

The TTS implementation was developed with Deepgram as the primary provider and Cloudflare Aura as a fallback. Browser speech was also used as a fallback path in the frontend.

### Representative speech chunking pattern

```ts
let speechBuffer = "";

function appendAssistantText(token: string) {
  speechBuffer += token;
  // Extract complete sentences from speechBuffer.
  // Send each complete chunk to the TTS endpoint without waiting
  // for the entire assistant response to finish.
}
```

### Playback queue concept

```ts
while (voiceModeIsActive) {
  const nextAudio = audioQueue.shift();

  if (nextAudio) {
    const audioBlob = await nextAudio.audio;
    await playAudio(audioBlob);
    continue;
  }

  if (streamAndQueueAreFinished) break;
  await waitForMoreAudio();
}
```

**Known development issue:** progressive TTS requests were observed starting while text was still arriving, but the user reported that playback began only after the full answer had appeared. The debugging work added queue wake-up/recheck logic and requested additional timing logs (audio-ready time and playback-request time). This behavior should be treated as still requiring end-to-end verification rather than a confirmed resolved feature.

## 8. Admin dashboard and security

An admin page was added at the `/admin` path. Direct access without a valid login/token produced an `Unauthorized. Please log in again.` response, indicating that the route is protected.

Security practices for continued development:

- Keep authentication checks in the Worker/API, not only in the UI.
- Store secrets as Cloudflare Worker secrets/environment configuration, never in committed frontend files.
- Restrict admin data access to authorized identities.
- Apply visitor/session ownership checks to conversation reads and deletes.
- Avoid logging raw secrets, tokens, or unnecessary personal conversation content.

## 9. Deployment workflow

The project uses Cloudflare Workers for the hosted application/API. The frontend build is produced with Vite and deployed using Wrangler.

### Frontend build and deploy (from Windows PowerShell)

```powershell
cd C:\Users\panwa\MiniGPT-App\MiniGPT-App\frontend
npm run build
npx wrangler deploy
```

Use the command from the frontend directory for frontend-only changes. An API Worker change requires deploying the API Worker from its own configured project/directory and checking the correct Wrangler configuration. Do not deploy the frontend command as a substitute for deploying API code.

### Useful checks after deployment

```powershell
# Check the public frontend in a browser
Start-Process "https://minigpt-app.panwargaurav24.workers.dev"

# Inspect the API root response
Invoke-RestMethod "https://patient-credit-c11dminigpt-api.panwargaurav24.workers.dev/"

# Inspect the currently advertised model list
Invoke-RestMethod "https://patient-credit-c11dminigpt-api.panwargaurav24.workers.dev/api/models"
```

The API hostname or routes may change if the Worker configuration is updated. Confirm them in Cloudflare before relying on these checks.

## 10. Technology stack summary

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React, TypeScript, Vite | Chat UI, state, streaming reader, voice controls |
| API | Cloudflare Workers | Request handling, model invocation, persistence access, TTS routing |
| AI inference | Cloudflare Workers AI, Qwen | Conversational response generation |
| Fine-tuning experiments | Qwen 2.5 0.5B, PEFT, LoRA | Custom V7/V7.1 adapter experiments |
| Database | Cloudflare D1; previously SQLite | Persistent conversations and messages |
| Streaming | Server-Sent Events (SSE) | Incremental assistant response delivery |
| Speech | Deepgram, Cloudflare Aura, browser speech APIs | Speech generation and voice interaction |
| Deployment | Cloudflare, Wrangler | Hosting and deployment |
| Version control | Git, GitHub | Source control and collaboration |

## 11. Suggested source tree for understanding the repository

The original local repository had the following important backend paths:

```text
MiniGPT-App/
  backend/
    app/
      config.py          # Backend settings and model configuration
      database.py        # Local database access in the FastAPI version
      main.py            # FastAPI routes and application entry point
      model_service.py   # Base model and LoRA adapter loading
      schemas.py         # Request/response data models
    models/
      v7/                 # V7 LoRA adapter files
      v7_1/               # V7.1 LoRA adapter files
  frontend/
    src/
      App.tsx             # Main React application/chat experience
      App.css             # Chat interface styling
      main.tsx            # Vite/React entry point
```

The hosted Cloudflare Worker source and Wrangler configuration may live in different paths depending on the final repository layout. Inspect the current repository before assuming the exact Worker filenames.

## 12. What was accomplished

- Built a local FastAPI chatbot around Qwen 2.5 and custom LoRA adapter experiments (V7 and V7.1).
- Built a React/TypeScript chat frontend.
- Moved the public application toward always-online Cloudflare hosting.
- Integrated hosted Qwen inference through Workers AI.
- Implemented incremental response streaming using SSE.
- Added Cloudflare D1 persistence and verified stored test conversation/message records.
- Added voice input and TTS generation with provider fallback paths.
- Added an authenticated admin route/dashboard.
- Deployed the public frontend at the live URL listed at the top of this document.

## 13. Remaining verification / engineering checklist

- [ ] Audit the current GitHub `main` branch and update this document's file paths to match the exact deployed source tree.
- [ ] Verify the exact model ID currently used by production and whether the LoRA fine-tune is attached to the production inference path.
- [ ] Verify all current API route names and request/response schemas.
- [ ] Verify the exact D1 schema and migration files.
- [ ] Test visitor-level conversation isolation with two separate browser sessions.
- [ ] Test admin authorization on every admin API route, not just the page route.
- [ ] Re-test SSE streaming under slow network conditions and confirm cancellation/error handling.
- [ ] Re-test voice playback timing; confirm the first audio chunk starts before the full response is generated.
- [ ] Confirm TTS provider fallback behavior and handle provider timeouts/rate limits.
- [ ] Confirm secrets are stored as Worker secrets and are not committed to GitHub.
- [ ] Add automated tests for API routes, persistence, streaming parsing, and frontend conversation state.

---

## 14. Short project description for portfolio / interviews

MiniGPT is a full-stack AI chatbot built with React and TypeScript, backed by Cloudflare Workers and Qwen inference through Workers AI. It supports incremental response streaming using Server-Sent Events, voice input and text-to-speech, persistent conversations using Cloudflare D1, and a protected admin interface. The project evolved from a local FastAPI/Qwen setup with custom PEFT LoRA adapter experiments into a serverless, publicly hosted application.

**Live demo:** https://minigpt-app.panwargaurav24.workers.dev  
**Source code:** https://github.com/GauravPanwar24/MiniGPT-App
