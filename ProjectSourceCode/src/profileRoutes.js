const express = require('express');
const router = express.Router();
const getUsernameFromId = require('./getUsernameFromID');

// Username Display
router.get('/profile', async (req, res) => {
  try {
    let username = req.session.user?.username || req.session.username;

    // If only user_id is stored in the session, fetch the username from the DB
    if (!username && req.session.user_id) {
      const userRecord = await getUsernameFromId(req.session.user_id);
      username = userRecord?.username;
    }

    res.render('profile', {
      username: username || 'User',
    });
  } 

    catch (err) {
    console.error(err);
    res.status(500).send('Could not load profile.');
  }
});

module.exports = router;