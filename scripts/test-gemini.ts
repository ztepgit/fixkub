
import "dotenv/config";

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model =
    process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";

  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY");
  }

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  console.log("Testing Gemini REST API");
  console.log("Model:", model);

  const startedAt = Date.now();

  try {
    const response = await fetch(
      `${url}?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: "Reply with exactly OK." }],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 32,
          },
        }),
        signal: AbortSignal.timeout(70000),
      }
    );

    const elapsed = Date.now() - startedAt;
    const body = await response.text();

    console.log("HTTP Status:", response.status);
    console.log("Elapsed:", `${elapsed} ms`);
    console.log("Response:", body.slice(0, 1500));
  } catch (error) {
    console.error("Request failed");
    console.error("Elapsed:", `${Date.now() - startedAt} ms`);

    if (error instanceof Error) {
      console.error("Error name:", error.name);
      console.error("Error message:", error.message);
    }
  }
}

main().catch(console.error);
