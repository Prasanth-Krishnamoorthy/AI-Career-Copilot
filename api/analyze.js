
export default async function handler(req, res) {
  // Allow only POST requests
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {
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

    // Get secret key from Vercel environment variables
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Gemini API key is not configured on the server."
      });
    }

    const userPrompt = `Resume:\n${resume}\n\nJob Description:\n${jobDesc}\n\nProvide your analysis as a JSON object with the exact fields specified.`;

    // Call Gemini securely from the server
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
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
  temperature: 0.3,
  maxOutputTokens: 2048,
  responseMimeType: "application/json"
}
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || "Gemini API request failed."
      });
    }

    const aiResponse =
      data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!aiResponse) {
      return res.status(502).json({
        error: "Empty response from Gemini."
      });
    }

    return res.status(200).json({
      result: aiResponse
    });

  } catch (error) {
    console.error("Backend error:", error);

    return res.status(500).json({
      error: "Internal server error."
    });
  }
}
