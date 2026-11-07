const mongoose = require("mongoose");
const dns = require("dns");
const xlsx = require("xlsx");
require("dotenv").config();

const Player = require("../models/Player");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

async function importExcel() {
  try {
    await mongoose.connect(
      process.env.MONGO_URI
    );

    console.log(
      "MongoDB Connected"
    );

    const workbook =
      xlsx.readFile(
        "server/data/1731674068078_TATA IPL 2025- Auction List -15.11.24.xlsx"
      );

    const sheet =
      workbook.Sheets[
        workbook.SheetNames[0]
      ];

    const data =
      xlsx.utils.sheet_to_json(
        sheet
      );

    const players = data.map(
      (row) => ({
        name: `${
          row["First Name"] || ""
        } ${
          row["Surname"] || ""
        }`.trim(),

        country:
          row["Country"],

        role:
          row["Specialism"],

        basePrice:
          Number(
            row[
              "Reserve Price Rs\nLakh"
            ]
          ) * 100000,

        setName:
          row["2025 Set"],

        setNumber: Number(
          row["Set No."]
        ),

        auctionNumber:
          Number(
            row[
              "List Sr.No."
            ]
          ),

        cappedStatus:
          row["C/U/A"]
      })
    );

    await Player.deleteMany(
      {}
    );

    await Player.insertMany(
      players
    );

    console.log(
      `${players.length} Players Imported`
    );

    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

importExcel();