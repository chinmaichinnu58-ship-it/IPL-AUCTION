import React, { useState, useEffect, useCallback, useMemo } from "react";
import api from "../services/api";
import socket from "../services/socket";
import { getRoomInviteUrl } from "../services/roomInvite";
import completeSquads from "../retention/ipl2024/completeSquads.json";
import retainedPlayersJson from "../retainedPlayers.json";
import usePlayerRatings from "../hooks/usePlayerRatings";
import "./RetentionPage.css";
import HomeButton from "../components/navigation/HomeButton";
import { DarkModal, PageBackground, PrimaryButton, SecondaryButton } from "../components/ui";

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
   TEAM LOGO — local asset first, remote fallback, then team-colour monogram
   ========================================================================== */
function TeamLogo({ code, size = 48, className = "" }) {
  const [failed, setFailed] = useState(false);
  const meta = ALL_IPL_TEAMS.find((t) => t.code === code) || { code, color: "#E11D48" };
  const localSrc = `/logos/${String(code || "").toLowerCase()}.png`;

  return (
    <div
      className={`rp-logo ${failed ? "is-fallback" : ""} ${className}`}
      style={{ "--rp-logo-size": `${size}px`, "--rp-logo-color": meta.color }}
    >
      {!failed ? (
        <img
          src={localSrc}
          alt={`${meta.full || code} logo`}
          onError={(e) => {
            if (REMOTE_LOGOS[code] && e.target.src !== REMOTE_LOGOS[code]) {
              e.target.src = REMOTE_LOGOS[code];
            } else {
              setFailed(true);
            }
          }}
        />
      ) : (
        <span>{code}</span>
      )}
    </div>
  );
}

/* ==========================================================================
   PLAYER AVATAR — headshot or deterministic initials
   ========================================================================== */
