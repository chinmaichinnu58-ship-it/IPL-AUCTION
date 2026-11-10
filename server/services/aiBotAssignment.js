function buildAssignmentFilter(roomId) {
  return {
    roomCode: roomId,
    aiAssignmentsLocked: { $ne: true },
    auctionStatus: { $nin: ['EXIT_PROCESSING', 'COMPLETED', 'IN_PROGRESS'] },
    teams: { $elemMatch: { userId: { $in: ['', null] } } }
  };
}

function buildAssignmentPipeline(strategies = {}) {
  return [{ $set: {
    teams: { $map: {
      input: '$teams', as: 'slot',
      in: { $cond: [
        { $in: [{ $ifNull: ['$$slot.userId', ''] }, ['', null]] },
        { $mergeObjects: ['$$slot', {
          userId: { $concat: ['AI Manager · ', '$$slot.teamName'] },
          userType: 'AI', sessionToken: null, aiBot: true,
          aiStrategy: { $switch: {
            branches: Object.entries(strategies).map(([team, strategy]) => ({ case: { $eq: ['$$slot.teamName', team] }, then: strategy })),
            default: 'CSK_BALANCED'
          } }
        }] },
        '$$slot'
      ] }
    } }
  } }];
}

module.exports = { buildAssignmentFilter, buildAssignmentPipeline };
