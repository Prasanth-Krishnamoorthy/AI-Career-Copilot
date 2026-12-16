
export default async function handler(req, res) {
  // Allow only POST requests
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {
    // Get input from frontend
    const { resume, jobDesc, systemPrompt } = req.body || {};

    // Validate input
    if (
      typeof resume !== "string" ||
      typeof jobDesc !== "string" ||
      typeof systemPrompt !== "string" ||
      !resume.trim() ||
      !jobDesc.trim() ||
      !systemPrompt.trim()
    ) {
      return res.status(400).json({
        error: "Resume, job description, and system prompt are required."
      });
    }

    // Get API key securely from Vercel
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Gemini API key is not configured."
      });
    }

    // Prepare user prompt
    const userPrompt = `
Resume:
${resume}

Job Description:
${jobDesc}

Return only a valid JSON object.
Do not include Markdown code fences or additional explanations.
Follow the exact JSON fields defined in the system prompt.
`;

    // Gemini API URL
    const apiUrl =
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

    let response;
    let data;

    // Retry temporary errors up to 3 attempts
    for (let attempt = 0; attempt < 3; attempt++) {
      response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: systemPrompt + "\n\n" + userPrompt
            }]
          }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 4096,
            responseMimeType: "application/json"
          }
        })
      });

      data = await response.json();

      // Stop retrying if successful
      if (response.ok) {
        break;
      }

      // Retry only temporary errors
      const retryableErrors = [
        408, 429, 500, 502, 503, 504
      ];

      if (
        !retryableErrors.includes(response.status) ||
        attempt === 2
      ) {
        return res.status(response.status).json({
          error:
            data.error?.message ||
            "Gemini API request failed."
        });
      }

      // Exponential backoff
      await new Promise(resolve =>
        setTimeout(resolve, 1200 * (2 ** attempt))
      );
    }

    // Extract Gemini response
    const aiResponse =
      data?.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("")
        .trim();

    if (!aiResponse) {
      return res.status(502).json({
        error: "Gemini returned an empty response. Please try again."
      });
    }

    // Clean possible Markdown code fences
    const cleanedResponse = aiResponse
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    // Validate JSON
    let parsedResult;

    try {
      parsedResult = JSON.parse(cleanedResponse);
    } catch (error) {
      console.error("Invalid Gemini JSON response.");
      return res.status(502).json({
        error: "Gemini returned invalid JSON. Please try again."
      });
    }

    // Ensure the response is a JSON object
    if (
      parsedResult === null ||
      typeof parsedResult !== "object" ||
      Array.isArray(parsedResult)
    ) {
      return res.status(502).json({
        error: "Gemini did not return a valid JSON object."
      });
    }

    // Send validated JSON to frontend
    return res.status(200).json({
      result: JSON.stringify(parsedResult)
    });

  } catch (error) {
    console.error("Backend error:", error.message);

    return res.status(500).json({
      error: "Internal server error. Please try again."
    });
  }
}
