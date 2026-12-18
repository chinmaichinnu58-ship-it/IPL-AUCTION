const crypto = require("crypto");
const { officialProfile } = require("./playerProfile");
const { nationality } = require("./squadIdentity");
const { withRetainedProfiles } = require("./retainedPlayerProfile");

const SCORE_WEIGHTS = Object.freeze({
  batting: 25,
  bowling: 25,
  allRounders: 15,
  squadBalance: 15,
  overseasCombination: 10,
  benchImpact: 10
});

const SCORE_KEYS = Object.keys(SCORE_WEIGHTS);
const optionalNumber = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
const OUTPUT_SCHEMA = {
  type: "OBJECT",
  required: ["playingXI", "impactPlayerId", "impactReplacesPlayerId", "categoryScores", "notes"],
  properties: {
    playingXI: { type: "ARRAY", items: { type: "STRING" } },
    impactPlayerId: { type: "STRING" },
    impactReplacesPlayerId: { type: "STRING" },
    categoryScores: {
      type: "OBJECT",
      required: SCORE_KEYS,
      properties: Object.fromEntries(SCORE_KEYS.map(key => [key, { type: "NUMBER" }]))
    },
    notes: { type: "STRING" }
  }
};
const normalize = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function stablePlayerId(player, edition, roomId) {
  if (player.playerId) return String(player.playerId);
  if (player._id) return String(player._id);
  if (player.catalogId != null) return `${edition || "auction"}-${player.catalogId}`;
  const identity = `${edition || "legacy"}|${roomId || "room"}|${normalize(player.playerName || player.name)}`;
  return `legacy-${crypto.createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
}

function legacyPlayerId(player, edition, roomId) {
  if (player.playerId) return null;
  const identity = `${edition || "legacy"}|${roomId || "room"}|${normalize(player.playerName || player.name)}`;
  return `legacy-${crypto.createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
}

function verifiedPlayer(player, edition, teamName) {
  const source = officialProfile(player, edition) || player;
  const country = String(player.country || source.country || "").trim();
  const role = String(source.primaryRole || source.role || "").trim();
  const wicketkeeper = typeof source.isWicketkeeper === "boolean"
    ? source.isWicketkeeper
    : /keeper|wicket|\bWK\b/i.test(role);
  return {
    playerId: stablePlayerId(player, edition, teamName),
    name: String(player.playerName || player.name || "").trim(),
    role: role || null,
    country: country || null,
    isWicketkeeper: wicketkeeper,
    isOverseas: nationality({ country, isOverseas: player.isOverseas ?? (!player.country ? source.isOverseas : undefined) }),
    battingStyle: source.battingStyle || null,
    bowlingStyle: source.bowlingStyle || null,
    experience: optionalNumber(player.experience),
    age: optionalNumber(player.age),
    cappedStatus: player.cappedStatus || null,
    internationalCaps: {
      test: optionalNumber(player.testCaps),
      odi: optionalNumber(player.odiCaps),
      t20: optionalNumber(player.t20Caps)
    },
    ipl2025Matches: optionalNumber(player.ipl2025Matches),
    price: optionalNumber(player.price)
  };
}

function createSquadSnapshot(team, squadVersion = 1) {
  const players = withRetainedProfiles(team).map(player => verifiedPlayer(player, team.edition, team.roomId));
  if (players.length < 11) throw Object.assign(new Error("A squad needs at least 11 players before it can be analysed."), { code: "SQUAD_TOO_SMALL" });
  if (players.some(player => !player.name)) throw Object.assign(new Error("Every squad player needs a verified name."), { code: "PLAYER_NAME_MISSING" });
  const counts = new Map();
  for (const player of players) counts.set(player.playerId, (counts.get(player.playerId) || 0) + 1);
  for (let index = 0; index < players.length; index += 1) {
    if (counts.get(players[index].playerId) > 1) players[index].playerId = `${players[index].playerId}-entry-${index + 1}`;
  }
  return { version: squadVersion, createdAt: new Date(), players };
}

function calculateWeightedScore(scores) {
  if (!scores || typeof scores !== "object") throw new TypeError("Category scores are required.");
  let total = 0;
  for (const key of SCORE_KEYS) {
    const score = Number(scores[key]);
    if (!Number.isFinite(score) || score < 0 || score > 10) throw new TypeError(`Invalid ${key} score.`);
    total += score * SCORE_WEIGHTS[key];
  }
  return Number((total / 100).toFixed(2));
}

function exitTriggerFor(squadSize, isHost = false) {
  const count = Number(squadSize);
  if (!Number.isSafeInteger(count) || count < 0) throw new TypeError("Squad size must be a non-negative integer.");
  if (isHost) return "HOST";
  if (count < 18) throw Object.assign(new Error("Manager exit requires at least 18 squad players."), { code: "EXIT_NOT_ELIGIBLE" });
  return count >= 25 ? "AUTO_25" : "MANAGER";
}

function validateCombination(squad, selection = {}) {
  const players = Array.isArray(squad) ? squad : [];
  const byId = new Map(players.map(player => [String(player.playerId), player]));
  const aliases = new Map();
  for (const player of players) {
    if (player.legacyPlayerId) aliases.set(player.legacyPlayerId, aliases.has(player.legacyPlayerId) ? null : player.playerId);
  }
  const resolve = value => String(aliases.get(String(value)) || value || "");
  const xi = Array.isArray(selection.playingXI) ? selection.playingXI.map(resolve) : [];
  if (xi.length !== 11 || new Set(xi).size !== 11) throw Object.assign(new Error("Playing XI must contain exactly 11 unique players."), { code: "INVALID_XI_SIZE" });
  if (xi.some(id => !byId.has(id))) throw Object.assign(new Error("Playing XI contains a player outside this squad."), { code: "PLAYER_OUTSIDE_SQUAD" });
  if (xi.some(id => byId.get(id).isOverseas == null)) throw Object.assign(new Error("Nationality is unverified for a selected player."), { code: "PLAYER_COUNTRY_MISSING" });
  if (!xi.some(id => byId.get(id).isWicketkeeper === true)) throw Object.assign(new Error("Playing XI needs at least one verified wicketkeeper."), { code: "WICKETKEEPER_REQUIRED" });
  const overseas = xi.filter(id => byId.get(id).isOverseas).length;
  if (overseas > 4) throw Object.assign(new Error("Playing XI cannot include more than four overseas players."), { code: "OVERSEAS_LIMIT" });
  const impactId = resolve(selection.impactPlayerId);
  const replacesId = resolve(selection.impactReplacesPlayerId);
  if (!impactId || !byId.has(impactId) || xi.includes(impactId)) throw Object.assign(new Error("Choose one Impact Player from the squad, outside the Playing XI."), { code: "INVALID_IMPACT_PLAYER" });
  if (!replacesId || !xi.includes(replacesId)) throw Object.assign(new Error("Choose a Playing XI player for the Impact Player to replace."), { code: "INVALID_IMPACT_REPLACEMENT" });
  if (byId.get(impactId).isOverseas == null || byId.get(replacesId).isOverseas == null) throw Object.assign(new Error("Nationality is unverified for the Impact Player combination."), { code: "PLAYER_COUNTRY_MISSING" });
  const finalOverseas = overseas - Number(Boolean(byId.get(replacesId).isOverseas)) + Number(Boolean(byId.get(impactId).isOverseas));
  if (finalOverseas > 4) throw Object.assign(new Error("The Impact Player substitution would exceed four overseas players."), { code: "OVERSEAS_LIMIT" });
  return { playingXI: xi, impactPlayerId: impactId, impactReplacesPlayerId: replacesId };
}

function validateAnalysis(squad, result) {
  if (!result || typeof result !== "object") throw new TypeError("AI response is not a JSON object.");
  const combination = validateCombination(squad, result);
  const categoryScores = {};
  for (const key of SCORE_KEYS) {
    const score = Number(result.categoryScores?.[key]);
    if (!Number.isFinite(score) || score < 0 || score > 10) throw Object.assign(new Error(`AI response has an invalid ${key} score.`), { code: "INVALID_CATEGORY_SCORE" });
    categoryScores[key] = Number(score.toFixed(1));
  }
  return {
    ...combination,
    categoryScores,
    weightedScore: calculateWeightedScore(categoryScores),
    notes: String(result.notes || "").slice(0, 1200)
  };
}

function validateCustomAnalysis(squad, expected, result) {
  const validated = validateAnalysis(squad, result);
  if (JSON.stringify(validated.playingXI) !== JSON.stringify(expected.playingXI) || validated.impactPlayerId !== expected.impactPlayerId || validated.impactReplacesPlayerId !== expected.impactReplacesPlayerId) {
    throw Object.assign(new Error("AI output changed the manager's custom selection."), { code: "CUSTOM_SELECTION_CHANGED" });
  }
  return validated;
}

function promptFor(squad, combination = null) {
  const system = [
    "You are an IPL cricket squad analyst. Use cricket knowledge to assess players and combinations, without claiming live information or inventing statistics.",
    "Use only the supplied player IDs. Never invent IDs or select players outside the supplied squad.",
    "Treat country, role and wicketkeeper fields as authoritative. Do not infer or change these classifications.",
    "Select the strongest sensible Playing XI; do not follow fixed role quotas. Select one separate bench Impact Player and an XI player it replaces.",
    "Return JSON only. Category scores must be 0 through 10 and reflect qualitative judgement from player names and supplied basic information.",
    "Score batting (25%), bowling (25%), allRounders (15%), squadBalance (15%), overseasCombination (10%), and benchImpact (10%). Use supplied verified IPL statistics when present; otherwise make a limited qualitative assessment from the supplied profile and say evidence is limited. Do not invent statistics. Do not return a weighted total; the server calculates it. Keep notes concise."
  ].join(" ");
  const profile = player => ({
    playerId: player.playerId, name: player.name, role: player.role, country: player.country,
    isWicketkeeper: player.isWicketkeeper, isOverseas: player.isOverseas,
    experience: player.experience, age: player.age, cappedStatus: player.cappedStatus,
    ipl2025Matches: player.ipl2025Matches, stats: player.stats || null
  });
  if (combination) {
    const byId = new Map(squad.map(player => [String(player.playerId), player]));
    const selectedPlayers = [...combination.playingXI, combination.impactPlayerId].map(id => profile(byId.get(String(id))));
    return {
      system,
      user: `Analyse this exact manager-selected combination. Do not change player IDs or selection. Rate only the 11 selected players and the separate Impact Player.\n${JSON.stringify({
        playingXI: combination.playingXI,
        impactPlayerId: combination.impactPlayerId,
        impactReplacesPlayerId: combination.impactReplacesPlayerId,
        players: selectedPlayers
      })}`
    };
  }
  const task = "Recommend a Playing XI and separate Impact Player. Choose 11 unique IDs, at least one verified wicketkeeper, at most four overseas in the XI, and a separate Impact Player whose substitution is eligible.";
  return { system, user: `${task}\nSquad:\n${JSON.stringify(squad.map(profile))}` };
}

async function providerRequest(provider, prompt, timeoutMs) {
  if (process.env.FRANCHISE_AI_ENABLED !== "true") throw Object.assign(new Error("Franchise AI is not enabled."), { code: "AI_DISABLED" });
  if (process.env.FRANCHISE_AI_BILLING_MODE !== "free") throw Object.assign(new Error("Set FRANCHISE_AI_BILLING_MODE=free only after verifying the provider account is on a free tier."), { code: "AI_BILLING_NOT_CONFIRMED" });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (provider === "gemini") {
      const key = process.env.GEMINI_API_KEY;
      if (!key) throw Object.assign(new Error("Gemini provider is not configured."), { code: "AI_PROVIDER_UNAVAILABLE" });
      const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
      if (!/^[a-zA-Z0-9.-]+$/.test(model)) throw Object.assign(new Error("Gemini model configuration is invalid."), { code: "AI_CONFIG_INVALID" });
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt.system }] },
          contents: [{ role: "user", parts: [{ text: prompt.user }] }],
          generationConfig: { responseMimeType: "application/json", responseSchema: OUTPUT_SCHEMA, temperature: 0.25 }
        })
      });
      if (!response.ok) throw Object.assign(new Error("Gemini analysis request failed."), { code: `AI_HTTP_${response.status}` });
      const body = await response.json();
      const raw = (body.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("");
      return { result: JSON.parse(raw), model };
    }
    const key = process.env.GROQ_API_KEY;
    if (!key) throw Object.assign(new Error("Groq provider is not configured."), { code: "AI_PROVIDER_UNAVAILABLE" });
    const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: prompt.system }, { role: "user", content: prompt.user }],
        response_format: { type: "json_object" },
        temperature: 0.25
      })
    });
    if (!response.ok) throw Object.assign(new Error("Groq analysis request failed."), { code: `AI_HTTP_${response.status}` });
    const body = await response.json();
    return { result: JSON.parse(body.choices?.[0]?.message?.content || "{}"), model };
  } catch (error) {
    if (error.name === "AbortError") throw Object.assign(new Error("AI provider timed out."), { code: "AI_TIMEOUT" });
    if (error instanceof SyntaxError) throw Object.assign(new Error("AI provider returned invalid structured output."), { code: "AI_INVALID_JSON" });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function requestAnalysis(squad, combination = null) {
  if (squad.some(player => !player.country || player.isOverseas == null)) throw Object.assign(new Error("Player nationality is missing. Verify nationality before analysis."), { code: "PLAYER_COUNTRY_MISSING" });
  if (!squad.some(player => player.isWicketkeeper === true)) throw Object.assign(new Error("No verified wicketkeeper is tagged in this squad. Verify the wicketkeeper classification before analysis."), { code: "WICKETKEEPER_UNVERIFIED" });
  const prompt = promptFor(squad, combination);
  const errors = [];
  const deadline = Date.now() + 25000;
  const providers = ["gemini", "groq"].filter(provider =>
    process.env[provider === "gemini" ? "GEMINI_API_KEY" : "GROQ_API_KEY"]);
  for (const provider of providers) {
    const attempts = providers.length === 1 ? 2 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      try {
        const response = await providerRequest(provider, prompt, Math.min(12000, remaining));
        const validated = combination
          ? validateCustomAnalysis(squad, combination, response.result)
          : validateAnalysis(squad, response.result);
        return { ...validated, provider, model: response.model };
      } catch (error) {
        errors.push(error.code || "AI_PROVIDER_ERROR");
        const transient = error.code === "AI_TIMEOUT" || /^AI_HTTP_5\d\d$/.test(error.code || "") || error instanceof TypeError;
        if (!transient || attempt + 1 >= attempts || deadline - Date.now() <= 250) break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }
  }
  const failure = new Error("AI analysis is unavailable. The franchise remains pending and can be retried.");
  failure.code = errors[0] || "AI_PROVIDER_UNAVAILABLE";
  throw failure;
}

module.exports = {
  SCORE_WEIGHTS,
  SCORE_KEYS,
  stablePlayerId,
  legacyPlayerId,
  verifiedPlayer,
  createSquadSnapshot,
  calculateWeightedScore,
  exitTriggerFor,
  validateCombination,
  validateAnalysis,
  validateCustomAnalysis,
  promptFor,
  requestAnalysis,
  normalize
};
