export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "Некорректный JSON-запрос." }, 400); }
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 2000) return json({ error: "Вопрос должен содержать от 1 до 2000 символов." }, 400);
  if (!env.GEMINI_API_KEY) return json({ error: "AI ещё не настроен: добавьте GEMINI_API_KEY в секреты Cloudflare Pages." }, 503);
  const model = env.GEMINI_MODEL || "gemini-2.5-flash";
  const prompt = `Ты — NEXORA Assistant, аналитический помощник для производственного OEE-прототипа. Отвечай по-русски, ясно и структурированно. Разделяй факты из переданного контекста, предположения и рекомендации. Не выдумывай данные и не выдавай демонстрационные показатели за реальные. Если информации недостаточно — скажи об этом. Не давай инструкции по обходу защит, блокировок, аварийных остановов или самостоятельному опасному ремонту оборудования; направляй такие вопросы к квалифицированному персоналу. Контекст: ${JSON.stringify(body.context || {})}\nВопрос пользователя: ${question}`;
  let upstream;
  try {
    upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 900 } })
    });
  } catch { return json({ error: "Не удалось связаться с AI-провайдером. Проверьте соединение и настройки." }, 502); }
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return json({ error: upstream.status === 429 ? "Лимит AI-запросов исчерпан. Попробуйте позже." : `AI-провайдер вернул ошибку (${upstream.status}). Проверьте ключ и модель.` }, upstream.status === 429 ? 429 : 502);
  const answer = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("\n").trim();
  if (!answer) return json({ error: "AI не вернул текстовый ответ." }, 502);
  return json({ answer });
}
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }); }
