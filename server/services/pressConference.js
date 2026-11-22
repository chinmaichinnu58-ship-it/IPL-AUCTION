const crypto = require("node:crypto");

const QUESTION_SECONDS = 12;
const QUESTIONS_PER_FRANCHISE = 3;

function normalizeSet(value) {
  return String(value || "").trim().toUpperCase();
}

function buildQuestions(teamName, purchases, setName) {
  const names = purchases.map(item => item.playerName);
  const lead = names[0] || "your signing";
  const price = purchases[0]?.soldPrice || 0;
  const crore = (price / 10000000).toFixed(2);
  const plural = names.length > 1;
  const purchaseSummary = plural ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : lead;
  const overseas = purchases.some(item => item.isOverseas);
  const role = purchases[0]?.role || "role";
  const biddingWar = Number(purchases[0]?.bidCount || 0) >= 5 || Number(purchases[0]?.competingTeams || 0) >= 3;
  const q3 = biddingWar
    ? `There was a serious bidding contest for ${lead}. What made you stay in the race?`
    : `How did the bidding process shape your final decision on ${lead}?`;
  const q4 = overseas
    ? `How will you fit your overseas signing into the playing combination and overseas-player balance?`
    : `How will ${lead} strengthen your ${role.toLowerCase()} options and playing combination?`;
  return [
    {
      id: crypto.randomUUID(),
      text: `What made ${purchaseSummary} the right target for ${teamName} in ${setName}?`,
      options: ["A key role we needed", "A long-term team investment", "The best player available"]
    },
    {
      id: crypto.randomUUID(),
      text: `Your top purchase cost ₹${crore} Cr. How do you justify that investment?`,
      options: ["Match-winning impact", "Scarcity in that role", "We had planned this budget"]
    },
    {
      id: crypto.randomUUID(),
      text: q3,
      options: ["We were ready to go higher", "We stayed within our valuation", "We changed our plan during bidding"]
    },

  ];
}

function createSession({ roomId, setName, rankedSales }) {
  const topThree = [...rankedSales]
    .sort((a, b) => Number(b.soldPrice) - Number(a.soldPrice))
    .slice(0, 3);
  const byTeam = new Map();
  for (const sale of topThree) {
    const teamName = String(sale.teamName || "").trim().toUpperCase();
    if (!teamName) continue;
    if (!byTeam.has(teamName)) byTeam.set(teamName, []);
    byTeam.get(teamName).push({
      playerName: sale.playerName,
      soldPrice: Number(sale.soldPrice) || 0,
      isRtm: Boolean(sale.isRtm)
    });
  }
  const franchises = [...byTeam.entries()].map(([teamName, purchases]) => ({
    teamName,
    purchases,
    questions: buildQuestions(teamName, purchases, setName).slice(0, QUESTIONS_PER_FRANCHISE),
    answers: {},
    skippedQuestionIds: []
  }));
  if (!franchises.length) return null;
  return {
    sessionId: crypto.randomUUID(),
    roomId,
    setName,
    phase: "ACTIVE",
    franchises,
    franchiseIndex: 0,
    questionIndex: 0,
    questionSeconds: QUESTION_SECONDS,
    questionStartedAt: Date.now(),
    deadlineAt: Date.now() + QUESTION_SECONDS * 1000,
    createdAt: new Date().toISOString()
  };
}

function publicSnapshot(session) {
  if (!session) return null;
  const franchise = session.franchises?.[session.franchiseIndex];
  const question = franchise?.questions?.[session.questionIndex];
  return {
    sessionId: session.sessionId,
    roomId: session.roomId,
    setName: session.setName,
    phase: session.phase,
    franchises: (session.franchises || []).map(item => ({
      teamName: item.teamName,
      purchases: item.purchases,
      answeredCount: Object.keys(item.answers || {}).length,
      questionCount: item.questions?.length || 0
    })),
    franchiseIndex: session.franchiseIndex,
    questionIndex: session.questionIndex,
    currentTeam: franchise?.teamName || null,
    currentPurchases: franchise?.purchases || [],
    currentQuestion: question || null,
    currentAnswer: question ? (franchise?.answers?.[question.id] || null) : null,
    lastAnswer: session.lastAnswer || null,
    deadlineAt: session.deadlineAt,
    questionSeconds: session.questionSeconds
  };
}

module.exports = { QUESTION_SECONDS, QUESTIONS_PER_FRANCHISE, normalizeSet, createSession, publicSnapshot };
