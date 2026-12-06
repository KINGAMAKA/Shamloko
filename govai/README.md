# GOVAI 3.0 — Zambia's Government AI

GOVAI is a conversational AI assistant with a special focus on Zambia, its people, culture, government, institutions and public systems. The chat should remain open-ended: users can greet it, ask general questions, discuss ideas or steer the conversation toward Zambian public information and services. It must not force a government topic into ordinary conversation.

## What this first demo includes

- Retains the existing mobile-first GOVAI chat interface, voice input/read-out, chat history, guided demo flows and business profile PDF.
- Repositions the product from a three-service assistant to a general conversational assistant with a Zambia specialisation.
- Adds a configurable Supabase Edge Function backend. The browser only receives the Supabase project URL and anon key; AI and web-search secrets stay server-side.
- Adds a Supabase schema for conversations, messages, government knowledge documents, national statistics and government entities.
- Adds optional web research for time-sensitive queries when a Tavily key is configured. The model is instructed to distinguish sourced current information from unverified knowledge.
- Keeps the existing PACRA/TPIN/profile demos as optional guided workflows, not the app's identity.
- Includes a SHAMLOCO integration note and link card snippet. SHAMLOCO itself is not modified because its current source files and final GOVAI URL were not supplied.

## Important: this is a first demo, not a live government platform

- No live government agency APIs are connected. GOVAI cannot submit applications, issue documents, access private citizen records or make official decisions.
- Web search is optional and only runs for requests that appear time-sensitive, and only when `TAVILY_API_KEY` is configured. Search results may be incomplete or wrong; GOVAI must cite sources and encourage official verification.
- The knowledge tables are initially empty. We have created the structure, not populated a verified directory of every ministry, MP, hospital, institution, law or statistic. That information needs to be collected from official sources, dated and maintained.
- The project is independent and is not affiliated with or endorsed by the Government of Zambia.

## 1. Deploy the front end

Upload the contents of this project folder to a GitHub repository and enable GitHub Pages using the included workflow. GOVAI can be deployed independently from SHAMLOCO.

## 2. Create Supabase backend

1. Create a new Supabase project dedicated to GOVAI. Do not reuse SHAMLOCO's database unless there is a deliberate architecture decision to do so.
2. Open **SQL Editor** and run `supabase/migrations/001_govai_core.sql`.
3. Install the Supabase CLI and link the project.
4. Set Edge Function secrets (never add these to `config.js`):

```bash
supabase secrets set AI_API_KEY=YOUR_PROVIDER_KEY
supabase secrets set AI_BASE_URL=https://api.openai.com/v1
supabase secrets set AI_MODEL=gpt-4o-mini
supabase secrets set TAVILY_API_KEY=YOUR_TAVILY_KEY
```

`AI_BASE_URL` and `AI_MODEL` are configurable for compatible providers. Use a provider/model that supports the OpenAI Chat Completions API format. `TAVILY_API_KEY` is optional; without it the assistant can still answer, but must not claim to have performed live web research.

5. Deploy the function:

```bash
supabase functions deploy govai-chat
```

The Supabase CLI automatically provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to deployed functions. Never expose the service-role key in browser code.

## 3. Connect the front end

Edit `config.js` and fill in your Supabase project URL and public anon key:

```js
window.GOVAI_CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT-REF.supabase.co",
  SUPABASE_ANON_KEY: "YOUR_PUBLIC_ANON_KEY",
  CHAT_FUNCTION: "govai-chat",
  ENABLE_CLOUD_CHAT: true
};
```

The public anon key is designed for browser use. Database tables have Row Level Security enabled and no direct client policies; the Edge Function uses the service-role key on the server. Review and strengthen authentication, abuse controls, retention and privacy settings before public launch.

## 4. SHAMLOCO connection

GOVAI should remain a separate app. SHAMLOCO's Service Providers page will simply link to GOVAI's deployed URL. See `SHAMLOCO_INTEGRATION.md`. To edit the exact SHAMLOCO screen, supply its current source ZIP or page files and the final GOVAI URL. Do not merge the two apps' databases or codebases.

## 5. Knowledge build-out plan

Populate the knowledge base in verified batches: (1) constitutional structure, ministries and statutory bodies; (2) current office holders and MPs; (3) government services and procedures; (4) laws and regulations; (5) national budget and economic statistics; (6) health, education, local government and infrastructure directories. Each record should include its source URL, source name, verification date and effective period. Current office holders and statistics need a refresh process.

## Files

- `index.html`, `style.css`, `app.js`, `wizard.js`: front end
- `config.js`: public Supabase configuration (placeholders)
- `supabase/migrations/001_govai_core.sql`: initial database schema
- `supabase/functions/govai-chat/index.ts`: server-side AI and optional web-search gateway
- `SHAMLOCO_INTEGRATION.md`: link integration guide

## Privacy and safety before production

Before collecting real personal information, add user authentication, consent and privacy notices, retention/deletion controls, rate limits, logging with redaction, monitoring, backups, security review and a data-protection assessment. Obtain formal permission and approved API access before connecting to government systems.
