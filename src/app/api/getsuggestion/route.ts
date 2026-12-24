import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI, type GenerationConfig } from "@google/generative-ai";

export const maxDuration = 60;

const DEADLINE_MS = 50_000;
const PER_MODEL_MS = 20_000;
const MIN_ATTEMPT_MS = 3_000;
const MIN_COMPLETE_CHARS = 600;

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
 * Tried in order, first success wins. Fast models first, since a lite model
 * answers in about 5 s; each model also has its own daily free quota.
 *
 * `gemini-flash-latest` is a rolling alias onto whatever the newest flash
 * preview is, which is the model that gets overloaded, so it stays last as a
 * backstop for when the pins are retired.
 *
 * `thinking` is per-model because each family accepts a different setting:
 * the lite models reject `thinkingBudget: 0` with a 400 and want
 * `thinkingLevel: "minimal"`, while `gemini-3.5-flash` takes a zero budget.
 * Models with no thinking setting spend part of `maxOutputTokens` on thinking
 * (about 1100 tokens measured), so they keep a larger cap.
 */
const MODELS: readonly {
  name: string;
  thinking?: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
}[] = [
  { name: "gemini-3.5-flash-lite", thinking: { thinkingLevel: "minimal" }, maxOutputTokens: 1024, timeoutMs: 15_000 },
  { name: "gemini-3.1-flash-lite", thinking: { thinkingLevel: "minimal" }, maxOutputTokens: 1024, timeoutMs: 15_000 },
  { name: "gemini-3.5-flash", thinking: { thinkingBudget: 0 }, maxOutputTokens: 1024, timeoutMs: PER_MODEL_MS },
  { name: "gemini-flash-latest", maxOutputTokens: 2048, timeoutMs: PER_MODEL_MS },
];

function configFor(m: (typeof MODELS)[number]): GenerationConfig {
  const base = { temperature: 0.9, maxOutputTokens: m.maxOutputTokens };
  if (!m.thinking) return base;
  // `thinkingConfig` postdates @google/generative-ai@0.21, so it is absent from
  // the SDK's types. The SDK forwards `generationConfig` to the request body
  // verbatim, so the key still reaches the API.
  return { ...base, thinkingConfig: m.thinking } as unknown as GenerationConfig;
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

Write at most 300 words in markdown with exactly these 4 short sections, with playful humor:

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

    for (const m of MODELS) {
      const { name } = m;
      if (request.signal.aborted) return fail("failed");
      const budget = Math.min(m.timeoutMs, DEADLINE_MS - (Date.now() - started));
      if (budget < MIN_ATTEMPT_MS) {
        timedOut = true;
        break;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), budget);
      const onClientAbort = () => controller.abort();
      request.signal.addEventListener("abort", onClientAbort, { once: true });
      try {
        const model = genAI.getGenerativeModel({
          model: name,
          generationConfig: configFor(m),
        });
        const result = await model.generateContent(prompt, { signal: controller.signal });
        const suggestion = result.response.text();
        const finish = result.response.candidates?.[0]?.finishReason;
        if (finish === "MAX_TOKENS" && suggestion.trim().length < MIN_COMPLETE_CHARS) {
          throw new Error(`${name} hit the token cap with a short answer`);
        }
        if (!suggestion?.trim()) throw new Error(`${name} returned an empty response`);
        return NextResponse.json({ suggestion, model: name }, { status: 200 });
      } catch (error) {
        if (request.signal.aborted) return fail("failed");
        const status = (error as { status?: number })?.status;
        console.error(`[getsuggestion] ${name} failed:`, status ?? error);
        if (controller.signal.aborted) timedOut = true;
        statuses.push(status);
        if (status === 401 || status === 403) return fail("failed");
      } finally {
        clearTimeout(timer);
        request.signal.removeEventListener("abort", onClientAbort);
      }
    }

    const lastStatus = statuses[statuses.length - 1];
    if (timedOut && lastStatus !== 429) return fail("timeout");
    if (statuses.length > 0 && statuses.every((s) => s === 429)) return fail("quota");
    if (statuses.some((s) => s === 429 || s === 503)) return fail("busy");
    return fail("failed");
  } catch (error) {
    console.error("Error calling Gemini API:", error);
    return fail("failed");
  }
}
