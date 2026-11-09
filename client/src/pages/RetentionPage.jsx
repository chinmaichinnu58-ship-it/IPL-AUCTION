import React, { useState, useEffect, useCallback, useMemo } from "react";
import api from "../services/api";
import socket from "../services/socket";
import { getRoomInviteUrl } from "../services/roomInvite";
import completeSquads from "../retention/ipl2024/completeSquads.json";
import retainedPlayersJson from "../retainedPlayers.json";
import "./RetentionPage.css";
import "./RetentionDraftRoom.css";

const ALL_IPL_TEAMS = [
  { code: "CSK", name: "Chennai", full: "Chennai Super Kings", chant: "WHISTLE PODU", color: "#F5A623", logo: "/logos/csk.png" },
  { code: "MI", name: "Mumbai", full: "Mumbai Indians", chant: "AALA RE", color: "#005DA0", logo: "/logos/mi.png" },
  { code: "RCB", name: "Bangalore", full: "Royal Challengers Bengaluru", chant: "PLAY BOLD", color: "#E11D48", logo: "/logos/rcb.png" },
  { code: "KKR", name: "Kolkata", full: "Kolkata Knight Riders", chant: "KORBO LORBO JEETBO", color: "#6D28D9", logo: "/logos/kkr.png" },
  { code: "SRH", name: "Hyderabad", full: "Sunrisers Hyderabad", chant: "ORANGE ARMY", color: "#EA580C", logo: "/logos/srh.png" },
  { code: "RR", name: "Rajasthan", full: "Rajasthan Royals", chant: "HALLA BOL", color: "#DB2777", logo: "/logos/rr.png" },
  { code: "DC", name: "Delhi", full: "Delhi Capitals", chant: "ROAR MACHA", color: "#2563EB", logo: "/logos/dc.png" },
  { code: "GT", name: "Gujarat", full: "Gujarat Titans", chant: "AAVA DE", color: "#0284C7", logo: "/logos/gt.png" },
  { code: "LSG", name: "Lucknow", full: "Lucknow Super Giants", chant: "AB APNI BAARI HAI", color: "#06B6D4", logo: "/logos/lsg.png" },
  { code: "PBKS", name: "Punjab", full: "Punjab Kings", chant: "SADDA PUNJAB", color: "#DC2626", logo: "/logos/pbks.png" }
];

const REMOTE_LOGOS = {
  CSK: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313421.logo.png',
  DC: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313422.logo.png',
  GT: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/334700/334707.png',
  KKR: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313419.logo.png',
  LSG: 'https://images.seeklogo.com/logo-png/46/1/lucknow-super-giants-logo-png_seeklogo-465449.png',
  MI: 'https://upload.wikimedia.org/wikipedia/en/thumb/c/cd/Mumbai_Indians_Logo.svg/500px-Mumbai_Indians_Logo.svg.png',
  PBKS: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/317000/317003.png',
  RCB: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/378000/378049.png',
  RR: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313423.logo.png',
  SRH: 'https://upload.wikimedia.org/wikipedia/en/thumb/5/51/Sunrisers_Hyderabad_Logo.svg/500px-Sunrisers_Hyderabad_Logo.svg.png'
};

const UNCAPPED_OFFICIAL_SET = new Set([
  "MS Dhoni", "Abhishek Porel", "Rahul Tewatia", "Shahrukh Khan",
  "Harshit Rana", "Ramandeep Singh", "Mohsin Khan", "Ayush Badoni",
  "Shashank Singh", "Prabhsimran Singh", "Yash Dayal", "Sandeep Sharma"
]);

const STARTING_PURSE = 1200000000;
const CAPPED_SLABS = [180000000, 140000000, 110000000, 180000000, 140000000];
const UNCAPPED_INDIAN_PRICE = 40000000;
const MAX_TOTAL_RETENTIONS = 6;
const MAX_CAPPED = 4;
const MAX_UNCAPPED_INDIAN = 2;

const formatCr = (rupees) => `₹${((Number(rupees) || 0) / 10000000).toFixed(2)} Cr`;

/* ==========================================================================
   RESILIENT LOGO COMPONENT — NO TEXT OVERLAP, CLEAN FALLBACK
   ========================================================================== */
function TeamLogo({ code, size = 48, className = "" }) {
  const [failed, setFailed] = useState(false);
  const meta = ALL_IPL_TEAMS.find((t) => t.code === code) || { code, color: "#E11D48" };
  const localSrc = `/logos/${String(code || "").toLowerCase()}.png`;

  return (
    <div
      className={`ret-team-logo-frame ${className}`}
      style={{
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
        borderRadius: size > 44 ? 14 : 9,
        background: failed ? meta.color : "rgba(255, 255, 255, 0.05)",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        flexShrink: 0
      }}
    >
      {!failed ? (
        <img
          src={localSrc}
          alt={code}
          style={{
            width: "82%",
            height: "82%",
            objectFit: "contain",
            display: "block"
          }}
          onError={(e) => {
            if (REMOTE_LOGOS[code] && e.target.src !== REMOTE_LOGOS[code]) {
              e.target.src = REMOTE_LOGOS[code];
            } else {
              setFailed(true);
            }
          }}
        />
      ) : (
        <span style={{ fontWeight: 900, fontSize: Math.max(10, Math.round(size * 0.32)), color: "#FFFFFF" }}>
          {code}
        </span>
      )}
    </div>
  );
}