const AVATAR_TONES = ["#14171f", "#181b24", "#1b1f29"];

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

  const tone = (() => {
    const str = name || "P";
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
  })();

  const srcToTry = photoUrl || localSrc;
  const showImage = !failed && srcToTry;

  return (
    <div
      className={`rp-avatar ${showImage ? "" : "is-initials"} ${className}`}
      style={{ "--rp-avatar-size": `${size}px`, "--rp-avatar-tone": tone }}
    >
      {showImage ? (
        <img src={srcToTry} alt={name} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}

/* Rating badge — colour tier only; the value comes from usePlayerRatings. */
function RatingBadge({ value }) {
  const n = value == null ? null : Math.round(value);
  const tier = n == null ? "is-none" : n >= 85 ? "is-elite" : n >= 75 ? "is-strong" : "is-standard";
  return (
    <span className={`rp-rating ${tier}`} title="Player rating">
      <strong>{n == null ? "—" : n}</strong>
      <small>OVR</small>
    </span>
  );
}

const roleShort = (role) => {
  const r = String(role || "").toUpperCase();
  if (r.includes("KEEP") || r === "WK") return "WK";
  if (r.includes("ROUND")) return "AR";
  if (r.includes("BOWL")) return "BOWL";
  if (r.includes("BAT")) return "BAT";
  return r.slice(0, 4) || "—";
};

const ROLE_FILTERS = [
  { key: "ALL", label: "All" },
  { key: "BATTER", label: "Batters" },
  { key: "BOWLER", label: "Bowlers" },
  { key: "ALL-ROUNDER", label: "All-rounders" },
  { key: "WICKETKEEPER", label: "Keepers" }
];

const getSimulatorRtmCards = (count) => {
  const n = Math.max(0, Number(count) || 0);
  if (n <= 4) return 2;
  if (n === 5) return 1;
  return 0;
};

/* ==========================================================================
   MAIN COMPONENT: RETENTION COMMAND CENTRE (FULL SCREEN VERTICAL EXPERIENCE)
   ========================================================================== */
function RetentionPage({ roomCode, userTeam = "RCB", isHost = false, edition, onBackToLobby, onStartAuction, onGoHome }) {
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
  const [captainChoice, setCaptainChoice] = useState("");
  const [captainConfirming, setCaptainConfirming] = useState(false);
  const [captainSaving, setCaptainSaving] = useState(false);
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

  const saveSeasonCaptain = async (announce) => {
    const existing = currentTeamStatus?.seasonCaptain;
    const selectedName = existing?.playerName || captainChoice;
    if (!selectedName) return setError("Choose one of your retained players first.");
    setCaptainSaving(true);
    setError("");
    try {
      const { data } = await api.put(`/teams/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/season-captain`, {
        playerName: selectedName,
        announce
      });
      setCaptainConfirming(false);
      setNotice(data.announced ? `${data.captain.playerName} is now the official season captain.` : `${data.captain.playerName} was saved. You can announce the captain later from Team HQ.`);
      await fetchRetentionData(false);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Could not save the season captain.");
    } finally {
      setCaptainSaving(false);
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
  const squadCaptainCandidates = currentTeamStatus?.squad || [];
  const seasonCaptain = currentTeamStatus?.seasonCaptain || null;
  const captainAnnounced = seasonCaptain && seasonCaptain.announcementStatus !== "PENDING";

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
  const { ratingFor } = usePlayerRatings([...availableRoster, ...officialTeamRetentions]);
  const overallFor = (player) => ratingFor(player)?.ratings?.overall;

  if (lobbyData?.edition === "2026-mini" || edition === "2026-mini") {
    const franchiseRows = ALL_IPL_TEAMS.map(meta => ({
      meta,
      team: (lobbyData?.teams || []).find(entry => entry.teamName === meta.code) || { retainedPlayers: [] }
    }));
    const totalRetained = franchiseRows.reduce((sum, row) => sum + (row.team.retainedPlayers?.length || 0), 0);
    return (
      <PageBackground className="rp">
        <nav className="rp-nav" aria-label="Main navigation">
          <span className="rp-brand">
            <span className="rp-brand__mark">IPL</span>
            <span className="rp-brand__name">Auction Simulator</span>
          </span>
          <div className="rp-nav__links">
            <HomeButton onHome={onGoHome} className="rp-nav__link rp-home" />
            <button type="button" className="rp-nav__link" onClick={onBackToLobby}>
              <span aria-hidden="true">←</span> Back to Lobby
            </button>
          </div>
          <span className="rp-nav__live is-on">
            <span className="rp-live-dot" aria-hidden="true" />
            Retained rosters
          </span>
        </nav>
        <header className="rp-bar">
          <div className="rp-bar__title">
            <span className="rp-eyebrow">Mini auction · Source data</span>
            <h1>IPL 2026 Retained Rosters</h1>
          </div>
          <div className="rp-bar__tools">
            <div className="rp-room">
              <span className="rp-room__label">Room</span>
              <strong className="rp-room__code">{roomCode || "------"}</strong>
            </div>
          </div>
        </header>

        <main className="rp-main">
          <section className="rp-franchise">
            <div className="rp-franchise__id">
              <TeamLogo code={teamMeta.code} size={64} className="rp-franchise__logo" />
              <div className="rp-franchise__text">
                <span className="rp-eyebrow">Supplied retention list</span>
                <h2>{totalRetained} listed players</h2>
                <p className="rp-franchise__meta">Salary amounts shown as supplied, in INR crore</p>
              </div>
            </div>
            <dl className="rp-metrics">
              <div className="rp-metric"><dt>Franchises</dt><dd>{franchiseRows.length}</dd></div>
              <div className="rp-metric"><dt>Retained players</dt><dd>{totalRetained}</dd></div>
              <div className="rp-metric"><dt>Starting purse</dt><dd>₹125 Cr</dd></div>
              <div className="rp-metric"><dt>RTM rule</dt><dd className="rp-metric__small">Not enabled</dd></div>
            </dl>
          </section>

          {loading ? (
            <div className="rp-loading" role="status"><span className="rp-spinner" aria-hidden="true" />Loading retained rosters…</div>
          ) : (
            <div className="rp-mini-grid">
              {franchiseRows.map(({ meta, team }) => (
                <section key={meta.code} className="rp-panel rp-mini-team" style={{ "--team-accent": meta.color }}>
                  <header className="rp-panel__head">
                    <div className="rp-panel__title">
                      <TeamLogo code={meta.code} size={40} />
                      <div>
                        <span className="rp-eyebrow">{meta.code}</span>
                        <h2>{meta.full}</h2>
                      </div>
                    </div>
                    <span className="rp-count">{team.retainedPlayers?.length || 0} retained</span>
                  </header>
                  <div className="rp-summary">
                    <div><span>Retained salaries</span><strong>{formatCr(team.retainedSalaryTotalRupees)}</strong></div>
                    <div><span>Remaining purse</span><strong>{formatCr(team.remainingPurse)}</strong></div>
                  </div>
                  <div className="rp-mini-list">
                    {(team.retainedPlayers || []).map(player => (
                      <article key={`${meta.code}-${player.playerName}`} className="rp-mini-row">
                        <PlayerAvatar name={player.playerName} size={34} />
                        <div className="rp-player__id">
                          <strong>{player.playerName}</strong>
                          <span>{player.role}</span>
                        </div>
                        <div className="rp-price">
                          <span>Salary</span>
                          <strong>₹{Number(player.salaryCrores).toFixed(2)} Cr</strong>
                        </div>
                        <RatingBadge value={overallFor(player)} />
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
          <div className="rp-toast is-info" role="note">Each team starts with ₹125 Cr. Its supplied retained-player salaries are deducted from its purse. No 2026 RTM cards are enabled.</div>
        </main>
      </PageBackground>
    );
  }

  const auctionLabel = String(lobbyData?.auctionType || "MEGA AUCTION").replaceAll("_", " ");
  const purseUsedPct = Math.min(100, Math.max(0, (retentionExpenditure / STARTING_PURSE) * 100));
  const confirmPct = Math.min(100, (totalConfirmed / 10) * 100);

  return (
    <PageBackground className="rp">
      {/* App navigation (same as homepage) followed by the retention header — both in normal flow, so nothing overlaps. */}
      <nav className="rp-nav" aria-label="Main navigation">
        <span className="rp-brand">
          <span className="rp-brand__mark">IPL</span>
          <span className="rp-brand__name">Auction Simulator</span>
        </span>
        <div className="rp-nav__links">
          <HomeButton onHome={onGoHome} className="rp-nav__link rp-home" />
          <button type="button" className="rp-nav__link" onClick={onBackToLobby}>
            <span aria-hidden="true">←</span> Back to Lobby
          </button>
        </div>
        <span className="rp-nav__live is-on">
          <span className="rp-live-dot" aria-hidden="true" />
          Retention phase
        </span>
      </nav>

      <header className="rp-bar">
        <div className="rp-bar__title">
          <span className="rp-eyebrow">{auctionLabel}</span>
          <h1>Franchise Retention</h1>
        </div>

        <div className="rp-bar__tools">
          <div className="rp-room">
            <span className="rp-room__label">Room</span>
            <strong className="rp-room__code">{roomCode || "------"}</strong>
            <button type="button" className="rp-room__copy" onClick={handleCopyCode}>{copyState}</button>
          </div>

          {isCustomMode && (
            <button type="button" className="rp-btn rp-btn--outline" onClick={handleCopyInvite} aria-live="polite">
              {inviteCopyState}
            </button>
          )}

          <div className="rp-confirms" aria-label={`${totalConfirmed} of 10 franchises confirmed`}>
            <div className="rp-confirms__label">
              <span>Confirmed</span>
              <strong>{totalConfirmed}<i>/10</i></strong>
            </div>
            <span className="rp-confirms__track"><i style={{ width: `${confirmPct}%` }} /></span>
          </div>

          {isHost && !isAllConfirmed && (
            <button type="button" className="rp-btn rp-btn--outline" onClick={handleAutoConfirmUnclaimed} disabled={confirming}>
              {confirming ? "Confirming…" : "Auto-confirm unclaimed"}
            </button>
          )}
          {isHost && (
            <button
              type="button"
              className="rp-btn rp-btn--primary"
              onClick={handleFinalizeRetention}
              disabled={!isAllConfirmed || finalizing}
              title={isAllConfirmed ? "Lock retentions and launch Mega Auction" : "Requires all 10 franchises confirmed"}
            >
              {finalizing ? "Preparing…" : isAllConfirmed ? "Launch auction →" : `Awaiting ${10 - totalConfirmed}`}
            </button>
          )}
        </div>
      </header>

      <main className="rp-main">
        {(notice || error) && (
          <div className="rp-toasts">
            {notice && <div className="rp-toast is-success" role="status">✓ {notice}</div>}
            {error && <div className="rp-toast is-error" role="alert">{error}</div>}
          </div>
        )}

        {/* ---------------- Franchise identity ---------------- */}
        <section className="rp-franchise" aria-label="Franchise summary">
          <div className="rp-franchise__id">
            <TeamLogo code={teamMeta.code} size={68} className="rp-franchise__logo" />
            <div className="rp-franchise__text">
              <div className="rp-franchise__chips">
                <span className="rp-chip rp-chip--team">{teamMeta.code}</span>
                <span className="rp-chip">{isCustomMode ? "Custom 2024 retention" : "Official 2025 retention"}</span>
                <span className={`rp-status ${isConfirmedMyTeam ? "is-confirmed" : ""}`}>
                  {isConfirmedMyTeam ? "Confirmed" : "Draft"}
                </span>
              </div>
              <h2>{teamMeta.full}</h2>
              <p className="rp-franchise__meta">Manager <strong>{myManagerName}</strong></p>
            </div>
          </div>

          <dl className="rp-metrics">
            <div className="rp-metric rp-metric--purse">
              <dt>Remaining purse</dt>
              <dd>{formatCr(remainingPurse)}</dd>
              <span className="rp-meter" aria-hidden="true"><i style={{ width: `${100 - purseUsedPct}%` }} /></span>
            </div>
            <div className="rp-metric">
              <dt>Retention spend</dt>
              <dd>{formatCr(retentionExpenditure)}</dd>
            </div>
            <div className="rp-metric">
              <dt>Retained</dt>
              <dd>{retainedCount}<i> / 6</i></dd>
              <span className="rp-pips" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className={i < retainedCount ? "is-on" : ""} />)}
              </span>
            </div>
            <div className="rp-metric">
              <dt>RTM cards</dt>
              <dd>{availableRtmCards}</dd>
              <span className="rp-pips rp-pips--rtm" aria-hidden="true">
                {[0, 1].map((i) => <i key={i} className={i < availableRtmCards ? "is-on" : ""} />)}
              </span>
            </div>
          </dl>
        </section>

        {loading ? (
          <div className="rp-loading" role="status"><span className="rp-spinner" aria-hidden="true" />Loading franchise retention…</div>
        ) : (
          <section className={`rp-workspace ${isCustomMode ? "is-custom" : "is-official"}`}>
            {/* ---------------- Player pool ---------------- */}
            <div className="rp-panel rp-pool">
              <header className="rp-panel__head">
                <div>
                  <span className="rp-eyebrow">{isCustomMode ? `${teamMeta.code} · 2024 squad` : "Locked roster"}</span>
                  <h2>{isCustomMode ? "Available players" : "Official retentions"}</h2>
                </div>
                <span className="rp-count">{isCustomMode ? `${availableRoster.length} players` : `${officialTeamRetentions.length} retained`}</span>
              </header>

              {isCustomMode && (
                <div className="rp-toolbar">
                  <label className="rp-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                    <input
                      type="search"
                      placeholder="Search this squad"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      aria-label="Search players"
                    />
                    {searchQuery && <button type="button" aria-label="Clear player search" onClick={() => setSearchQuery("")}>×</button>}
                  </label>
                  <div className="rp-segment" role="group" aria-label="Filter by role">
                    {ROLE_FILTERS.map(({ key, label }) => (
                      <button key={key} type="button" className={roleFilter === key ? "is-active" : ""} aria-pressed={roleFilter === key} onClick={() => setRoleFilter(key)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="rp-list-head" aria-hidden="true">
                <span>Player</span>
                <span>Profile</span>
                <span className="is-right">{isCustomMode ? "Value" : "Retention"}</span>
                <span className="is-center">Rating</span>
                <span />
              </div>

              <div className="rp-list">
                {isCustomMode ? (
                  availableRoster.length === 0 ? (
                    <div className="rp-empty">No matching players in this squad.</div>
                  ) : availableRoster.map((player) => {
                    const isSelected = customSelected.some((p) => (p.name || p.playerName) === player.name);
                    const listedValue = player.basePrice ?? player.historicalRetentionPrice;
                    return (
                      <article key={player.name} className={`rp-player ${isSelected ? "is-selected" : ""}`}>
                        <div className="rp-player__main">
                          <PlayerAvatar name={player.name} photoUrl={player.photoUrl} size={40} />
                          <div className="rp-player__id">
                            <strong>{player.name}</strong>
                            <span>{player.role}</span>
                          </div>
                        </div>
                        <div className="rp-player__tags">
                          <span className="rp-tag rp-tag--role">{roleShort(player.role)}</span>
                          {player.country && <span className="rp-tag">{player.country}</span>}
                          {player.cappedStatus && (
                            <span className={`rp-tag ${player.cappedStatus === "Uncapped" ? "rp-tag--uncapped" : "rp-tag--capped"}`}>{player.cappedStatus}</span>
                          )}
                        </div>
                        <div className="rp-price">
                          {listedValue != null && listedValue > 0 ? (
                            <><span>{player.basePrice != null ? "Base price" : "Prior retention"}</span><strong>{formatCr(listedValue)}</strong></>
                          ) : <strong className="is-muted">—</strong>}
                        </div>
                        <RatingBadge value={overallFor(player)} />
                        <div className="rp-player__action">
                          {isSelected ? (
                            <span className="rp-retained">✓ Retained</span>
                          ) : (
                            <button
                              type="button"
                              className="rp-btn rp-btn--retain"
                              onClick={() => handleAddPlayer(player)}
                              disabled={isConfirmedMyTeam || customSelected.length >= MAX_TOTAL_RETENTIONS}
                            >
                              Retain <span aria-hidden="true">+</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })
                ) : (
                  officialTeamRetentions.length === 0 ? (
                    <div className="rp-empty">No official retentions recorded for this franchise.</div>
                  ) : officialTeamRetentions.map((player, idx) => (
                    <article key={player.playerName || idx} className="rp-player">
                      <div className="rp-player__main">
                        <PlayerAvatar name={player.playerName} photoUrl={player.photoUrl} size={40} />
                        <div className="rp-player__id">
                          <strong>{player.playerName}</strong>
                          <span>{player.role}</span>
                        </div>
                      </div>
                      <div className="rp-player__tags">
                        <span className="rp-tag rp-tag--role">{roleShort(player.role)}</span>
                        {player.country && <span className="rp-tag">{player.country}</span>}
                        <span className={`rp-tag ${player.cappedStatus === "Uncapped" ? "rp-tag--uncapped" : "rp-tag--capped"}`}>{player.cappedStatus}</span>
                      </div>
                      <div className="rp-price"><span>Retention price</span><strong>{formatCr(player.simulatorRetentionPrice)}</strong></div>
                      <RatingBadge value={overallFor(player)} />
                      <div className="rp-player__action"><span className="rp-locked">Locked</span></div>
                    </article>
                  ))
                )}
              </div>
            </div>

            {/* ---------------- Retention slots ---------------- */}
            <aside className="rp-panel rp-slots">
              <header className="rp-panel__head">
                <div>
                  <span className="rp-eyebrow">Salary order</span>
                  <h2>Retention slots</h2>
                </div>
                <span className="rp-count">{retainedCount} / 6</span>
              </header>

              <ol className="rp-slot-list">
                {[0, 1, 2, 3, 4, 5].map((slotIdx) => {
                  const item = isCustomMode ? liveBudgetCalculation.slots[slotIdx] : officialTeamRetentions[slotIdx];
                  const itemName = item?.name || item?.playerName;
                  const itemPrice = isCustomMode ? item?.price : item?.simulatorRetentionPrice;
                  const rtmCount = availableRtmCards;
                  const rtmSlot = !item && slotIdx >= retainedCount && slotIdx < retainedCount + rtmCount;
                  const state = item ? "is-filled" : rtmSlot ? "is-rtm" : "is-open";

                  return (
                    <li key={slotIdx} className={`rp-slot ${state}`}>
                      <span className="rp-slot__no">{String(slotIdx + 1).padStart(2, "0")}</span>
                      {item ? (
                        <>
                          <PlayerAvatar name={itemName} photoUrl={item.photoUrl} size={38} />
                          <div className="rp-slot__body">
                            <span className="rp-slot__label">{isCustomMode ? item.slotLabel : item.cappedStatus}</span>
                            <strong>{itemName}</strong>
                            <small>{item.role}{item.country ? ` · ${item.country}` : ""}</small>
                          </div>
                          <div className="rp-slot__side">
                            <strong className="rp-slot__price">{formatCr(itemPrice)}</strong>
                            {isCustomMode && !isConfirmedMyTeam && (
                              <div className="rp-slot__actions">
                                <button type="button" onClick={() => handleMoveUp(slotIdx)} disabled={slotIdx === 0} title="Move up (earlier salary slab)" aria-label={`Move ${itemName} up`}>
                                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
                                </button>
                                <button type="button" onClick={() => handleMoveDown(slotIdx)} disabled={slotIdx === customSelected.length - 1} title="Move down (later salary slab)" aria-label={`Move ${itemName} down`}>
                                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                                </button>
                                <button type="button" className="is-remove" onClick={() => handleRemovePlayer(slotIdx)} title="Remove retention" aria-label={`Remove ${itemName}`}>
                                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      ) : rtmSlot ? (
                        <>
                          <span className="rp-slot__rtm-icon" aria-hidden="true">RTM</span>
                          <div className="rp-slot__body">
                            <strong>RTM card available</strong>
                            <small>Can be used during the auction</small>
                          </div>
                        </>
                      ) : (
                        <>
                          <span className="rp-slot__open-icon" aria-hidden="true">+</span>
                          <div className="rp-slot__body">
                            <strong>Open retention slot</strong>
                            <small>No player assigned</small>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>

              <div className="rp-summary">
                <div><span>Retention expenditure</span><strong>{formatCr(retentionExpenditure)}</strong></div>
                <div><span>Remaining purse</span><strong className="is-accent">{formatCr(remainingPurse)}</strong></div>
                <div><span>RTM cards</span><strong>{availableRtmCards} available</strong></div>
              </div>

              <div className="rp-actions">
                {isConfirmedMyTeam ? (
                  <>
                    <div className="rp-confirmed">✓ Franchise retention confirmed and locked</div>
                    {captainAnnounced ? (
                      <div className="rp-captain-status">★ CAPTAIN ANNOUNCED · {seasonCaptain.playerName}</div>
                    ) : squadCaptainCandidates.length > 0 && (
                      <div className="rp-captain-select">
                        <span>SEASON LEADERSHIP</span>
                        <strong>{seasonCaptain ? `${seasonCaptain.playerName} selected` : "Choose your season captain"}</strong>
                        <small>Every player currently in the {teamMeta.code} squad is eligible.</small>
                        {!seasonCaptain && <select value={captainChoice} onChange={event => setCaptainChoice(event.target.value)}><option value="">Select squad player</option>{squadCaptainCandidates.map(player => { const name = player.playerName || player.name; return <option key={name} value={name}>{name} · {player.role || "Player"} · {player.country || "N/A"}</option>; })}</select>}
                        {!seasonCaptain && captainChoice && (() => { const player = squadCaptainCandidates.find(item => (item.playerName || item.name) === captainChoice); return player ? <div className="rp-captain-preview"><PlayerAvatar name={captainChoice} photoUrl={player.photoUrl} size={34}/><span><b>{captainChoice}</b><small>{player.role || "Player"} · {player.country || "N/A"}</small></span></div> : null; })()}
                        <button type="button" className="rp-btn rp-btn--primary rp-btn--block" disabled={captainSaving || (!seasonCaptain && !captainChoice)} onClick={() => setCaptainConfirming(true)}>{seasonCaptain ? "Announce captain" : "Continue to captain reveal"}</button>
                      </div>
                    )}
                  </>
                ) : isCustomMode ? (
                  <>
                    <button type="button" className="rp-btn rp-btn--outline rp-btn--block" onClick={handleSaveCustom} disabled={saving || confirming}>
                      {saving ? "Saving…" : "Save draft"}
                    </button>
                    <button type="button" className="rp-btn rp-btn--primary rp-btn--block" onClick={() => handleConfirmRetention(userTeam)} disabled={confirming || saving || !liveBudgetCalculation.isValid}>
                      {confirming ? "Confirming…" : "Confirm retention"}
                    </button>
                  </>
                ) : (
                  <button type="button" className="rp-btn rp-btn--primary rp-btn--block rp-btn--span" onClick={() => handleConfirmRetention(userTeam)} disabled={confirming}>
                    {confirming ? "Confirming…" : "Confirm official retentions"}
                  </button>
                )}
              </div>
            </aside>
          </section>
        )}

        {/* ---------------- All franchises ---------------- */}
        <details className="rp-details">
          <summary>
            <span className="rp-details__title">All franchises</span>
            <span className="rp-details__meta">{totalConfirmed} of 10 confirmed</span>
          </summary>
          <div className="rp-franchise-grid">
            {ALL_IPL_TEAMS.map((meta) => {
              const team = (lobbyData?.teams || []).find((entry) => entry.teamName === meta.code) || {};
              const isTeamConfirmed = Boolean(team.retentionConfirmed);
              const isClaimed = Boolean(team.isClaimed);
              const retainedList = Array.isArray(team.retainedPlayers) && team.retainedPlayers.length > 0
                ? team.retainedPlayers
                : (retainedPlayersJson[meta.code] || []);
              const purseVal = team.remainingPurse ?? (STARTING_PURSE - (team.retentionCost || 0));
              return (
                <div key={meta.code} className={`rp-fr ${meta.code === userTeam ? "is-mine" : ""}`} style={{ "--team-accent": meta.color }}>
                  <TeamLogo code={meta.code} size={38} />
                  <div className="rp-fr__id">
                    <strong>{meta.full}</strong>
                    <span>{isClaimed ? team.managerName || "Manager assigned" : "Unclaimed / AI"}</span>
                  </div>
                  <div className="rp-fr__stats">
                    <span><b>{formatCr(purseVal)}</b> left</span>
                    <span>{retainedList.length} retained · {getSimulatorRtmCards(retainedList.length)} RTM</span>
                  </div>
                  <span className={`rp-status ${isTeamConfirmed ? "is-confirmed" : ""}`}>{isTeamConfirmed ? "Confirmed" : "In draft"}</span>
                  {isHost && !isTeamConfirmed && (
                    <button type="button" className="rp-btn rp-btn--outline rp-btn--sm" onClick={() => handleConfirmRetention(meta.code)} disabled={confirming}>Confirm team</button>
                  )}
                </div>
              );
            })}
          </div>
        </details>

        {/* ---------------- Rules ---------------- */}
        <details className="rp-details">
          <summary>
            <span className="rp-details__title">Retention rules &amp; salary slabs</span>
            <span className="rp-details__meta">Purse ₹120 Cr · Max 6</span>
          </summary>
          <div className="rp-rules">
            <div className="rp-slabs">
              <h3>Capped salary slabs</h3>
              {CAPPED_SLABS.map((amount, idx) => (
                <div key={`${amount}-${idx}`}><span>Slot {idx + 1}</span><strong>{formatCr(amount)}</strong></div>
              ))}
              <div className="is-uncapped"><span>Uncapped Indian</span><strong>{formatCr(UNCAPPED_INDIAN_PRICE)}</strong></div>
            </div>
            <ul className="rp-rule-list">
              <li>Starting purse: ₹120.00 Cr per franchise.</li>
              <li>Maximum 6 total retentions, including RTM allocation.</li>
              <li>Maximum 4 capped players and 2 uncapped Indian players.</li>
              <li>Unused retention slots convert into RTM cards for the mega auction.</li>
              <li>All 10 franchises must confirm before the host can launch the auction.</li>
            </ul>
          </div>
        </details>
      </main>
      <DarkModal
        open={captainConfirming}
        onClose={() => !captainSaving && setCaptainConfirming(false)}
        title={seasonCaptain?.playerName || captainChoice}
        subtitle="OFFICIAL SEASON CAPTAIN"
        ariaLabel="Confirm season captain"
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
          <TeamLogo code={teamMeta.code} size={52} />
          <p style={{ margin: 0, color: "var(--ca-text-secondary)", fontSize: "0.92rem", lineHeight: 1.5 }}>
            Confirm to reveal your captain to everyone in this room, or save this choice and announce it later from Team HQ.
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 10 }}>
          <SecondaryButton disabled={captainSaving} onClick={() => saveSeasonCaptain(false)}>SKIP FOR NOW</SecondaryButton>
          <PrimaryButton disabled={captainSaving} onClick={() => saveSeasonCaptain(true)}>{captainSaving ? "SAVING…" : "CONFIRM & ANNOUNCE CAPTAIN"}</PrimaryButton>
        </div>
      </DarkModal>
    </PageBackground>
  );
}

export default RetentionPage;
