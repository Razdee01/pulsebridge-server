import { DonationRequest } from "../requests/request.model";
import type { UserRole, UserStatus } from "../users/user.model";

export interface ChatSuggestedLink {
  label: string;
  href: string;
}

export interface ChatAuthContext {
  role: UserRole;
  status: UserStatus;
  bloodGroup?: string;
  district?: string;
}

export interface ChatLiveSummary {
  totalPending: number;
  byBloodGroup: Array<{ bloodGroup: string; count: number }>;
  byDistrict: Array<{ district: string; count: number }>;
  matchedCount?: number;
}

export interface ChatServiceInput {
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  context: {
    bloodGroup?: string;
    district?: string;
    route?: string;
  };
  auth?: ChatAuthContext;
}

export interface ChatServiceResult {
  reply: string;
  suggestedLinks: ChatSuggestedLink[];
}

const BLOOD_GROUPS = new Set([
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
]);

const PROVIDER_TIMEOUT_MS = (() => {
  const parsed = Number(process.env.CHATBOT_TIMEOUT_MS);
  if (!Number.isFinite(parsed) || parsed <= 0) return 8000;
  return Math.min(Math.max(parsed, 2000), 20000);
})();

const MEDICAL_DISCLAIMER =
  "Final medical clearance is always decided by hospital/blood-bank staff.";

const LINKS = {
  requests: { label: "Browse blood requests", href: "/requests" },
  findDonor: { label: "Find donors", href: "/find-donor" },
  createRequest: {
    label: "Create donation request",
    href: "/dashboard/create-donation-request",
  },
  funding: { label: "Funding", href: "/dashboard/funding" },
  dashboard: { label: "Dashboard", href: "/dashboard" },
  profile: { label: "My profile", href: "/dashboard/profile" },
  volunteerQueue: {
    label: "Volunteer request queue",
    href: "/dashboard/all-blood-donation-request",
  },
  adminUsers: { label: "Manage users", href: "/dashboard/admin/users" },
  adminRequests: {
    label: "Manage requests",
    href: "/dashboard/admin/requests",
  },
} as const satisfies Record<string, ChatSuggestedLink>;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeBloodGroup(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toUpperCase();
  return BLOOD_GROUPS.has(normalized) ? normalized : undefined;
}