/* ==========================================================================
   RESILIENT PLAYER AVATAR — RELIABLE HEADSHOT OR STYLISH INITIALS
   ========================================================================== */
function PlayerAvatar({ name, photoUrl, size = 44, className = "" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [photoUrl, name]);
  const slug = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const localSrc = `/player-headshots/${slug}.jpg`;
  const initial = String(name || "P")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || "")
    .join("")
    .toUpperCase() || "PL";

  // Deterministic gradient from name
  const getGradient = (str) => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    const hues = [
      "linear-gradient(135deg, #1E3A8A, #3B82F6)",
      "linear-gradient(135deg, #065F46, #10B981)",
      "linear-gradient(135deg, #7C2D12, #F97316)",
      "linear-gradient(135deg, #581C87, #8B5CF6)",
      "linear-gradient(135deg, #831843, #EC4899)",
      "linear-gradient(135deg, #164E63, #06B6D4)"
    ];
    return hues[Math.abs(hash) % hues.length];
  };

  const srcToTry = photoUrl || localSrc;

  return (
    <div
      className={`ret-player-avatar ${className}`}
      style={{
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
        borderRadius: "50%",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: failed || !srcToTry ? getGradient(name || "P") : "rgba(255, 255, 255, 0.08)",
        border: "1.5px solid rgba(255, 255, 255, 0.14)",
        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.35)",
        flexShrink: 0
      }}
    >
      {!failed && srcToTry ? (
        <img
          src={srcToTry}
          alt={name}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block"
          }}
          onError={() => setFailed(true)}
        />
      ) : (
        <span
          style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontWeight: 800,
            fontSize: Math.max(10, Math.round(size * 0.34)),
            color: "#FFFFFF",
            letterSpacing: "0.04em"
          }}
        >
          {initial}
        </span>
      )}
    </div>
  );
}

const getSimulatorRtmCards = (count) => {
  const n = Math.max(0, Number(count) || 0);
  if (n <= 4) return 2;
  if (n === 5) return 1;
  return 0;
};

/* ==========================================================================
   MAIN COMPONENT: RETENTION COMMAND CENTRE (FULL SCREEN VERTICAL EXPERIENCE)
   ========================================================================== */
