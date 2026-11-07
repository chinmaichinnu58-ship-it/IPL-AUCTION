const PDFDocument = require("pdfkit");
const Team = require("../models/Team");
const path = require("path");

const exportTeamReport = async (req, res) => {
  try {
    const { teamName, roomId } = req.params;
    const team = await Team.findOne({ teamName, roomId });

    if (!team) {
      return res.status(404).json({ message: "Team not found in this room" });
    }

    // Set A4 paper size and safe margins
    const doc = new PDFDocument({ size: "A4", margin: 50 });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=${teamName}-${roomId}-Auction-Report.pdf`
    );

    doc.pipe(res);

    // 🔥 DYNAMIC TEAM COLORS
    const teamColors = {
      RCB: "#E11A38", MI: "#004BA0", CSK: "#FACC15", KKR: "#3A225D",
      GT: "#1B2133", RR: "#EA1A85", SRH: "#F26522", LSG: "#005087",
      PBKS: "#ED1B24", DC: "#1740ED"
    };
    const primaryColor = teamColors[team.teamName] || "#1e293b";
    
    // CSK yellow needs dark text, others need white text in the header
    const headerTextColor = team.teamName === "CSK" ? "#000000" : "#FFFFFF";

    // ======================
    // 1. PREMIUM HEADER BANNER
    // ======================
    // Draw background rectangle for header (edge to edge)
    doc.rect(0, 0, doc.page.width, 120).fill(primaryColor);

    // Try to add the logo if you have it in your folder
    const logoPath = path.join(__dirname, "../../client/public/logos", `${teamName.toLowerCase()}.png`);
    try {
      doc.image(logoPath, 40, 25, { width: 70 });
    } catch (err) {
      // If logo fails, we just silently continue
    }

    // Header Text
    doc.fillColor(headerTextColor)
       .font("Helvetica-Bold")
       .fontSize(32)
       .text(`${team.teamName} SQUAD REPORT`, 130, 35);
       
    doc.font("Helvetica")
       .fontSize(12)
       .text(`Room ID: ${roomId}   |   IPL Mega Auction Simulator`, 134, 75);

    // ======================
    // 2. FRANCHISE SUMMARY CARDS
    // ======================
    doc.moveDown(4);
    let startY = 150;

    // Background box for summary
    doc.rect(50, startY, doc.page.width - 100, 70)
       .fill("#f1f5f9")
       .stroke("#cbd5e1");

    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(11);
    
    // Summary Headers
    doc.text("PURSE REMAINING", 70, startY + 15);
    doc.text("SQUAD SIZE", 220, startY + 15);
    doc.text("OVERSEAS", 350, startY + 15);
    doc.text("INDIAN", 460, startY + 15);

    // Summary Values (🔥 Fixed symbol from ₹ to Rs. so PDFKit renders it perfectly)
    doc.fillColor(primaryColor).font("Helvetica-Bold").fontSize(18);
    doc.text(`Rs. ${(team.purse / 10000000).toFixed(2)} Cr`, 70, startY + 35);
    doc.text(`${team.squad.length}/25`, 220, startY + 35);
    doc.text(`${team.overseasCount}/8`, 350, startY + 35);
    doc.text(`${team.indianCount}`, 460, startY + 35);

    // ======================
    // 3. SQUAD SPREADSHEET TABLE
    // ======================
    startY = 250;
    
    // Table Header Background
    doc.rect(50, startY, doc.page.width - 100, 30).fill(primaryColor);
    
    // Table Header Text
    doc.fillColor(headerTextColor).font("Helvetica-Bold").fontSize(11);
    doc.text("NO.", 60, startY + 10);
    doc.text("PLAYER NAME", 110, startY + 10);
    doc.text("ROLE", 300, startY + 10);
    doc.text("COUNTRY", 400, startY + 10);
    doc.text("PRICE", 480, startY + 10);

    // Sort squad by price (Highest to Lowest) for a better report!
    const sortedSquad = [...team.squad].sort(
  (a, b) => b.price - a.price
);

    // Draw Table Rows
    let tableY = startY + 30;
    doc.font("Helvetica").fontSize(10);

    sortedSquad.forEach((player, index) => {
      // If we run out of space on the page, create a new page!
      if (tableY > 750) {
        doc.addPage();
        tableY = 50; // Reset Y for new page
      }

      // Alternate row background colors (zebra striping)
      if (index % 2 === 0) {
        doc.rect(50, tableY, doc.page.width - 100, 25).fill("#f8fafc");
      }

      doc.fillColor("#0f172a");
      doc.text(`${index + 1}`, 60, tableY + 7);
      doc.font("Helvetica-Bold").text(player.playerName, 110, tableY + 7);
      doc.font("Helvetica").text(player.role, 300, tableY + 7);
      doc.text(player.country, 400, tableY + 7);
      
      // Highlight the price in green (🔥 Fixed symbol from ₹ to Rs.)
      doc.fillColor("#16a34a").font("Helvetica-Bold").text(`Rs. ${(player.price / 10000000).toFixed(2)} Cr`, 480, tableY + 7);

      tableY += 25;
    });

    // ======================
    // 4. FOOTER
    // ======================
    doc.rect(0, doc.page.height - 40, doc.page.width, 40).fill("#1e293b");
    doc.fillColor("#94a3b8")
       .font("Helvetica")
       .fontSize(9)
       .text(`Generated on ${new Date().toLocaleDateString()}  |  IPL Auction Simulator`, 0, doc.page.height - 25, { align: "center" });

    doc.end();

  } catch (error) {
    console.error("Error generating report:", error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  exportTeamReport
};