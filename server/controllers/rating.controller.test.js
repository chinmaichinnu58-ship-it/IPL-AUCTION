import { describe, expect, it } from "vitest";
import controllerModule from "./rating.controller.js";

const { getRatingByName, getAuctionPlayerRating, getRatingsBatch } = controllerModule.default || controllerModule;

function mockResponse() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    }
  };
  return res;
}

describe("rating controller contracts", () => {
  it("preserves HTTP 404 on /lookup and /auction/:auctionNumber for unrated players", () => {
    const resName = mockResponse();
    getRatingByName({ query: { name: "Matheesha Pathirana" } }, resName);
    expect(resName.statusCode).toBe(404);

    const resAuction = mockResponse();
    getAuctionPlayerRating({ params: { auctionNumber: "999999" } }, resAuction);
    expect(resAuction.statusCode).toBe(404);
  });

  it("returns HTTP 200 with null entries for unrated players on /batch", () => {
    const res = mockResponse();
    getRatingsBatch(
      {
        body: {
          players: [
            { name: "Virat Kohli" },
            { name: "Matheesha Pathirana" },
            { name: "Unknown Unrated Prospect" }
          ]
        }
      },
      res
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.ratings["matheesha pathirana"]).toBeNull();
    expect(res.body.ratings["unknown unrated prospect"]).toBeNull();
    expect(res.body.ratings["virat kohli"]?.ratings?.overall).toBeTypeOf("number");
  });
});
