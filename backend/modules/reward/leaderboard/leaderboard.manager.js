// Leaderboard Manager - implements ILeaderboard (FR 16.3).
// "Top Sherlocks": the 10 finders with most points earned this semester,
// shown by first name and faculty only.
const rewardModel = require("../reward.model");

const TOP = 10;

// Semesters: Fall = September - January, Spring = February - June, Summer = July - August.
function semesterOf(date = new Date()) {
    const year = date.getFullYear();
    const month = date.getMonth(); // 0 = January

    if (month >= 8) return { name: `Fall ${year}`, from: new Date(year, 8, 1), to: new Date(year + 1, 1, 1) };
    if (month === 0) return { name: `Fall ${year - 1}`, from: new Date(year - 1, 8, 1), to: new Date(year, 1, 1) };
    if (month <= 5) return { name: `Spring ${year}`, from: new Date(year, 1, 1), to: new Date(year, 6, 1) };
    return { name: `Summer ${year}`, from: new Date(year, 6, 1), to: new Date(year, 8, 1) };
}

// ILeaderboard.topFinders(semester, n)
async function topFinders(n = TOP, date = new Date()) {
    const semester = semesterOf(date);
    const rows = await rewardModel.leaderboard(semester.from, semester.to, n);

    return {
        semester: semester.name,
        leaders: rows.map(({ id: _id, ...row }) => ({ ...row, rank: Number(row.rank) }))
    };
}

// ILeaderboard.myRank(userId) - null when the user earned nothing this semester.
async function myRank(userId, date = new Date()) {
    const semester = semesterOf(date);
    const rows = await rewardModel.leaderboard(semester.from, semester.to, 10000);
    const mine = rows.find(row => row.id === userId);

    return mine ? { rank: Number(mine.rank), points: mine.points, of: rows.length } : null;
}

module.exports = {
    semesterOf,
    topFinders,
    myRank
};
