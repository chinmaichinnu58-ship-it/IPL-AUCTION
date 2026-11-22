import { useEffect, useMemo, useRef, useState } from "react";
import socket from "../services/socket";
import "./TopThreePressConference.css";

const TEAM_COLORS = {
  CSK: "#f7c948", DC: "#4d8cff", GT: "#6fa9ff", KKR: "#b58bff", LSG: "#53c8e8",
  MI: "#54a8ff", PBKS: "#ff6b78", RR: "#ff78b7", RCB: "#ff5267", SRH: "#ff9255"
};

function formatCrores(value) {
  return `₹${(Number(value || 0) / 10000000).toFixed(2)} Cr`;
}

export default function TopThreePressConference({ roomCode, userTeam }) {
  const [session, setSession] = useState(null);
  const [timeLeft, setTimeLeft] = useState(12);
  const [choice, setChoice] = useState("");
  const [otherText, setOtherText] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const spokenQuestionRef = useRef("");
  const cleanTeam = String(userTeam || "").trim().toUpperCase();
  const isInterviewTeam = Boolean(session?.currentTeam && cleanTeam === session.currentTeam);
  const question = session?.currentQuestion;
  const answered = Boolean(session?.currentAnswer);
  const teamColor = TEAM_COLORS[session?.currentTeam] || "#d8b56a";
  const progress = useMemo(() => {
    if (!session?.franchises?.length) return 0;
    const total = session.franchises.reduce((sum, item) => sum + (item.questionCount || 0), 0);
    const done = session.franchises.slice(0, session.franchiseIndex).reduce((sum, item) => sum + (item.questionCount || 0), 0) + session.questionIndex;
    return total ? Math.min(100, (done / total) * 100) : 0;
  }, [session]);

  useEffect(() => {
    const onStart = data => { setSession(data); setTimeLeft(12); setChoice(""); setOtherText(""); setNotice(""); };
    const onUpdate = data => { setSession(data); };
    const onTick = data => { if (data?.sessionId === session?.sessionId) setTimeLeft(Math.max(0, Number(data.timeLeft) || 0)); };
    const onClose = () => { setSession(null); setChoice(""); setOtherText(""); setNotice(""); };
    socket.on("pressConferenceStarted", onStart);
    socket.on("pressConferenceQuestion", onStart);
    socket.on("pressConferenceAnswer", onUpdate);
    socket.on("pressConferenceUpdated", onUpdate);
    socket.on("pressConferenceSync", onStart);
    socket.on("pressConferenceTimerTick", onTick);
    socket.on("pressConferenceFinished", onUpdate);
    socket.on("pressConferenceClosed", onClose);
    if (roomCode) socket.emit("requestPressConferenceSync", { roomId: roomCode });
    return () => {
      socket.off("pressConferenceStarted", onStart);
      socket.off("pressConferenceQuestion", onStart);
      socket.off("pressConferenceAnswer", onUpdate);
      socket.off("pressConferenceUpdated", onUpdate);
      socket.off("pressConferenceSync", onStart);
      socket.off("pressConferenceTimerTick", onTick);
      socket.off("pressConferenceFinished", onUpdate);
      socket.off("pressConferenceClosed", onClose);
    };
  }, [session?.sessionId, roomCode]);

  useEffect(() => {
    if (!question?.id || session?.phase !== "ACTIVE") return;
    setChoice("");
    setOtherText("");
    setNotice("");
    if (spokenQuestionRef.current === question.id) return;
    spokenQuestionRef.current = question.id;
    if (typeof window !== "undefined" && window.speechSynthesis && voiceEnabled) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(question.text);
      utterance.rate = 0.94;
      utterance.pitch = 0.92;
      utterance.volume = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  }, [question?.id, session?.phase, voiceEnabled]);

  useEffect(() => {
    if (!session?.deadlineAt || session.phase !== "ACTIVE") return;
    const update = () => setTimeLeft(Math.max(0, Math.ceil((Number(session.deadlineAt) - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 200);
    return () => window.clearInterval(timer);
  }, [session?.deadlineAt, session?.phase]);

  if (!session) return null;

  const submit = () => {
    if (!isInterviewTeam || !question || sending || answered || session.phase !== "ACTIVE") return;
    setSending(true);
    socket.emit("submitPressConferenceAnswer", {
      roomId: roomCode,
      sessionId: session.sessionId,
      questionId: question.id,
      choice,
      otherText
    }, response => {
      setSending(false);
      if (!response?.success) setNotice(response?.message || "Could not submit your answer.");
    });
  };

  const enableVoice = () => {
    setVoiceEnabled(true);
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      const unlock = new SpeechSynthesisUtterance("Press conference voice enabled.");
      unlock.volume = 0;
      window.speechSynthesis.speak(unlock);
    }
  };

  return (
    <div className="pc-overlay" role="dialog" aria-modal="true" aria-label="Top 3 Franchise Spotlight">
      <div className="pc-backdrop-glow" />
      <section className="pc-stage" style={{ "--pc-team": teamColor }}>
        <header className="pc-topbar">
          <div className="pc-brand"><span className="pc-brand-mark">✦</span><div><b>THE AUCTION ROOM</b><small>TOP 3 FRANCHISE SPOTLIGHT</small></div></div>
          <div className="pc-live"><i /> LIVE PRESS CONFERENCE</div>
          <button className="pc-voice" type="button" onClick={enableVoice}>{voiceEnabled ? "♫ VOICE ON" : "♫ ENABLE AI VOICE"}</button>
        </header>

        {session.phase === "COMPLETED" ? (
          <div className="pc-finale"><div className="pc-finale-icon">✦</div><p>SET {session.setName} · PRESS CONFERENCE</p><h1>That's a wrap.</h1><span>The franchises have spoken. The auction returns in a moment.</span></div>
        ) : (
          <>
            <div className="pc-heading"><span>AFTER SET {session.setName}</span><h1>Inside the <em>War Room.</em></h1><p>The biggest buys. The boldest calls. Straight from the franchise managers.</p></div>
            <div className="pc-progress"><div><span>FRANCHISE {session.franchiseIndex + 1} OF {session.franchises.length}</span><span>QUESTION {session.questionIndex + 1} / 3</span></div><i><b style={{ width: `${progress}%` }} /></i></div>
            <div className="pc-layout">
              <aside className="pc-purchase-card">
                <div className="pc-card-kicker">UNDER THE SPOTLIGHT</div>
                <div className="pc-team-emblem" style={{ color: teamColor, borderColor: `${teamColor}66`, boxShadow: `0 0 36px ${teamColor}22` }}>{session.currentTeam}</div>
                <h2>{session.currentTeam}</h2>
                <p className="pc-card-sub">FRANCHISE INTERVIEW</p>
                <div className="pc-purchase-list">
                  {(session.currentPurchases || []).map(item => <div className="pc-purchase" key={item.playerName}><span>{item.playerName}</span><b>{formatCrores(item.soldPrice)}</b></div>)}
                </div>
                <div className="pc-spotlight-foot"><span>TOP 3 PURCHASE</span><span>SET {session.setName}</span></div>
              </aside>

              <main className="pc-interview-card">
                <div className="pc-interview-head"><div><span className="pc-eyebrow">THE HOST ASKS</span><h2>One question. One official answer.</h2></div><div className={`pc-clock ${timeLeft <= 4 ? "is-urgent" : ""}`}><strong>{String(timeLeft).padStart(2, "0")}</strong><small>SECONDS</small></div></div>
                {session.lastAnswer && <div className="pc-last-answer"><span>PREVIOUS OFFICIAL ANSWER · {session.lastAnswer.teamName}</span><b>“{session.lastAnswer.answer}”</b></div>}
                <div className="pc-question"><span>Q{session.questionIndex + 1}</span><h3>{question?.text || "The interview is wrapping up…"}</h3></div>
                {isInterviewTeam && !answered && session.phase === "ACTIVE" ? (
                  <div className="pc-answer-area">
                    <div className="pc-answer-label">YOUR FRANCHISE'S OFFICIAL RESPONSE</div>
                    <div className="pc-options">{(question?.options || []).map((option, index) => <button type="button" key={option} className={choice === option ? "is-selected" : ""} onClick={() => setChoice(option)}><span>{String.fromCharCode(65 + index)}</span>{option}</button>)}</div>
                    <button type="button" className={`pc-other-toggle ${choice === "Other" ? "is-selected" : ""}`} onClick={() => setChoice("Other")}>＋ Other — write your own answer</button>
                    {choice === "Other" && <textarea value={otherText} onChange={event => setOtherText(event.target.value)} onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()} maxLength={500} placeholder="Tell the other franchises what your strategy is…" />}
                    {notice && <p className="pc-notice">{notice}</p>}
                    <button type="button" className="pc-submit" disabled={!choice || (choice === "Other" && !otherText.trim()) || sending || timeLeft <= 0} onClick={submit}>{sending ? "SUBMITTING…" : "SUBMIT OFFICIAL ANSWER  →"}</button>
                    <p className="pc-team-note">All managers from {session.currentTeam} share this one official response. First valid submission moves to the next question.</p>
                  </div>
                ) : (
                  <div className="pc-spectator">
                    <div className="pc-spectator-label">{isInterviewTeam ? "YOUR FRANCHISE HAS RESPONDED" : "LIVE SPECTATOR VIEW"}</div>
                    {answered ? <div className="pc-answer-reveal"><span>OFFICIAL FRANCHISE RESPONSE</span><strong>“{session.currentAnswer.answer}”</strong><small>Submitted by {session.currentAnswer.submittedBy || "Franchise manager"}</small></div> : <div className="pc-waiting"><span className="pc-wave"><i/><i/><i/><i/><i/></span><b>{session.currentTeam} is preparing its answer</b><small>The response will appear here for every franchise.</small></div>}
                  </div>
                )}
              </main>
            </div>
            <footer className="pc-footer"><span>✦ THE FRANCHISES SPEAK · THE AUCTION LISTENS</span><span>12-SECOND RESPONSE WINDOW</span></footer>
          </>
        )}
      </section>
    </div>
  );
}
