# «Үнем» ЖИ-сервері (Supabase UNEM жобасы)

Қолданушы кілт енгізбей-ақ ЖИ істеуі үшін. Кілттер тек сіздің UNEM жобаңыздың Secrets-інде тұрады, мұғалімдер жобасымен араласпайды.

1. **SQL.** UNEM жобасы → SQL Editor → `server/unem-ai.sql` мазмұнын қойып, Run.
2. **Функция.** Edge Functions → Create a new function → аты `unem-ai` → `server/unem-ai/index.ts` мазмұнын қойып, Deploy.
   **Verify JWT** — өшіру (Off): қолданушы кіру жасамайды, қорғаныс құрылғы/IP/жалпы күндік лимитпен.
3. **Secrets** (Edge Functions → Secrets): `GROQ_API_KEY`, `GEMINI_API_KEY`. Екінші кілттер болса: `GROQ_API_KEY_2`, `GEMINI_API_KEY_2`.
   Қосымша (міндетті емес): `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`.
   Лимиттерді өзгерту: `UNEM_LIMIT_DEVICE` (120), `UNEM_LIMIT_IP` (250), `UNEM_LIMIT_ALL` (3000).
4. Жобаның URL-ін (`https://<ref>.supabase.co`) қосымшадағы `SRV_URL` және Android `HTTP_HOSTS` ішіне қою керек.
