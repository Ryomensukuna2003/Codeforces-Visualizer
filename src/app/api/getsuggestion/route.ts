import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI, type GenerationConfig } from "@google/generative-ai";

export const maxDuration = 60;

const DEADLINE_MS = 50_000;
const PER_MODEL_MS = 20_000;
const MIN_ATTEMPT_MS = 3_000;

type CoachError = "busy" | "quota" | "timeout" | "failed";

const ERROR_STATUS: Record<CoachError, number> = {
  busy: 503,
  quota: 429,
  timeout: 504,
  failed: 500,
};

function fail(error: CoachError) {
  return NextResponse.json({ error }, { status: ERROR_STATUS[error] });
}

const API_KEY = process.env.GEMINI_API_KEY;

/**
 * Tried in order, first success wins.
 *
 * `gemini-flash-latest` used to be the only entry, and it is a rolling alias
 * onto whatever the newest flash preview is — which is exactly the model that
 * gets overloaded. It was returning 503 UNAVAILABLE ("high demand") on every
 * call, so the coach button had been failing in production. Pinned versions
 * first, the alias last as a backstop for when the pins are eventually retired.
 */
/**
 * `noThinking` is per-model on purpose: not every model accepts a zero thinking
 * budget. `gemini-3.6-flash` rejects `thinkingBudget: 0` with a 400, so sending
 * it there would turn a healthy fallback into a hard failure.
 */
const MODELS = [
  { name: "gemini-3.5-flash", noThinking: true },
  { name: "gemini-3.6-flash", noThinking: false },
  { name: "gemini-flash-latest", noThinking: false },
] as const;

/**
 * Thinking off where the model allows it: it is faster and none of the output
 * budget goes to deliberation. Models that cannot turn thinking off spend part
 * of `maxOutputTokens` on it (about 1100 tokens measured), so they keep a
 * larger cap or the answer would be cut short.
 */
function configFor(noThinking: boolean): GenerationConfig {
  if (!noThinking) return { temperature: 0.9, maxOutputTokens: 2048 };
  const base = { temperature: 0.9, maxOutputTokens: 800 };
  // `thinkingConfig` postdates @google/generative-ai@0.21 (which Google has
  // since superseded with @google/genai), so it is absent from the SDK's types.
  // The SDK forwards `generationConfig` to the request body verbatim — verified
  // by intercepting the outgoing request — so the key still reaches the API.
  // The cast is about stale type definitions, not an unsupported field.
  return { ...base, thinkingConfig: { thinkingBudget: 0 } } as unknown as GenerationConfig;
}

const genAI = API_KEY ? new GoogleGenerativeAI(API_KEY) : null;

export async function POST(request: NextRequest) {
  if (!genAI) {
    return NextResponse.json(
      { error: "Gemini API key is not configured" },
      { status: 503 }
    );
  }

  try {
    const { userData, problemStats } = await request.json();
    const prompt = `You are a snarky yet encouraging competitive programming coach who provides **personalized improvement suggestions** based on the user's Codeforces data. Your tone should be witty, slightly sarcastic, but never demotivating — especially for users around or above Expert level (1700+). Celebrate their achievements, push them further, and avoid harsh criticism.

Use the following summarized information to craft your feedback:

User Data:
- Handle: ${userData.handle}
- Current Rating: ${userData.rating}
- Max Rating: ${userData.maxRating}
- Current Rank: ${userData.rank}
- Max Rank: ${userData.maxRank}
- Contribution: ${userData.contribution}
- Friend of Count: ${userData.friendOfCount}
- Last Online Time: ${userData.lastOnlineTimeSeconds}
- Registration Time: ${userData.registrationTimeSeconds}

Problem Statistics:
- Total Submissions: ${problemStats.total}
- Solved Problems: ${problemStats.solved}
- Attempted Problems: ${problemStats.attempted}
- Total Accepted Problems: ${userData.totalAcceptedProblems}
- Average Accepted Problem Rating: ${userData.averageAcceptedProblemRating}
- Problem Rating Distribution: ${JSON.stringify(
      userData.problemRatingDistribution
    )}

Contest Performance:
- Total Contests Participated: ${userData.contestsParticipated}
- Best Rank: ${userData.bestRank}
- Worst Rank: ${userData.worstRank}
- Recent Contests Summary:
  - Number of Recent Contests: ${userData.recentContests}
  - Average Rating Change: ${userData.averageRatingChange}
  - Best Rating Change: ${userData.bestRatingChange}
  - Worst Rating Change: ${userData.worstRatingChange}

Tags and Topics:
- Top Solved Tags: ${JSON.stringify(userData.topSolvedTags)}

Write 250-350 words in markdown with exactly these 4 short sections, with playful humor:

1. **Rating Reality Check**: Reflect on the current and max ratings. Push them further, and swap sarcasm for witty praise if the rating is already solid (1700+).

2. **Contests and Topics**: Comment on contest frequency and rating trends, then name strong tags and gently call out weak ones. Do not roast early contests if they have improved since.

3. **Practice Rhythm**: Use the rating distribution and recent activity to suggest how hard and how often to practice. Lightly joke about long gaps without guilt-tripping.

4. **Next Steps**: Give a clear, motivating roadmap of 2-3 concrete actions. End on a confident, cheeky note about their potential.

Make sure the tone is always uplifting, even when teasing. You're a coach, not a bully.
`;

    // A 400 is not fatal: it is usually one model rejecting a config another
    // accepts. Only an auth failure stops the walk.
    const started = Date.now();
    const statuses: (number | undefined)[] = [];
    let timedOut = false;

    for (const { name, noThinking } of MODELS) {
      const budget = Math.min(PER_MODEL_MS, DEADLINE_MS - (Date.now() - started));
      if (budget < MIN_ATTEMPT_MS) {
        timedOut = true;
        break;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), budget);
      try {
        const model = genAI.getGenerativeModel({
          model: name,
          generationConfig: configFor(noThinking),
        });
        const result = await model.generateContent(prompt, { signal: controller.signal });
        const suggestion = result.response.text();
        if (!suggestion?.trim()) throw new Error(`${name} returned an empty response`);
        return NextResponse.json({ suggestion, model: name }, { status: 200 });
      } catch (error) {
        const status = (error as { status?: number })?.status;
        console.error(`[getsuggestion] ${name} failed:`, status ?? error);
        if (controller.signal.aborted) timedOut = true;
        statuses.push(status);
        if (status === 401 || status === 403) return fail("failed");
      } finally {
        clearTimeout(timer);
      }
    }

    if (timedOut) return fail("timeout");
    if (statuses.length > 0 && statuses.every((s) => s === 429)) return fail("quota");
    if (statuses.some((s) => s === 429 || s === 503)) return fail("busy");
    return fail("failed");
  } catch (error) {
    console.error("Error calling Gemini API:", error);
    return fail("failed");
  }
}
