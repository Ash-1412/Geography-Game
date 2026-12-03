const { db } = require('./db');

async function saveScore(username, score) {
    console.log("Received username:", username);
    console.log("Received score:", score);

    await db.none(
        'INSERT INTO leaderboard (username, score) VALUES ($1, $2)',
        [username, score]
    );
}

module.exports = { saveScore };