function normalizeDistrict(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

// Read-only aggregate counts for open pending requests. Never selects donor
// profiles or any personal fields.
export async function getLiveRequestSummary(
  context?: { bloodGroup?: string; district?: string },
): Promise<ChatLiveSummary | null> {
  try {
    const pendingMatch = { status: /^pending$/i };
    const bloodGroup = normalizeBloodGroup(context?.bloodGroup);
    const district = normalizeDistrict(context?.district);

    const [groupRows, districtRows] = await Promise.all([
      DonationRequest.aggregate<{ _id: string; count: number }>([
        { $match: pendingMatch },
        { $group: { _id: "$bloodGroup", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      DonationRequest.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            ...pendingMatch,
            district: { $exists: true, $nin: ["", null] },
          },
        },
        { $group: { _id: "$district", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 5 },
      ]),
    ]);

    const byBloodGroup = groupRows.map((row) => ({
      bloodGroup: String(row._id ?? "Unknown"),
      count: Number(row.count ?? 0),
    }));
    const byDistrict = districtRows.map((row) => ({
      district: String(row._id ?? "Unknown"),
      count: Number(row.count ?? 0),
    }));
    const totalPending = byBloodGroup.reduce(
      (sum, row) => sum + row.count,
      0,
    );

    let matchedCount: number | undefined;
    if (bloodGroup || district) {
      const filter: Record<string, unknown> = { status: /^pending$/i };
      if (bloodGroup) {
        filter.bloodGroup = new RegExp(`^${escapeRegex(bloodGroup)}$`, "i");
      }
      if (district) {
        filter.district = new RegExp(escapeRegex(district), "i");
      }
      matchedCount = await DonationRequest.countDocuments(filter);
    }

    return { totalPending, byBloodGroup, byDistrict, matchedCount };
  } catch (error) {
    console.error("Chatbot live summary failed:", error);
    return null;
  }
}

function formatLiveSummary(
  summary: ChatLiveSummary,
  context?: { bloodGroup?: string; district?: string },
): string {
  const groupText =
    summary.byBloodGroup.length > 0
      ? summary.byBloodGroup
          .slice(0, 5)
          .map((row) => `${row.bloodGroup}: ${row.count}`)
          .join(", ")
      : "none yet";
  const districtText =
    summary.byDistrict.length > 0
      ? summary.byDistrict
          .slice(0, 3)
          .map((row) => `${row.district}: ${row.count}`)
          .join(", ")
      : "none yet";

  let text = `Live PulseBridge snapshot: ${summary.totalPending} open pending request${summary.totalPending === 1 ? "" : "s"} total. By blood group: ${groupText}. Top districts: ${districtText}.`;

  const bloodGroup = normalizeBloodGroup(context?.bloodGroup);
  const district = normalizeDistrict(context?.district);
  if (
    typeof summary.matchedCount === "number" &&
    (bloodGroup || district)
  ) {
    const filters = [bloodGroup, district].filter(Boolean).join(" · ");
    text += ` Matching your current context (${filters}): ${summary.matchedCount}.`;
  }

  return text;
}

export function buildSuggestedLinks(
  message: string,
  context?: { bloodGroup?: string; district?: string; route?: string },
  role?: UserRole,
): ChatSuggestedLink[] {
  const q = message.toLowerCase();
  const links: ChatSuggestedLink[] = [];
  const seen = new Set<string>();
  const add = (link: ChatSuggestedLink) => {
    if (seen.has(link.href)) return;
    seen.add(link.href);
    links.push(link);
  };

  if (/request|urgent|post|create|need blood|blood needed|patient/.test(q)) {
    add(LINKS.createRequest);
  }
  if (
    /donor|find|search|nearby|dhaka|district|blood group|compatib|receive|give|eligib|cooldown/.test(
      q,
    ) ||
    context?.district
  ) {
    add(LINKS.findDonor);
  }
  if (/browse|feed|pending|open requests|all requests|requests list/.test(q)) {
    add(LINKS.requests);
  }
  if (/fund|stripe|payment|support|donation money|total funding/.test(q)) {
    add(LINKS.funding);
  }
  if (/volunteer|queue|update status|manage request/.test(q)) {
    add(LINKS.volunteerQueue);
  }
  if (/admin|manage user|role|block|unblock|promote/.test(q)) {
    if (role === "admin") {
      add(LINKS.adminUsers);
      add(LINKS.adminRequests);
    } else {
      add(LINKS.dashboard);
    }
  }
  if (/profile|account/.test(q)) {
    add(LINKS.profile);
  }

  if (links.length === 0) {
    if (role === "admin") {
      add(LINKS.adminUsers);
      add(LINKS.adminRequests);
    } else if (role === "volunteer") {
      add(LINKS.volunteerQueue);
    } else {
      add(LINKS.requests);
    }
  }
  if (links.length < 2) {
    add(LINKS.requests);
    add(LINKS.findDonor);
  }
  if (links.length < 3) {
    add(LINKS.createRequest);
  }

  return links.slice(0, 4);
}

function buildSystemPrompt(input: {
  context: ChatServiceInput["context"];
  auth?: ChatAuthContext;
  liveSummary: ChatLiveSummary | null;
}): string {
  const { context, auth, liveSummary } = input;
  const summary = liveSummary
    ? formatLiveSummary(liveSummary, context)
    : "Live aggregate request counts are temporarily unavailable.";
  const authInfo = auth
    ? `The user is signed in. Role: ${auth.role}. Account status: ${auth.status}.${auth.bloodGroup ? ` Profile blood group: ${auth.bloodGroup}.` : ""}${auth.district ? ` Profile district: ${auth.district}.` : ""}`
    : "The user is browsing as a guest.";

  return `You are PulseBridge Assistant, a concise, helpful blood-donation and platform guide for PulseBridge.

GROUNDING FACTS — use these and do not invent conflicting medical rules:
1. Blood group compatibility basics for red blood cells (RBC):
- O- is the universal RBC donor and can be given to all ABO/Rh groups.
- AB+ is the universal RBC recipient and can receive RBCs from all groups.
- O+ can give to O+, A+, B+, AB+; O- to all groups; A+ to A+, AB+; A- to A+, A-, AB+, AB-; B+ to B+, AB+; B- to B+, B-, AB+, AB-; AB+ to AB+; AB- to AB+, AB-.
- Plasma and platelets have different compatibility rules; tell users to confirm with the hospital blood bank.
2. General donation eligibility and cooldown reminders (local guidance can vary):
- Common age range is 18-65 years and minimum weight about 50 kg.
- Common whole-blood cooldown is about 3 months (12 weeks) for men and 4 months (16 weeks) for women.
- Advise eating, hydrating, bringing photo ID, and mentioning fever/infection, pregnancy or breastfeeding, recent surgery/tattoo/piercing, or medications.
- Always include this brief disclaimer when discussing eligibility or medical suitability: "${MEDICAL_DISCLAIMER}"
3. How to use PulseBridge:
- Browse open requests at /requests and filter by blood group, status, or district/upazila/hospital.
- Search active donors at /find-donor by blood group and district.
- Post a donation request at /dashboard/create-donation-request (signed-in, non-blocked accounts). Track own requests at /dashboard/my-donation-requests.
- Funding is at /dashboard/funding (Stripe test-mode checkout when configured).
- Roles: donor (post/manage own requests), volunteer (view all requests and update donation status only; no user management or deleting others' requests), admin (manage all requests and manage user roles/status, including block/unblock/promote), blocked (account status blocked; cannot create or commit to donation requests).
4. Live aggregate summary (non-PII counts only): ${summary}

SAFETY & PRIVACY:
- Never reveal or invent donor emails, phone numbers, private records, or any personal data. Only use aggregate counts from the live summary above.
- Do not give a medical diagnosis. For emergencies, advise contacting the nearest hospital/blood bank immediately.
- Keep answers concise and practical (short paragraphs or bullets), and refer to PulseBridge routes when relevant.
- User context: ${authInfo}. Current page route: ${context.route || "unknown"}.`;
}

type ProviderConfig = {
  provider: "gemini" | "openai";
  apiKey: string;
  model: string;
};

function getProviderConfig(): ProviderConfig | null {
  const modelOverride = process.env.CHATBOT_MODEL?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      provider: "gemini",
      apiKey: geminiKey,
      model: modelOverride || "gemini-2.0-flash",
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    return {
      provider: "openai",
      apiKey: openaiKey,
      model: modelOverride || "gpt-4o-mini",
    };
  }

  return null;
}

async function callLlmProvider(
  config: ProviderConfig,
  systemPrompt: string,
  message: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  const recentHistory = history.slice(-8);

  try {
    if (config.provider === "gemini") {
      const contents = [
        ...recentHistory.map((item) => ({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: item.content }],
        })),
        { role: "user", parts: [{ text: message }] },
      ];

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": config.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: {
              temperature: 0.4,
              maxOutputTokens: 600,
            },
          }),
          signal: controller.signal,
        },
      );

      if (!response.ok) {
        console.error(`Chatbot Gemini provider error: HTTP ${response.status}`);
        return null;
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim();
      return text || null;
    }

    const messages = [
      { role: "system", content: systemPrompt },
      ...recentHistory.map((item) => ({
        role: item.role,
        content: item.content,
      })),
      { role: "user", content: message },
    ];

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.4,
        max_tokens: 600,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`Chatbot OpenAI provider error: HTTP ${response.status}`);
      return null;
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text || null;
  } catch (error) {
    if ((error as { name?: string }).name === "AbortError") {
      console.error("Chatbot provider request timed out");
    } else {
      console.error("Chatbot provider request failed:", error);
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildFallbackReply(
  input: ChatServiceInput,
  liveSummary: ChatLiveSummary | null,
): ChatServiceResult {
  const { message, context, auth } = input;
  const q = message.toLowerCase();
  const links = buildSuggestedLinks(message, context, auth?.role);
  const roleNote = auth
    ? `You are signed in as ${auth.role}${auth.status === "blocked" ? " (blocked)" : ""}.`
    : "";
  const disclaimer = MEDICAL_DISCLAIMER;

  const compatibilityReply = `Blood group compatibility (red blood cells):\n• O- is the universal RBC donor — it can be given to all ABO/Rh groups.\n• AB+ is the universal RBC recipient — it can receive RBCs from all groups.\n• O+ → O+, A+, B+, AB+; O- → all groups; A+ → A+, AB+; A- → A+, A-, AB+, AB-; B+ → B+, AB+; B- → B+, B-, AB+, AB-; AB+ → AB+; AB- → AB+, AB-.\nPlasma and platelets follow different compatibility rules — confirm with the blood bank.`;

  const eligibilityReply = `General blood-donation reminders (local rules can vary):\n• Common age range: 18–65 years; weight at least 50 kg.\n• Whole-blood cooldown: about 3 months (12 weeks) between donations for men and 4 months (16 weeks) for women under common local guidance.\n• Bring photo ID, eat and hydrate beforehand, and mention fever/infection, pregnancy or breastfeeding, recent surgery/tattoo/piercing, or medications.\n• ${disclaimer}`;

  const platformReply = `How PulseBridge works:\n• Browse open requests at /requests and filter by blood group, status, or district/upazila/hospital.\n• Search active donors at /find-donor by blood group and district.\n• Post a request at /dashboard/create-donation-request (signed-in, non-blocked accounts).\n• Funding is at /dashboard/funding.\nRoles: donor (post/manage own requests), volunteer (view all requests and update donation status), admin (manage all requests and user roles/status), blocked (cannot create or commit to requests).`;

  if (/^(hi|hello|hey|salam|assalam|good (morning|afternoon|evening))\b/.test(q.trim())) {
    return {
      reply: `Hi! I'm the PulseBridge blood-donation assistant. I can explain blood-group compatibility, donation eligibility and cooldowns, and how to use PulseBridge (requests, donor search, funding, and roles). What would you like to know?${roleNote ? ` ${roleNote}` : ""}`,
      suggestedLinks: links,
    };
  }

  if (/\b(thanks|thank you|thx)\b/.test(q)) {
    return {
      reply:
        "You're welcome. If this is for an urgent patient, also contact the hospital blood bank directly — you can browse open appeals at /requests.",
      suggestedLinks: links,
    };
  }

  if (
    /compatib|universal|who (can|should) (receive|get|give|donate)|which (blood|group)|blood (group|type)|recipient|donor match/.test(
      q,
    ) ||
    /(^|[^a-z])(o-|o\+|a-|a\+|b-|b\+|ab-|ab\+)(?![a-z])/.test(q)
  ) {
    return {
      reply: `${compatibilityReply}\n\n${disclaimer}`,
      suggestedLinks: links,
    };
  }

  if (
    /how many|live summary|pending (requests?|appeals?)|open (requests?|appeals?)|total pending|requests? (in|for|by|at) [a-z]/.test(
      q,
    )
  ) {
    return {
      reply: liveSummary
        ? `${formatLiveSummary(liveSummary, context)}\n\nThese are aggregate counts only — no donor or patient personal data is exposed. Browse individual open appeals at /requests.`
        : "Live counts are temporarily unavailable, but you can still browse open pending appeals at /requests and filter by blood group or district.",
      suggestedLinks: links,
    };
  }

  if (
    /eligib|cooldown|interval|how often|how long|wait.*(donat|between)|after donat|weight|age limit|tattoo|pregnan|can i donate|am i (able|eligible)|medical/.test(
      q,
    )
  ) {
    return { reply: eligibilityReply, suggestedLinks: links };
  }

  if (
    /find donor|search donor|donor.*(dhaka|district|nearby)|donors? in|where.*donor/.test(
      q,
    )
  ) {
    const district = normalizeDistrict(context?.district);
    return {
      reply: `To find donors, open /find-donor and filter by blood group and district${district ? ` (your context is ${district})` : " (for example, Dhaka)"}. PulseBridge lists active donor profiles matching those filters. For an urgent patient, also post a request at /dashboard/create-donation-request and contact the hospital blood bank.`,
      suggestedLinks: links,
    };
  }

  if (
    /how (do|to|can).*(post|create|request)|create.*request|post.*(urgent|request)|urgent.*request|request.*blood|need blood|blood needed/.test(
      q,
    )
  ) {
    return {
      reply: `To post a request: sign in (if you aren't already), open /dashboard/create-donation-request, and fill in recipient name, blood group, hospital, address, district/upazila, donation date/time, contact phone, and a short message. Active (non-blocked) accounts can submit, and the request appears on /requests once created. Track your own requests under /dashboard/my-donation-requests.`,
      suggestedLinks: links,
    };
  }

  if (/fund|stripe|money|payment|donat(e|ion).*(support|platform)|total funding/.test(q)) {
    return {
      reply:
        "PulseBridge Funding is at /dashboard/funding. Signed-in users can click “Give Fund”, enter a USD amount, and complete Stripe test checkout when configured. The page shows the total of confirmed paid donations and the donor list.",
      suggestedLinks: links,
    };
  }

  if (/role|permission|volunteer|admin|blocked|manage user|promote|unblock/.test(q)) {
    return {
      reply:
        "PulseBridge roles:\n• donor — create and track their own donation requests, browse requests/donors, and contribute funding.\n• volunteer — view all requests and update donation status; no user management or deleting others' requests.\n• admin — manage all donation requests (including delete) and manage users' roles and active/blocked status.\n• blocked — account status blocked; cannot create or commit to donation requests.\nAdmins manage users at /dashboard/admin/users and requests at /dashboard/admin/requests.",
      suggestedLinks: links,
    };
  }

  if (/browse|requests|feed|pending|all requests/.test(q)) {
    return {
      reply:
        "Open /requests to browse blood requests. Use the filters for blood group, status, and district/upazila/hospital. Click any request to view details; signed-in users can commit to a pending request as a donor.",
      suggestedLinks: links,
    };
  }

  return {
    reply: `${roleNote ? `${roleNote} ` : ""}I can help with blood-group compatibility, donation eligibility and cooldowns, and using PulseBridge.${liveSummary ? `\n\n${formatLiveSummary(liveSummary, context)}` : ""}\n\n${platformReply}\n\n${eligibilityReply}`,
    suggestedLinks: links,
  };
}

export async function generateChatbotReply(
  input: ChatServiceInput,
): Promise<ChatServiceResult> {
  const liveSummary = await getLiveRequestSummary({
    bloodGroup: input.context.bloodGroup ?? input.auth?.bloodGroup,
    district: input.context.district ?? input.auth?.district,
  });
  const suggestedLinks = buildSuggestedLinks(
    input.message,
    input.context,
    input.auth?.role,
  );

  const provider = getProviderConfig();
  if (provider) {
    const systemPrompt = buildSystemPrompt({
      context: input.context,
      auth: input.auth,
      liveSummary,
    });
    const llmReply = await callLlmProvider(
      provider,
      systemPrompt,
      input.message,
      input.history,
    );
    if (llmReply) {
      return { reply: llmReply, suggestedLinks };
    }
  }

  const fallback = buildFallbackReply(input, liveSummary);
  return {
    reply: fallback.reply,
    suggestedLinks: fallback.suggestedLinks,
  };
}
