[← Homestead](../README.md)

# Ask: your own AI model

Ask is optional, and everything else works without it. It's a chat panel (a page on phones) that answers questions like "what bills are due this week?" or "when is the loan cleared if we pay £50 more?" from your live numbers, and "what's for dinner this week?", "what do we still need from the shop?" or "what needs doing today?" from the rest of Homestead. Set it up in **Settings → Data**, or with `AI_URL`, `AI_MODEL` and `AI_KEY`.

It works with anything that speaks the OpenAI chat format: [Ollama](https://ollama.com) (`http://<computer>:11434`), LM Studio (`http://<computer>:1234`), llama.cpp, vLLM and most paid services (use the address they give, such as `https://api.example.com/v1`).

- The assistant is called Stead. You can rename it in **Settings → Data**.
- **The model must support tools** (function calling), which is how it looks things up. Answers are only as good as the model and what you've put in Homestead. Bigger models make fewer mistakes, but all of them make some, so check anything important on the page it links to.
- **Ollama**: set `OLLAMA_HOST=0.0.0.0` so Homestead can reach it from another computer or container, and `OLLAMA_CONTEXT_LENGTH=16384` or more, or it forgets the start of the question and may make things up (its usual 4,096 is too small, and Homestead warns you). Only do this on a network you trust, because Ollama has no password.
- **Homestead in Docker, model on the same computer**: use `http://host.docker.internal:11434`. The compose files here already allow it.
- **Privacy**: a model on your own network keeps everything at home. A paid service sees your questions and the figures it looks up. Private lists and pots are never included, and chats are kept only in the browser you used (the last 20), not on the server or in backups.
- It can only read. With sign-in off, anyone who can open Homestead can use it.
