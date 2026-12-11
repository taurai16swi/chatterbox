# Kyle architecture (MVP)

Kyle is a Chatterbox feature, not a separate app. The first implementation uses the existing Next.js server routes and authenticated Supabase session, plus Google Gemini through a small provider adapter. It adds no paid service dependency.

## Request path

1. The signed-in user opens the Kyle section in the Chatterbox app.
2. The user explicitly opts in to the Gemini free tier before any message is sent to Google. The key is read only by the server from `KYLE_GEMINI_API_KEY`.
3. `/api/v1/kyle/chat` verifies the Supabase user, the saved consent, message size, conversation ownership, and the per-user daily allowance.
4. `lib/kyle/provider.ts` calls Gemini's Interactions API with Kyle's behavior prompt and at most 12 previous messages. Text replies stream to the browser as server-sent events so the user can read the first words while the rest is generated. Requests set `store: false`; Chatterbox owns the conversation history.
5. The user and assistant messages are saved to Supabase after generation. Replies can point to a specific Kyle message; a same-user foreign key protects the reference. Row-level security limits preferences and conversations to their owner; deleting a conversation cascades to its messages.

## Free MVP controls

- Gemini is configured through server-only `KYLE_PROVIDER`, `KYLE_GEMINI_API_KEY`, and `KYLE_GEMINI_MODEL` variables.
- The model defaults to `gemini-3.5-flash-lite` for faster responses and falls back to `gemini-3.8-flash` if the selected model is unavailable; model availability and free-tier limits are controlled by Google and can change.
- The app adds a 40-message-per-user-per-UTC-day cap as a basic usage guard. It does not promise that Google's separate free-tier limits will always be available.
- User-approved memory is off by default. Users can write, edit, or clear their own short notes; only enabled notes are added to the prompt. Kyle does not silently infer or retain personality traits.
- Free-tier prompts may be used by Google to improve its products. The interface says this before consent and advises users not to send passwords or sensitive personal information.
- The user can explicitly enable **Search references** (Wikipedia and OpenAlex) or **Find books** (Internet Archive and Open Library) for a request. These public catalog and reference APIs require no Chatterbox API key. Query terms and returned excerpts are sent to Gemini only for that searched request; results include links for verification. Internet Archive results identify catalog items, and access depends on each item's availability and rights.
- Kyle renders Markdown and LaTeX, plus Mermaid diagrams when useful. A small set of one-tap prompts opens a short tutor flow for explaining concepts, planning a week, and solving a problem.
- Conversation data is stored in the user's Chatterbox Supabase project and can be deleted one conversation at a time.

## Current boundaries

Kyle supports text and voice-note transcription with the last 12 messages of context. Search is opt-in and limited to the public reference and book catalogs listed above; it is not a general, unrestricted web crawler. It cannot inspect arbitrary web pages, analyze uploaded files, generate images, or take actions in external services. It cites only supplied search results and must say when search did not verify an answer. The companion style is conversational, but Kyle does not claim to be conscious or literally feel emotions.

## Setup

1. Add the migrations `20261211100000_kyle_assistant_core.sql` and `20261211130000_kyle_message_replies.sql` to the Chatterbox Supabase project.
2. Create a Gemini API key in Google AI Studio. Add it as `KYLE_GEMINI_API_KEY` in `frontend/.env.local` and as a server environment variable in Vercel. Keep the name free of `NEXT_PUBLIC_` and never put the value in source code or chat.
3. Set `KYLE_PROVIDER=gemini` and `KYLE_GEMINI_MODEL=gemini-3.5-flash-lite` in both environments.
4. Restart the local frontend after editing `.env.local`; redeploy Vercel after setting its environment variables and applying the database migration.

## Next architecture stages

1. Broaden searchable sources and add safe, user-requested URL reading with server-side host checks and clear citation links.
2. Add upload processing with private storage, file type/size limits, malware scanning, and short-lived signed URLs.
3. Add voice output and image generation behind capability checks and clear provider/privacy disclosures.
4. Add a deletion/export control for all Kyle data and account-level retention settings before inviting broad public use.