function RetentionPage({ roomCode, userTeam = "RCB", isHost = false, edition, onBackToLobby, onStartAuction }) {
  const myManagerName = (() => {
    try {
      return localStorage.getItem("ipl_manager_name") || "Manager";
    } catch {
      return "Manager";
    }
  })();

  const [lobbyData, setLobbyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [customSelected, setCustomSelected] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copyState, setCopyState] = useState("Copy");
  const [inviteCopyState, setInviteCopyState] = useState("Copy invite link");

  const teamMeta = useMemo(() => {
    return ALL_IPL_TEAMS.find((t) => t.code === userTeam) || ALL_IPL_TEAMS[0];
  }, [userTeam]);

  // Re-authenticate this page's socket using the room session token.
  // The server derives socket.isHost from the validated session, not from a
  // client-supplied isHost flag. LobbyPage may have unmounted or the socket
  // may have reconnected while the retention screen was open.
  const ensureAuthenticatedRoomJoin = useCallback(() => {
    return new Promise((resolve, reject) => {
      if (!roomCode) {
        reject(new Error("Room code is missing. Return to the lobby and rejoin the room."));
        return;
      }

      let settled = false;
      let timeoutId;

      const cleanup = () => {
        if (timeoutId) clearTimeout(timeoutId);
        socket.off("connect", handleConnect);
      };

      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback(value);
      };

      const emitJoinRoom = () => {
        const sessionToken = sessionStorage.getItem("ipl_session_token") || "";
        if (!sessionToken) {
          finish(reject, new Error("Your room session token is missing. Return to the lobby and rejoin as the host."));
          return;
        }

        socket.emit("joinRoom", {
          roomId: String(roomCode).trim().toUpperCase(),
          teamName: String(userTeam || "").trim().toUpperCase(),
          managerName: myManagerName,
          sessionToken
        }, (response) => {
          if (response?.success === false) {
            finish(reject, new Error(response.message || "Room session authentication failed. Rejoin the room as host."));
            return;
          }
          finish(resolve, response || {});
        });
      };

      const handleConnect = () => emitJoinRoom();

      timeoutId = setTimeout(() => {
        finish(reject, new Error("Could not connect to the auction server. Please try again."));
      }, 12000);

      if (socket.connected) {
        emitJoinRoom();
      } else {
        socket.on("connect", handleConnect);
        socket.connect();
      }
    });
  }, [roomCode, userTeam, myManagerName]);

  // Keep every retention-page socket authenticated, including after reconnects.
  useEffect(() => {
    const joinRoom = () => {
      ensureAuthenticatedRoomJoin().catch((joinError) => {
        console.warn("Retention room socket authentication:", joinError.message);
      });
    };

    if (socket.connected) joinRoom();
    socket.on("connect", joinRoom);

    return () => {
      socket.off("connect", joinRoom);
    };
  }, [ensureAuthenticatedRoomJoin]);

  // Fetch retention lobby from backend API
  const fetchRetentionData = useCallback(async (isInitial = false) => {
    if (!roomCode) return;
    try {
      if (isInitial) setLoading(true);
      const res = await api.get(`/retention/${encodeURIComponent(roomCode)}`);
      const data = res.data;
      setLobbyData(data);
      setError("");

      // Retention finalization alone does not start the auction queue.
      // Wait for the server's auctionStartedGlobally event before navigating.
      // If custom retention mode, initialize selected players from team data
      const myTeam = (data.teams || []).find((t) => t.teamName === userTeam);
      if (myTeam && Array.isArray(myTeam.retainedPlayers) && myTeam.retainedPlayers.length > 0) {
        setCustomSelected((curr) => {
          if (curr.length > 0) return curr;
          return myTeam.retainedPlayers.map((p) => ({
            name: p.playerName || p.name,
            role: p.role,
            country: p.country,
            cappedStatus: p.cappedStatus || "Capped",
            photoUrl: p.photoUrl,
            historicalRetentionPrice: p.historicalRetentionPrice,
            simulatorRetentionPrice: p.simulatorRetentionPrice
          }));
        });
      }
    } catch (err) {
      if (isInitial) {
        setError(err.response?.data?.message || err.message || "Failed to connect to retention server.");
      }
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [roomCode, userTeam, onStartAuction]);

  useEffect(() => {
    fetchRetentionData(true);
    const interval = setInterval(() => fetchRetentionData(false), 3000);
    return () => clearInterval(interval);
  }, [fetchRetentionData]);

  // Real-time socket updates for retention changes and global finalization
  useEffect(() => {
    const handleRetentionUpdated = (data) => {
      if (data?.roomId === roomCode || !data?.roomId) {
        fetchRetentionData(false);
      }
    };

    const handleRetentionFinalized = (data) => {
      if (data?.roomId === roomCode || !data?.roomId) {
        // Refresh the finalized retention data, but do not enter the arena yet.
        // The host must first start the backend auction queue successfully.
        fetchRetentionData(false);
      }
    };

    const handleAuctionStarted = () => {
      // This event is emitted only after the backend queue and auction timer start.
      onStartAuction();
    };

    socket.on("retentionUpdated", handleRetentionUpdated);
    socket.on("retentionFinalizedGlobally", handleRetentionFinalized);
    socket.on("auctionStartedGlobally", handleAuctionStarted);

    return () => {
      socket.off("retentionUpdated", handleRetentionUpdated);
      socket.off("retentionFinalizedGlobally", handleRetentionFinalized);
      socket.off("auctionStartedGlobally", handleAuctionStarted);
    };
  }, [roomCode, fetchRetentionData, onStartAuction]);

  // Current user's team status
  const currentTeamStatus = useMemo(() => {
    if (!lobbyData?.teams) return null;
    return lobbyData.teams.find((t) => t.teamName === userTeam) || null;
  }, [lobbyData, userTeam]);

  // Official retained players for user's team (immediate fallback to retainedPlayersJson)
  const officialTeamRetentions = useMemo(() => {
    if (currentTeamStatus && Array.isArray(currentTeamStatus.retainedPlayers) && currentTeamStatus.retainedPlayers.length > 0) {
      return currentTeamStatus.retainedPlayers;
    }

    const officialList = retainedPlayersJson[userTeam] || [];
    let cappedIdx = 0;
    return officialList.map((p, idx) => {
      const isUncapped = UNCAPPED_OFFICIAL_SET.has(p.playerName);
      const cappedStatus = isUncapped ? "Uncapped" : "Capped";
      const simulatorPrice = cappedStatus === "Capped"
        ? (CAPPED_SLABS[cappedIdx++] || 140000000)
        : UNCAPPED_INDIAN_PRICE;
      return {
        playerName: p.playerName,
        role: p.role,
        country: p.country,
        cappedStatus,
        photoUrl: p.photoUrl || "",
        historicalRetentionPrice: p.price,
        simulatorRetentionPrice: simulatorPrice,
        retentionOrder: idx + 1
      };
    });
  }, [currentTeamStatus, userTeam]);

  // Available 2024 Squad for user's team (Custom mode)
  const rawSquad2024 = useMemo(() => {
    if (completeSquads?.teams && completeSquads.teams[userTeam]) {
      return completeSquads.teams[userTeam];
    }
    if (currentTeamStatus?.squad2024) {
      return currentTeamStatus.squad2024;
    }
    return [];
  }, [userTeam, currentTeamStatus]);

  // Filtered available squad list
  const availableRoster = useMemo(() => {
    return rawSquad2024.filter((p) => {
      const name = String(p.name || "").toLowerCase();
      const role = String(p.role || "").toUpperCase();
      const matchesSearch = !searchQuery.trim() || name.includes(searchQuery.trim().toLowerCase());
      const matchesRole = roleFilter === "ALL" || role === roleFilter || (roleFilter === "ALL-ROUNDER" && role.includes("ROUND"));
      return matchesSearch && matchesRole;
    });
  }, [rawSquad2024, searchQuery, roleFilter]);

  // Live calculation of current custom retention strategy
  const liveBudgetCalculation = useMemo(() => {
    let cappedCount = 0;
    let uncappedCount = 0;
    let cappedCost = 0;
    let uncappedCost = 0;

    const slots = customSelected.map((player, idx) => {
      const isCapped = player.cappedStatus === "Capped";
      let price = 0;
      let slotLabel = "";

      if (isCapped) {
        const slabIndex = Math.min(cappedCount, CAPPED_SLABS.length - 1);
        price = CAPPED_SLABS[slabIndex];
        cappedCount++;
        slotLabel = `Capped Slab #${cappedCount}`;
      } else {
        price = UNCAPPED_INDIAN_PRICE;
        uncappedCount++;
        slotLabel = `Uncapped Indian #${uncappedCount}`;
      }

      if (isCapped) cappedCost += price;
      else uncappedCost += price;

      return {
        ...player,
        slotNumber: idx + 1,
        slotLabel,
        price
      };
    });

    const totalCount = customSelected.length;
    const totalDeduction = cappedCost + uncappedCost;
    const remainingPurse = Math.max(0, STARTING_PURSE - totalDeduction);
    const rtmCards = getSimulatorRtmCards(totalCount);

    const isValid =
      totalCount <= MAX_TOTAL_RETENTIONS &&
      cappedCount <= MAX_CAPPED &&
      uncappedCount <= MAX_UNCAPPED_INDIAN &&
      remainingPurse >= 0;

    return {
      slots,
      cappedCount,
      uncappedCount,
      totalCount,
      cappedCost,
      uncappedCost,
      totalDeduction,
      remainingPurse,
      rtmCards,
      isValid
    };
  }, [customSelected]);

  // Handlers for Custom retention builder
  const handleAddPlayer = (player) => {
    if (currentTeamStatus?.retentionConfirmed) return;
    if (customSelected.length >= MAX_TOTAL_RETENTIONS) {
      setError("Maximum 6 total players can be retained (combined retentions + RTM cards).");
      return;
    }
    const alreadySelected = customSelected.some((p) => (p.name || p.playerName) === (player.name || player.playerName));
    if (alreadySelected) return;

    const isCapped = player.cappedStatus === "Capped";
    const currentCapped = customSelected.filter((p) => p.cappedStatus === "Capped").length;
    const currentUncapped = customSelected.filter((p) => p.cappedStatus !== "Capped").length;

    if (isCapped && currentCapped >= MAX_CAPPED) {
      setError(`Cannot retain more than ${MAX_CAPPED} capped players.`);
      return;
    }
    if (!isCapped && currentUncapped >= MAX_UNCAPPED_INDIAN) {
      setError(`Cannot retain more than ${MAX_UNCAPPED_INDIAN} uncapped Indian players.`);
      return;
    }

    setError("");
    setCustomSelected((prev) => [
      ...prev,
      {
        name: player.name || player.playerName,
        role: player.role,
        country: player.country,
        cappedStatus: player.cappedStatus || "Capped",
        photoUrl: player.photoUrl,
        historicalRetentionPrice: player.price || player.basePrice || 0
      }
    ]);
  };

  const handleRemovePlayer = (index) => {
    if (currentTeamStatus?.retentionConfirmed) return;
    setError("");
    setCustomSelected((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleMoveUp = (index) => {
    if (index === 0 || currentTeamStatus?.retentionConfirmed) return;
    setCustomSelected((prev) => {
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const handleMoveDown = (index) => {
    if (index === customSelected.length - 1 || currentTeamStatus?.retentionConfirmed) return;
    setCustomSelected((prev) => {
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  // Save custom retention draft
  const handleSaveCustom = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const playerNames = customSelected.map((p) => p.name || p.playerName);
      await api.post("/retention/save", {
        roomId: roomCode,
        teamName: userTeam,
        playerNames
      });
      setNotice("Retention strategy saved successfully!");
      setTimeout(() => setNotice(""), 3000);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to save retentions.");
    } finally {
      setSaving(false);
    }
  };

  // Confirm franchise retention
  const handleConfirmRetention = async (targetTeam = userTeam) => {
    if (confirming) return;
    setConfirming(true);
    setError("");
    setNotice("");
    try {
      if (isCustomMode && targetTeam === userTeam) {
        const playerNames = customSelected.map((p) => p.name || p.playerName);
        await api.post("/retention/save", {
          roomId: roomCode,
          teamName: targetTeam,
          playerNames
        });
      }

      const res = await api.post("/retention/confirm", {
        roomId: roomCode,
        teamName: targetTeam,
        managerName: myManagerName
      });

      setNotice(res.data?.message || "Franchise retention confirmed!");
      await fetchRetentionData(false);
      setTimeout(() => setNotice(""), 3500);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to confirm retention.");
    } finally {
      setConfirming(false);
    }
  };

  // Host action: Auto-confirm unclaimed teams
  const handleAutoConfirmUnclaimed = async () => {
    if (!isHost) return;
    setConfirming(true);
    setError("");
    try {
      const res = await api.post("/retention/confirm", {
        roomId: roomCode,
        managerName: myManagerName,
        confirmAllUnclaimed: true
      });
      setNotice(res.data?.message || "All unclaimed franchises confirmed by host.");
      await fetchRetentionData(false);
      setTimeout(() => setNotice(""), 3500);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Could not confirm unclaimed teams.");
    } finally {
      setConfirming(false);
    }
  };

  // Host action: Finalize retentions, then start the backend auction queue.
  // The server broadcasts auctionStartedGlobally only after the queue is ready.
  const handleFinalizeRetention = async () => {
    if (!isHost || finalizing) return;

    setFinalizing(true);
    setError("");

    try {
      // Refresh the authenticated socket membership first. This makes the
      // server re-derive the HOST role from the saved room session token.
      await ensureAuthenticatedRoomJoin();

      // Retention may already have been finalized (for example, if all teams
      // confirmed and the server finalized it earlier). That is not a reason
      // to stop: we still need to start the auction queue.
      try {
        await api.post("/retention/finalize", {
          roomId: roomCode,
          managerName: myManagerName
        });
      } catch (finalizeError) {
        const finalizeMessage = String(
          finalizeError.response?.data?.message ||
          finalizeError.response?.data?.error ||
          finalizeError.message ||
          ""
        );

        if (!/retention is already finalized|already finalized/i.test(finalizeMessage)) {
          throw finalizeError;
        }
      }

      // Start the backend queue and wait for its acknowledgement before
      // navigating. The server broadcasts auctionStartedGlobally to managers.
      await new Promise((resolve, reject) => {
        socket.emit("hostStartedAuction", roomCode, (response) => {
          if (response?.success) {
            resolve(response);
          } else {
            reject(new Error(
              response?.error || "Retentions are finalized, but the auction queue could not be started."
            ));
          }
        });
      });

      // Navigation for every connected manager is handled by auctionStartedGlobally.
      // Keep this fallback for the host in case the broadcast arrives late.
      onStartAuction();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        "Failed to finalize retentions and start the auction."
      );
      setFinalizing(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopyState("Copied ✓");
      setTimeout(() => setCopyState("Copy"), 2000);
    } catch {
      window.prompt("Room code:", roomCode);
    }
  };

  const handleCopyInvite = async () => {
    const inviteUrl = getRoomInviteUrl(roomCode);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopyState("Invite link copied ✓");
      setTimeout(() => setInviteCopyState("Copy invite link"), 2200);
    } catch {
      window.prompt("Copy this invite link and send it to your friends:", inviteUrl);
    }
  };

  const totalConfirmed = lobbyData?.confirmedTeams ?? 0;
  const isConfirmedMyTeam = Boolean(currentTeamStatus?.retentionConfirmed);
  const isAllConfirmed = totalConfirmed === 10;
  const isCustomMode = lobbyData?.retentionMode === "CUSTOM_2024";

  // Official calculations
  const officialCost = useMemo(() => {
    return officialTeamRetentions.reduce((sum, p) => sum + (p.simulatorRetentionPrice || 0), 0);
  }, [officialTeamRetentions]);

  const officialRemainingPurse = Math.max(0, STARTING_PURSE - officialCost);
  const officialRtmCards = getSimulatorRtmCards(officialTeamRetentions.length);
  const retainedCount = isCustomMode ? liveBudgetCalculation.totalCount : officialTeamRetentions.length;
  const retentionExpenditure = isCustomMode
    ? liveBudgetCalculation.totalDeduction
    : (currentTeamStatus?.retentionCost ?? officialCost);
  const remainingPurse = isCustomMode
    ? liveBudgetCalculation.remainingPurse
    : (currentTeamStatus?.remainingPurse ?? officialRemainingPurse);
  const availableRtmCards = isCustomMode
    ? liveBudgetCalculation.rtmCards
    : (currentTeamStatus?.rtmCardsRemaining ?? officialRtmCards);

  if (lobbyData?.edition === "2026-mini" || edition === "2026-mini") {
    const franchiseRows = ALL_IPL_TEAMS.map(meta => ({
      meta,
      team: (lobbyData?.teams || []).find(entry => entry.teamName === meta.code) || { retainedPlayers: [] }
    }));
    const totalRetained = franchiseRows.reduce((sum, row) => sum + (row.team.retainedPlayers?.length || 0), 0);
    return (
      <div className="ret-draft-page" style={{ "--team-accent": teamMeta.color }}>
        <header className="draft-topbar">
          <div className="draft-topbar-main">
            <button type="button" className="draft-back" onClick={onBackToLobby}>← <span>Back to Lobby</span></button>
            <h1>IPL 2026 Retained Rosters</h1>
            <span className="draft-format">MINI AUCTION · SOURCE DATA</span>
          </div>
          <div className="draft-topbar-tools"><div className="draft-room-code"><span>ROOM</span><strong>{roomCode || "------"}</strong></div></div>
        </header>
        <main className="draft-main">
          <section className="draft-team-strip">
            <div className="draft-team-identity"><TeamLogo code={teamMeta.code} size={54}/><div><span className="draft-eyebrow">SUPPLIED RETENTION LIST</span><h2>{totalRetained} listed players</h2><span className="draft-manager">Salary amounts shown as supplied, in INR crore</span></div></div>
            <div className="draft-team-metrics"><div><span>FRANCHISES</span><strong>{franchiseRows.length}</strong></div><div><span>RETAINED PLAYERS</span><strong>{totalRetained}</strong></div><div><span>STARTING PURSE</span><strong>₹125 Cr</strong></div><div><span>RTM RULE</span><strong>Not enabled</strong></div></div>
          </section>
          {loading ? <div className="draft-loading" role="status">Loading retained rosters…</div> : (
            <div className="draft-franchise-list">
              {franchiseRows.map(({ meta, team }) => (
                <section key={meta.code} className="draft-panel" style={{ marginBottom: 16 }}>
                  <div className="draft-panel-heading"><div><span className="draft-eyebrow">{meta.code}</span><h2>{meta.full}</h2></div><span className="draft-count">{team.retainedPlayers?.length || 0} retained</span></div>
                  <div className="draft-slot-summary"><div><span>Retained salaries</span><strong>{formatCr(team.retainedSalaryTotalRupees)}</strong></div><div><span>Remaining purse</span><strong>{formatCr(team.remainingPurse)}</strong></div></div>
                  <div className="draft-player-list draft-official-list">
                    {(team.retainedPlayers || []).map(player => (
                      <article key={`${meta.code}-${player.playerName}`} className="draft-player-row">
                        <PlayerAvatar name={player.playerName} size={38}/>
                        <div className="draft-player-details"><strong>{player.playerName}</strong><div className="draft-player-meta"><span>{player.role}</span></div></div>
                        <div className="draft-player-price"><span>SUPPLIED SALARY</span><strong>₹{Number(player.salaryCrores).toFixed(2)} Cr</strong></div>
                        <span className="draft-retained-mark">Listed</span>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
          <div className="draft-toast is-notice" role="note">Each team starts with ₹125 Cr. Its supplied retained-player salaries are deducted from its purse. No 2026 RTM cards are enabled.</div>
        </main>
      </div>
    );
  }

  return (
    <div className="ret-draft-page" style={{ "--team-accent": teamMeta.color }}>
      <header className="draft-topbar">
        <div className="draft-topbar-main">
          <button type="button" className="draft-back" onClick={onBackToLobby}>← <span>Back to Lobby</span></button>
          <h1>Franchise Retention</h1>
          <span className="draft-format">{String(lobbyData?.auctionType || "MEGA AUCTION").replaceAll("_", " ").toUpperCase()}</span>
        </div>
        <div className="draft-topbar-tools">
          <div className="draft-room-code">
            <span>ROOM</span>
            <strong>{roomCode || "------"}</strong>
            <button type="button" onClick={handleCopyCode}>{copyState}</button>
          </div>
          {isCustomMode && (
            <div className="draft-room-invite">
              <span>SHARE ROOM</span>
              <button type="button" className="draft-secondary-action" onClick={handleCopyInvite} aria-live="polite">
                {inviteCopyState}
              </button>
            </div>
          )}
          <div className="draft-progress" aria-label={`${totalConfirmed} of 10 franchises confirmed`}>
            <div className="draft-progress-label"><span>CONFIRMATIONS</span><strong>{totalConfirmed}<i>/10</i></strong></div>
            <span className="draft-progress-track"><i style={{ width: `${Math.min(100, (totalConfirmed / 10) * 100)}%` }} /></span>
          </div>
          {isHost && !isAllConfirmed && (
            <button type="button" className="draft-secondary-action" onClick={handleAutoConfirmUnclaimed} disabled={confirming}>
              {confirming ? "Confirming…" : "Auto-confirm unclaimed"}
            </button>
          )}
          {isHost && (
            <button
              type="button"
              className="draft-launch-action"
              onClick={handleFinalizeRetention}
              disabled={!isAllConfirmed || finalizing}
              title={isAllConfirmed ? "Lock retentions and launch Mega Auction" : "Requires all 10 franchises confirmed"}
            >
              {finalizing ? "Preparing…" : isAllConfirmed ? "Launch auction →" : `Awaiting ${10 - totalConfirmed}`}
            </button>
          )}
        </div>
      </header>

      {notice && <div className="draft-toast is-notice" role="status">✓ {notice}</div>}
      {error && <div className="draft-toast is-error" role="alert">{error}</div>}

      <main className="draft-main">
        <section className="draft-team-strip" aria-label="Franchise summary">
          <div className="draft-team-identity">
            <TeamLogo code={teamMeta.code} size={54} />
            <div>
              <span className="draft-eyebrow">{teamMeta.code} · {isCustomMode ? "CUSTOM 2024" : "OFFICIAL 2025"}</span>
              <h2>{teamMeta.full}</h2>
              <span className="draft-manager">Manager <strong>{myManagerName}</strong></span>
            </div>
          </div>
          <div className="draft-team-metrics">
            <div><span>REMAINING PURSE</span><strong>{formatCr(remainingPurse)}</strong></div>
            <div><span>RETENTION SPEND</span><strong>{formatCr(retentionExpenditure)}</strong></div>
            <div><span>RETAINED</span><strong>{retainedCount}<i> / 6</i></strong></div>
            <div><span>RTM AVAILABLE</span><strong>{availableRtmCards}</strong></div>
          </div>
          <span className={`draft-team-status ${isConfirmedMyTeam ? "is-confirmed" : ""}`}>
            {isConfirmedMyTeam ? "Confirmed" : "Draft"}
          </span>
        </section>

        {loading ? (
          <div className="draft-loading" role="status">Loading franchise retention…</div>
        ) : (
          <section className={`draft-workspace ${isCustomMode ? "is-custom" : "is-official"}`}>
            <div className="draft-panel draft-player-panel">
              <div className="draft-panel-heading">
                <div>
                  <span className="draft-eyebrow">{isCustomMode ? `${teamMeta.code} · 2024 SQUAD` : "LOCKED ROSTER"}</span>
                  <h2>{isCustomMode ? "Available players" : "Official retentions"}</h2>
                </div>
                <span className="draft-count">{isCustomMode ? `${availableRoster.length} players` : `${officialTeamRetentions.length} retained`}</span>
              </div>

              {isCustomMode ? (
                <>
                  <label className="draft-search">
                    <span className="draft-search-icon" aria-hidden="true">⌕</span>
                    <input
                      type="search"
                      placeholder="Search this squad"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                    />
                    {searchQuery && <button type="button" aria-label="Clear player search" onClick={() => setSearchQuery("")}>×</button>}
                  </label>
                  <div className="draft-role-filters" aria-label="Filter by role">
                    {["ALL", "BATTER", "BOWLER", "ALL-ROUNDER", "WICKETKEEPER"].map((role) => (
                      <button key={role} type="button" className={roleFilter === role ? "is-active" : ""} onClick={() => setRoleFilter(role)}>
                        {role === "ALL-ROUNDER" ? "ALL-ROUNDERS" : role === "WICKETKEEPER" ? "KEEPERS" : role}
                      </button>
                    ))}
                  </div>
                  <div className="draft-player-list">
                    {availableRoster.length === 0 ? (
                      <div className="draft-empty">No matching players in this squad.</div>
                    ) : availableRoster.map((player) => {
                      const isSelected = customSelected.some((p) => (p.name || p.playerName) === player.name);
                      const listedValue = player.basePrice ?? player.historicalRetentionPrice;
                      return (
                        <article key={player.name} className={`draft-player-row ${isSelected ? "is-selected" : ""}`}>
                          <PlayerAvatar name={player.name} photoUrl={player.photoUrl} size={38} />
                          <div className="draft-player-details">
                            <strong>{player.name}</strong>
                            <div className="draft-player-meta">
                              <span>{player.role}</span>
                              {player.country && <span>{player.country}</span>}
                              {player.cappedStatus && <span className={player.cappedStatus === "Uncapped" ? "is-uncapped" : ""}>{player.cappedStatus}</span>}
                            </div>
                          </div>
                          <div className="draft-player-price">
                            {listedValue != null && listedValue > 0 ? <><span>{player.basePrice != null ? "BASE PRICE" : "PRIOR RETENTION"}</span><strong>{formatCr(listedValue)}</strong></> : <span>—</span>}
                          </div>
                          {isSelected ? (
                            <span className="draft-retained-mark">✓ Retained</span>
                          ) : (
                            <button
                              type="button"
                              className="draft-retain-button"
                              onClick={() => handleAddPlayer(player)}
                              disabled={isConfirmedMyTeam || customSelected.length >= MAX_TOTAL_RETENTIONS}
                            >
                              Retain <span aria-hidden="true">+</span>
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="draft-player-list draft-official-list">
                  {officialTeamRetentions.length === 0 ? (
                    <div className="draft-empty">No official retentions recorded for this franchise.</div>
                  ) : officialTeamRetentions.map((player, idx) => (
                    <article key={player.playerName || idx} className="draft-player-row">
                      <PlayerAvatar name={player.playerName} photoUrl={player.photoUrl} size={38} />
                      <div className="draft-player-details">
                        <strong>{player.playerName}</strong>
                        <div className="draft-player-meta">
                          <span>{player.role}</span>
                          {player.country && <span>{player.country}</span>}
                          <span className={player.cappedStatus === "Uncapped" ? "is-uncapped" : ""}>{player.cappedStatus}</span>
                        </div>
                      </div>
                      <div className="draft-player-price"><span>RETENTION PRICE</span><strong>{formatCr(player.simulatorRetentionPrice)}</strong></div>
                      <span className="draft-retained-mark">Locked</span>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <aside className="draft-panel draft-slot-panel">
              <div className="draft-panel-heading">
                <div>
                  <span className="draft-eyebrow">SALARY ORDER</span>
                  <h2>Retention slots</h2>
                </div>
                <span className="draft-count">{retainedCount} / 6</span>
              </div>
              <div className="draft-slot-list">
                {[0, 1, 2, 3, 4, 5].map((slotIdx) => {
                  const item = isCustomMode ? liveBudgetCalculation.slots[slotIdx] : officialTeamRetentions[slotIdx];
                  const itemName = item?.name || item?.playerName;
                  const itemPrice = isCustomMode ? item?.price : item?.simulatorRetentionPrice;
                  const rtmCount = availableRtmCards;
                  const rtmSlot = !item && slotIdx >= retainedCount && slotIdx < retainedCount + rtmCount;

                  return (
                    <article key={slotIdx} className={`draft-slot-row ${item ? "is-filled" : "is-empty"}`}>
                      <span className={`draft-slot-number ${item ? "is-filled" : ""}`}>{String(slotIdx + 1).padStart(2, "0")}</span>
                      {item ? (
                        <>
                          <PlayerAvatar name={itemName} photoUrl={item.photoUrl} size={36} />
                          <div className="draft-slot-player">
                            <span>{isCustomMode ? item.slotLabel : item.cappedStatus}</span>
                            <strong>{itemName}</strong>
                            <small>{item.role}{item.country ? ` · ${item.country}` : ""}</small>
                          </div>
                          <strong className="draft-slot-price">{formatCr(itemPrice)}</strong>
                          {isCustomMode && !isConfirmedMyTeam && (
                            <div className="draft-slot-actions">
                              <button type="button" onClick={() => handleMoveUp(slotIdx)} disabled={slotIdx === 0} title="Move retention priority up" aria-label={`Move ${itemName} up`}>↑</button>
                              <button type="button" onClick={() => handleMoveDown(slotIdx)} disabled={slotIdx === customSelected.length - 1} title="Move retention priority down" aria-label={`Move ${itemName} down`}>↓</button>
                              <button type="button" onClick={() => handleRemovePlayer(slotIdx)} title="Remove retention" aria-label={`Remove ${itemName}`}>×</button>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="draft-slot-empty-copy">
                          <strong>{rtmSlot ? "RTM card available" : "Open retention slot"}</strong>
                          <span>{rtmSlot ? "Can be used during the auction" : "No player assigned"}</span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              <div className="draft-slot-summary">
                <div><span>Retention expenditure</span><strong>{formatCr(retentionExpenditure)}</strong></div>
                <div><span>Remaining purse</span><strong>{formatCr(remainingPurse)}</strong></div>
                <div><span>RTM cards</span><strong>{availableRtmCards} available</strong></div>
              </div>

              <div className="draft-confirm-area">
                {isConfirmedMyTeam ? (
                  <div className="draft-confirmed-message">✓ Franchise retention confirmed and locked</div>
                ) : isCustomMode ? (
                  <>
                    <button type="button" className="draft-save-button" onClick={handleSaveCustom} disabled={saving || confirming}>
                      {saving ? "Saving…" : "Save draft"}
                    </button>
                    <button type="button" className="draft-confirm-button" onClick={() => handleConfirmRetention(userTeam)} disabled={confirming || saving || !liveBudgetCalculation.isValid}>
                      {confirming ? "Confirming…" : "Confirm retention"}
                    </button>
                  </>
                ) : (
                  <button type="button" className="draft-confirm-button" onClick={() => handleConfirmRetention(userTeam)} disabled={confirming}>
                    {confirming ? "Confirming…" : "Confirm official retentions"}
                  </button>
                )}
              </div>
            </aside>
          </section>
        )}

        <details className="draft-details">
          <summary>All franchises <span>{totalConfirmed} of 10 confirmed</span></summary>
          <div className="draft-franchise-list">
            {ALL_IPL_TEAMS.map((meta) => {
              const team = (lobbyData?.teams || []).find((entry) => entry.teamName === meta.code) || {};
              const isTeamConfirmed = Boolean(team.retentionConfirmed);
              const isClaimed = Boolean(team.isClaimed);
              const retainedList = Array.isArray(team.retainedPlayers) && team.retainedPlayers.length > 0
                ? team.retainedPlayers
                : (retainedPlayersJson[meta.code] || []);
              const purseVal = team.remainingPurse ?? (STARTING_PURSE - (team.retentionCost || 0));
              return (
                <div key={meta.code} className="draft-franchise-row">
                  <TeamLogo code={meta.code} size={34} />
                  <strong>{meta.full}</strong>
                  <span>{isClaimed ? team.managerName || "Manager assigned" : "Unclaimed / AI"}</span>
                  <span className={isTeamConfirmed ? "is-confirmed" : ""}>{isTeamConfirmed ? "Confirmed" : "In draft"}</span>
                  <span>{formatCr(purseVal)} left</span>
                  <span>{retainedList.length} retained · {getSimulatorRtmCards(retainedList.length)} RTM</span>
                  {isHost && !isTeamConfirmed && <button type="button" onClick={() => handleConfirmRetention(meta.code)} disabled={confirming}>Confirm team</button>}
                </div>
              );
            })}
          </div>
        </details>

        <details className="draft-details">
          <summary>Retention rules & salary slabs</summary>
          <div className="draft-rules-content">
            <div className="draft-rule-slabs">
              <h3>Capped salary slabs</h3>
              {CAPPED_SLABS.map((amount, idx) => <div key={`${amount}-${idx}`}><span>Slot {idx + 1}</span><strong>{formatCr(amount)}</strong></div>)}
              <div><span>Uncapped Indian</span><strong>{formatCr(UNCAPPED_INDIAN_PRICE)}</strong></div>
            </div>
            <ul>
              <li>Starting purse: ₹120.00 Cr per franchise.</li>
              <li>Maximum 6 total retentions, including RTM allocation.</li>
              <li>Maximum 4 capped players and 2 uncapped Indian players.</li>
              <li>Unused retention slots convert into RTM cards for the mega auction.</li>
              <li>All 10 franchises must confirm before the host can launch the auction.</li>
            </ul>
          </div>
        </details>
      </main>
    </div>
  );
}

export default RetentionPage;
