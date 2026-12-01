const {db} = require('./db');

async function AuthenticatePasswordByUsername(username){
    const sql = 'SELECT password FROM users WHERE username = $1';
    const userData = await db.oneOrNone(sql, [username]);
    return userData ? userData.password : null;
}

module.exports = AuthenticatePasswordByUsername
